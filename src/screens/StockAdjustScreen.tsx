import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { TopAppBar } from '../components/TopAppBar';
import { CustomIcon } from '../components/CustomIcon';
import { SafeKeyboardScrollView } from '../components/SafeKeyboardScrollView';
import { CameraScannerModal } from '../components/CameraScannerModal';
import { SearchBar } from '../components/SearchBar';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';
import { useBarcode } from '../hooks/useBarcode';
import { useDebounce } from '../hooks/useDebounce';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { FeedbackService } from '../services/feedback';
import { cleanScanInput } from '../utils/searchHelper';
import {
  getWarehouses,
  getStockByBarcode,
  getStockOnHandSnapshot,
  searchStocksForStockOnHand,
  adjustStockOnHand,
  Warehouse,
  Stock,
  StockAdjustMode,
  StockOnHandSnapshotDto,
  StockOnHandSearchItemDto,
  STOCK_ADJUST_REASONS,
} from '../services/inventory';

interface SelectedStockSummary {
  id: number;
  stockCode: string;
  stockName: string;
  stockNameTr?: string;
  impaCode?: string;
  unit?: string;
  currency?: string;
}

function parseDecimal(val: string): number {
  if (!val) return 0;
  const normalized = String(val).trim().replace(',', '.');
  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : 0;
}

function formatTr(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  const fixed = num.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const sign = intPart.startsWith('-') ? '-' : '';
  const digits = intPart.replace('-', '');
  const withDots = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${withDots},${decPart}`;
}

export function StockAdjustScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { activeWarehouseId, activeWarehouseName } = useSettingsStore();
  const showToast = useUIStore((s) => s.showToast);

  const initialProduct: Stock | undefined = route.params?.product;
  const initialWarehouseId: number =
    Number(route.params?.warehouseId || initialProduct?.warehouseId || activeWarehouseId || 1);

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState<number>(initialWarehouseId);
  const [warehouseName, setWarehouseName] = useState<string>(
    activeWarehouseId === initialWarehouseId && activeWarehouseName
      ? activeWarehouseName
      : `Depo #${initialWarehouseId}`
  );
  const [warehouseModalVisible, setWarehouseModalVisible] = useState(false);

  const [selectedStock, setSelectedStock] = useState<SelectedStockSummary | null>(
    initialProduct
      ? {
          id: initialProduct.id,
          stockCode: initialProduct.stockCode || '-',
          stockName: initialProduct.stockName || initialProduct.stockNameTr || 'Ürün',
          stockNameTr: initialProduct.stockNameTr,
          impaCode: initialProduct.impaCode,
          unit: initialProduct.unit,
          currency: initialProduct.currency || '₺',
        }
      : null
  );

  const [snapshot, setSnapshot] = useState<StockOnHandSnapshotDto | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotBatchNo, setSnapshotBatchNo] = useState('');
  const [snapshotSerialNo, setSnapshotSerialNo] = useState('');

  const [adjustMode, setAdjustMode] = useState<StockAdjustMode>('SET');
  const [inputQtyText, setInputQtyText] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [remarks, setRemarks] = useState('');
  const [reasonModalVisible, setReasonModalVisible] = useState(false);

  // Ek maliyet/rezerve/lokasyon alanları
  const [showDetails, setShowDetails] = useState(false);
  const [unitPriceText, setUnitPriceText] = useState('0.00');
  const [reservedQtyText, setReservedQtyText] = useState('0.00');
  const [location, setLocation] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [serialNo, setSerialNo] = useState('');

  // Ürün arama modalı
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [searchResults, setSearchResults] = useState<StockOnHandSearchItemDto[]>([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchInputRef = useRef<TextInput>(null);

  // Barkod girişi & kamera
  const [manualBarcode, setManualBarcode] = useState('');
  const [cameraMode, setCameraMode] = useState<'product' | 'location' | null>(null);
  const [saving, setSaving] = useState(false);

  // Depo listesini yükle
  useEffect(() => {
    let mounted = true;
    getWarehouses()
      .then((list) => {
        if (!mounted || !Array.isArray(list)) return;
        setWarehouses(list);
        const found = list.find((w) => w.id === warehouseId);
        if (found) {
          setWarehouseName(found.warehouseName || found.warehouseCode || `Depo #${found.id}`);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [warehouseId]);

  const loadSnapshot = useCallback(
    async (stockId: number, targetWhId: number, preserveMode?: StockAdjustMode) => {
      if (!stockId || !targetWhId) return;
      setSnapshotLoading(true);
      try {
        const res = await getStockOnHandSnapshot(stockId, targetWhId);
        setSnapshot(res);
        setSnapshotBatchNo(res.batchNo || '');
        setSnapshotSerialNo(res.serialNo || '');
        setUnitPriceText(Number(res.unitPrice || 0).toFixed(2));
        setReservedQtyText(Number(res.reservedQty || 0).toFixed(2));
        setLocation(res.location || '');
        setBatchNo(res.batchNo || '');
        setSerialNo(res.serialNo || '');

        setSelectedStock((prev) =>
          prev
            ? {
                ...prev,
                unit: res.unit || prev.unit,
                currency: res.currency || prev.currency || '₺',
              }
            : prev
        );

        const activeMode = preserveMode ?? adjustMode;
        if (activeMode === 'SET') {
          setInputQtyText(res.hasExisting ? Number(res.qty || 0).toFixed(2) : '');
        }
      } catch (err: any) {
        showToast({
          message: err?.message || 'Mevcut bakiye bilgisi alınamadı.',
          type: 'error',
        });
      } finally {
        setSnapshotLoading(false);
      }
    },
    [adjustMode, showToast]
  );

  // Seçili ürün veya depo değiştiğinde snapshot getir
  useEffect(() => {
    if (selectedStock?.id && warehouseId > 0) {
      loadSnapshot(selectedStock.id, warehouseId);
    } else {
      setSnapshot(null);
    }
  }, [selectedStock?.id, warehouseId]);

  // Sunucu destekli ürün arama
  const fetchSearchResults = useCallback(
    async (q: string, pageNum: number, append: boolean) => {
      setSearchLoading(true);
      try {
        const res = await searchStocksForStockOnHand(q, warehouseId, pageNum, 20);
        setSearchResults((prev) => (append ? [...prev, ...res.items] : res.items));
        setSearchPage(pageNum);
        setSearchHasMore(res.hasMore);
      } catch (err: any) {
        if (!append) setSearchResults([]);
        showToast({ message: err?.message || 'Ürün araması başarısız oldu.', type: 'error' });
      } finally {
        setSearchLoading(false);
      }
    },
    [warehouseId, showToast]
  );

  useEffect(() => {
    if (searchModalVisible) {
      fetchSearchResults(debouncedSearch, 1, false);
    }
  }, [searchModalVisible, debouncedSearch, fetchSearchResults]);

  const handleProductBarcodeScan = async (rawCode: string) => {
    const cleanCode = cleanScanInput(rawCode);
    if (!cleanCode) return;
    try {
      const found = await getStockByBarcode(cleanCode);
      if (found && found.id) {
        FeedbackService.playLightImpact();
        setSelectedStock({
          id: found.id,
          stockCode: found.stockCode || cleanCode,
          stockName: found.stockName || found.stockNameTr || 'Ürün',
          stockNameTr: found.stockNameTr,
          impaCode: found.impaCode,
          unit: found.unit,
          currency: found.currency || '₺',
        });
        setManualBarcode('');
      } else {
        FeedbackService.playError();
        setSearchQuery(cleanCode);
        setSearchModalVisible(true);
        showToast({ message: 'Barkod doğrudan eşleşmedi, arama ekranı açıldı.', type: 'info' });
      }
    } catch {
      FeedbackService.playError();
      setSearchQuery(cleanCode);
      setSearchModalVisible(true);
      showToast({ message: 'Barkod bulunamadı, listeden seçebilirsiniz.', type: 'info' });
    }
  };

  useBarcode(
    handleProductBarcodeScan,
    !searchModalVisible && !cameraMode && !warehouseModalVisible && !reasonModalVisible
  );

  const handleSelectSearchItem = (item: StockOnHandSearchItemDto) => {
    FeedbackService.playLightImpact();
    setSelectedStock({
      id: item.stockId,
      stockCode: item.stockCode || '-',
      stockName: item.stockName || item.stockNameTr || '-',
      stockNameTr: item.stockNameTr,
      impaCode: item.impaCode,
      unit: item.unit,
      currency: item.currency || '₺',
    });
    setSearchModalVisible(false);
  };

  const handleModeChange = (nextMode: StockAdjustMode) => {
    const currentQty = snapshot?.qty ?? 0;
    const curInput = parseDecimal(inputQtyText);
    if ((nextMode === 'ADD' || nextMode === 'SUBTRACT') && curInput === currentQty) {
      setInputQtyText('');
    } else if (nextMode === 'SET' && inputQtyText.trim() === '' && snapshot?.hasExisting) {
      setInputQtyText(Number(snapshot.qty || 0).toFixed(2));
    }
    setAdjustMode(nextMode);
  };

  const handleQuickStep = (deltaStep: number) => {
    const curVal = inputQtyText.trim() === '' ? (adjustMode === 'SET' ? (snapshot?.qty ?? 0) : 0) : parseDecimal(inputQtyText);
    const nextVal = Math.max(0, Number((curVal + deltaStep).toFixed(2)));
    setInputQtyText(String(nextVal));
  };

  // Canlı önizleme hesaplamaları
  const preview = useMemo(() => {
    const currentQty = snapshot?.qty ?? 0;
    const inputQty = parseDecimal(inputQtyText);
    const reservedQty = parseDecimal(reservedQtyText);
    const unitPrice = parseDecimal(unitPriceText);

    let newQty = currentQty;
    if (adjustMode === 'SET') newQty = inputQtyText.trim() === '' ? currentQty : inputQty;
    else if (adjustMode === 'ADD') newQty = currentQty + inputQty;
    else if (adjustMode === 'SUBTRACT') newQty = currentQty - inputQty;

    const delta = newQty - currentQty;
    const available = newQty - reservedQty;
    const totalValue = newQty * unitPrice;

    let warning = '';
    if (newQty < 0) {
      warning = "Yeni stok miktarı 0'dan küçük olamaz.";
    } else if (reservedQty < 0) {
      warning = "Rezerve miktar 0'dan küçük olamaz.";
    } else if (newQty < reservedQty) {
      warning = `Yeni miktar (${formatTr(newQty)}), rezerve miktardan (${formatTr(reservedQty)}) küçük olamaz.`;
    }

    return { currentQty, inputQty, newQty, delta, reservedQty, available, unitPrice, totalValue, warning };
  }, [snapshot?.qty, adjustMode, inputQtyText, reservedQtyText, unitPriceText]);

  const currency = selectedStock?.currency || snapshot?.currency || '₺';
  const unitLabel = selectedStock?.unit || snapshot?.unit || 'ADET';
  const selectedReasonLabel =
    STOCK_ADJUST_REASONS.find((r) => r.value === reasonCode)?.label || 'Seçiniz...';

  const handleSave = async () => {
    if (!warehouseId || warehouseId <= 0) {
      showToast({ message: 'Lütfen bir depo seçiniz.', type: 'error' });
      return;
    }
    if (!selectedStock || selectedStock.id <= 0) {
      showToast({ message: 'Lütfen bir ürün / stok seçiniz.', type: 'error' });
      return;
    }
    if (inputQtyText.trim() === '') {
      FeedbackService.playError();
      showToast({ message: 'Lütfen miktar giriniz.', type: 'error' });
      return;
    }

    const inputQty = parseDecimal(inputQtyText);
    if ((adjustMode === 'ADD' || adjustMode === 'SUBTRACT') && inputQty <= 0) {
      FeedbackService.playError();
      showToast({
        message:
          adjustMode === 'ADD'
            ? "Artırılacak miktar 0'dan büyük olmalıdır."
            : "Azaltılacak miktar 0'dan büyük olmalıdır.",
        type: 'error',
      });
      return;
    }

    if (preview.warning) {
      FeedbackService.playError();
      showToast({ message: preview.warning, type: 'error' });
      return;
    }

    if (!reasonCode) {
      FeedbackService.playError();
      showToast({ message: 'Lütfen düzeltme nedenini seçiniz.', type: 'error' });
      setReasonModalVisible(true);
      return;
    }

    if (reasonCode === 'OTHER' && !remarks.trim()) {
      FeedbackService.playError();
      showToast({
        message: "'Diğer' düzeltme nedeni seçildiğinde açıklama girilmesi zorunludur.",
        type: 'error',
      });
      return;
    }

    const cleanBatch = batchNo.trim();
    const cleanSerial = serialNo.trim();
    let effectiveSohId = snapshot?.stockOnHandId || 0;
    if (effectiveSohId > 0 && (cleanBatch !== snapshotBatchNo || cleanSerial !== snapshotSerialNo)) {
      effectiveSohId = 0;
    }

    setSaving(true);
    try {
      const res = await adjustStockOnHand({
        stockOnHandId: effectiveSohId,
        stockId: selectedStock.id,
        warehouseId,
        adjustMode,
        inputQty,
        reservedQty: parseDecimal(reservedQtyText),
        unitPrice: parseDecimal(unitPriceText),
        batchNo: cleanBatch || null,
        serialNo: cleanSerial || null,
        location: location.trim() || null,
        reasonCode,
        remarks: remarks.trim() || null,
      });

      FeedbackService.playSuccess();
      showToast({
        message: res.message || 'Stok düzeltmesi kaydedildi.',
        type: 'success',
      });
      await loadSnapshot(selectedStock.id, warehouseId, adjustMode);
    } catch (err: any) {
      FeedbackService.playError();
      showToast({
        message: err?.message || 'Stok düzeltmesi kaydedilemedi.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const inputQtyLabel =
    adjustMode === 'ADD'
      ? 'Artırılacak Miktar (+)'
      : adjustMode === 'SUBTRACT'
      ? 'Azaltılacak Miktar (-)'
      : 'Yeni Net Miktar';

  return (
    <View style={styles.container}>
      <TopAppBar
        title="Stok Düzelt / Ekle"
        onBack={() => navigation.goBack()}
        actionIcon="camera"
        onAction={() => setCameraMode('product')}
      />

      <SafeKeyboardScrollView contentContainerStyle={styles.scrollContent} extraHeight={100}>
        {/* Depo Seçici */}
        <TouchableOpacity
          style={styles.warehouseCard}
          onPress={() => setWarehouseModalVisible(true)}
          activeOpacity={0.8}
        >
          <View style={styles.warehouseLeft}>
            <View style={styles.warehouseIconBox}>
              <CustomIcon name="warehouse" size={18} color={Colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldCaption}>DEPO *</Text>
              <Text style={styles.warehouseNameText} numberOfLines={1}>
                {warehouseName}
              </Text>
            </View>
          </View>
          <CustomIcon name="chevron-down" size={18} color={Colors.outline} />
        </TouchableOpacity>

        {/* Ürün Seçimi / Barkod Okutma */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Ürün / Stok Kartı *</Text>

          <View style={styles.scanRow}>
            <View style={styles.barcodeInputWrap}>
              <CustomIcon name="barcode-scan" size={18} color={Colors.outline} />
              <TextInput
                style={styles.barcodeInput}
                value={manualBarcode}
                onChangeText={setManualBarcode}
                placeholder="Barkod veya stok kodu okutun..."
                placeholderTextColor={Colors.outline}
                returnKeyType="search"
                onSubmitEditing={() => handleProductBarcodeScan(manualBarcode)}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {manualBarcode.length > 0 && (
                <TouchableOpacity onPress={() => handleProductBarcodeScan(manualBarcode)}>
                  <CustomIcon name="magnify" size={18} color={Colors.primary} />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setCameraMode('product')}
              activeOpacity={0.75}
            >
              <CustomIcon name="camera" size={20} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, styles.searchBtnPrimary]}
              onPress={() => {
                setSearchQuery('');
                setSearchModalVisible(true);
              }}
              activeOpacity={0.75}
            >
              <CustomIcon name="magnify" size={20} color={Colors.onPrimary} />
            </TouchableOpacity>
          </View>

          {selectedStock ? (
            <View style={styles.selectedStockCard}>
              <View style={styles.selectedStockTop}>
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{selectedStock.stockCode}</Text>
                </View>
                {selectedStock.impaCode ? (
                  <View style={styles.impaBadge}>
                    <Text style={styles.impaBadgeText}>IMPA: {selectedStock.impaCode}</Text>
                  </View>
                ) : null}
                <View style={{ flex: 1 }} />
                <TouchableOpacity
                  onPress={() => {
                    setSelectedStock(null);
                    setSnapshot(null);
                    setInputQtyText('');
                  }}
                >
                  <Text style={styles.changeStockText}>Değiştir</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.selectedStockName}>{selectedStock.stockName}</Text>
              {selectedStock.stockNameTr && selectedStock.stockNameTr !== selectedStock.stockName ? (
                <Text style={styles.selectedStockSub}>{selectedStock.stockNameTr}</Text>
              ) : null}

              {/* Snapshot Banner */}
              {snapshotLoading ? (
                <View style={styles.snapshotBannerInfo}>
                  <ActivityIndicator size="small" color={Colors.primary} />
                  <Text style={styles.snapshotBannerText}>Depo bakiyesi yükleniyor...</Text>
                </View>
              ) : snapshot ? (
                <View
                  style={
                    snapshot.hasExisting ? styles.snapshotBannerInfo : styles.snapshotBannerWarn
                  }
                >
                  <CustomIcon
                    name={snapshot.hasExisting ? 'information' : 'alert-circle-outline'}
                    size={16}
                    color={snapshot.hasExisting ? Colors.primary : Colors.pendingText}
                  />
                  <Text
                    style={[
                      styles.snapshotBannerText,
                      !snapshot.hasExisting && { color: Colors.pendingText },
                    ]}
                  >
                    {snapshot.hasExisting
                      ? `Seçili depoda mevcut bakiye: ${formatTr(snapshot.qty)} ${unitLabel} (Rezerve: ${formatTr(snapshot.reservedQty)}). İşlem mevcut kayıt üzerinde düzeltme olarak uygulanacak.`
                      : 'Seçili depoda bu ürün için henüz bakiye yok (0,00). Yeni stok bakiyesi ve ilk hareket oluşturulacak.'}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <TouchableOpacity
              style={styles.emptyProductPrompt}
              onPress={() => {
                setSearchQuery('');
                setSearchModalVisible(true);
              }}
              activeOpacity={0.75}
            >
              <CustomIcon name="magnify" size={24} color={Colors.primary} />
              <Text style={styles.emptyProductText}>
                Ürün seçmek için dokunun veya barkod okutun
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Düzeltme Yöntemi + Miktar Girişi */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Düzeltme Yöntemi *</Text>
          <View style={styles.modeGroup}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                adjustMode === 'SET' && styles.modeBtnSetActive,
              ]}
              onPress={() => handleModeChange('SET')}
              activeOpacity={0.8}
            >
              <CustomIcon
                name="equal"
                size={14}
                color={adjustMode === 'SET' ? '#FFF' : Colors.primary}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  adjustMode === 'SET' && styles.modeBtnTextActive,
                ]}
              >
                Yeni Net
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeBtn,
                adjustMode === 'ADD' && styles.modeBtnAddActive,
              ]}
              onPress={() => handleModeChange('ADD')}
              activeOpacity={0.8}
            >
              <CustomIcon
                name="plus"
                size={14}
                color={adjustMode === 'ADD' ? '#FFF' : Colors.success}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  { color: Colors.success },
                  adjustMode === 'ADD' && styles.modeBtnTextActive,
                ]}
              >
                Artır (+)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeBtn,
                adjustMode === 'SUBTRACT' && styles.modeBtnSubActive,
              ]}
              onPress={() => handleModeChange('SUBTRACT')}
              activeOpacity={0.8}
            >
              <CustomIcon
                name="minus"
                size={14}
                color={adjustMode === 'SUBTRACT' ? '#FFF' : Colors.error}
              />
              <Text
                style={[
                  styles.modeBtnText,
                  { color: Colors.error },
                  adjustMode === 'SUBTRACT' && styles.modeBtnTextActive,
                ]}
              >
                Azalt (-)
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>
            {inputQtyLabel} *
          </Text>
          <View style={styles.qtyInputRow}>
            <TextInput
              style={styles.qtyInput}
              value={inputQtyText}
              onChangeText={setInputQtyText}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={Colors.outline}
              selectTextOnFocus
            />
            <View style={styles.unitAddon}>
              <Text style={styles.unitAddonText}>{unitLabel}</Text>
            </View>
          </View>

          {/* Hızlı adım butonları */}
          <View style={styles.quickStepRow}>
            {[-1, 1, 5, 10].map((step) => (
              <TouchableOpacity
                key={step}
                style={styles.quickStepBtn}
                onPress={() => handleQuickStep(step)}
                activeOpacity={0.75}
              >
                <Text style={styles.quickStepText}>{step > 0 ? `+${step}` : step}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Canlı Fark Önizleme Bandı */}
        <View style={styles.previewStrip}>
          <View style={styles.previewGrid}>
            <View style={styles.statPill}>
              <Text style={styles.statLbl}>MEVCUT</Text>
              <Text style={[styles.statVal, { color: Colors.secondary }]}>
                {formatTr(preview.currentQty)}
              </Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statLbl}>FARK (HAREKET)</Text>
              <Text
                style={[
                  styles.statVal,
                  {
                    color:
                      preview.delta > 0
                        ? Colors.success
                        : preview.delta < 0
                        ? Colors.error
                        : Colors.outline,
                  },
                ]}
              >
                {preview.delta > 0 ? `+${formatTr(preview.delta)}` : formatTr(preview.delta)}
              </Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statLbl}>YENİ MİKTAR</Text>
              <Text style={[styles.statVal, { color: Colors.primary }]}>
                {formatTr(preview.newQty)}
              </Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statLbl}>REZERVE</Text>
              <Text style={[styles.statVal, { color: Colors.warning }]}>
                {formatTr(preview.reservedQty)}
              </Text>
            </View>
            <View style={styles.statPill}>
              <Text style={styles.statLbl}>KULLANILABİLİR</Text>
              <Text
                style={[
                  styles.statVal,
                  { color: preview.available > 0 ? Colors.success : Colors.error },
                ]}
              >
                {formatTr(preview.available)}
              </Text>
            </View>
          </View>

          {preview.warning ? (
            <View style={styles.previewWarnBox}>
              <CustomIcon name="alert-octagon" size={16} color={Colors.error} />
              <Text style={styles.previewWarnText}>{preview.warning}</Text>
            </View>
          ) : null}
        </View>

        {/* Düzeltme Nedeni ve Açıklama */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Düzeltme Nedeni *</Text>
          <TouchableOpacity
            style={styles.selectBox}
            onPress={() => setReasonModalVisible(true)}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.selectBoxText,
                !reasonCode && { color: Colors.outline },
              ]}
            >
              {selectedReasonLabel}
            </Text>
            <CustomIcon name="chevron-down" size={18} color={Colors.outline} />
          </TouchableOpacity>

          <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>
            Açıklama / Not {reasonCode === 'OTHER' ? <Text style={{ color: Colors.error }}>*</Text> : null}
          </Text>
          <TextInput
            style={styles.textInput}
            value={remarks}
            onChangeText={setRemarks}
            maxLength={500}
            placeholder="Düzeltme hakkında kısa not (İsteğe bağlı / 'Diğer' için zorunlu)..."
            placeholderTextColor={Colors.outline}
            multiline
          />
        </View>

        {/* Maliyet, Rezerve ve Lokasyon Bilgileri (Katlanabilir) */}
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.collapseHeader}
            onPress={() => setShowDetails((prev) => !prev)}
            activeOpacity={0.75}
          >
            <View style={{ flex: 1 }}>
              <View style={styles.collapseTitleRow}>
                <CustomIcon name="layers-outline" size={16} color={Colors.primary} />
                <Text style={styles.sectionTitleNoMargin}>
                  Maliyet, Rezerve ve Lokasyon Bilgileri
                </Text>
              </View>
              {!showDetails ? (
                <Text style={styles.collapseSummary} numberOfLines={1}>
                  Maliyet: {formatTr(preview.unitPrice)} {currency} • Rezerve: {formatTr(preview.reservedQty)} • Raf: {location || '-'}
                </Text>
              ) : null}
            </View>
            <CustomIcon
              name={showDetails ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={Colors.outline}
            />
          </TouchableOpacity>

          {showDetails ? (
            <View style={styles.detailsBody}>
              <View style={styles.twoColRow}>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Birim Maliyet ({currency})</Text>
                  <TextInput
                    style={[styles.textInput, styles.monoRightInput]}
                    value={unitPriceText}
                    onChangeText={setUnitPriceText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={Colors.outline}
                  />
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Rezerve Miktar</Text>
                  <TextInput
                    style={[styles.textInput, styles.monoRightInput]}
                    value={reservedQtyText}
                    onChangeText={setReservedQtyText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={Colors.outline}
                  />
                </View>
              </View>

              <View style={[styles.twoColRow, { marginTop: Spacing.md }]}>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Raf / Lokasyon</Text>
                  <View style={styles.locInputRow}>
                    <TextInput
                      style={[styles.textInput, { flex: 1 }]}
                      value={location}
                      onChangeText={setLocation}
                      maxLength={50}
                      placeholder="Örn: A-01-2"
                      placeholderTextColor={Colors.outline}
                      autoCapitalize="characters"
                    />
                    <TouchableOpacity
                      style={styles.miniCamBtn}
                      onPress={() => setCameraMode('location')}
                    >
                      <CustomIcon name="camera" size={16} color={Colors.primary} />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Yeni Toplam Değer</Text>
                  <View style={styles.readonlyValBox}>
                    <Text style={styles.readonlyValText}>
                      {formatTr(preview.totalValue)} {currency}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={[styles.twoColRow, { marginTop: Spacing.md }]}>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Batch No</Text>
                  <TextInput
                    style={styles.textInput}
                    value={batchNo}
                    onChangeText={setBatchNo}
                    maxLength={50}
                    placeholder="Parti / Batch No"
                    placeholderTextColor={Colors.outline}
                  />
                </View>
                <View style={styles.halfCol}>
                  <Text style={styles.fieldLabel}>Seri No</Text>
                  <TextInput
                    style={styles.textInput}
                    value={serialNo}
                    onChangeText={setSerialNo}
                    maxLength={50}
                    placeholder="Seri No"
                    placeholderTextColor={Colors.outline}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </View>

        {/* Alt Aksiyon Butonları */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => navigation.goBack()}
            disabled={saving}
            activeOpacity={0.8}
          >
            <Text style={styles.cancelBtnText}>İptal</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.saveBtn,
              (saving || Boolean(preview.warning) || !selectedStock) && styles.saveBtnDisabled,
            ]}
            onPress={handleSave}
            disabled={saving || Boolean(preview.warning) || !selectedStock}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <CustomIcon name="content-save" size={18} color="#FFF" />
                <Text style={styles.saveBtnText}>Kaydet</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </SafeKeyboardScrollView>

      {/* Depo Seçim Modalı */}
      <Modal
        visible={warehouseModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setWarehouseModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Depo Seçiniz</Text>
              <TouchableOpacity onPress={() => setWarehouseModalVisible(false)}>
                <CustomIcon name="close" size={22} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={warehouses}
              keyExtractor={(w) => String(w.id)}
              renderItem={({ item }) => {
                const isSelected = item.id === warehouseId;
                return (
                  <TouchableOpacity
                    style={[styles.modalRow, isSelected && styles.modalRowActive]}
                    onPress={() => {
                      setWarehouseId(item.id);
                      setWarehouseName(item.warehouseName || item.warehouseCode || `Depo #${item.id}`);
                      setWarehouseModalVisible(false);
                    }}
                  >
                    <CustomIcon
                      name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                      size={20}
                      color={isSelected ? Colors.primary : Colors.outline}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalRowTitle}>
                        {item.warehouseName || item.warehouseCode || `Depo #${item.id}`}
                      </Text>
                      {item.warehouseCode ? (
                        <Text style={styles.modalRowSub}>{item.warehouseCode}</Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Düzeltme Nedeni Modalı */}
      <Modal
        visible={reasonModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReasonModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Düzeltme Nedeni</Text>
              <TouchableOpacity onPress={() => setReasonModalVisible(false)}>
                <CustomIcon name="close" size={22} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={STOCK_ADJUST_REASONS}
              keyExtractor={(r) => r.value}
              renderItem={({ item }) => {
                const isSelected = item.value === reasonCode;
                return (
                  <TouchableOpacity
                    style={[styles.modalRow, isSelected && styles.modalRowActive]}
                    onPress={() => {
                      setReasonCode(item.value);
                      setReasonModalVisible(false);
                    }}
                  >
                    <CustomIcon
                      name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                      size={20}
                      color={isSelected ? Colors.primary : Colors.outline}
                    />
                    <Text style={styles.modalRowTitle}>{item.label}</Text>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Ürün Arama Modalı */}
      <Modal
        visible={searchModalVisible}
        transparent
        animationType="slide"
        onShow={() => setTimeout(() => searchInputRef.current?.focus(), 100)}
        onRequestClose={() => setSearchModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Ürün / Stok Kartı Ara</Text>
              <TouchableOpacity onPress={() => setSearchModalVisible(false)}>
                <CustomIcon name="close" size={22} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>

            <View style={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm }}>
              <SearchBar
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Stok kodu, ürün adı, IMPA veya barkod..."
              />
            </View>

            <FlatList
              data={searchResults}
              keyExtractor={(it) => String(it.stockId)}
              contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg }}
              renderItem={({ item }) => {
                const hasExisting = item.existingSohId !== null && item.existingSohId !== undefined;
                return (
                  <TouchableOpacity
                    style={styles.searchItemCard}
                    onPress={() => handleSelectSearchItem(item)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.searchItemTop}>
                      <View style={styles.codeBadge}>
                        <Text style={styles.codeBadgeText}>{item.stockCode || '-'}</Text>
                      </View>
                      <View
                        style={[
                          styles.qtyStatusBadge,
                          hasExisting ? styles.qtyStatusBadgeOk : styles.qtyStatusBadgeEmpty,
                        ]}
                      >
                        <Text
                          style={[
                            styles.qtyStatusBadgeText,
                            !hasExisting && { color: Colors.pendingText },
                          ]}
                        >
                          {hasExisting
                            ? `Mevcut: ${formatTr(item.currentQty)} ${item.unit || ''}`
                            : 'Depoda Yok (0,00)'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.searchItemName} numberOfLines={2}>
                      {item.stockName || item.stockNameTr || '-'}
                    </Text>
                    {(item.stockNameTr && item.stockNameTr !== item.stockName) || item.impaCode ? (
                      <Text style={styles.searchItemSub} numberOfLines={1}>
                        {[
                          item.stockNameTr && item.stockNameTr !== item.stockName
                            ? item.stockNameTr
                            : null,
                          item.impaCode ? `IMPA: ${item.impaCode}` : null,
                        ]
                          .filter(Boolean)
                          .join(' | ')}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                !searchLoading ? (
                  <View style={styles.searchEmptyBox}>
                    <Text style={styles.searchEmptyText}>Eşleşen stok kartı bulunamadı</Text>
                  </View>
                ) : null
              }
              ListFooterComponent={
                searchLoading ? (
                  <View style={{ paddingVertical: Spacing.md }}>
                    <ActivityIndicator size="small" color={Colors.primary} />
                  </View>
                ) : searchHasMore ? (
                  <TouchableOpacity
                    style={styles.loadMoreBtn}
                    onPress={() => fetchSearchResults(debouncedSearch, searchPage + 1, true)}
                  >
                    <Text style={styles.loadMoreText}>Daha Fazla Yükle</Text>
                  </TouchableOpacity>
                ) : null
              }
            />
          </View>
        </View>
      </Modal>

      {/* Kamera Tarayıcı */}
      <CameraScannerModal
        visible={cameraMode !== null}
        onClose={() => setCameraMode(null)}
        title={cameraMode === 'location' ? 'Raf / Lokasyon QR Tarama' : 'Ürün Barkod / QR Tarama'}
        onScan={(code) => {
          const activeMode = cameraMode;
          setCameraMode(null);
          if (activeMode === 'location') {
            setLocation(code.trim().toUpperCase());
          } else {
            handleProductBarcodeScan(code);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: Spacing.md,
    paddingBottom: 40,
    gap: Spacing.md,
  },
  warehouseCard: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...Shadow.sm,
  },
  warehouseLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  warehouseIconBox: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.outline,
    letterSpacing: 0.5,
  },
  warehouseNameText: {
    ...Typography.bodyMd,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  card: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    ...Shadow.sm,
  },
  sectionTitle: {
    ...Typography.labelLg,
    color: Colors.onSurface,
    marginBottom: Spacing.sm,
  },
  sectionTitleNoMargin: {
    ...Typography.labelLg,
    color: Colors.onSurface,
  },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  barcodeInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.sm,
    height: 44,
  },
  barcodeInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.onSurface,
    paddingVertical: 0,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnPrimary: {
    backgroundColor: Colors.primary,
  },
  selectedStockCard: {
    marginTop: Spacing.md,
    backgroundColor: '#F0F6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
  },
  selectedStockTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: 4,
  },
  codeBadge: {
    backgroundColor: Colors.primaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
  },
  codeBadgeText: {
    ...Typography.dataMono,
    fontSize: 12,
    color: Colors.primary,
    fontWeight: '700',
  },
  impaBadge: {
    backgroundColor: Colors.secondaryContainer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
  },
  impaBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.onSecondaryContainer,
  },
  changeStockText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  selectedStockName: {
    ...Typography.bodyMd,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  selectedStockSub: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  snapshotBannerInfo: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#E0F2FE',
    borderRadius: BorderRadius.xs,
    padding: Spacing.sm,
  },
  snapshotBannerWarn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: Colors.pendingBg,
    borderRadius: BorderRadius.xs,
    padding: Spacing.sm,
  },
  snapshotBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: Colors.primary,
    fontWeight: '500',
  },
  emptyProductPrompt: {
    marginTop: Spacing.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.outlineVariant,
    borderRadius: BorderRadius.sm,
    paddingVertical: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surfaceContainerLow,
  },
  emptyProductText: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    fontWeight: '600',
  },
  modeGroup: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
    borderWidth: 1.5,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainerLowest,
  },
  modeBtnSetActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  modeBtnAddActive: {
    backgroundColor: Colors.success,
    borderColor: Colors.success,
  },
  modeBtnSubActive: {
    backgroundColor: Colors.error,
    borderColor: Colors.error,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  fieldLabel: {
    ...Typography.labelMd,
    color: Colors.onSurfaceVariant,
    marginBottom: 4,
  },
  qtyInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceContainerLowest,
    height: 48,
  },
  qtyInput: {
    flex: 1,
    ...Typography.dataMono,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: Spacing.md,
    color: Colors.onSurface,
  },
  unitAddon: {
    backgroundColor: Colors.surfaceContainer,
    height: '100%',
    paddingHorizontal: Spacing.md,
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: Colors.outlineVariant,
  },
  unitAddonText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onSurfaceVariant,
  },
  quickStepRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  quickStepBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: BorderRadius.xs,
    backgroundColor: Colors.secondaryContainer,
    alignItems: 'center',
  },
  quickStepText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  previewStrip: {
    backgroundColor: Colors.surfaceContainerLow,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  previewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  statPill: {
    flexGrow: 1,
    minWidth: '30%',
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  statLbl: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.outline,
  },
  statVal: {
    ...Typography.dataMono,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  previewWarnBox: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.errorContainer,
    padding: Spacing.sm,
    borderRadius: BorderRadius.xs,
  },
  previewWarnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.onErrorContainer,
  },
  selectBox: {
    height: 44,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainerLowest,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectBoxText: {
    ...Typography.bodyMd,
    color: Colors.onSurface,
    flex: 1,
  },
  textInput: {
    minHeight: 42,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainerLowest,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    fontSize: 14,
    color: Colors.onSurface,
  },
  monoRightInput: {
    ...Typography.dataMono,
    textAlign: 'right',
  },
  collapseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collapseTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  collapseSummary: {
    fontSize: 11,
    color: Colors.onSurfaceVariant,
    marginTop: 3,
  },
  detailsBody: {
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceContainer,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfCol: {
    flex: 1,
  },
  locInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  miniCamBtn: {
    width: 40,
    height: 42,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readonlyValBox: {
    minHeight: 42,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainer,
    paddingHorizontal: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  readonlyValText: {
    ...Typography.dataMono,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  cancelBtn: {
    flex: 1,
    height: 50,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    ...Typography.labelLg,
    color: Colors.onSurfaceVariant,
  },
  saveBtn: {
    flex: 2,
    height: 50,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.success,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...Shadow.card,
  },
  saveBtnDisabled: {
    backgroundColor: Colors.outline,
    opacity: 0.7,
  },
  saveBtnText: {
    ...Typography.labelLg,
    fontSize: 16,
    color: '#FFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
    maxHeight: '75%',
    paddingBottom: Spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceContainer,
  },
  modalTitle: {
    ...Typography.headlineSm,
    fontSize: 17,
    color: Colors.onSurface,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceContainerLow,
  },
  modalRowActive: {
    backgroundColor: '#F0F6FF',
  },
  modalRowTitle: {
    ...Typography.bodyMd,
    color: Colors.onSurface,
    fontWeight: '600',
  },
  modalRowSub: {
    ...Typography.bodySm,
    color: Colors.outline,
  },
  searchItemCard: {
    backgroundColor: Colors.surfaceContainerLow,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  searchItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
    marginBottom: 4,
  },
  qtyStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
  },
  qtyStatusBadgeOk: {
    backgroundColor: Colors.success,
  },
  qtyStatusBadgeEmpty: {
    backgroundColor: Colors.warningContainer,
  },
  qtyStatusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  searchItemName: {
    ...Typography.bodyMd,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  searchItemSub: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  searchEmptyBox: {
    paddingVertical: Spacing.xl,
    alignItems: 'center',
  },
  searchEmptyText: {
    ...Typography.bodyMd,
    color: Colors.outline,
  },
  loadMoreBtn: {
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    backgroundColor: Colors.secondaryContainer,
    borderRadius: BorderRadius.sm,
    marginTop: Spacing.xs,
  },
  loadMoreText: {
    ...Typography.labelLg,
    color: Colors.primary,
  },
});
