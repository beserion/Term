/**
 * Barkod veya QR kod verisindeki görünmeyen kontrol karakterlerini,
 * Unicode boşlukları (NBSP, Zero-width space vb.) ve baştaki/sondaki tüm boşlukları temizler.
 */
export function cleanScanInput(input?: string | null): string {
  if (!input) return '';
  return String(input)
    // Non-breaking space, zero-width space, BOM ve diğer unicode boşlukları standart boşluğa dönüştür
    .replace(/[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g, ' ')
    // Null byte ve görünmeyen kontrol karakterlerini kaldır
    .replace(/[\x00-\x1F\x7F-\x9F]/g, '')
    // Başındaki ve sonundaki tüm boşlukları kes
    .trim();
}

/**
 * Türkçe ve İngilizce büyük/küçük harf karakter duyarlılığını ortadan kaldırarak
 * metinleri normalize eder.
 */
export function normalizeText(text: string): string {
  if (!text) return '';
  const cleaned = cleanScanInput(text);
  return cleaned
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i') // hem noktalı i/İ hem de noktasız ı/I karakterlerini 'i'ye eşitliyoruz
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'c')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'g')
    .toLowerCase()
    .trim();
}

/**
 * Arama terimlerindeki her bir kelimenin, hedef metin içinde sırasından bağımsız olarak
 * yer alıp almadığını kontrol eder.
 * 
 * Gelişmiş Esnek Eşleştirme Özellikleri:
 * 1. Sıradan bağımsız kelime eşleştirmesi (Örn: "Grill electric" -> "Electric Grill")
 * 2. Noktalama/tire esnekliği (Örn: "STK000537" -> "STK-000537", "CAT320D" -> "CAT-320D")
 * 3. Kesme işareti / kısaltma esnekliği (Örn: "72S" -> "72'S", "75GR" -> "75GRMX72'S")
 * 4. Barkod / Stok Kodu / QR Kod / Model / Açıklama için tam ve kısmi eşleme
 */
export function flexMatch(target: string, query: string): boolean {
  if (!query) return true;
  if (!target) return false;

  const normTarget = normalizeText(target);
  const normQuery = normalizeText(query);

  const queryWords = normQuery.split(/\s+/).filter(Boolean);
  if (queryWords.length === 0) return true;

  // 1. Standart doğrudan kelime eşleştirmesi: aranan her kelime hedefte geçiyor mu?
  const allWordsMatch = queryWords.every((word) => normTarget.includes(word));
  if (allWordsMatch) return true;

  // 2. Alfanümerik / noktalama işaretlerinden arındırılmış eşleme
  // (Örn: STK000537 araması STK-000537 ile, 72S araması 72'S ile eşleşir)
  const cleanTarget = normTarget.replace(/[^a-z0-9]/g, ' ');
  const compactTarget = normTarget.replace(/[^a-z0-9]/g, '');

  const allWordsCleanMatch = queryWords.every((word) => {
    const cleanWord = word.replace(/[^a-z0-9]/g, '');
    if (!cleanWord) return true;
    return (
      normTarget.includes(word) ||
      cleanTarget.includes(word) ||
      cleanTarget.includes(cleanWord) ||
      compactTarget.includes(cleanWord)
    );
  });

  if (allWordsCleanMatch) return true;

  // 3. Birleşik arama (kullanıcı boşluksuz yazdığında)
  const compactQuery = normQuery.replace(/[^a-z0-9]/g, '');
  if (compactQuery.length >= 2 && compactTarget.includes(compactQuery)) {
    return true;
  }

  return false;
}

export type StockMatchPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface PriorityMatchResult<T> {
  item: T;
  priority: StockMatchPriority;
  field: 'barCode' | 'qrCode' | 'impaCode' | 'stockCode' | 'stockName';
  exact: boolean;
}

export interface ScanPriorityStockShape {
  barCode?: string;
  barcode?: string;
  qrCode?: string;
  impaCode?: string;
  stockCode?: string;
  stockName?: string;
  stockNameTr?: string;
  shelfAddress?: string;
}

function normalizeCompact(val?: string | null): { norm: string; compact: string } {
  const norm = val ? normalizeText(val) : '';
  return { norm, compact: norm.replace(/[^a-z0-9]/g, '') };
}

function pickUniqueOrFirst<T>(
  matches: T[],
  requireUniquePartial: boolean
): T | null {
  if (matches.length === 0) return null;
  if (requireUniquePartial && matches.length > 1) return null;
  return matches[0];
}

/**
 * Ürün QR / Barkod okutulduğunda katı öncelik sırasıyla eşleştirir:
 * 1) BarCode (birebir -> kompakt)
 * 2) QrCode (birebir -> kompakt)
 * 3) IMPACode (birebir -> kompakt)
 * 4) StockCode (birebir -> kompakt -> "{StockCode}-{Shelf}")
 * 5) StockName / StockNameTr (birebir)
 * 6) Kısmi eşleşme: BarCode/QrCode -> IMPACode -> StockCode -> StockName
 */
export function findStockByScanPriority<T extends ScanPriorityStockShape>(
  items: T[],
  rawCode: string,
  options?: { allowPartial?: boolean; requireUniquePartial?: boolean }
): PriorityMatchResult<T> | null {
  const clean = cleanScanInput(rawCode);
  if (!clean || !Array.isArray(items) || items.length === 0) return null;

  const allowPartial = options?.allowPartial !== false;
  const requireUniquePartial = Boolean(options?.requireUniquePartial);
  const { norm, compact } = normalizeCompact(clean);
  if (!norm) return null;

  // 1. Öncelik: BarCode (exact -> compact)
  for (const item of items) {
    const bc = normalizeCompact(item.barCode || item.barcode);
    if (bc.norm && bc.norm === norm) {
      return { item, priority: 1, field: 'barCode', exact: true };
    }
  }
  if (compact.length >= 3) {
    for (const item of items) {
      const bc = normalizeCompact(item.barCode || item.barcode);
      if (bc.compact && bc.compact === compact) {
        return { item, priority: 1, field: 'barCode', exact: true };
      }
    }
  }

  // 2. Öncelik: QrCode (exact -> compact)
  for (const item of items) {
    const qr = normalizeCompact(item.qrCode);
    if (qr.norm && qr.norm === norm) {
      return { item, priority: 2, field: 'qrCode', exact: true };
    }
  }
  if (compact.length >= 3) {
    for (const item of items) {
      const qr = normalizeCompact(item.qrCode);
      if (qr.compact && qr.compact === compact) {
        return { item, priority: 2, field: 'qrCode', exact: true };
      }
    }
  }

  // 3. Öncelik: IMPACode (exact -> compact)
  for (const item of items) {
    const impa = normalizeCompact(item.impaCode);
    if (impa.norm && impa.norm === norm) {
      return { item, priority: 3, field: 'impaCode', exact: true };
    }
  }
  if (compact.length >= 3) {
    for (const item of items) {
      const impa = normalizeCompact(item.impaCode);
      if (impa.compact && impa.compact === compact) {
        return { item, priority: 3, field: 'impaCode', exact: true };
      }
    }
  }

  // 4. Öncelik: StockCode (exact -> compact -> "{StockCode}-{Shelf}")
  for (const item of items) {
    const sc = normalizeCompact(item.stockCode);
    if (sc.norm && sc.norm === norm) {
      return { item, priority: 4, field: 'stockCode', exact: true };
    }
  }
  if (compact.length >= 3) {
    for (const item of items) {
      const sc = normalizeCompact(item.stockCode);
      if (sc.compact && sc.compact === compact) {
        return { item, priority: 4, field: 'stockCode', exact: true };
      }
    }
  }
  if (norm.includes('-')) {
    for (const item of items) {
      const sc = item.stockCode ? normalizeText(item.stockCode) : '';
      const sh = item.shelfAddress ? normalizeText(item.shelfAddress) : '';
      if (sc && sh && `${sc}-${sh}` === norm) {
        return { item, priority: 4, field: 'stockCode', exact: true };
      }
    }
  }

  // 5. Öncelik: StockName / StockNameTr (exact)
  for (const item of items) {
    const sn = item.stockName ? normalizeText(item.stockName) : '';
    const snTr = item.stockNameTr ? normalizeText(item.stockNameTr) : '';
    if ((sn && sn === norm) || (snTr && snTr === norm)) {
      return { item, priority: 5, field: 'stockName', exact: true };
    }
  }

  if (!allowPartial) return null;

  // 6. Kısmi: BarCode / QrCode
  const partialBarMatches = items.filter((item) => {
    const bc = normalizeCompact(item.barCode || item.barcode);
    const qr = normalizeCompact(item.qrCode);
    return (
      (bc.norm && (bc.norm.includes(norm) || (compact.length >= 3 && bc.compact.includes(compact)))) ||
      (qr.norm && (qr.norm.includes(norm) || (compact.length >= 3 && qr.compact.includes(compact))))
    );
  });
  const chosenBar = pickUniqueOrFirst(partialBarMatches, requireUniquePartial);
  if (chosenBar) {
    return { item: chosenBar, priority: 6, field: 'barCode', exact: false };
  }
  if (requireUniquePartial && partialBarMatches.length > 1) return null;

  // 7. Kısmi: IMPACode -> ardından StockCode
  const partialImpaMatches = items.filter((item) => {
    const impa = normalizeCompact(item.impaCode);
    return impa.norm && (impa.norm.includes(norm) || (compact.length >= 3 && impa.compact.includes(compact)));
  });
  const chosenImpa = pickUniqueOrFirst(partialImpaMatches, requireUniquePartial);
  if (chosenImpa) {
    return { item: chosenImpa, priority: 7, field: 'impaCode', exact: false };
  }
  if (requireUniquePartial && partialImpaMatches.length > 1) return null;

  const partialCodeMatches = items.filter((item) => {
    const sc = normalizeCompact(item.stockCode);
    return sc.norm && (sc.norm.includes(norm) || (compact.length >= 3 && sc.compact.includes(compact)));
  });
  const chosenCode = pickUniqueOrFirst(partialCodeMatches, requireUniquePartial);
  if (chosenCode) {
    return { item: chosenCode, priority: 7, field: 'stockCode', exact: false };
  }
  if (requireUniquePartial && partialCodeMatches.length > 1) return null;

  // 8. Kısmi: StockName / StockNameTr
  const partialNameMatches = items.filter((item) => {
    const nameStr = [item.stockName, item.stockNameTr].filter(Boolean).join(' ');
    return nameStr ? flexMatch(nameStr, clean) : false;
  });
  const chosenName = pickUniqueOrFirst(partialNameMatches, requireUniquePartial);
  if (chosenName) {
    return { item: chosenName, priority: 8, field: 'stockName', exact: false };
  }

  return null;
}

/** Verilen stok kartının okutulan koda göre eşleşme öncelik puanını (1..8, eşleşmezse 99) döner */
export function getStockMatchPriorityScore(
  stock: ScanPriorityStockShape | null | undefined,
  rawCode: string
): number {
  if (!stock || !rawCode) return 99;
  const res = findStockByScanPriority([stock], rawCode, {
    allowPartial: true,
    requireUniquePartial: false,
  });
  return res ? res.priority : 99;
}

export interface ScanPriorityOrderLineShape {
  barcode?: string;
  barCode?: string;
  impaCode?: string;
  stockCode?: string;
  substituteStockCode?: string;
  originalStockCode?: string;
  stockName?: string;
  stockNameTr?: string;
  substituteStockName?: string;
  originalStockName?: string;
  id?: number;
  orderDetailId?: number;
  stockId?: number;
  substituteStockId?: number;
}

/**
 * Sipariş / Paketleme satırlarında okutulan QR/Barkodu katı öncelik sırasıyla eşleştirir:
 * 1) Barcode (tam -> kompakt)
 * 2) IMPACode (tam -> kompakt)
 * 3) StockCode / SubstituteStockCode / OriginalStockCode (tam -> kompakt)
 * 4) StockName / StockNameTr / SubstituteStockName / OriginalStockName (tam)
 * 5) Kısmi eşleşme: Barcode -> IMPACode -> StockCode -> StockName
 * 6) Sayısal ID yedeği (id, orderDetailId, stockId, substituteStockId)
 */
export function findOrderLineIndexByScanPriority(
  lines: ScanPriorityOrderLineShape[],
  rawCode: string
): number {
  const clean = cleanScanInput(rawCode);
  if (!clean || !Array.isArray(lines) || lines.length === 0) return -1;

  const { norm, compact } = normalizeCompact(clean);
  if (!norm) return -1;

  // 1. Barcode exact -> compact
  let idx = lines.findIndex((l) => {
    const b = normalizeCompact(l.barcode || l.barCode);
    return Boolean(b.norm && b.norm === norm);
  });
  if (idx !== -1) return idx;
  if (compact.length >= 3) {
    idx = lines.findIndex((l) => {
      const b = normalizeCompact(l.barcode || l.barCode);
      return Boolean(b.compact && b.compact === compact);
    });
    if (idx !== -1) return idx;
  }

  // 2. IMPACode exact -> compact
  idx = lines.findIndex((l) => {
    const im = normalizeCompact(l.impaCode);
    return Boolean(im.norm && im.norm === norm);
  });
  if (idx !== -1) return idx;
  if (compact.length >= 3) {
    idx = lines.findIndex((l) => {
      const im = normalizeCompact(l.impaCode);
      return Boolean(im.compact && im.compact === compact);
    });
    if (idx !== -1) return idx;
  }

  // 3. StockCode exact -> compact
  const getLineCodes = (l: ScanPriorityOrderLineShape) => [
    l.stockCode,
    l.substituteStockCode,
    l.originalStockCode,
  ];
  idx = lines.findIndex((l) =>
    getLineCodes(l).some((c) => {
      const nc = normalizeCompact(c);
      return Boolean(nc.norm && nc.norm === norm);
    })
  );
  if (idx !== -1) return idx;
  if (compact.length >= 3) {
    idx = lines.findIndex((l) =>
      getLineCodes(l).some((c) => {
        const nc = normalizeCompact(c);
        return Boolean(nc.compact && nc.compact === compact);
      })
    );
    if (idx !== -1) return idx;
  }

  // 4. StockName exact
  const getLineNames = (l: ScanPriorityOrderLineShape) => [
    l.stockName,
    l.stockNameTr,
    l.substituteStockName,
    l.originalStockName,
  ];
  idx = lines.findIndex((l) =>
    getLineNames(l).some((n) => Boolean(n && normalizeText(n) === norm))
  );
  if (idx !== -1) return idx;

  // 5. Partial: Barcode -> IMPACode -> StockCode -> StockName
  idx = lines.findIndex((l) => {
    const b = normalizeCompact(l.barcode || l.barCode);
    return Boolean(b.norm && (b.norm.includes(norm) || (compact.length >= 3 && b.compact.includes(compact))));
  });
  if (idx !== -1) return idx;

  idx = lines.findIndex((l) => {
    const im = normalizeCompact(l.impaCode);
    return Boolean(im.norm && (im.norm.includes(norm) || (compact.length >= 3 && im.compact.includes(compact))));
  });
  if (idx !== -1) return idx;

  idx = lines.findIndex((l) =>
    getLineCodes(l).some((c) => {
      const nc = normalizeCompact(c);
      return Boolean(nc.norm && (nc.norm.includes(norm) || (compact.length >= 3 && nc.compact.includes(compact))));
    })
  );
  if (idx !== -1) return idx;

  const partialNameMatches = lines
    .map((l, i) => ({
      i,
      matches: flexMatch(getLineNames(l).filter(Boolean).join(' '), clean),
    }))
    .filter((x) => x.matches);
  if (partialNameMatches.length >= 1) return partialNameMatches[0].i;

  // 6. Numeric ID fallback
  if (/^\d+$/.test(clean)) {
    idx = lines.findIndex(
      (l) =>
        String(l.id) === clean ||
        String(l.orderDetailId) === clean ||
        (l.stockId && String(l.stockId) === clean) ||
        (l.substituteStockId && String(l.substituteStockId) === clean)
    );
    if (idx !== -1) return idx;
  }

  return -1;
}
