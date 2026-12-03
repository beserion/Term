import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { FeedbackService } from '../services/feedback';
import * as Haptics from 'expo-haptics';
import { getApi } from '../services/api';

export type NotificationType =
  | 'RECEIPT_COMPLETED'    // Mal Kabul Tamamlandı -> Paketlemeye haber verir
  | 'PACKING_READY'        // Paketlemeye Hazır
  | 'PACKING_COMPLETED'    // Paketleme Tamamlandı -> Sorumluya ve sevkiyata haber verir
  | 'SUBSTITUTION_ALERT'   // Muadil / Eksik ürün talebi
  | 'INFO';                // Genel bilgilendirme

export interface WMSNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  orderId?: number;
  documentNo?: string;         // Örn: ORD-2026-00148
  rfqNo?: string;             // Örn: RFQ-2026-0589
  supplierId?: number;        // Örn: 940 (ESEN SOĞUTMA)
  supplierName?: string;      // Örn: ESEN SOĞUTMA
  responsiblePerson?: string; // Örn: Göksel Zaman
  targetRole: 'PACKING' | 'RECEIVING' | 'RESPONSIBLE' | 'ALL';
  createdAt: string;          // ISO Date
  isRead: boolean;
}

const STORAGE_KEY = '@wms_terminal_notifications_v1';

interface NotificationState {
  notifications: WMSNotification[];
  unreadCount: number;
  isLoading: boolean;
  loadNotifications: () => Promise<void>;
  addNotification: (
    item: Omit<WMSNotification, 'id' | 'createdAt' | 'isRead'>
  ) => Promise<WMSNotification>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearNotifications: () => Promise<void>;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isLoading: false,

  loadNotifications: async () => {
    try {
      set({ isLoading: true });

      // 1. Önce yerel önbellekten hızlıca yükle
      let localList: WMSNotification[] = [];
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            // Eski orderId olmayan veya geçersiz önbellek kayıtlarını ele
            localList = parsed.filter(
              (n) => n && n.id && (n.orderId || !String(n.id).startsWith('ord_PO-'))
            );
          }
        }
      } catch (cacheErr) {
        console.log('[NotificationStore] Local cache read error:', cacheErr);
      }

      const isWarehouseNotif = (n: WMSNotification) => {
        if (!n) return false;
        const d = (n.documentNo || '').toUpperCase();
        const t = (n.title || '').toLowerCase();
        const m = (n.message || '').toLowerCase();
        return (
          n.targetRole === 'PACKING' ||
          n.targetRole === 'RECEIVING' ||
          n.type === 'PACKING_COMPLETED' ||
          n.type === 'RECEIPT_COMPLETED' ||
          n.type === 'SUBSTITUTION_ALERT' ||
          d.startsWith('ORD-') ||
          d.startsWith('PO-') ||
          t.includes('paket') ||
          m.includes('paket') ||
          t.includes('kabul') ||
          m.includes('kabul') ||
          t.includes('koli') ||
          m.includes('koli')
        );
      };

      if (localList.length > 0) {
        const unread = localList.filter((n) => n && !n.isRead && isWarehouseNotif(n)).length;
        set({ notifications: localList, unreadCount: unread });
      }

      // 2. Sunucudan bildirimleri ve geçmiş hareketleri çek
      try {
        const api = await getApi();
        let backendList: WMSNotification[] = [];

        // A) Öncelik: /terminal/Notifications endpoint'inden sadece depo bildirimlerini al (B2B spam hariç)
        try {
          const response = await api.get('/terminal/Notifications?count=50');
          const resData = response.data;

          if (resData && (resData.success || Array.isArray(resData.data) || Array.isArray(resData))) {
            const rawItems: any[] = Array.isArray(resData.data)
              ? resData.data
              : (Array.isArray(resData) ? resData : []);

            for (const item of rawItems) {
              const rawType = String(item.type || '').toUpperCase();
              const rawText = `${item.title || ''} ${item.message || ''}`.toLowerCase();
              const doc = String(item.referenceNo || item.orderNo || item.documentNo || '').toUpperCase();

              // B2B Fiyat Teklifi gibi ilgisiz satış bildirimlerini atla
              if (rawText.includes('fiyat teklifi') || rawText.includes('b2b')) continue;

              let nType: NotificationType = 'INFO';
              let tRole: 'PACKING' | 'RECEIVING' | 'RESPONSIBLE' | 'ALL' = 'ALL';

              if (doc.startsWith('PO-') || rawType.includes('RECEIPT') || rawText.includes('mal kabul') || rawText.includes('teslim') || rawText.includes('kabul') || rawText.includes('sipariş')) {
                nType = 'RECEIPT_COMPLETED';
                tRole = 'RECEIVING';
              } else if (doc.startsWith('ORD-') || rawType.includes('PACK') || rawText.includes('paket') || rawText.includes('kolileme') || rawText.includes('koli')) {
                nType = 'PACKING_COMPLETED';
                tRole = 'PACKING';
              } else if (rawType.includes('SUB') || rawText.includes('muadil')) {
                nType = 'SUBSTITUTION_ALERT';
                tRole = 'PACKING';
              }

              backendList.push({
                id: String(item.id || item.Id || `${Date.now()}_${Math.random().toString(36).substr(2, 4)}`),
                type: nType,
                title: item.title || item.Title || 'Bildirim',
                message: item.message || item.Message || '',
                orderId: item.orderId || item.OrderId || item.referenceId || undefined,
                documentNo: item.referenceNo || item.orderNo || item.documentNo || undefined,
                rfqNo: item.rfqNo || undefined,
                supplierId: item.supplierId || item.partnerId || undefined,
                supplierName: item.supplierName || undefined,
                responsiblePerson: item.customerName || item.vesselName || undefined,
                targetRole: tRole,
                createdAt: item.createdDate || item.CreatedDate || new Date().toISOString(),
                isRead: !!(item.isRead || item.IsRead),
              });
            }
          }
        } catch (notifErr) {
          console.log('[NotificationStore] /terminal/Notifications endpoint skipped:', notifErr);
        }

        // B) Depo Hareket Havuzu: Mal Kabul & Paketleme Siparişlerini HER ZAMAN çek
        const activityNotifs: WMSNotification[] = [];

        // 1) Mal Kabul & Sipariş Hareketleri (/terminal/Orders/List)
        try {
          const ordRes = await api.get('/terminal/Orders/List?pageSize=30');
          const ordList = Array.isArray(ordRes.data) ? ordRes.data : (ordRes.data?.data || []);
          for (const ord of ordList) {
            const statusStr = String(ord.orderStatus || '');
            const isReceipt = statusStr.includes('Kabul') || statusStr.includes('Teslim');
            activityNotifs.push({
              id: `ord_${ord.orderId || ord.id || ord.orderNo}`,
              type: isReceipt ? 'RECEIPT_COMPLETED' : 'INFO',
              title: statusStr || (isReceipt ? 'Mal Kabul Yapıldı' : 'Sipariş Onaylandı'),
              message: ord.partnerName || '',
              orderId: ord.orderId || ord.id,
              documentNo: ord.orderNo,
              rfqNo: ord.rfqNo,
              supplierId: ord.partnerId,
              supplierName: ord.partnerName,
              responsiblePerson: ord.vesselName,
              targetRole: 'RECEIVING',
              createdAt: ord.transactionDate ? new Date(ord.transactionDate).toISOString() : (ord.orderDate ? new Date(ord.orderDate).toISOString() : new Date().toISOString()),
              isRead: true,
            });
          }
        } catch (e) {
          console.log('[NotificationStore] Orders/List error:', e);
        }

        // 2) Paketleme Hareketleri (/terminal/Packing/Orders)
        try {
          const packRes = await api.get('/terminal/Packing/Orders');
          const packList = Array.isArray(packRes.data) ? packRes.data : (packRes.data?.data || []);
          for (const po of packList.slice(0, 30)) {
            const isDone = !!po.isPackingCompleted;
            const hasBoxes = Number(po.boxCount || 0) > 0 || Number(po.palletCount || 0) > 0;
            const statusStr = isDone ? 'Tamamlandı' : (hasBoxes ? `${po.boxCount || 0} Koli / ${po.palletCount || 0} Palet` : 'Bekliyor');
            activityNotifs.push({
              id: `pack_${po.orderId || po.orderNo}`,
              type: isDone ? 'PACKING_COMPLETED' : 'PACKING_READY',
              title: statusStr,
              message: po.partnerName || '',
              orderId: po.orderId,
              documentNo: po.orderNo,
              rfqNo: po.rfqNo,
              supplierName: po.partnerName,
              responsiblePerson: po.assignedOperatorName || po.vesselName,
              targetRole: 'PACKING',
              createdAt: po.assignedDate ? new Date(po.assignedDate).toISOString() : new Date().toISOString(),
              isRead: isDone,
            });
          }
        } catch (e) {
          console.log('[NotificationStore] Packing/Orders error:', e);
        }

        // C) Bildirimleri Birleştir ve Tekilleştir
        const combinedPool = [...activityNotifs, ...backendList];
        const seenDocs = new Set<string>();
        const seenIds = new Set<string>();
        const deduplicated: WMSNotification[] = [];

        for (const item of combinedPool) {
          if (!item) continue;
          if (item.documentNo && seenDocs.has(item.documentNo)) continue;
          if (item.id && seenIds.has(item.id)) continue;
          if (item.documentNo) seenDocs.add(item.documentNo);
          if (item.id) seenIds.add(item.id);
          deduplicated.push(item);
        }

        const cleanLocalList = localList.filter(
          (n) => n && !seenIds.has(n.id) && !(n.documentNo && seenDocs.has(n.documentNo))
        );

        const merged = [
          ...deduplicated,
          ...cleanLocalList,
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        const unread = merged.filter((n) => n && !n.isRead && isWarehouseNotif(n)).length;

        set({ notifications: merged, unreadCount: unread });
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged)).catch(() => {});
      } catch (apiErr) {
        console.log('[NotificationStore] Backend notifications fetch skipped/offline:', apiErr);
      }
    } catch (e) {
      console.warn('Bildirimler yüklenemedi:', e);
    } finally {
      set({ isLoading: false });
    }
  },

  addNotification: async (item) => {
    const newNotif: WMSNotification = {
      ...item,
      id: `${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      createdAt: new Date().toISOString(),
      isRead: false,
    };

    const current = Array.isArray(get().notifications) ? get().notifications : [];
    const updated = [newNotif, ...current].slice(0, 100); // Son 100 bildirimi sakla
    const unread = updated.filter((n) => n && !n.isRead).length;

    set({ notifications: updated, unreadCount: unread });
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => {});

    // Sesli uyarı ve titreşim
    try {
      FeedbackService.playSuccess();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      // ignore
    }

    return newNotif;
  },

  markAsRead: async (id: string) => {
    const current = Array.isArray(get().notifications) ? get().notifications : [];
    const updated = current.map((n) =>
      n && n.id === id ? { ...n, isRead: true } : n
    );
    const unread = updated.filter((n) => n && !n.isRead).length;
    set({ notifications: updated, unreadCount: unread });
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => {});

    // Backend'e de asenkron bildir
    const numId = parseInt(id, 10);
    if (!isNaN(numId) && numId > 0) {
      try {
        const api = await getApi();
        await api.post(`/terminal/Notifications/${numId}/read`);
      } catch (err) {
        // Sessizce geç (çevrimdışı veya endpoint hazır değilse)
      }
    }
  },

  markAllAsRead: async () => {
    const current = Array.isArray(get().notifications) ? get().notifications : [];
    const updated = current.map((n) => (n ? { ...n, isRead: true } : n));
    set({ notifications: updated, unreadCount: 0 });
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => {});

    // Backend'e de asenkron bildir
    try {
      const api = await getApi();
      await api.post('/terminal/Notifications/read-all');
    } catch (err) {
      // Sessizce geç
    }
  },

  clearNotifications: async () => {
    set({ notifications: [], unreadCount: 0 });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
