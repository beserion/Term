import AsyncStorage from '@react-native-async-storage/async-storage';
import appJson from '../../app.json';

const STORAGE_KEYS = {
  AUTH_TOKEN: '@wms_auth_token',
  REFRESH_TOKEN: '@wms_refresh_token',
  USER_DATA: '@wms_user_data',
  API_BASE_URL: '@wms_api_base_url',
} as const;

const APP_VERSION = appJson.expo?.version || '1.3.26';
const APP_BUILD_NUMBER = String((appJson.expo?.android as any)?.versionCode ?? 53);
const APP_VERSION_DISPLAY = `v${APP_VERSION} (Build ${APP_BUILD_NUMBER})`;

const DEFAULT_API_BASE_URL = 'https://geminiapi.bluehub.tr/AppApi/api';

/** API Base URL'i al (Kayıtlı URL yoksa varsayılanı döndürür) */
async function getApiBaseUrl(): Promise<string> {
  try {
    const savedUrl = await AsyncStorage.getItem(STORAGE_KEYS.API_BASE_URL);
    if (savedUrl && savedUrl.trim().length > 0) {
      let url = savedUrl.trim();
      // Eski sunucu adresi kayıtlıysa yeni BlueHub adresine otomatik geçir
      if (url.includes('blackskyqore.com')) {
        await AsyncStorage.setItem(STORAGE_KEYS.API_BASE_URL, DEFAULT_API_BASE_URL);
        return DEFAULT_API_BASE_URL;
      }
      if (url.includes('geminiapi.bluehub.tr/AppApi') && !url.includes('/AppApi/api')) {
        url = url.replace('geminiapi.bluehub.tr/AppApi', 'geminiapi.bluehub.tr/AppApi/api').trim();
        await AsyncStorage.setItem(STORAGE_KEYS.API_BASE_URL, url);
      }
      return url;
    }
  } catch (error) {
    console.error('API Base URL okuma hatası:', error);
  }
  return DEFAULT_API_BASE_URL;
}

/** API Base URL'in cihaz hafızasında kayıtlı olup olmadığını kontrol eder */
async function isApiBaseUrlSet(): Promise<boolean> {
  try {
    const savedUrl = await AsyncStorage.getItem(STORAGE_KEYS.API_BASE_URL);
    return !!(savedUrl && savedUrl.trim().length > 0);
  } catch {
    return false;
  }
}

/** API Base URL'i cihaz hafızasına kaydet */
async function setApiBaseUrl(url: string): Promise<void> {
  let formattedUrl = url.trim().replace(/\/+$/, '');
  // Swagger URL'si girildiyse temizle
  if (formattedUrl.includes('/swagger')) {
    formattedUrl = formattedUrl.split('/swagger')[0];
  }
  // /AppApi ile bitiyorsa /api ekle
  if (formattedUrl.endsWith('/AppApi')) {
    formattedUrl += '/api';
  }
  await AsyncStorage.setItem(STORAGE_KEYS.API_BASE_URL, formattedUrl);
}

export const Config = {
  DEFAULT_API_BASE_URL,
  STORAGE_KEYS,
  getApiBaseUrl,
  isApiBaseUrlSet,
  setApiBaseUrl,
  APP_NAME: 'BlueHub Terminal',
  APP_VERSION,
  APP_BUILD_NUMBER,
  APP_VERSION_DISPLAY,
  /** Arama debounce süresi (ms) */
  SEARCH_DEBOUNCE_MS: 300,
  /** API timeout süresi (ms) */
  API_TIMEOUT_MS: 15000,
} as const;

