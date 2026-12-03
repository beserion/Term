import { getApi } from './api';
import { Platform } from 'react-native';
import {
  cleanScanInput,
  findStockByScanPriority,
  getStockMatchPriorityScore,
} from '../utils/searchHelper';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';

export interface Warehouse {
  id: number;
  warehouseCode?: string;
  warehouseName?: string;
}

export interface Stock {
  id: number;
  stockCode?: string;
  stockName?: string;
  stockNameTr?: string;
  barCode?: string;
  qrCode?: string;
  description?: string;
  remarks?: string;
  companyId?: number;
  warehouseId?: number | null;
  shelfAddress?: string;
  unit?: string;
  qty?: number;
  photo?: string;
  imageUrl?: string;
  photoUrl?: string;
  brand?: string;
  model?: string;
  impaCode?: string;
  partNo?: string;
  purchasePrice?: number;
  salePrice?: number;
  currency?: string;
}

export interface GoodsReceiptLine {
  stockId: number;
  qty: number;
}

export interface GoodsReceiptDto {
  documentDate: string;
  documentNo: string;
  warehouseId: number;
  lines: Array<{
    stockId: number;
    receivedQty: number;
    qty?: number;
    orderedQty?: number;
  }>;
}

export interface GoodsIssueLine {
  stockId: number;
  qty: number;
}

export interface GoodsIssueDto {
  documentDate: string;
  documentNo: string;
  warehouseId: number;
  lines: Array<{
    stockId: number;
    issuedQty: number;
    qty?: number;
    requestedQty?: number;
  }>;
}

export interface StockTransferDto {
  documentDate: string;
  documentNo: string;
  fromWarehouseId: number;
  toWarehouseId: number;
  lines: Array<{
    stockId: number;
    transferQty: number;
    qty?: number;
    receivedQty?: number;
  }>;
}

export interface CycleCountListItemDto {
  id: number;
  documentNo?: string;
  countDate?: string;
  warehouseId?: number;
  warehouseName?: string;
  status?: string;
  remarks?: string;
}

export interface CycleCountDto {
  cycleCountId?: number;
  documentNo: string;
  countDate: string;
  warehouseId: number;
  lines: Array<{
    stockId: number;
    countedQty: number;
    shelfAddress?: string;
    photo?: string;
  }>;
}

let cachedCompanyWarehouses: Warehouse[] = [];
let lastWarehousesFetchTime = 0;
let cachedIdentityCompanyId: number | null = null;
let cachedSelfPartnerIds = new Set<number>();
let cachedSelfPartnerNames: string[] = [];
let lastIdentityFetchTime = 0;
const WAREHOUSES_CACHE_TTL = 5 * 60 * 1000;

const CORPORATE_IDENTITY_STOP_WORDS = new Set([
  'ltd', 'şti', 'sti', 'san', 'tic', 'sanayi', 'ticaret', 'anonim', 'şirketi', 'sirketi',
  'a.ş', 'a.ş.', 'as', 've', 'hiz', 'hizmetleri', 'hizm', 'dis', 'dış', 'ic', 'iç',
  'ithalat', 'ihracat', 'pazarlama', 'danismanlik', 'danışmanlık', 'elektrik',
  'hırdavat', 'hirdavat', 'teknik', 'güvenliği', 'guvenligi', 'iş', 'is',
  'denizcilik', 'tedarik', 'malz', 'malzemeleri', 'tic.ltd.şti', 'ltd.şti',
]);

function normalizeWarehouseText(str: string): string {
  return str
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .replace(/Ş/g, 'ş')
    .replace(/Ğ/g, 'ğ')
    .replace(/Ü/g, 'ü')
    .replace(/Ö/g, 'ö')
    .replace(/Ç/g, 'ç')
    .toLowerCase()
    .trim();
}

function normalizeCorporateName(str: string): string {
  return normalizeWarehouseText(str)
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDistinctiveCompanyTokens(str: string): string[] {
  const norm = normalizeCorporateName(str);
  if (!norm) return [];
  return norm
    .split(' ')
    .filter((t) => t.length >= 3 && !CORPORATE_IDENTITY_STOP_WORDS.has(t));
}

function normalizeWarehouseItem(item: any): Warehouse | null {
  if (!item || typeof item !== 'object') return null;
  const id = Number(item.id ?? item.Id ?? item.warehouseId ?? item.WarehouseId ?? 0);
  if (!id || id <= 0) return null;
  const warehouseCode = String(item.warehouseCode ?? item.WarehouseCode ?? '').trim() || undefined;
  const warehouseName = String(item.warehouseName ?? item.WarehouseName ?? item.name ?? item.Name ?? '').trim() || undefined;
  return { id, warehouseCode, warehouseName };
}

function addSelfIdentityName(list: string[], val?: string | null): void {
  if (!val) return;
  const clean = String(val).trim();
  if (clean.length < 3) return;
  if (!list.some((existing) => normalizeCorporateName(existing) === normalizeCorporateName(clean))) {
    list.push(clean);
  }
}

/** Oturum açan firmanın depo ve iç stok kimliği önbelleğini sıfırlar */
export function clearTenantWarehouseIdentityCache(): void {
  cachedCompanyWarehouses = [];
  lastWarehousesFetchTime = 0;
  cachedIdentityCompanyId = null;
  cachedSelfPartnerIds = new Set<number>();
  cachedSelfPartnerNames = [];
  lastIdentityFetchTime = 0;
}

/** Tüm depoları getirir */
export async function getWarehouses(): Promise<Warehouse[]> {
  const api = await getApi();
  let response;
  try {
    response = await api.get('/terminal/Inventory/Warehouses');
  } catch {
    try {
      response = await api.get('Inventory/warehouses');
    } catch {
      response = await api.get('/api/Inventory/warehouses');
    }
  }
  const data = response.data;
  let rawList: any[] = [];
  if (Array.isArray(data)) {
    rawList = data;
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.data)) rawList = data.data;
    else if (Array.isArray(data.items)) rawList = data.items;
  }
  const result = rawList
    .map(normalizeWarehouseItem)
    .filter((w): w is Warehouse => w !== null);
  if (result.length > 0) {
    cachedCompanyWarehouses = result;
    lastWarehousesFetchTime = Date.now();
  }
  return result;
}

/** Şirketin aktif depolarının ve iç stok (IsSelf / şirket) kimliğinin önbelleğe yüklenmesini sağlar */
export async function ensureCompanyWarehousesLoaded(): Promise<Warehouse[]> {
  const activeCompanyId = useAuthStore.getState().user?.companyId ?? null;
  const now = Date.now();

  if (activeCompanyId !== cachedIdentityCompanyId) {
    cachedCompanyWarehouses = [];
    lastWarehousesFetchTime = 0;
    cachedSelfPartnerIds = new Set<number>();
    cachedSelfPartnerNames = [];
    lastIdentityFetchTime = 0;
  }

  const whValid =
    cachedCompanyWarehouses.length > 0 &&
    now - lastWarehousesFetchTime < WAREHOUSES_CACHE_TTL;
  const idValid =
    cachedIdentityCompanyId === activeCompanyId &&
    lastIdentityFetchTime > 0 &&
    now - lastIdentityFetchTime < WAREHOUSES_CACHE_TTL;

  if (whValid && idValid) {
    return cachedCompanyWarehouses;
  }

  const api = await getApi();

  // 1. Öncelik: Yeni backend /terminal/Inventory/WarehouseIdentity uç noktasını dene
  let identityLoadedFromNewEndpoint = false;
  try {
    const idRes = await api.get('/terminal/Inventory/WarehouseIdentity');
    const payload = idRes.data?.data ?? idRes.data;
    if (payload && typeof payload === 'object' && (Array.isArray(payload.warehouses) || Array.isArray(payload.Warehouses) || Array.isArray(payload.selfPartnerIds) || Array.isArray(payload.SelfPartnerIds))) {
      const rawWhs: any[] = payload.warehouses ?? payload.Warehouses ?? [];
      const normWhs = rawWhs.map(normalizeWarehouseItem).filter((w): w is Warehouse => w !== null);
      if (normWhs.length > 0) {
        cachedCompanyWarehouses = normWhs;
        lastWarehousesFetchTime = now;
      }

      const nextIds = new Set<number>();
      const rawSelfIds: any[] = payload.selfPartnerIds ?? payload.SelfPartnerIds ?? [];
      rawSelfIds.forEach((idVal) => {
        const num = Number(idVal);
        if (num > 0) nextIds.add(num);
      });
      cachedSelfPartnerIds = nextIds;

      const nextNames: string[] = [];
      addSelfIdentityName(nextNames, payload.companyName ?? payload.CompanyName);
      addSelfIdentityName(nextNames, payload.shortName ?? payload.ShortName);
      const rawSelfNames: any[] = payload.selfPartnerNames ?? payload.SelfPartnerNames ?? [];
      rawSelfNames.forEach((n) => addSelfIdentityName(nextNames, n));
      cachedSelfPartnerNames = nextNames;

      cachedIdentityCompanyId = activeCompanyId;
      lastIdentityFetchTime = now;
      identityLoadedFromNewEndpoint = true;
    }
  } catch {
    // Canlı API'de bu uç nokta henüz yoksa mevcut uç noktalardan çözümle
  }

  if (!identityLoadedFromNewEndpoint) {
    if (!whValid) {
      try {
        await getWarehouses();
      } catch {
        // Depo listesi alınamazsa mevcut önbellekle devam et
      }
    }

    try {
      const [partnersSettled, orderlistSettled] = await Promise.allSettled([
        api.get('Partner/partners?take=500').catch(() => api.get('/api/Partner/partners?take=500')),
        api.get('/terminal/Orderlist?startRow=0&endRow=1'),
      ]);

      const nextIds = new Set<number>(cachedSelfPartnerIds);
      const nextNames: string[] = [...cachedSelfPartnerNames];
      const matchedCompanyTexts: string[] = [];

      if (orderlistSettled.status === 'fulfilled') {
        const oData = orderlistSettled.value?.data;
        const companies: any[] = oData?.companies ?? oData?.Companies ?? [];
        if (Array.isArray(companies)) {
          for (const c of companies) {
            const cVal = Number(c.value ?? c.Value ?? 0);
            const cText = String(c.text ?? c.Text ?? '').trim();
            if (cText && activeCompanyId && cVal === Number(activeCompanyId)) {
              addSelfIdentityName(nextNames, cText);
              matchedCompanyTexts.push(cText);
            }
          }
        }
      }

      if (partnersSettled.status === 'fulfilled') {
        const pData = partnersSettled.value?.data;
        const rawPartners: any[] = Array.isArray(pData)
          ? pData
          : (Array.isArray(pData?.data) ? pData.data : (Array.isArray(pData?.items) ? pData.items : []));
        for (const p of rawPartners) {
          const pId = Number(p.id ?? p.Id ?? 0);
          const pCompanyId = Number(p.companyId ?? p.CompanyId ?? 0);
          const isSelf = Boolean(p.isSelf ?? p.IsSelf);
          const pName = String(p.partnerName ?? p.PartnerName ?? '').trim();
          const pShort = String(p.shortName ?? p.ShortName ?? '').trim();

          const belongsToCompany = !activeCompanyId || !pCompanyId || pCompanyId === Number(activeCompanyId);
          if (isSelf && belongsToCompany) {
            if (pId > 0) nextIds.add(pId);
            addSelfIdentityName(nextNames, pName);
            if (pShort.length >= 3) addSelfIdentityName(nextNames, pShort);
          } else if (belongsToCompany && matchedCompanyTexts.length > 0 && pName) {
            const normP = normalizeCorporateName(pName);
            const normShort = pShort ? normalizeCorporateName(pShort) : '';
            const matchesCompanyTitle = matchedCompanyTexts.some((ct) => {
              const normCt = normalizeCorporateName(ct);
              return normCt.length >= 4 && (normP === normCt || (normShort.length >= 4 && normShort === normCt));
            });
            if (matchesCompanyTitle) {
              if (pId > 0) nextIds.add(pId);
              addSelfIdentityName(nextNames, pName);
              if (pShort.length >= 3) addSelfIdentityName(nextNames, pShort);
            }
          }
        }
      }

      cachedSelfPartnerIds = nextIds;
      cachedSelfPartnerNames = nextNames;
      cachedIdentityCompanyId = activeCompanyId;
      lastIdentityFetchTime = now;
    } catch {
      // Hata olsa bile önbellek çökmesin
    }
  } else if (cachedCompanyWarehouses.length === 0) {
    try {
      await getWarehouses();
    } catch {}
  }

  return cachedCompanyWarehouses;
}

/** Cari ID veya ünvanın giriş yapan firmanın kendi iç carisi / şirket kimliği olup olmadığını döner */
export function isSelfCompanyPartner(partnerId?: number | null, partnerName?: string | null): boolean {
  if (partnerId && Number(partnerId) > 0 && cachedSelfPartnerIds.has(Number(partnerId))) {
    return true;
  }
  if (!partnerName || cachedSelfPartnerNames.length === 0) {
    return false;
  }

  const normInput = normalizeCorporateName(partnerName);
  if (!normInput) return false;
  const inputTokens = getDistinctiveCompanyTokens(partnerName);

  for (const selfName of cachedSelfPartnerNames) {
    const normSelf = normalizeCorporateName(selfName);
    if (!normSelf) continue;
    if (normInput === normSelf) {
      return true;
    }
    if (normSelf.length >= 6 && (normInput.includes(normSelf) || (normInput.length >= 6 && normSelf.includes(normInput)))) {
      return true;
    }
    const selfTokens = getDistinctiveCompanyTokens(selfName);
    if (inputTokens.length > 0 && selfTokens.length > 0 && inputTokens[0].length >= 4 && inputTokens[0] === selfTokens[0]) {
      if (selfTokens.length === 1 || inputTokens.some((t, idx) => idx > 0 && selfTokens.includes(t)) || inputTokens.length === 1) {
        return true;
      }
    }
  }
  return false;
}

/** Önbellekteki şirket depolarını döner */
export function getCachedCompanyWarehouses(): Warehouse[] {
  return cachedCompanyWarehouses;
}

/** Verilen isim, not veya warehouseId bilgisini firmanın aktif depolarıyla eşleştirir */
export function matchCompanyWarehouse(
  nameOrNote?: string | null,
  warehouseId?: number | null
): Warehouse | null {
  if (warehouseId && warehouseId > 0) {
    const byId = cachedCompanyWarehouses.find((w) => w.id === warehouseId);
    if (byId) return byId;
  }
  if (!nameOrNote) return null;
  const normInput = normalizeWarehouseText(nameOrNote);
  if (!normInput) return null;

  const stopWords = ['depo', 'deposu', 'warehouse', 'store', 'ana', 'merkez', 'sube', 'şube'];
  for (const w of cachedCompanyWarehouses) {
    const wName = w.warehouseName ? normalizeWarehouseText(w.warehouseName) : '';
    const wCode = w.warehouseCode ? normalizeWarehouseText(w.warehouseCode) : '';
    if (wName && wName.length >= 2 && (normInput.includes(wName) || wName.includes(normInput))) {
      return w;
    }
    if (wCode && wCode.length >= 2 && normInput.includes(wCode)) {
      return w;
    }
    if (wName) {
      const tokens = wName
        .split(/[\s\-_/]+/)
        .filter((t) => t.length >= 3 && !stopWords.includes(t));
      if (tokens.some((tok) => normInput.includes(tok))) {
        return w;
      }
    }
  }
  return null;
}

let cachedStocks: Stock[] | null = null;
let lastStocksFetchTime = 0;
const STOCKS_CACHE_TTL = 5 * 60 * 1000; // 5 dakika önbellek

/** Stok önbelleğini anında sıfırlar */
export function clearStocksCache(): void {
  cachedStocks = null;
  lastStocksFetchTime = 0;
}

/** Tüm stokları getirir (Terminal için tüm envanter - 5 dk önbellekli) */
export async function getStocks(forceRefresh: boolean = false): Promise<Stock[]> {

  const now = Date.now();
  if (!forceRefresh && cachedStocks && (now - lastStocksFetchTime < STOCKS_CACHE_TTL)) {
    return cachedStocks;
  }

  const api = await getApi();
  let response;
  try {
    response = await api.get('/terminal/Inventory/Stocks');
  } catch {
    try {
      response = await api.get('Inventory/stocks');
    } catch {
      response = await api.get('/api/Inventory/stocks');
    }
  }
  const data = response.data;
  let rawList: any[] = [];
  if (Array.isArray(data)) {
    rawList = data;
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.data)) rawList = data.data;
    else if (Array.isArray(data.items)) rawList = data.items;
  }
  const result = rawList.map((item) => {
    const idVal = item.id || item.stockId;
    const rawWhId = item.warehouseId ?? item.WarehouseId;
    const photoVal = item.photo || item.imageUrl || item.image || item.photoUrl || item.picture || item.filePath || item.fileName || item.pictureUrl || item.imagePath;
    const shelfVal = item.shelfAddress || item.ShelfAddress || item.rafAdresi || item.RafAdresi || item.raf || item.Raf || item.locationCode || item.LocationCode || item.location || item.Location || item.shelf || item.Shelf || item.rack || item.Rack || item.bin || item.Bin;
    return {
      ...item,
      id: idVal,
      warehouseId: rawWhId ? Number(rawWhId) : undefined,
      stockCode: cleanScanInput(item.stockCode || item.StockCode),
      stockName: item.stockName || item.StockName || '',
      stockNameTr: item.stockNameTr || item.StockNameTr || '',
      barCode: cleanScanInput(item.barCode || item.BarCode || item.barcode || item.Barcode),
      qrCode: cleanScanInput(item.qrCode || item.QrCode || item.qrcode || item.Qrcode),
      brand: item.brand || item.Brand || '',
      model: item.model || item.Model || '',
      description: item.description || item.Description || item.remarks || item.Remarks || '',
      impaCode: cleanScanInput(item.impaCode || item.IMPACode || item.ImpaCode),
      photo: photoVal,
      imageUrl: photoVal,
      shelfAddress: shelfVal ? String(shelfVal).trim() : undefined,
    };
  });
  cachedStocks = result;
  return result;
}

const shelfCodeCache = new Map<string, string>();

/**
 * Stok kodu ile hızlı raf adresi sorgular (/terminal/Inventory/Stocks?search=...)
 * Ağır tüm stok listesi indirmesi yapmadan doğrudan doğru rafı getirir (Örn: C-6-2).
 */
export async function getShelfAddressForCode(stockCode: string): Promise<string> {
  const cleanCode = (stockCode || '').trim();
  if (!cleanCode) return 'Tanımsız';
  const lower = cleanCode.toLowerCase();
  const strippedLower = lower.replace(/^stk-?/, '');
  
  if (shelfCodeCache.has(lower)) {
    return shelfCodeCache.get(lower)!;
  }
  try {
    const api = await getApi();
    const res = await api.get(`/terminal/Inventory/Stocks?search=${encodeURIComponent(cleanCode)}`);
    const items = Array.isArray(res.data) ? res.data : (res.data?.data || []);
    
    // 1. Önce hem kodu uyan hem de raf adresi dolu olanı seç
    let match = items.find((x: any) => {
      const sCode = (x.stockCode || '').trim().toLowerCase();
      const codeMatches = sCode === lower || sCode.replace(/^stk-?/, '') === strippedLower;
      const hasShelf = x.shelfAddress && String(x.shelfAddress).trim().length > 0;
      return codeMatches && hasShelf;
    });

    // 2. Bulunamazsa doğrudan kod eşleşmesi
    if (!match) {
      match = items.find((x: any) => {
        const sCode = (x.stockCode || '').trim().toLowerCase();
        return sCode === lower || sCode.replace(/^stk-?/, '') === strippedLower;
      });
    }

    const rawShelf = match?.shelfAddress || match?.ShelfAddress || match?.locationCode || match?.shelf;
    const shelf = (rawShelf && String(rawShelf).trim()) ? String(rawShelf).trim() : 'Tanımsız';
    
    if (shelf !== 'Tanımsız') {
      shelfCodeCache.set(lower, shelf);
      if (strippedLower !== lower) shelfCodeCache.set(strippedLower, shelf);
    }
    return shelf;
  } catch {
    return 'Tanımsız';
  }
}

export interface StockExtendedInfo {
  stockId?: number;
  shelfAddress: string;
  stockNameTr?: string;
  brand?: string;
  model?: string;
  barcode?: string;
}

const stockExtendedCache = new Map<string, StockExtendedInfo>();

/** Sayfalanmış ve optimize stok arama */
export async function searchStocksPaged(search: string, page: number = 1, pageSize: number = 30): Promise<Stock[]> {
  const api = await getApi();
  const response = await api.get(`/terminal/Inventory/Stocks/Search?search=${encodeURIComponent(search)}&page=${page}&pageSize=${pageSize}`);
  const data = response.data;
  const rawList: any[] = Array.isArray(data) ? data : (data?.data || []);
  return rawList.map((item) => {
    const rawWhId = item.warehouseId ?? item.WarehouseId;
    return {
      id: item.id || item.stockId,
      warehouseId: rawWhId ? Number(rawWhId) : undefined,
      stockCode: item.stockCode || item.StockCode,
      impaCode: item.impaCode || item.IMPACode,
      stockName: item.stockName || item.StockName,
      stockNameTr: item.stockNameTr || item.StockNameTr,
      brand: item.brand || item.Brand,
      model: item.model || item.Model,
      shelfAddress: item.shelfAddress ? String(item.shelfAddress).trim() : undefined,
      barCode: item.barCode || item.BarCode || item.barcode,
      qrCode: item.qrCode || item.QrCode || item.qrcode,
      description: item.description || item.Description || item.remarks || item.Remarks,
      unit: item.unit || item.Unit,
      qty: item.qty ?? item.Qty ?? 0,
      photo: item.photo || item.Photo,
      imageUrl: item.photo || item.Photo,
    };
  });
}

/** Barkod veya stok kodu ile tekil hızlı stok kartı sorgulama (ByCode) */
export async function getStockByCode(stockCode: string): Promise<Stock | null> {
  const cleanCode = cleanScanInput(stockCode);
  if (!cleanCode) return null;
  const api = await getApi();
  try {
    const response = await api.get(`/terminal/Inventory/Stocks/ByCode/${encodeURIComponent(cleanCode)}`);
    const item = response.data?.data || response.data;
    if (item && (item.id || item.stockCode)) {
      const rawWhId = item.warehouseId ?? item.WarehouseId;
      return {
        id: item.id || item.stockId,
        warehouseId: rawWhId ? Number(rawWhId) : undefined,
        stockCode: item.stockCode || item.StockCode,
        impaCode: item.impaCode || item.IMPACode,
        stockName: item.stockName || item.StockName,
        stockNameTr: item.stockNameTr || item.StockNameTr,
        brand: item.brand || item.Brand,
        model: item.model || item.Model,
        shelfAddress: item.shelfAddress ? String(item.shelfAddress).trim() : undefined,
        barCode: item.barCode || item.BarCode || item.barcode,
        qrCode: item.qrCode || item.QrCode || item.qrcode,
        description: item.description || item.Description || item.remarks || item.Remarks,
        unit: item.unit || item.Unit,
        qty: item.qty ?? item.Qty ?? 0,
        photo: item.photo || item.Photo,
        imageUrl: item.photo || item.Photo,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Stok kodu ile raf adresi, Türkçe ürün adı, marka ve model bilgilerini getirir.
 */
export async function getStockDetailsForCode(stockCode: string): Promise<StockExtendedInfo> {
  const cleanCode = cleanScanInput(stockCode);
  if (!cleanCode) return { shelfAddress: 'Tanımsız' };
  const lower = cleanCode.toLowerCase();
  const strippedLower = lower.replace(/^stk-?/, '');

  if (stockExtendedCache.has(lower)) {
    return stockExtendedCache.get(lower)!;
  }

  try {
    // 1. Doğrudan ByCode endpoint'i ile O(1) hızlı arama
    const stock = await getStockByCode(cleanCode);
    if (stock) {
      const shelf = (stock.shelfAddress && String(stock.shelfAddress).trim().length > 0) ? String(stock.shelfAddress).trim() : 'Tanımsız';
      const bCode = (stock as any).barcode || stock.barCode || stock.qrCode || undefined;
      const result: StockExtendedInfo = {
        stockId: stock.id,
        shelfAddress: shelf,
        stockNameTr: stock.stockNameTr,
        brand: stock.brand,
        model: stock.model,
        barcode: bCode && String(bCode).trim() ? String(bCode).trim() : undefined,
      };
      stockExtendedCache.set(lower, result);
      if (strippedLower !== lower) stockExtendedCache.set(strippedLower, result);
      shelfCodeCache.set(lower, shelf);
      return result;
    }
  } catch {
    // fallback
  }

  try {
    const api = await getApi();
    const res = await api.get(`/terminal/Inventory/Stocks?search=${encodeURIComponent(cleanCode)}`);
    const items = Array.isArray(res.data) ? res.data : (res.data?.data || []);

    let match = items.find((x: any) => {
      const sCode = (x.stockCode || '').trim().toLowerCase();
      const codeMatches = sCode === lower || sCode.replace(/^stk-?/, '') === strippedLower;
      const hasShelf = x.shelfAddress && String(x.shelfAddress).trim().length > 0;
      return codeMatches && hasShelf;
    });

    if (!match) {
      match = items.find((x: any) => {
        const sCode = (x.stockCode || '').trim().toLowerCase();
        return sCode === lower || sCode.replace(/^stk-?/, '') === strippedLower;
      });
    }

    const rawShelf = match?.shelfAddress || match?.ShelfAddress || match?.locationCode || match?.shelf;
    const shelf = (rawShelf && String(rawShelf).trim()) ? String(rawShelf).trim() : 'Tanımsız';
    const stockNameTr = match?.stockNameTr || match?.StockNameTr || undefined;
    const brand = match?.brand || match?.Brand || undefined;
    const model = match?.model || match?.Model || undefined;
    const rawBCode = match?.barcode || match?.barCode || match?.qrCode || match?.BarCode || match?.QrCode;

    const result: StockExtendedInfo = {
      stockId: match?.id ? Number(match.id) : undefined,
      shelfAddress: shelf,
      stockNameTr: stockNameTr && String(stockNameTr).trim() ? String(stockNameTr).trim() : undefined,
      brand: brand && String(brand).trim() ? String(brand).trim() : undefined,
      model: model && String(model).trim() ? String(model).trim() : undefined,
      barcode: rawBCode && String(rawBCode).trim() ? String(rawBCode).trim() : undefined,
    };

    stockExtendedCache.set(lower, result);
    if (strippedLower !== lower) stockExtendedCache.set(strippedLower, result);
    shelfCodeCache.set(lower, shelf);

    return result;
  } catch {
    return { shelfAddress: 'Tanımsız' };
  }
}

function normalizeStockPayload(raw: any, firstImage?: string): Stock {
  const rawWhId = raw.warehouseId ?? raw.WarehouseId;
  const photoVal =
    raw.photo ||
    raw.imageUrl ||
    raw.image ||
    raw.photoUrl ||
    raw.picture ||
    raw.filePath ||
    raw.fileName ||
    raw.pictureUrl ||
    raw.imagePath ||
    firstImage;
  const shelfVal =
    raw.shelfAddress ||
    raw.ShelfAddress ||
    raw.rafAdresi ||
    raw.RafAdresi ||
    raw.raf ||
    raw.Raf ||
    raw.locationCode ||
    raw.LocationCode ||
    raw.location ||
    raw.Location ||
    raw.shelf ||
    raw.Shelf ||
    raw.rack ||
    raw.Rack ||
    raw.bin ||
    raw.Bin;
  return {
    ...raw,
    id: raw.id || raw.stockId,
    warehouseId: rawWhId ? Number(rawWhId) : undefined,
    stockCode: cleanScanInput(raw.stockCode || raw.StockCode),
    stockName: raw.stockName || raw.StockName || '',
    stockNameTr: raw.stockNameTr || raw.StockNameTr || '',
    impaCode: cleanScanInput(raw.impaCode || raw.IMPACode || raw.ImpaCode),
    barCode: cleanScanInput(raw.barCode || raw.BarCode || raw.barcode || raw.Barcode),
    qrCode: cleanScanInput(raw.qrCode || raw.QrCode || raw.qrcode || raw.Qrcode),
    photo: photoVal,
    imageUrl: photoVal,
    shelfAddress: shelfVal ? String(shelfVal).trim() : undefined,
  };
}

/**
 * Barkod/QR ile tekil stok kartını getirir.
 * Katı öncelik sırası: 1) BarCode -> 2) QrCode -> 3) IMPACode -> 4) StockCode -> 5) Ürün Adı
 */
export async function getStockByBarcode(barcode: string): Promise<Stock> {
  const cleanCode = cleanScanInput(barcode);
  if (!cleanCode) return null as any;

  // Önbellekte exact BarCode eşleşmesi varsa koru (eski sunucu sürümüne karşı garanti)
  const localExact = cachedStocks
    ? findStockByScanPriority(cachedStocks, cleanCode, { allowPartial: false })
    : null;
  const localBarCodeMatch = localExact && localExact.priority === 1 ? localExact.item : null;

  let serverStock: Stock | null = null;
  const api = await getApi();

  // 1. Öncelikli QR/Barkod endpoint'i (INV_Barcodes + BarCode -> IMPACode -> StockCode -> StockName)
  try {
    const response = await api.post('/terminal/Inventory/Stock/QrCode', JSON.stringify(cleanCode), {
      headers: { 'Content-Type': 'application/json' },
    });
    const raw = response.data && response.data.data ? response.data.data : response.data;
    const images = response.data && response.data.images;
    const firstImage = Array.isArray(images) && images.length > 0 ? images[0] : undefined;
    if (raw && typeof raw === 'object' && (raw.id || raw.stockId)) {
      serverStock = normalizeStockPayload(raw, firstImage);
    }
  } catch {
    // fallback to ByCode
  }

  // 2. QrCode dönmezse ByCode endpoint'ini dene
  if (!serverStock || !serverStock.id) {
    try {
      const byCode = await getStockByCode(cleanCode);
      if (byCode && byCode.id) {
        serverStock = byCode;
      }
    } catch {
      // fallback to paged search / cache
    }
  }

  // Önbellekte exact BarCode eşleşmesi varsa ve sunucu farklı öncelikten (örn. StockCode) başka ürün döndürdüyse BarCode önceliğini koru
  if (localBarCodeMatch) {
    if (!serverStock || !serverStock.id || getStockMatchPriorityScore(serverStock, cleanCode) > 1) {
      return localBarCodeMatch;
    }
  }

  if (serverStock && serverStock.id) {
    return serverStock;
  }

  // 3. Sunucu sayfalı aramadan öncelik sırasıyla eşleştir (BarCode -> IMPACode -> StockCode -> Ad)
  try {
    const paged = await searchStocksPaged(cleanCode, 1, 20);
    const pagedMatch = findStockByScanPriority(paged, cleanCode, {
      allowPartial: true,
      requireUniquePartial: false,
    });
    if (pagedMatch?.item && pagedMatch.item.id) {
      return pagedMatch.item;
    }
  } catch {
    // fallback to local cache
  }

  // 4. Son çare: önbellekteki listeden öncelik sırasıyla eşleştir
  if (cachedStocks && cachedStocks.length > 0) {
    const cacheFallback = findStockByScanPriority(cachedStocks, cleanCode, {
      allowPartial: true,
      requireUniquePartial: false,
    });
    if (cacheFallback?.item) {
      return cacheFallback.item;
    }
  }

  return null as any;
}

/** Belirli bir depodaki tüm mevcut stok miktarlarını getirir */
export async function getStockOnHand(warehouseId: number): Promise<any> {
  const api = await getApi();
  const response = await api.get(`/terminal/Inventory/StockOnHand/${warehouseId}`);
  return response.data;
}

/** Belirli bir depodaki belirli stok ürününün miktarını getirir */
export async function getStockOnHandForProduct(warehouseId: number, stockId: number): Promise<any> {
  const api = await getApi();
  const response = await api.get(`/terminal/Inventory/StockOnHand/${warehouseId}/${stockId}`);
  return response.data;
}

/** Mal Kabul / Stok Ekleme (Goods Receipt) */
export async function createGoodsReceipt(data: GoodsReceiptDto): Promise<void> {
  const api = await getApi();
  if (!data.documentNo) data.documentNo = '';
  let response;
  try {
    response = await api.post('/terminal/Inventory/goods-receipt', data);
  } catch {
    response = await api.post('/Inventory/goods-receipt', data);
  }
  
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Stok ekleme işlemi başarısız oldu.');
    err.response = response;
    throw err;
  }
  clearStocksCache();
}

/** Mal Çıkış / Stok Düşme (Goods Issue) */
export async function createGoodsIssue(payload: GoodsIssueDto): Promise<void> {
  const api = await getApi();
  let response;
  try {
    response = await api.post('/terminal/Inventory/goods-issue', payload);
  } catch {
    response = await api.post('/Inventory/goods-issue?force=true', payload);
  }
  
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Stok azaltma işlemi başarısız oldu.');
    err.response = response;
    throw err;
  }
  clearStocksCache();
}

/** Stok Transferi (Stock Transfer) */
export async function createStockTransfer(payload: StockTransferDto): Promise<void> {
  const api = await getApi();
  let response;
  try {
    response = await api.post('/terminal/Inventory/stock-transfer', payload);
  } catch {
    response = await api.post('/Inventory/stock-transfer', payload);
  }
  
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Stok transferi işlemi başarısız oldu.');
    err.response = response;
    throw err;
  }
  clearStocksCache();
}

/** Depo Sayım (Cycle-Count) Başlatma, Kaydetme ve Tamamlama sıralı akışı */
export async function createCycleCount(payload: CycleCountDto): Promise<any> {
  const api = await getApi();
  
  let cycleCountId = payload.cycleCountId;

  // Eğer seçili bir sayım ID'si yoksa yeni sayım başlatmayı dener
  if (!cycleCountId) {
    const startResponse = await api.post('/terminal/Inventory/CycleCount/Start', {
      warehouseId: payload.warehouseId,
      documentNo: payload.documentNo,
      countDate: payload.countDate
    });

    cycleCountId = startResponse.data?.id || startResponse.data?.data?.id || startResponse.data?.cycleCountId || startResponse.data?.data?.cycleCountId;
  }

  if (!cycleCountId) {
    throw new Error('Sayım başlatılamadı, geçerli bir Sayım ID alınamadı.');
  }

  // 2. Kalemleri topluca SaveItemsBulk uç noktasına gönder (tek HTTP isteği)
  try {
    const bulkResponse = await api.post('/terminal/Inventory/CycleCount/SaveItemsBulk', {
      cycleCountId,
      lines: payload.lines.map(l => ({
        stockId: l.stockId,
        countedQty: l.countedQty,
        shelfAddress: l.shelfAddress,
        photo: l.photo
      }))
    });

    if (bulkResponse.data && bulkResponse.data.success === false) {
      throw new Error(bulkResponse.data.message || 'Toplu sayım kaydedilemedi.');
    }
  } catch (bulkErr) {
    console.warn('SaveItemsBulk failed, falling back to sequential SaveItem:', bulkErr);
    // Fallback: her bir kalemi SaveItem uç noktasına gönder
    for (const line of payload.lines) {
      const saveResponse = await api.post('/terminal/Inventory/CycleCount/SaveItem', {
        cycleCountId,
        stockId: line.stockId,
        countedQty: line.countedQty,
        shelfAddress: line.shelfAddress,
        photo: line.photo
      });

      if (saveResponse.data && saveResponse.data.success === false) {
        const errMessage = saveResponse.data.message || 'Ürün sayım satırı kaydedilemedi.';
        throw new Error(`Satır Kayıt Hatası:\n${errMessage}`);
      }
    }
  }

  // 3. Sayımı Tamamla
  const completeResponse = await api.post('/terminal/Inventory/CycleCount/Complete', {
    cycleCountId,
    stockId: 0,
    countedQty: 0
  });

  return completeResponse.data;
}

/** Depo Sayımını Tamamla */
export async function completeCycleCount(id: number): Promise<void> {
  const api = await getApi();
  await api.post('/terminal/Inventory/CycleCount/Complete', {
    cycleCountId: id,
    stockId: 0,
    countedQty: 0
  });
}

/** Tüm aktif/bekleyen sayım listelerini getirir */
export async function getCycleCounts(): Promise<CycleCountListItemDto[]> {
  const api = await getApi();
  const response = await api.get('/terminal/Inventory/CycleCount/List');
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  if (data && typeof data === 'object') {
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.items)) return data.items;
  }
  return [];
}

export interface PrinterDto {
  id: number;
  name: string;
  ipAddress?: string;
  port?: number;
  location?: string;
}

export interface PrintLabelDto {
  printerId: number;
  barcode?: string;
  qrCode?: string;
  quantity: number;
}

/** Yazıcı Listesini Al */
export async function getPrinters(): Promise<PrinterDto[]> {
  try {
    const api = await getApi();
    const response = await api.get('/terminal/Settings/Printers');
    
    let rawList: any[] = [];
    if (response.data) {
      if (Array.isArray(response.data)) {
        rawList = response.data;
      } else if (Array.isArray(response.data.data)) {
        rawList = response.data.data;
      } else if (response.data.success && Array.isArray(response.data.data)) {
        rawList = response.data.data;
      } else if (response.data.items && Array.isArray(response.data.items)) {
        rawList = response.data.items;
      } else if (typeof response.data.data === 'object' && response.data.data !== null) {
        rawList = Object.entries(response.data.data).map(([key, value]) => ({
          id: key,
          name: value
        }));
      }
    }

    const list: PrinterDto[] = rawList.map((item: any) => {
      const id = Number(item.printerId ?? item.id ?? item.value ?? item.key ?? 0);
      const name = String(item.printerName ?? item.name ?? item.text ?? item.value ?? 'Bilinmeyen Yazıcı');
      const ipAddress = item.ipAddress || item.ip || item.host || '';
      const port = Number(item.port || 6101);
      const location = String(item.location || '');
      return { id, name, ipAddress, port, location };
    });

    return list.length > 0 ? list : [{ id: 1, name: 'Zebra ZT410 (Varsayılan)', ipAddress: '192.168.1.100', port: 6101 }];
  } catch {
    console.log('[getPrinters] Sunucu yanıt vermedi, varsayılan yazıcı listesi yükleniyor.');
    return [{ id: 1, name: 'Zebra ZT410 (Varsayılan)', ipAddress: '192.168.1.100', port: 6101 }];
  }
}

export interface PrintLabelResponse {
  success: boolean;
  message: string;
  cpclData: string;
  printerIp: string;
  printerPort: number;
}

/** Etiket Yazdırma */
export async function printLabel(payload: PrintLabelDto): Promise<PrintLabelResponse> {
  const api = await getApi();
  const response = await api.post('/terminal/Settings/PrintLabel', payload);
  if (response.data && response.data.success === false) {
    throw new Error(response.data.message || 'Etiket yazdırılamadı.');
  }
  return response.data;
}

/**
 * Stok ürününün fotoğrafını ve barkodunu kalıcı olarak günceller
 */
export async function updateStockPhoto(stockId: number, photoUrl: string, barcode?: string): Promise<any> {
  const api = await getApi();
  
  // 1. /terminal/Inventory/Stock/Update üzerinden photoUrl'i kalıcı güncelle
  const payload: any = {
    id: Number(stockId),
    photoUrl: photoUrl,
  };
  if (barcode && barcode.trim()) {
    payload.barCode = barcode.trim();
  }

  let updateRes = null;
  try {
    const res = await api.post('/terminal/Inventory/Stock/Update', payload);
    updateRes = res.data;
  } catch (err: any) {
    console.warn('Error updating stock photo via /terminal/Inventory/Stock/Update:', err?.message);
  }

  // 2. Eğer barkod da verildiyse UpdateBarcode'u da tetikle
  if (barcode && barcode.trim()) {
    try {
      await api.post('/terminal/Inventory/Stock/UpdateBarcode', {
        stockId: Number(stockId),
        barcode: barcode.trim(),
      });
    } catch (err: any) {
      console.warn('Error updating barcode:', err?.message);
    }
  }

  // 3. Önbelleği temizle
  clearStocksCache();

  return updateRes;
}

/** Stok ürünün barkodunu günceller/tanımlar */
export async function updateStockBarcode(stockId: number, barcode: string, photo?: string): Promise<void> {
  const api = await getApi();
  
  if (photo && photo.trim()) {
    try {
      await updateStockPhoto(stockId, photo.trim(), barcode);
      return;
    } catch {
      // fallback to barcode update
    }
  }

  const response = await api.post('/terminal/Inventory/Stock/UpdateBarcode', {
    stockId,
    barcode,
  });
  
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Barkod güncellenemedi.');
    err.response = response;
    throw err;
  }

  clearStocksCache();
}

/** Stok ürünün raf konumunu günceller */
export async function updateStockShelfAddress(stockId: number, shelfAddress: string): Promise<void> {
  const api = await getApi();
  const response = await api.post('/terminal/Inventory/Stock/UpdateShelf', {
    stockId,
    shelfAddress
  });
  
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Raf konumu güncellenemedi.');
    err.response = response;
    throw err;
  }
}

async function uriToBase64(uri: string): Promise<string> {
  if (uri.startsWith('data:')) {
    const parts = uri.split(',');
    return parts[1] || uri;
  }
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result ? (result.split(',')[1] || result) : '';
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });
}

/** Resmi sunucuya yükler ve kaydedilen dosya yolunu/URL'ini döner */
export async function uploadImage(imageUri: string, stockId: number = 0): Promise<string> {
  const api = await getApi();
  
  const filename = imageUri.split('/').pop()?.split('?')[0] || 'photo.jpg';
  const match = /\.(\w+)$/.exec(filename);
  const ext = match ? `.${match[1]}` : '.jpg';
  const base64Data = await uriToBase64(imageUri);
  console.log('[uploadImage] Base64 karakter uzunluğu:', base64Data.length);

  const payload = {
    stockId: Number(stockId || 0),
    imageBase64: base64Data,
    fileExtension: ext,
  };

  const response = await api.post('/terminal/Inventory/Stock/UploadImageBase64', payload);

  const data = response.data;
  console.log('Upload image response data:', data);

  let returnedUrl = '';
  if (typeof data === 'string') {
    returnedUrl = data;
  } else if (data && typeof data === 'object') {
    returnedUrl = data.data || data.url || data.path || data.fileName || data.filePath || data.photoUrl || '';
  }

  // Eğer stockId varsa stok kartında kalıcı güncelle
  if (stockId > 0 && returnedUrl) {
    try {
      await updateStockPhoto(stockId, returnedUrl);
    } catch (e) {
      console.warn('Auto updateStockPhoto warning:', e);
    }
  }

  clearStocksCache();
  return returnedUrl;
}


/** Ürün ekleme/güncellemede geçerli depo ID'sini çözer: seçili depo -> aktif terminal deposu -> varsayılan 1 */
export function resolveEffectiveStockWarehouseId(explicitWarehouseId?: number | null): number {
  if (explicitWarehouseId && Number(explicitWarehouseId) > 0) {
    return Number(explicitWarehouseId);
  }
  const activeWhId = useSettingsStore.getState().activeWarehouseId;
  if (activeWhId && Number(activeWhId) > 0) {
    return Number(activeWhId);
  }
  return 1;
}

function buildSaveStockModelBody(payload: Partial<Stock>, warehouseId: number, existingData?: any): any {
  const merged = { ...(existingData || {}), ...payload };
  delete merged.units;
  delete merged.Units;
  delete merged.stores;
  delete merged.Stores;
  delete merged.partners;
  delete merged.Partners;
  return {
    ...merged,
    id: Number(merged.id ?? 0),
    companyId: merged.companyId || undefined,
    warehouseId,
    barCode: merged.barCode ?? null,
    qrCode: merged.qrCode ?? null,
    stockCode: merged.stockCode || '',
    stockName: merged.stockName || '',
    stockNameTr: merged.stockNameTr ?? null,
    brand: merged.brand ?? null,
    model: merged.model ?? null,
    unit: merged.unit || 'PCS',
    qty: Number(merged.qty ?? 0),
    shelfAddress: merged.shelfAddress ?? null,
    impaCode: merged.impaCode ?? merged.IMPACode ?? null,
    IMPACode: merged.impaCode ?? merged.IMPACode ?? null,
    description: merged.description ?? null,
    foto: merged.foto ?? merged.Foto ?? merged.photoUrl ?? merged.photo ?? merged.imageUrl ?? null,
    active: true,
    isInventory: true,
    createdDate: merged.createdDate || new Date().toISOString(),
    company: null,
    warehouse: null,
    product: null,
    units: [],
    stores: [],
    partners: [],
  };
}

/** Stok Kartı Ekleme */
export async function addStock(payload: Partial<Stock>): Promise<any> {
  const api = await getApi();
  const resolvedWarehouseId = resolveEffectiveStockWarehouseId(payload.warehouseId);

  // 1. ÖNCELİK: Canlıda da çalışan Inventory/stock ile tek seferde WarehouseId dahil kaydet
  try {
    const stockModelBody = buildSaveStockModelBody(payload, resolvedWarehouseId);
    const stockRes = await api.post('Inventory/stock', stockModelBody);
    if (stockRes.data && stockRes.data.success !== false) {
      const created = stockRes.data?.data || stockRes.data;
      clearStocksCache();
      return created && typeof created === 'object'
        ? { ...created, warehouseId: Number(created.warehouseId ?? created.WarehouseId ?? 0) || resolvedWarehouseId }
        : created;
    }
  } catch (primaryErr: any) {
    console.warn('[addStock] Inventory/stock primary attempt failed, falling back to /terminal/Inventory/Stock/Add:', primaryErr?.response?.data || primaryErr?.message);
  }

  // 2. Fallback: /terminal/Inventory/Stock/Add ile oluştur, eksikse Inventory/stock ile WarehouseId tamamla
  const requestBody: any = {
    ...payload,
    warehouseId: resolvedWarehouseId,
  };
  const response = await api.post('/terminal/Inventory/Stock/Add', requestBody);
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Stok kartı eklenemedi.');
    err.response = response;
    throw err;
  }
  const created = response.data?.data || response.data;
  const createdId = Number(created?.id ?? created?.Id ?? 0);
  const returnedWhId = Number(created?.warehouseId ?? created?.WarehouseId ?? 0);
  if (createdId > 0 && returnedWhId !== resolvedWarehouseId) {
    try {
      const patchBody = buildSaveStockModelBody(payload, resolvedWarehouseId, { ...created, id: createdId });
      await api.post('Inventory/stock', patchBody);
      if (created && typeof created === 'object') {
        created.warehouseId = resolvedWarehouseId;
      }
    } catch (patchErr: any) {
      console.warn('[addStock] WarehouseId sync warning:', patchErr?.response?.data || patchErr?.message);
    }
  }
  clearStocksCache();
  return created && typeof created === 'object'
    ? { ...created, warehouseId: Number(created.warehouseId ?? created.WarehouseId ?? 0) || resolvedWarehouseId }
    : created;
}

/** Stok Kartı Güncelleme (Inventory/Stock/Update) */
export async function updateStock(payload: Stock): Promise<any> {
  const api = await getApi();
  const resolvedWarehouseId = resolveEffectiveStockWarehouseId(payload.warehouseId);
  const requestBody: any = {
    ...payload,
    warehouseId: resolvedWarehouseId,
  };
  const response = await api.post('/terminal/Inventory/Stock/Update', requestBody);
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Stok kartı güncellenemedi.');
    err.response = response;
    throw err;
  }
  const updated = response.data?.data || response.data;
  const returnedWhId = Number(updated?.warehouseId ?? updated?.WarehouseId ?? 0);
  if (payload.id > 0 && returnedWhId !== resolvedWarehouseId) {
    try {
      const patchBody = buildSaveStockModelBody(payload, resolvedWarehouseId, { ...updated, id: Number(payload.id) });
      await api.post('Inventory/stock', patchBody);
      if (updated && typeof updated === 'object') {
        updated.warehouseId = resolvedWarehouseId;
      }
    } catch (patchErr: any) {
      console.warn('[updateStock] WarehouseId sync warning:', patchErr?.response?.data || patchErr?.message);
    }
  }
  clearStocksCache();
  return updated && typeof updated === 'object'
    ? { ...updated, warehouseId: Number(updated.warehouseId ?? updated.WarehouseId ?? 0) || resolvedWarehouseId }
    : updated;
}

// ==========================================
// FAZ 2 MOBİL WMS LOKASYON & RAF YÖNETİMİ
// ==========================================

export interface LocationStockItem {
  stockId: number;
  stockCode?: string;
  stockName?: string;
  barCode?: string;
  quantity: number;
  unit?: string;
}

export interface LocationScanResult {
  locationCode: string;
  warehouseId?: number;
  warehouseName?: string;
  items: LocationStockItem[];
}

export interface StockLocationDetail {
  locationCode: string;
  warehouseId?: number;
  warehouseName?: string;
  quantity: number;
}

export interface LocationTransferPayload {
  stockId: number;
  stockCode?: string;
  fromLocationCode: string;
  toLocationCode: string;
  transferQty?: number;
  quantity?: number;
  warehouseId?: number;
  remarks?: string;
}

export interface LocationPutawayPayload {
  stockId: number;
  stockCode?: string;
  locationCode: string;
  qty?: number;
  quantity?: number;
  warehouseId?: number;
}

export interface LocationPickPayload {
  stockId: number;
  stockCode?: string;
  fromLocationCode?: string;
  locationCode?: string;
  transferQty?: number;
  quantity?: number;
  orderId?: number;
  warehouseId?: number;
}

export interface PickingSuggestionResult {
  suggestedLocationCode: string;
  stockId: number;
  availableQuantity: number;
  warehouseId?: number;
}

/** 1. Raf/Lokasyon barkodunu okutarak raf detayını ve ürün listesini getirir */
export async function scanLocation(code: string): Promise<LocationScanResult> {
  const api = await getApi();
  const response = await api.get(`/terminal/Location/Scan/${encodeURIComponent(code)}`);
  const resData = response.data;
  
  if (resData && resData.success === false) {
    throw new Error(resData.message || 'Raf sorgulanamadı.');
  }

  const loc = resData?.location || resData?.data?.location || {};
  const rawItems = resData?.items || resData?.data?.items || (Array.isArray(resData) ? resData : []);

  const items: LocationStockItem[] = rawItems.map((item: any) => ({
    stockId: item.stockId || item.id,
    stockCode: item.stockCode || '',
    stockName: item.stockName || item.name || '',
    barCode: item.barCode || item.barcode || '',
    quantity: Number(item.qty ?? item.quantity ?? 0),
    unit: item.unit || 'Adet',
  }));

  return {
    locationCode: loc.locationCode || resData?.locationCode || code,
    warehouseId: loc.warehouseId,
    warehouseName: loc.locationName || loc.warehouseName,
    items,
  };
}

/** 2. Ürünün depodaki hangi raflarda ne kadar olduğunu getirir */
export async function getStockLocations(stockId: number): Promise<StockLocationDetail[]> {
  const api = await getApi();
  const response = await api.get(`/terminal/Location/StockLocations/${stockId}`);
  const resData = response.data;
  const rawList = Array.isArray(resData) ? resData : (Array.isArray(resData?.data) ? resData.data : []);
  
  return rawList.map((item: any) => ({
    locationCode: item.locationCode || item.shelfAddress || '',
    warehouseId: item.warehouseId,
    warehouseName: item.warehouseName || item.warehouseCode,
    quantity: Number(item.qty ?? item.quantity ?? 0)
  }));
}

/** 3. Raf-Raf Transferi (Bin Relocation) */
export async function transferLocation(payload: LocationTransferPayload): Promise<any> {
  const api = await getApi();
  const transferQty = payload.transferQty ?? payload.quantity ?? 0;
  
  const body = {
    stockId: payload.stockId,
    stockCode: payload.stockCode || '',
    fromLocationCode: (payload.fromLocationCode || '').trim().toUpperCase(),
    toLocationCode: (payload.toLocationCode || '').trim().toUpperCase(),
    transferQty: transferQty,
    warehouseId: payload.warehouseId || 1,
    remarks: payload.remarks || ''
  };

  const response = await api.post('/terminal/Location/Transfer', body);
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Raf transferi gerçekleştirilemedi.');
    err.response = response;
    throw err;
  }
  return response.data;
}

/** 4. Mobil Raflama (Putaway) */
export async function putawayLocation(payload: LocationPutawayPayload): Promise<any> {
  const api = await getApi();
  const qty = payload.qty ?? payload.quantity ?? 0;

  const body = {
    stockId: payload.stockId,
    stockCode: payload.stockCode || '',
    locationCode: (payload.locationCode || '').trim().toUpperCase(),
    qty: qty,
    warehouseId: payload.warehouseId || 1,
  };

  const response = await api.post('/terminal/Location/Putaway', body);
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Mobil raflama işlemi başarısız oldu.');
    err.response = response;
    throw err;
  }
  return response.data;
}

/** 5. Sipariş Toplama (Picking) */
export async function pickLocation(payload: LocationPickPayload): Promise<any> {
  const api = await getApi();
  const fromLocationCode = (payload.fromLocationCode || payload.locationCode || '').trim().toUpperCase();
  const transferQty = payload.transferQty ?? payload.quantity ?? 0;

  const body = {
    stockId: payload.stockId,
    stockCode: payload.stockCode || '',
    fromLocationCode: fromLocationCode,
    transferQty: transferQty,
    warehouseId: payload.warehouseId || 1,
  };

  const response = await api.post('/terminal/Location/Pick', body);
  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Sipariş toplama işlemi başarısız oldu.');
    err.response = response;
    throw err;
  }
  return response.data;
}

/** 6. Akıllı Toplama Önerisi (Picking Suggestion) */
export async function getPickingSuggestion(stockId: number): Promise<PickingSuggestionResult> {
  const api = await getApi();
  const response = await api.get(`/terminal/Location/PickingSuggestion/${stockId}`);
  const resData = response.data;
  const suggestions = resData?.suggestions || resData?.data?.suggestions || [];
  const top = suggestions.length > 0 ? suggestions[0] : null;

  return {
    suggestedLocationCode: top ? top.locationCode : (resData?.suggestedLocationCode || ''),
    stockId: resData?.stockId || stockId,
    availableQuantity: top ? Number(top.availableQty ?? 0) : Number(resData?.availableQuantity ?? 0),
    warehouseId: resData?.warehouseId
  };
}

// ==========================================
// MEVCUT STOK DÜZELTME / BAKİYE EKLEME (StockOnHandAdjust)
// ==========================================

export type StockAdjustMode = 'SET' | 'ADD' | 'SUBTRACT';

export interface StockAdjustReasonOption {
  value: string;
  label: string;
}

export const STOCK_ADJUST_REASONS: StockAdjustReasonOption[] = [
  { value: 'QUICK_COUNT', label: 'Hızlı Sayım Düzeltmesi' },
  { value: 'DAMAGE_SCRAP', label: 'Fire / Hasar / Kırık' },
  { value: 'WRONG_ENTRY', label: 'Hatalı Giriş-Çıkış Düzeltme' },
  { value: 'OPENING_BALANCE', label: 'Açılış / Devir Bakiyesi' },
  { value: 'FOUND_LOST', label: 'Kayıp / Bulunan Ürün' },
  { value: 'OTHER', label: 'Diğer (Açıklama Zorunlu)' },
];

export interface StockOnHandSnapshotDto {
  hasExisting: boolean;
  stockOnHandId: number;
  stockId: number;
  warehouseId: number;
  qty: number;
  reservedQty: number;
  availableQty: number;
  unitPrice: number;
  location: string;
  batchNo: string;
  serialNo: string;
  currency: string;
  unit: string;
}

export interface StockOnHandSearchItemDto {
  stockId: number;
  stockCode: string;
  stockName: string;
  stockNameTr: string;
  impaCode: string;
  unit: string;
  currency: string;
  prchPrice: number;
  existingSohId: number | null;
  currentQty: number;
  reservedQty: number;
  unitPrice: number;
  location: string;
  batchNo: string;
  serialNo: string;
}

export interface StockOnHandAdjustRequestDto {
  stockOnHandId: number;
  stockId: number;
  warehouseId: number;
  adjustMode: StockAdjustMode;
  inputQty: number;
  reservedQty?: number;
  unitPrice?: number;
  batchNo?: string | null;
  serialNo?: string | null;
  location?: string | null;
  reasonCode: string;
  remarks?: string | null;
}

export interface StockOnHandAdjustResultDto {
  success: boolean;
  message: string;
  stockOnHandId: number;
  beforeQty: number;
  deltaQty: number;
  afterQty: number;
  availableQty: number;
  totalValue: number;
}

/** Seçili depo ve ürün için mevcut stok bakiyesi anlık görüntüsünü getirir */
export async function getStockOnHandSnapshot(
  stockId: number,
  warehouseId: number
): Promise<StockOnHandSnapshotDto> {
  const api = await getApi();
  try {
    const response = await api.get(
      `/terminal/Inventory/StockOnHand/Snapshot?stockId=${stockId}&warehouseId=${warehouseId}`
    );
    const d = response.data || {};
    if (d.success === false) {
      throw new Error(d.message || 'Stok bakiye bilgisi alınamadı.');
    }
    return {
      hasExisting: Boolean(d.hasExisting),
      stockOnHandId: Number(d.stockOnHandId ?? 0),
      stockId: Number(d.stockId ?? stockId),
      warehouseId: Number(d.warehouseId ?? warehouseId),
      qty: Number(d.qty ?? 0),
      reservedQty: Number(d.reservedQty ?? 0),
      availableQty: Number(d.availableQty ?? 0),
      unitPrice: Number(d.unitPrice ?? 0),
      location: String(d.location ?? ''),
      batchNo: String(d.batchNo ?? ''),
      serialNo: String(d.serialNo ?? ''),
      currency: String(d.currency || '₺'),
      unit: String(d.unit ?? ''),
    };
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const fb = await getStockOnHandForProduct(warehouseId, stockId).catch(() => null);
      const qty = Number(fb?.qty ?? fb?.Qty ?? 0);
      return {
        hasExisting: qty > 0,
        stockOnHandId: 0,
        stockId,
        warehouseId,
        qty,
        reservedQty: 0,
        availableQty: qty,
        unitPrice: 0,
        location: '',
        batchNo: '',
        serialNo: '',
        currency: '₺',
        unit: '',
      };
    }
    throw err;
  }
}

/** Stok Düzelt / Ekle modalı için seçili depodaki bakiye bilgisiyle ürün araması */
export async function searchStocksForStockOnHand(
  q: string,
  warehouseId: number,
  page: number = 1,
  pageSize: number = 20
): Promise<{ items: StockOnHandSearchItemDto[]; hasMore: boolean }> {
  const api = await getApi();
  try {
    const response = await api.get(
      `/terminal/Inventory/StockOnHand/SearchStocks?q=${encodeURIComponent(q || '')}&warehouseId=${warehouseId}&page=${page}&pageSize=${pageSize}`
    );
    const data = response.data || {};
    const rawItems: any[] = Array.isArray(data.items) ? data.items : [];
    const items: StockOnHandSearchItemDto[] = rawItems.map((x) => ({
      stockId: Number(x.stockId ?? x.StockId ?? 0),
      stockCode: String(x.stockCode ?? x.StockCode ?? ''),
      stockName: String(x.stockName ?? x.StockName ?? ''),
      stockNameTr: String(x.stockNameTr ?? x.StockNameTr ?? ''),
      impaCode: String(x.impaCode ?? x.IMPACode ?? ''),
      unit: String(x.unit ?? x.Unit ?? ''),
      currency: String(x.currency ?? x.Currency ?? '₺'),
      prchPrice: Number(x.prchPrice ?? x.PrchPrice ?? 0),
      existingSohId: x.existingSohId !== undefined && x.existingSohId !== null ? Number(x.existingSohId) : null,
      currentQty: Number(x.currentQty ?? x.CurrentQty ?? 0),
      reservedQty: Number(x.reservedQty ?? x.ReservedQty ?? 0),
      unitPrice: Number(x.unitPrice ?? x.UnitPrice ?? 0),
      location: String(x.location ?? x.Location ?? ''),
      batchNo: String(x.batchNo ?? x.BatchNo ?? ''),
      serialNo: String(x.serialNo ?? x.SerialNo ?? ''),
    }));
    return { items, hasMore: Boolean(data.hasMore) };
  } catch (err: any) {
    if (err?.response?.status === 404) {
      const fbList = await searchStocksPaged(q || '', page, pageSize);
      const items: StockOnHandSearchItemDto[] = fbList.map((s) => ({
        stockId: s.id,
        stockCode: s.stockCode || '',
        stockName: s.stockName || '',
        stockNameTr: s.stockNameTr || '',
        impaCode: s.impaCode || '',
        unit: s.unit || '',
        currency: s.currency || '₺',
        prchPrice: Number(s.purchasePrice ?? 0),
        existingSohId: null,
        currentQty: Number(s.qty ?? 0),
        reservedQty: 0,
        unitPrice: Number(s.purchasePrice ?? 0),
        location: s.shelfAddress || '',
        batchNo: '',
        serialNo: '',
      }));
      return { items, hasMore: fbList.length === pageSize };
    }
    throw err;
  }
}

/** Mevcut stok bakiyesini günceller veya yeni bakiye ekler (Web ile aynı sp_AdjustStockOnHand) */
export async function adjustStockOnHand(
  dto: StockOnHandAdjustRequestDto
): Promise<StockOnHandAdjustResultDto> {
  const api = await getApi();
  try {
    const response = await api.post('/terminal/Inventory/StockOnHand/Adjust', dto);
    const body = response.data || {};
    if (body.success === false) {
      const err: any = new Error(body.message || 'Stok düzeltme işlemi başarısız oldu.');
      err.response = response;
      throw err;
    }
    clearStocksCache();
    const resData = body.data || body;
    return {
      success: Boolean(resData.success ?? true),
      message: String(body.message || resData.message || 'Stok düzeltmesi kaydedildi.'),
      stockOnHandId: Number(resData.stockOnHandId ?? resData.StockOnHandId ?? dto.stockOnHandId ?? 0),
      beforeQty: Number(resData.beforeQty ?? resData.BeforeQty ?? 0),
      deltaQty: Number(resData.deltaQty ?? resData.DeltaQty ?? 0),
      afterQty: Number(resData.afterQty ?? resData.AfterQty ?? 0),
      availableQty: Number(resData.availableQty ?? resData.AvailableQty ?? 0),
      totalValue: Number(resData.totalValue ?? resData.TotalValue ?? 0),
    };
  } catch (err: any) {
    if (err?.response?.status === 404) {
      throw new Error('Stok düzeltme servisi sunucuda bulunamadı (AppApi güncellemesi gerekli).');
    }
    throw err;
  }
}





