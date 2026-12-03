import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, StatusBar, TouchableOpacity } from 'react-native';
import { CustomIcon } from '../components/CustomIcon';
import { useNavigation } from '@react-navigation/native';
import { Colors, Typography, Spacing, Shadow, BorderRadius } from '../theme';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { useNotificationStore } from '../store/notificationStore';
import { StartupConfigModal } from '../components/StartupConfigModal';
import { NotificationsModal } from '../components/NotificationsModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Config } from '../config';

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);
  const { activeWarehouseId, activeWarehouseName, activePrinterId, activePrinterName } = useSettingsStore();
  const { unreadCount, loadNotifications } = useNotificationStore();
  const [startupModalVisible, setStartupModalVisible] = useState(false);
  const [notificationsModalVisible, setNotificationsModalVisible] = useState(false);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    // Depo seçilmemişse başlangıç modalını zorunlu olarak aç (yazıcı seçimi isteğe bağlıdır)
    if (!activeWarehouseId) {
      setStartupModalVisible(true);
    }
  }, [activeWarehouseId]);

  const modules = [

    {
      title: 'Manuel Giriş',
      icon: 'plus-circle' as const,
      onPress: () => navigation.navigate('StockIncrease'),
    },
    {
      title: 'Manuel Çıkış',
      icon: 'minus-circle' as const,
      onPress: () => navigation.navigate('StockDecrease'),
    },
    {
      title: 'Mal Kabul',
      icon: 'truck-delivery-outline' as const,
      onPress: () => navigation.navigate('ReceivingStack'),
    },
    {
      title: 'Koli & Palet',
      icon: 'warehouse' as const,
      onPress: () => navigation.navigate('PackingList'),
    },
    {
      title: 'Ürün Kontrol',
      icon: 'magnify' as const,
      onPress: () => navigation.navigate('ProductCheck'),
    },
    {
      title: 'Stok Düzelt',
      icon: 'sliders' as const,
      onPress: () => navigation.navigate('StockAdjust'),
    },
    {
      title: 'Barkod Eşleme',
      icon: 'link-variant' as const,
      onPress: () => navigation.navigate('BarcodeLink'),
    },
    {
      title: 'Barkod Basım',
      icon: 'printer' as const,
      onPress: () => navigation.navigate('LabelPrint'),
    },
    {
      title: 'Sayım',
      icon: 'package-variant-closed' as const,
      onPress: () => navigation.navigate('CycleCount'),
    },
    {
      title: 'Depo Transferi',
      icon: 'swap-horizontal' as const,
      onPress: () => navigation.navigate('StockTransfer'),
    },
    {
      title: 'İrsaliye',
      icon: 'truck-delivery' as const,
      onPress: () => navigation.navigate('ShippingStack'),
    },
    {
      title: 'Hızlı Kurulum',
      icon: 'cog-outline' as const,
      onPress: () => navigation.navigate('QuickSetup'),
    },
    {
      title: 'Raf QR Basım',
      icon: 'qrcode-edit' as const,
      onPress: () => navigation.navigate('BinQrCode'),
    },
    {
      title: 'Raf Sorgulama',
      icon: 'barcode-scan' as const,
      onPress: () => navigation.navigate('BinQuery'),
    },
    {
      title: 'Raf Transferi',
      icon: 'swap-horizontal' as const,
      onPress: () => navigation.navigate('BinTransfer'),
    },
    {
      title: 'Mobil Raflama',
      icon: 'package-variant' as const,
      onPress: () => navigation.navigate('Putaway'),
    },
    {
      title: 'Sipariş Toplama',
      icon: 'package-down' as const,
      onPress: () => navigation.navigate('Picking'),
    }
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top, height: 56 + insets.top }]}>
        {/* Bildirimler Butonu */}
        <TouchableOpacity
          style={styles.notifButton}
          activeOpacity={0.7}
          onPress={() => {
            loadNotifications();
            setNotificationsModalVisible(true);
          }}
        >
          <CustomIcon name="bell-outline" size={24} color="#ffffff" />
          {unreadCount > 0 ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <Text style={styles.headerTitle}>BlueHub Depo</Text>
        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.settingsButton}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Help')}
          >
            <CustomIcon name="help-circle" size={22} color="#ffffff" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.settingsButton}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Settings')}
          >
            <CustomIcon name="cog" size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Aktif Yapılandırma Çubuğu */}
      <TouchableOpacity
        style={styles.warehouseBar}
        onPress={() => setStartupModalVisible(true)}
        activeOpacity={0.8}
      >
        <View style={styles.warehouseBarLeft}>
          <CustomIcon name="cog-outline" size={20} color={Colors.primary} />
          <Text style={styles.warehouseBarText} numberOfLines={1}>
            Depo: <Text style={styles.warehouseBarName}>{activeWarehouseName || 'Seçilmemiş'}</Text>
            {'  |  '}
            Yazıcı: <Text style={styles.warehouseBarName}>{activePrinterName || 'Seçilmemiş'}</Text>
          </Text>
        </View>
        <CustomIcon name="chevron-right" size={20} color={Colors.outline} />
      </TouchableOpacity>

      {/* Dashboard Grid */}
      <ScrollView
        contentContainerStyle={styles.gridContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.grid}>
          {modules.map((module, index) => (
            <TouchableOpacity
              key={index}
              style={styles.card}
              onPress={module.onPress}
              activeOpacity={0.8}
            >
              <CustomIcon name={module.icon} size={36} color="#ffffff" />
              <Text style={styles.cardTitle}>{module.title}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={styles.versionFooter}
          onPress={() => navigation.navigate('Help')}
          activeOpacity={0.7}
        >
          <CustomIcon name="help-circle-outline" size={14} color={Colors.onSurfaceVariant} />
          <Text style={styles.versionFooterText}>
            {Config.APP_NAME} • {Config.APP_VERSION_DISPLAY}  |  Yardım & Bağlantı Testi
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <StartupConfigModal
        visible={startupModalVisible}
        onClose={() => setStartupModalVisible(false)}
      />

      <NotificationsModal
        visible={notificationsModalVisible}
        onClose={() => setNotificationsModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f6fa',
  },
  notifButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#EF4444',
    borderRadius: BorderRadius.full,
    paddingHorizontal: 4,
    paddingVertical: 1,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  notifBadgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: 'bold',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.marginMobile,
    height: 56,
    backgroundColor: Colors.primary,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
    textAlign: 'center',
    flex: 1,
  },
  settingsButton: {
    width: 38,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  versionFooter: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  versionFooterText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
  },
  warehouseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.marginMobile,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.secondaryContainer,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  warehouseBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  warehouseBarText: {
    ...Typography.bodyMd,
    color: Colors.onSecondaryContainer,
  },
  warehouseBarName: {
    fontWeight: 'bold',
    color: Colors.primary,
  },
  gridContainer: {
    padding: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.lg,
  },
  card: {
    width: '47.5%',
    aspectRatio: 1.28,
    backgroundColor: Colors.primary,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderBottomRightRadius: 40,
    borderBottomLeftRadius: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  cardTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: Spacing.md,
    textAlign: 'center',
  },
});
