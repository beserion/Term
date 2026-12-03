import React, { useState, useEffect, useCallback } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { TopAppBar } from '../components/TopAppBar';
import { SearchBar } from '../components/SearchBar';
import { EmptyState } from '../components/Toast';
import { CustomIcon } from '../components/CustomIcon';
import { Colors, Spacing, Typography, BorderRadius, Shadow } from '../theme';
import { useDebounce } from '../hooks/useDebounce';
import { getOrders, Order } from '../services/orders';
import { useUIStore } from '../store/uiStore';

export function OrdersListScreen({ route }: any) {
  const navigation = useNavigation<any>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [search, setSearch] = useState<string>(route?.params?.search || '');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pending' | 'completed' | 'all'>('pending');
  const debouncedSearch = useDebounce(search);
  const showToast = useUIStore((s) => s.showToast);

  useEffect(() => {
    if (route?.params?.search !== undefined) {
      setSearch(route.params.search || '');
    }
  }, [route?.params?.search]);

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getOrders(debouncedSearch || undefined);
      setOrders(data);
    } catch (error: any) {
      showToast({ message: error?.message || 'Mal kabul siparişleri yüklenemedi', type: 'error' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [debouncedSearch]);

  useFocusEffect(
    useCallback(() => {
      fetchOrders();
    }, [fetchOrders])
  );

  useEffect(() => {
    if (route?.params?.refresh) {
      fetchOrders();
    }
  }, [route?.params?.refresh, fetchOrders]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrders();
  };

  const isOrderCompleted = (order: Order) => {
    if (order.isReceiptCompleted) return true;
    const st = (order.status || '').toLowerCase().trim();
    if (st.includes('kısmi') || st.includes('kısmen')) {
      return false;
    }

    if (
      st.includes('tamamlandı') ||
      st.includes('tamam') ||
      st === 'completed' ||
      st.includes('sevk edildi') ||
      st === 'paketlemeye hazır'
    ) {
      return true;
    }
    if ((order.totalOrderedQty || 0) > 0 && (order.totalReceivedQty || 0) >= (order.totalOrderedQty || 0)) {
      return true;
    }
    return false;
  };

  const pendingOrders = orders.filter((o) => !isOrderCompleted(o));
  const completedOrders = orders.filter((o) => isOrderCompleted(o));
  const displayOrders =
    activeTab === 'pending'
      ? pendingOrders
      : activeTab === 'completed'
      ? completedOrders
      : orders;

  const renderOrderCard = ({ item }: { item: Order }) => {
    const formattedDate = item.orderDate ? new Date(item.orderDate).toLocaleDateString('tr-TR') : null;
    const isCompleted = isOrderCompleted(item);
    const hasPartial = !isCompleted && ((item.totalReceivedQty || 0) > 0 || (item.status || '').toLowerCase().includes('kısmi') || (item.status || '').toLowerCase().includes('kısmen'));
    const headerTitle = item.documentNo || item.rfqNo || `Sipariş #${item.id}`;

    return (
      <TouchableOpacity
        style={[
          styles.card,
          isCompleted && { borderColor: '#A7F3D0', backgroundColor: '#F0FDF4' },
          hasPartial && { borderColor: '#FDE68A', backgroundColor: '#FFFBEB' },
        ]}
        activeOpacity={0.7}
        onPress={() => {
          navigation.navigate('OrderSuppliers', {
            orderId: item.id,
            documentNo: item.documentNo,
            partnerId: item.partnerId,
            partnerName: item.partnerName,
            rfqNo: item.rfqNo,
            vesselName: item.vesselName,
            poNumbers: item.poNumbers,
          });
        }}
      >
        {/* 1. Satır: Başlık (ORD / RFQ No) | Durum Rozeti */}
        <View style={styles.cardHeader}>
          <View style={styles.docInfo}>
            <CustomIcon
              name={isCompleted ? 'check-circle' : 'package-variant-closed'}
              size={18}
              color={isCompleted ? '#059669' : Colors.primary}
            />
            <Text style={styles.docNo}>{headerTitle}</Text>
          </View>
          <View
            style={[
              styles.badgeContainer,
              isCompleted
                ? { backgroundColor: '#ECFDF5' }
                : hasPartial
                ? { backgroundColor: '#FFFBEB' }
                : { backgroundColor: '#EFF6FF' },
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                isCompleted
                  ? { color: '#047857' }
                  : hasPartial
                  ? { color: '#D97706' }
                  : { color: '#1D4ED8' },
              ]}
            >
              {isCompleted
                ? 'Mal Kabul Tamam'
                : hasPartial
                ? 'Kısmen Kabul'
                : 'Mal Kabul Bekliyor'}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          {/* 2. Satır: Müşteri / Cari Bilgisi */}
          <View style={styles.detailRow}>
            <View style={styles.rowIconCol}>
              <CustomIcon name="account" size={14} color={Colors.outline} />
            </View>
            <Text style={styles.partnerName} numberOfLines={1}>
              {item.partnerName || 'Cari Belirtilmemiş'}
            </Text>
          </View>

          {/* 3. Satır: Sola Gemi Adı, Sağa Talep/RFQ No */}
          <View style={styles.vesselOrdRow}>
            <View style={styles.vesselLeftWrapper}>
              <View style={styles.rowIconCol}>
                <CustomIcon name="ship" size={14} color={item.vesselName ? '#0D9488' : Colors.outline} />
              </View>
              <Text style={item.vesselName ? styles.vesselText : styles.dimText} numberOfLines={1}>
                {item.vesselName || 'Gemi Belirtilmemiş'}
              </Text>
            </View>

            {item.rfqNo && item.documentNo !== item.rfqNo ? (
              <View style={styles.ordRightBadge}>
                <CustomIcon name="clipboard-text-outline" size={12} color="#64748B" />
                <Text style={styles.ordRightText} numberOfLines={1}>
                  {item.rfqNo}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Alt Tedarikçi Firmalar (Varsa) */}
          {item.supplierNames && item.supplierNames.length > 0 ? (
            <View style={styles.detailRow}>
              <View style={styles.rowIconCol}>
                <CustomIcon name="storefront-outline" size={14} color="#7C3AED" />
              </View>
              <Text style={[styles.supplierText, { color: '#6D28D9', fontWeight: '500' }]} numberOfLines={1}>
                {item.supplierNames.length} Tedarikçi: {item.supplierNames.join(', ')}
              </Text>
            </View>
          ) : null}

          {/* 5. Satır: Kalem ve adet bilgisi SOLDA, Tarih ve Yönlendirme SAĞDA */}
          <View style={styles.statsAndDateRow}>
            <View style={styles.statItem}>
              <View style={styles.rowIconCol}>
                <CustomIcon
                  name={isCompleted ? 'check-circle' : 'clipboard-check-outline'}
                  size={14}
                  color={isCompleted ? '#047857' : Colors.secondary}
                />
              </View>
              <Text style={[styles.statText, isCompleted && { color: '#047857' }]}>
                {item.productCount || 0} Kalem
                {item.totalOrderedQty ? ` (${item.totalReceivedQty || 0}/${item.totalOrderedQty} adet)` : ''}
              </Text>
            </View>

            <View style={styles.rightInfo}>
              {formattedDate ? (
                <View style={styles.dateRight}>
                  <CustomIcon name="calendar-month" size={13} color={Colors.outline} />
                  <Text style={styles.dateText}>{formattedDate}</Text>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.primary }}>
                  Tedarikçileri Seç
                </Text>
                <CustomIcon name="chevron-right" size={13} color={Colors.primary} />
              </View>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <TopAppBar
        title="Mal Kabul - Siparişler"
        showBack={true}
        onBack={() => navigation.goBack()}
      />

      {/* Arama */}
      <View style={styles.searchContainer}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Sipariş No, Gemi, Tedarikçi veya RFQ Ara..."
        />
      </View>

      {/* Sekmeler (Tabs): Bekleyenler | Tamamlananlar | Tümü */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'pending' && styles.tabButtonActive]}
          onPress={() => setActiveTab('pending')}
          activeOpacity={0.7}
        >
          <CustomIcon
            name="clock-outline"
            size={14}
            color={activeTab === 'pending' ? Colors.primary : Colors.outline}
          />
          <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>
            Bekleyen ({pendingOrders.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'completed' && styles.tabButtonActiveCompleted]}
          onPress={() => setActiveTab('completed')}
          activeOpacity={0.7}
        >
          <CustomIcon
            name="check-circle-outline"
            size={14}
            color={activeTab === 'completed' ? '#047857' : Colors.outline}
          />
          <Text style={[styles.tabText, activeTab === 'completed' && styles.tabTextActiveCompleted]}>
            Tamamlanan ({completedOrders.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'all' && styles.tabButtonActive]}
          onPress={() => setActiveTab('all')}
          activeOpacity={0.7}
        >
          <CustomIcon
            name="view-list-outline"
            size={14}
            color={activeTab === 'all' ? Colors.primary : Colors.outline}
          />
          <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>
            Tümü ({orders.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Yükleniyor Göstergesi */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Mal kabul siparişleri yükleniyor...</Text>
        </View>
      ) : (
        <FlatList
          data={displayOrders}
          renderItem={renderOrderCard}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[Colors.primary]}
              tintColor={Colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={activeTab === 'completed' ? 'check-all' : 'package-variant-closed'}
              title={
                activeTab === 'pending'
                  ? search
                    ? 'Aramaya Uygun Bekleyen Sipariş Yok'
                    : 'Tüm Siparişlerin Mal Kabulü Tamamlandı 🎉'
                  : activeTab === 'completed'
                  ? search
                    ? 'Aramaya Uygun Tamamlanan Sipariş Yok'
                    : 'Henüz Tamamlanan Mal Kabul Siparişi Yok'
                  : 'Sipariş Bulunamadı'
              }
              subtitle={
                activeTab === 'pending'
                  ? search
                    ? 'Farklı bir arama yapabilir veya tamamlananları inceleyebilirsiniz.'
                    : 'Depoya bekleyen aktif bir mal kabul siparişi bulunmuyor.'
                  : activeTab === 'completed'
                  ? 'Kabul edilen siparişler bu listede arşiv olarak gösterilir.'
                  : 'Sistemde kayıtlı sipariş bulunmuyor.'
              }
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  searchContainer: {
    paddingHorizontal: Spacing.marginMobile,
    paddingVertical: Spacing.stackGap,
    backgroundColor: Colors.background,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: Spacing.marginMobile,
    marginBottom: Spacing.xs,
    padding: 3,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 2,
    borderRadius: BorderRadius.sm,
    gap: 4,
  },
  tabButtonActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
  },
  tabButtonActiveCompleted: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.outline,
  },
  tabTextActive: {
    color: Colors.primary,
    fontWeight: '700',
  },
  tabTextActiveCompleted: {
    color: '#047857',
    fontWeight: '700',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  loadingText: {
    ...Typography.bodyMd,
    color: Colors.outline,
    marginTop: Spacing.md,
  },
  listContent: {
    paddingHorizontal: Spacing.marginMobile,
    paddingBottom: 100,
    paddingTop: Spacing.xs,
  },
  separator: {
    height: 8,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 9,
    ...Shadow.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
    marginBottom: 4,
  },
  docInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    marginRight: 6,
  },
  docNo: {
    fontSize: 12.5,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  badgeContainer: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#EFF6FF',
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  cardBody: {
    gap: 3,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowIconCol: {
    width: 16,
    alignItems: 'center',
    marginRight: 5,
  },
  partnerName: {
    fontSize: 11.5,
    color: Colors.onSurface,
    fontWeight: '600',
    flex: 1,
  },
  vesselOrdRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  vesselLeftWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 6,
  },
  vesselText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0D9488',
    flexShrink: 1,
  },
  dimText: {
    fontSize: 11,
    color: Colors.outline,
    fontStyle: 'italic',
    flexShrink: 1,
  },
  ordRightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
  },
  ordRightText: {
    fontSize: 10,
    color: '#475569',
    fontWeight: '600',
  },
  supplierText: {
    fontSize: 10.5,
    color: Colors.onSurfaceVariant,
    flex: 1,
  },
  statsAndDateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    paddingTop: 3,
    borderTopWidth: 0.5,
    borderTopColor: '#F1F5F9',
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statText: {
    fontSize: 10.5,
    color: Colors.secondary,
    fontWeight: '600',
  },
  rightInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dateRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dateText: {
    fontSize: 10.5,
    color: Colors.outline,
  },
});
