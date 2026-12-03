import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AuthStack } from './AuthStack';
import { InventoryStack } from './InventoryStack';
import { useAuthStore } from '../store/authStore';
import { Colors } from '../theme';
import { useSettingsStore } from '../store/settingsStore';
import { terminalNotificationService } from '../services/terminalNotificationService';
import { getPrinters } from '../services/inventory';

export function AppNavigator() {
  const { isAuthenticated, isLoading, initialize } = useAuthStore();
  const { clearActiveWarehouse, clearActivePrinter } = useSettingsStore();

  useEffect(() => {
    initialize();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      terminalNotificationService.start();
      // Aktif yazıcı IP'sini otomatik doğrula ve hafızada eksikse doldur
      const settings = useSettingsStore.getState();
      if (!settings.activePrinterIp) {
        getPrinters()
          .then((list) => {
            if (list.length > 0) {
              const current = (settings.activePrinterId ? list.find((p) => p.id === settings.activePrinterId) : null) || list[0];
              if (current) {
                settings.setActivePrinter(current.id, current.name, current.ipAddress || '20.34.5.254', current.port || 6101);
              }
            }
          })
          .catch(() => {
            if (!useSettingsStore.getState().activePrinterIp) {
              settings.setActivePrinter(settings.activePrinterId || 2, settings.activePrinterName || 'DEPOSAYIM', '20.34.5.254', 6101);
            }
          });
      }
    } else {
      terminalNotificationService.stop();
    }
    return () => {
      terminalNotificationService.stop();
    };
  }, [isAuthenticated]);

  return (
    <NavigationContainer>
      {isAuthenticated ? <InventoryStack /> : <AuthStack />}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
});
