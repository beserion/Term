import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomIcon } from './CustomIcon';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';
import { useNotificationStore, WMSNotification } from '../store/notificationStore';
import { useNavigation } from '@react-navigation/native';
import { getApi } from '../services/api';
import { getOrderSuppliers } from '../services/orders';

interface NotificationsModalProps {
  visible: boolean;
  onClose: () => void;
}

export function NotificationsModal({ visible, onClose }: NotificationsModalProps) {
  const navigation = useNavigation<any>();
  const {
    notifications,
    unreadCount,
    isLoading,
    loadNotifications,
    markAsRead,
    markAllAsRead,
    clearNotifications,
  } = useNotificationStore();

  const [activeTab, setActiveTab] = useState<'ALL' | 'PACKING' | 'RECEIVING'>('ALL');

  useEffect(() => {
    if (visible) {
      loadNotifications();
    }
  }, [visible, loadNotifications]);

  const safeList = Array.isArray(notifications) ? notifications : [];

  const isPackingItem = (item: WMSNotification) => {
    if (!item) return false;
    const docNo = item.documentNo || '';
    const titleLower = (item.title || '').toLowerCase();
    const msgLower = (item.message || '').toLowerCase();

    return (
      item.targetRole === 'PACKING' ||
      item.type === 'PACKING_COMPLETED' ||
      item.type === 'SUBSTITUTION_ALERT' ||
      docNo.startsWith('ORD-') ||
      titleLower.includes('paket') ||
      msgLower.includes('paket') ||
      msgLower.includes('koli')
    );
  };

  const isReceivingItem = (item: WMSNotification) => {
    if (!item) return false;
    const docNo = item.documentNo || '';
    const titleLower = (item.title || '').toLowerCase();
    const msgLower = (item.message || '').toLowerCase();

    return (
      item.targetRole === 'RECEIVING' ||
      item.type === 'RECEIPT_COMPLETED' ||
      docNo.startsWith('PO-') ||
      titleLower.includes('kabul') ||
      titleLower.includes('sipariş') ||
      msgLower.includes('kabul') ||
      msgLower.includes('sipariş')
    );
  };

  const counts = useMemo(() => {
    let packingCount = 0;
    let receivingCount = 0;

    for (const item of safeList) {
      if (!item) continue;
      const isPacking = isPackingItem(item);
      const isReceiving = !isPacking && isReceivingItem(item);

      if (isPacking) packingCount++;
      else if (isReceiving) receivingCount++;
    }

    return {
      all: packingCount + receivingCount,
      packing: packingCount,
      receiving: receivingCount,
    };
  }, [safeList]);

  const filteredNotifications = useMemo(() => {
    return safeList.filter((item) => {
      if (!item) return false;
      const isPacking = isPackingItem(item);
      const isReceiving = !isPacking && isReceivingItem(item);

      if (activeTab === 'PACKING') {
        return isPacking;
      }
      if (activeTab === 'RECEIVING') {
        return isReceiving;
      }
      return isPacking || isReceiving;
    });
  }, [safeList, activeTab]);

  const handleNotificationPress = async (item: WMSNotification) => {
    try {
      if (item?.id) {
        await markAsRead(item.id);
      }
      onClose();

      const docNo = item.documentNo || '';
      const docUpper = docNo.toUpperCase();
      const titleLower = (item.title || '').toLowerCase();
      const messageLower = (item.message || '').toLowerCase();
      const isOrdDoc = docUpper.startsWith('ORD-');

      const isPO =
        !isOrdDoc &&
        item.targetRole !== 'PACKING' &&
        (docUpper.startsWith('PO-') ||
          item.targetRole === 'RECEIVING' ||
          titleLower.includes('kabul') ||
          messageLower.includes('kabul') ||
          ((titleLower.includes('sipariş') || messageLower.includes('sipariş')) &&
            !titleLower.includes('paket') &&
            !messageLower.includes('paket')));

      const isPacking =
        item.targetRole === 'PACKING' ||
        item.type === 'PACKING_COMPLETED' ||
        item.type === 'SUBSTITUTION_ALERT' ||
        isOrdDoc ||
        titleLower.includes('paket') ||
        messageLower.includes('paket') ||
        messageLower.includes('koli');

      const isShipping =
        docUpper.startsWith('SHP-') ||
        titleLower.includes('irsaliye') ||
        messageLower.includes('irsaliye');

      let targetOrderId = item.orderId;
      let targetSupplierId = item.supplierId;
      let targetSupplierName = item.supplierName;
      let targetRfqNo = item.rfqNo;
      let targetVesselName = item.responsiblePerson;

      if (isPO) {
        // RFQ bildirimi ise birden fazla tedarikçi ve PO içerebileceğinden RFQ filtresiyle Mal Kabul Listesine yönlendir
        if (docUpper.startsWith('RFQ-')) {
          navigation.navigate('ReceivingStack', {
            screen: 'OrdersList',
            params: { search: docNo },
          });
          return;
        }

        // 1. Eğer orderId veya supplierId eksikse backend'den anında sorgulayıp çöz
        if (!targetOrderId || !targetSupplierId) {
          try {
            const api = await getApi();
            const searchParam = docNo
              ? `search=${encodeURIComponent(docNo)}&`
              : (targetRfqNo ? `search=${encodeURIComponent(targetRfqNo)}&` : '');
            const ordRes = await api.get(`/terminal/Orders/List?includeWarehouseOrders=true&${searchParam}pageSize=10`);
            const ordList = Array.isArray(ordRes.data) ? ordRes.data : (ordRes.data?.data || []);
            const match = ordList.find(
              (o: any) =>
                (docNo && (o.orderNo === docNo || o.documentNo === docNo)) ||
                (targetOrderId && (o.orderId === targetOrderId || o.id === targetOrderId)) ||
                (targetRfqNo && (o.rfqNo === targetRfqNo || o.requestNo === targetRfqNo))
            );
            if (match) {
              targetOrderId = targetOrderId || match.orderId || match.id;
              targetSupplierId = targetSupplierId || match.partnerId;
              targetSupplierName = targetSupplierName || match.partnerName;
              targetRfqNo = targetRfqNo || match.rfqNo;
              targetVesselName = targetVesselName || match.vesselName;
              if (match.isWarehouseOnlyOrder || match.hasExternalSuppliers === false) {
                navigation.navigate('PackingBoard', {
                  requestId: match.requestId ?? 0,
                  orderId: targetOrderId,
                  documentNo: docNo || match.orderNo || `ORD-${targetOrderId}`,
                  rfqNo: targetRfqNo,
                  vesselName: targetVesselName,
                  supplierName: match.warehouseName || targetSupplierName,
                  isWarehouseOrder: true,
                  isReceiptCompleted: true,
                });
                return;
              }
            }
          } catch (e) {
            console.warn('Sipariş ID çözme hatası:', e);
          }
        }

        // 2. Eğer hala supplierId yoksa, tedarikçileri getir ve ilk dış tedarikçiyi al; yoksa Depo siparişi olarak PackingBoard aç
        if (targetOrderId && !targetSupplierId) {
          try {
            const suppliers = await getOrderSuppliers(targetOrderId, targetRfqNo);
            if (suppliers && suppliers.length > 0) {
              targetSupplierId = suppliers[0].partnerId;
              targetSupplierName = targetSupplierName || suppliers[0].partnerName;
            } else {
              navigation.navigate('PackingBoard', {
                requestId: 0,
                orderId: targetOrderId,
                documentNo: docNo || `ORD-${targetOrderId}`,
                rfqNo: targetRfqNo,
                vesselName: targetVesselName,
                isWarehouseOrder: true,
                isReceiptCompleted: true,
              });
              return;
            }
          } catch (e) {}
        }

        // 3. Mal Kabul: Doğrudan kayıtın kendisini (OrderDetail) aç!
        if (targetOrderId && targetSupplierId) {
          navigation.navigate('ReceivingStack', {
            screen: 'OrderDetail',
            params: {
              orderId: targetOrderId,
              supplierId: targetSupplierId,
              supplierName: targetSupplierName,
              documentNo: docNo || `PO-${targetOrderId}`,
              partnerName: targetSupplierName,
              rfqNo: targetRfqNo,
              vesselName: targetVesselName,
            },
          });
        } else if (targetOrderId) {
          navigation.navigate('ReceivingStack', {
            screen: 'OrderSuppliers',
            params: {
              orderId: targetOrderId,
              documentNo: docNo || `PO-${targetOrderId}`,
              partnerName: targetSupplierName,
              rfqNo: targetRfqNo,
              vesselName: targetVesselName,
            },
          });
        } else if (targetRfqNo) {
          navigation.navigate('ReceivingStack', {
            screen: 'OrdersList',
            params: { search: targetRfqNo },
          });
        } else {
          navigation.navigate('ReceivingStack', {
            screen: 'OrdersList',
          });
        }
      } else if (isPacking) {
        // Paketleme / Koli & Paletleme Akışı
        let matchedPacking: any = null;
        if (docNo || targetOrderId) {
          try {
            const api = await getApi();
            const q = docNo ? `?search=${encodeURIComponent(docNo)}` : '';
            const pRes = await api.get(`/terminal/Packing/Orders${q}`);
            const pList = Array.isArray(pRes.data) ? pRes.data : [];
            matchedPacking = pList.find(
              (p: any) =>
                (docNo && (p.orderNo === docNo || p.documentNo === docNo)) ||
                (targetOrderId && (p.orderId === targetOrderId || p.requestId === targetOrderId))
            );
            if (matchedPacking) {
              targetOrderId = targetOrderId || matchedPacking.orderId;
              targetRfqNo = targetRfqNo || matchedPacking.rfqNo;
              targetSupplierName = targetSupplierName || matchedPacking.partnerName;
              targetVesselName = targetVesselName || matchedPacking.vesselName;
            }
          } catch (e) {}
        }

        if (targetOrderId) {
          if (matchedPacking && (matchedPacking.isWarehouseOnlyOrder || matchedPacking.hasExternalSuppliers === false)) {
            navigation.navigate('PackingBoard', {
              requestId: matchedPacking.requestId ?? 0,
              orderId: targetOrderId,
              documentNo: docNo || matchedPacking.orderNo || `ORD-${targetOrderId}`,
              rfqNo: targetRfqNo,
              vesselName: targetVesselName,
              supplierName: matchedPacking.warehouseName || targetSupplierName,
              isWarehouseOrder: true,
              isReceiptCompleted: true,
            });
            return;
          }
          try {
            const { getPackingSuppliers, isWarehouseSupplier } = require('../services/packing');
            const pSuppliers = await getPackingSuppliers(matchedPacking?.requestId || 0, targetOrderId, targetRfqNo);
            if (
              pSuppliers.length === 0 ||
              pSuppliers.every((s: any) => isWarehouseSupplier(s.warehouseName || s.partnerName, undefined, s.warehouseId, s.isWarehouseSupplier))
            ) {
              navigation.navigate('PackingBoard', {
                requestId: matchedPacking?.requestId ?? 0,
                orderId: targetOrderId,
                documentNo: docNo || `ORD-${targetOrderId}`,
                rfqNo: targetRfqNo,
                vesselName: targetVesselName,
                supplierName: pSuppliers[0]?.warehouseName || pSuppliers[0]?.partnerName || targetSupplierName,
                isWarehouseOrder: true,
                isReceiptCompleted: true,
              });
              return;
            }
          } catch {}

          navigation.navigate('PackingSuppliers', {
            requestId: matchedPacking?.requestId || 0,
            orderId: targetOrderId,
            documentNo: docNo || `ORD-${targetOrderId}`,
            rfqNo: targetRfqNo,
            supplierId: targetSupplierId,
            supplierName: targetSupplierName,
            vesselName: targetVesselName,
          });
        } else {
          navigation.navigate('PackingList');
        }
      } else if (isShipping) {
        // İrsaliye Akışı
        navigation.navigate('ShippingStack');
      } else if (targetOrderId) {
        if (docNo.startsWith('PO-')) {
          navigation.navigate('ReceivingStack', {
            screen: 'OrderDetail',
            params: {
              orderId: targetOrderId,
              supplierId: targetSupplierId,
              supplierName: targetSupplierName,
              documentNo: docNo,
              partnerName: targetSupplierName,
              rfqNo: targetRfqNo,
            },
          });
        } else {
          navigation.navigate('PackingSuppliers', {
            orderId: targetOrderId,
            documentNo: docNo,
            rfqNo: targetRfqNo,
            supplierId: targetSupplierId,
            supplierName: targetSupplierName,
          });
        }
      } else {
        navigation.navigate('ReceivingStack', { screen: 'OrdersList' });
      }
    } catch (err) {
      console.warn('Bildirim yönlendirme hatası:', err);
    }
  };

  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return '';
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      return `${day}.${month}`;
    } catch {
      return '';
    }
  };

  const renderItem = ({ item }: { item: WMSNotification }) => {
    if (!item) return null;
    const isUnread = !item.isRead;
    const docNo = item.documentNo || '';
    const isPO =
      docNo.startsWith('PO-') ||
      item.targetRole === 'RECEIVING' ||
      item.type === 'RECEIPT_COMPLETED' ||
      isReceivingItem(item);
    const isPacking =
      docNo.startsWith('ORD-') ||
      item.targetRole === 'PACKING' ||
      item.type === 'PACKING_COMPLETED' ||
      isPackingItem(item);

    // İkon ve Renkler
    let iconName = 'bell-outline';
    let iconColor: string = Colors.primary;
    let badgeBg = '#E0F2FE';
    let badgeColor = '#0369A1';
    let statusText = item.title || 'Bildirim';

    if (isPO) {
      iconName = 'truck-delivery-outline';
      iconColor = '#0284C7';
      badgeBg = item.type === 'RECEIPT_COMPLETED' ? '#ECFDF5' : '#EFF6FF';
      badgeColor = item.type === 'RECEIPT_COMPLETED' ? '#047857' : '#1D4ED8';
      if (statusText === 'Sipariş Bildirimi' || statusText === 'Mal Kabul Hareketi' || !statusText) {
        statusText = item.type === 'RECEIPT_COMPLETED' ? 'Mal Kabul Yapıldı' : 'Sipariş Onaylandı';
      }
    } else if (isPacking) {
      iconName = 'package-variant-closed';
      iconColor = '#7C3AED';
      badgeBg = item.type === 'PACKING_COMPLETED' ? '#ECFDF5' : '#F5F3FF';
      badgeColor = item.type === 'PACKING_COMPLETED' ? '#047857' : '#6D28D9';
      if (statusText === 'Paketleme Tamamlandı') statusText = 'Tamamlandı';
      if (!statusText || statusText === 'Paketleme Bekliyor') statusText = 'Paketleme';
    } else if (item.type === 'SUBSTITUTION_ALERT') {
      iconName = 'alert-decagram';
      iconColor = '#D97706';
      badgeBg = '#FEF3C7';
      badgeColor = '#B45309';
      statusText = 'Muadil';
    }

    // 1. Satır Başlığı:
    // Mal Kabul için PO No (PO-2026-0118), Paketleme için RFQ No (RFQ-2026-0297)
    const cardTitle = isPO
      ? (docNo || item.rfqNo || item.title || 'Sipariş')
      : (item.rfqNo || docNo || item.title || 'Paketleme');

    // 3. Satır Sağ Etiket:
    // Mal Kabul için RFQ No (RFQ-2026-0786), Paketleme için ORD No (ORD-2026-00063)
    const row3BadgeNo = isPO
      ? (item.rfqNo || '')
      : (docNo || '');
    const row3BadgeIcon = isPO ? 'file-document-outline' : 'package-variant';
    const vesselName = item.responsiblePerson || '';

    // Alt metin: Tedarikçi veya detay mesajı (aynı veriyi tekrar etmez)
    let detailText = item.supplierName || item.message || '';
    if (detailText.startsWith(cardTitle)) {
      detailText = detailText.replace(cardTitle, '').replace(/^[\s\-–—]+/, '').trim();
    }
    if (docNo && detailText.startsWith(docNo)) {
      detailText = detailText.replace(docNo, '').replace(/^[\s\-–—]+/, '').trim();
    }

    // Yönlendirme butonu ve etiket
    const actionText = isPO
      ? 'Mal Kabul Detayına Git'
      : (isPacking ? 'Paketleme Detayına Git' : 'Detayı İncele');
    const footerType = isPO ? 'Satınalma' : (isPacking ? 'Paketleme' : 'Sistem Bildirimi');

    return (
      <TouchableOpacity
        style={[styles.notifCard, isUnread && styles.notifCardUnread]}
        activeOpacity={0.7}
        onPress={() => handleNotificationPress(item)}
      >
        {/* 1. Satır: İkon + Başlık (PO No veya RFQ No) | Durum Rozeti + Tarih */}
        <View style={styles.cardHeaderRow}>
          <View style={styles.headerLeft}>
            <View style={styles.rowIconCol}>
              <CustomIcon name={iconName} size={14} color={iconColor} />
            </View>
            <Text style={styles.mainTitleText} numberOfLines={1}>
              {cardTitle}
            </Text>
          </View>

          <View style={styles.headerRight}>
            <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
              <Text style={[styles.statusBadgeText, { color: badgeColor }]} numberOfLines={1}>
                {statusText}
              </Text>
            </View>
            <Text style={styles.timeText}>{formatTime(item.createdAt)}</Text>
          </View>
        </View>

        {/* 2. Satır: Tedarikçi / Cari Firma (Tek satır, kompakt) */}
        {detailText ? (
          <View style={styles.supplierRow}>
            <View style={styles.rowIconCol}>
              <CustomIcon name="storefront-outline" size={14} color="#64748B" />
            </View>
            <Text style={styles.supplierText} numberOfLines={1}>
              {detailText}
            </Text>
          </View>
        ) : null}

        {/* 3. Satır: Sola Gemi Adı, Sağa RFQ / ORD No */}
        {(vesselName || row3BadgeNo) ? (
          <View style={styles.docVesselRow}>
            {vesselName ? (
              <View style={styles.vesselLeftWrapper}>
                <View style={styles.rowIconCol}>
                  <CustomIcon name="ship" size={14} color="#0D9488" />
                </View>
                <Text style={styles.vesselText} numberOfLines={1}>
                  {vesselName}
                </Text>
              </View>
            ) : <View style={{ flex: 1 }} />}

            {row3BadgeNo ? (
              <View style={styles.docNoBadge}>
                <CustomIcon
                  name={row3BadgeIcon}
                  size={11}
                  color={isPO ? '#0284C7' : badgeColor}
                />
                <Text style={styles.docNoBadgeText} numberOfLines={1}>
                  {row3BadgeNo}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 4. Satır: Belge Türü & Yönlendirme Linki */}
        <View style={styles.cardFooterRow}>
          <Text style={styles.cardFooterType}>
            {footerType}
          </Text>
          <View style={styles.actionBtnWrapper}>
            <Text style={styles.actionBtnText}>{actionText}</Text>
            <CustomIcon name="chevron-right" size={13} color={Colors.primary} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
          {/* Üst Bar */}
          <View style={styles.topBar}>
            <View style={styles.titleWrapper}>
              <View style={styles.bellIconContainer}>
                <CustomIcon name="bell-ring" size={24} color={Colors.primary} />
              </View>
              <Text style={styles.topTitle}>Bildirim Merkezi</Text>
            </View>

            <View style={styles.topActions}>
              {unreadCount > 0 ? (
                <TouchableOpacity
                  style={styles.markAllButton}
                  onPress={markAllAsRead}
                  activeOpacity={0.7}
                >
                  <Text style={styles.markAllText}>Tümünü Oku</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity style={styles.closeButton} onPress={onClose} activeOpacity={0.7}>
                <CustomIcon name="close" size={24} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Sekme Filtreleri */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'ALL' && styles.tabButtonActive]}
              onPress={() => setActiveTab('ALL')}
            >
              <Text style={[styles.tabText, activeTab === 'ALL' && styles.tabTextActive]}>
                Tümü ({counts.all})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'PACKING' && styles.tabButtonActive]}
              onPress={() => setActiveTab('PACKING')}
            >
              <Text style={[styles.tabText, activeTab === 'PACKING' && styles.tabTextActive]}>
                Paketleme ({counts.packing})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'RECEIVING' && styles.tabButtonActive]}
              onPress={() => setActiveTab('RECEIVING')}
            >
              <Text style={[styles.tabText, activeTab === 'RECEIVING' && styles.tabTextActive]}>
                Mal Kabul ({counts.receiving})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Liste */}
          <FlatList
            data={filteredNotifications}
            renderItem={renderItem}
            keyExtractor={(item, index) => item?.id || String(index)}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isLoading}
                onRefresh={loadNotifications}
                colors={[Colors.primary]}
                tintColor={Colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                {isLoading ? (
                  <>
                    <ActivityIndicator size="large" color={Colors.primary} />
                    <Text style={[styles.emptyTitle, { marginTop: 16 }]}>Bildirimler Yükleniyor...</Text>
                  </>
                ) : (
                  <>
                    <CustomIcon name="bell-off-outline" size={48} color={Colors.outline} />
                    <Text style={styles.emptyTitle}>Henüz Bildirim Yok</Text>
                    <Text style={styles.emptySub}>
                      Mal kabul veya paketleme birimlerince tamamlanan işlemler burada listelenir.
                    </Text>
                    <TouchableOpacity
                      style={styles.refreshButton}
                      onPress={loadNotifications}
                      activeOpacity={0.7}
                    >
                      <CustomIcon name="refresh" size={16} color={Colors.primary} />
                      <Text style={styles.refreshButtonText}>Yenile</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            }
          />
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  titleWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bellIconContainer: {
    position: 'relative',
  },
  headerBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    backgroundColor: Colors.error,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 5,
    paddingVertical: 1,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  topTitle: {
    ...Typography.titleMedium,
    fontWeight: 'bold',
    color: Colors.onSurface,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markAllButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    backgroundColor: '#E0F2FE',
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
  },
  closeButton: {
    padding: 4,
  },
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: '#F1F5F9',
  },
  tabButtonActive: {
    backgroundColor: Colors.primary,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
  },
  tabTextActive: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  listContent: {
    padding: Spacing.md,
    flexGrow: 1,
  },
  separator: {
    height: 10,
  },
  notifCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 6,
    ...Shadow.card,
  },
  notifCardUnread: {
    borderColor: '#93C5FD',
    backgroundColor: '#F8FAFC',
    borderLeftWidth: 3.5,
    borderLeftColor: Colors.primary,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  rowIconCol: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainTitleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '500',
  },
  supplierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  supplierText: {
    fontSize: 12,
    color: '#334155',
    fontWeight: '500',
    flex: 1,
  },
  docVesselRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 8,
  },
  vesselLeftWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  vesselText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
    flexShrink: 1,
  },
  docNoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  docNoBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#1E293B',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 5,
    marginTop: 2,
    borderTopWidth: 0.5,
    borderTopColor: '#F1F5F9',
  },
  cardFooterType: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#94A3B8',
  },
  actionBtnWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    ...Typography.titleMedium,
    fontWeight: 'bold',
    color: Colors.onSurface,
    marginTop: 14,
    marginBottom: 6,
  },
  emptySub: {
    ...Typography.bodySm,
    color: Colors.outline,
    textAlign: 'center',
    lineHeight: 20,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    marginTop: 18,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  refreshButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primary,
  },
});
