import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { TopAppBar } from '../components/TopAppBar';
import { CustomIcon } from '../components/CustomIcon';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';
import { Config } from '../config';
import { getApi } from '../services/api';

type ConnectionStatus = 'idle' | 'testing' | 'online' | 'offline';

export function HelpScreen() {
  const navigation = useNavigation<any>();
  const [apiUrl, setApiUrl] = useState<string>(Config.DEFAULT_API_BASE_URL);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const testServerConnection = useCallback(async () => {
    setStatus('testing');
    setErrorDetail(null);
    try {
      const currentUrl = await Config.getApiBaseUrl();
      setApiUrl(currentUrl);
      const api = await getApi();
      const start = Date.now();
      try {
        await api.get('/Auth/me', { timeout: 8000 });
      } catch (firstErr: any) {
        if (firstErr?.response?.status === 404) {
          await api.get('/terminal/Inventory/Warehouses', { timeout: 8000 });
        } else {
          throw firstErr;
        }
      }
      const elapsed = Math.max(1, Date.now() - start);
      setLatencyMs(elapsed);
      setStatus('online');
      setLastCheckedAt(new Date().toLocaleTimeString('tr-TR'));
    } catch (err: any) {
      setLatencyMs(null);
      setStatus('offline');
      setLastCheckedAt(new Date().toLocaleTimeString('tr-TR'));
      const httpStatus = err?.response?.status;
      if (httpStatus) {
        setErrorDetail(`Sunucu HTTP ${httpStatus} yanıtı döndürdü.`);
      } else if (err?.code === 'ECONNABORTED' || err?.message?.includes('timeout')) {
        setErrorDetail('Bağlantı zaman aşımına uğradı (8 sn).');
      } else {
        setErrorDetail(err?.message || 'Sunucuya erişilemedi. Ağ bağlantısını ve API adresini kontrol edin.');
      }
    }
  }, []);

  useEffect(() => {
    testServerConnection();
  }, [testServerConnection]);

  const statusMeta = (() => {
    switch (status) {
      case 'testing':
        return {
          label: 'Test Ediliyor...',
          bg: '#EFF6FF',
          border: '#BFDBFE',
          color: '#1D4ED8',
          icon: 'loading' as const,
        };
      case 'online':
        return {
          label: 'Bağlantı Başarılı (Çevrimiçi)',
          bg: '#ECFDF5',
          border: '#A7F3D0',
          color: '#047857',
          icon: 'check-circle' as const,
        };
      case 'offline':
        return {
          label: 'Sunucuya Ulaşılamadı',
          bg: '#FEF2F2',
          border: '#FECACA',
          color: '#B91C1C',
          icon: 'alert-circle' as const,
        };
      default:
        return {
          label: 'Hazır',
          bg: Colors.surfaceContainerLow,
          border: Colors.outlineVariant,
          color: Colors.onSurfaceVariant,
          icon: 'information' as const,
        };
    }
  })();

  return (
    <View style={styles.container}>
      <TopAppBar title="Yardım & Sistem Bilgisi" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Uygulama Sürüm & Derleme Kartı */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroIconBadge}>
              <CustomIcon name="warehouse" size={28} color={Colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.appTitle}>{Config.APP_NAME}</Text>
              <Text style={styles.appSubtitle}>Akıllı El Terminali & Stok Yönetimi</Text>
            </View>
          </View>

          <View style={styles.badgeRow}>
            <View style={styles.versionPill}>
              <CustomIcon name="shield-check" size={14} color={Colors.primary} />
              <Text style={styles.versionPillText}>v{Config.APP_VERSION}</Text>
            </View>
            <View style={styles.buildPill}>
              <Text style={styles.buildPillText}>Build {Config.APP_BUILD_NUMBER}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Sürüm (Version)</Text>
            <Text style={styles.infoValue}>v{Config.APP_VERSION}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Derleme Kodu (Build / VersionCode)</Text>
            <Text style={styles.infoValue}>{Config.APP_BUILD_NUMBER}</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
            <Text style={styles.infoLabel}>Platform</Text>
            <Text style={styles.infoValue}>
              {Platform.OS === 'android' ? 'Android' : Platform.OS} (API {String(Platform.Version)})
            </Text>
          </View>
        </View>

        {/* API Sunucu Bağlantı Testi (Ping) Kartı */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <CustomIcon name="server" size={20} color={Colors.primary} />
            <Text style={styles.sectionTitle}>API Sunucu Bağlantı Testi (Ping)</Text>
          </View>

          <View style={[styles.statusBanner, { backgroundColor: statusMeta.bg, borderColor: statusMeta.border }]}>
            {status === 'testing' ? (
              <ActivityIndicator size="small" color={statusMeta.color} />
            ) : (
              <CustomIcon name={statusMeta.icon} size={20} color={statusMeta.color} />
            )}
            <Text style={[styles.statusBannerText, { color: statusMeta.color }]}>
              {statusMeta.label}
            </Text>
          </View>

          {errorDetail ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorBoxText}>{errorDetail}</Text>
            </View>
          ) : null}

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Kayıtlı API Adresi</Text>
            <Text style={[styles.infoValue, styles.urlText]} numberOfLines={2}>
              {apiUrl}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Yanıt Süresi (Ping)</Text>
            <Text style={[styles.infoValue, latencyMs !== null && { color: '#047857' }]}>
              {latencyMs !== null ? `${latencyMs} ms` : status === 'testing' ? '...' : '-'}
            </Text>
          </View>

          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.infoLabel}>Son Test Saati</Text>
            <Text style={styles.infoValue}>{lastCheckedAt || '-'}</Text>
          </View>

          <TouchableOpacity
            style={[styles.testButton, status === 'testing' && styles.testButtonDisabled]}
            onPress={testServerConnection}
            disabled={status === 'testing'}
            activeOpacity={0.8}
          >
            {status === 'testing' ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <CustomIcon name="refresh" size={18} color="#ffffff" />
            )}
            <Text style={styles.testButtonText}>
              {status === 'testing' ? 'Test Ediliyor...' : 'Bağlantıyı Şimdi Test Et'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl * 2,
    gap: Spacing.md,
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    ...Shadow.card,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  heroIconBadge: {
    width: 52,
    height: 52,
    borderRadius: BorderRadius.md,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  appTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  appSubtitle: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  versionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  versionPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  buildPill: {
    backgroundColor: Colors.secondaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  buildPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.onSecondaryContainer,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.outlineVariant,
    marginVertical: Spacing.md,
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    ...Shadow.card,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  statusBannerText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  errorBoxText: {
    fontSize: 12,
    color: '#B91C1C',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceContainerLow,
    gap: Spacing.md,
  },
  infoLabel: {
    fontSize: 13,
    color: Colors.onSurfaceVariant,
    flexShrink: 0,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onSurface,
    textAlign: 'right',
    flex: 1,
  },
  urlText: {
    fontSize: 12,
    color: Colors.primary,
  },
  testButton: {
    marginTop: Spacing.md,
    height: 46,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  testButtonDisabled: {
    opacity: 0.7,
  },
  testButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
});
