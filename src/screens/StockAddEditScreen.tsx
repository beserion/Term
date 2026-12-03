import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CustomIcon } from '../components/CustomIcon';
import { TopAppBar } from '../components/TopAppBar';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';
import { useBarcode } from '../hooks/useBarcode';
import {
  addStock,
  updateStock,
  updateStockShelfAddress,
  printLabel,
  getStocks,
  getWarehouses,
  resolveEffectiveStockWarehouseId,
  Warehouse,
  Stock,
  clearStocksCache,
} from '../services/inventory';
import { useUIStore } from '../store/uiStore';
import { FeedbackService } from '../services/feedback';
import { useSettingsStore } from '../store/settingsStore';
import { Modal } from 'react-native';
import { sendCpclToPrinter, executePrintJob } from '../services/printHelper';
import { CameraScannerModal } from '../components/CameraScannerModal';
import { SafeKeyboardScrollView } from '../components/SafeKeyboardScrollView';

/** Benzersiz sonraki STK kodunu üretir */
function generateNextStockCode(allStocks: Stock[]): string {
  const existingStockCodes = new Set(
    allStocks.map(s => s.stockCode?.trim().toUpperCase()).filter(Boolean)
  );

  let maxStkNum = 0;
  for (const s of allStocks) {
    const code = (s.stockCode || '').trim();
    const match = code.match(/^STK-(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num < 1000000 && num > maxStkNum) {
        maxStkNum = num;
      }
    }
  }

  let nextNum = maxStkNum > 0 ? maxStkNum + 1 : 1;
  let candidate = `STK-${String(nextNum).padStart(6, '0')}`;
  let attempts = 0;
  while (existingStockCodes.has(candidate.toUpperCase()) && attempts < 1000) {
    nextNum++;
    candidate = `STK-${String(nextNum).padStart(6, '0')}`;
    attempts++;
  }

  if (existingStockCodes.has(candidate.toUpperCase())) {
    candidate = `STK-${Date.now().toString().slice(-6)}`;
  }
  return candidate;
}

export function StockAddEditScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const showToast = useUIStore((s) => s.showToast);
  const { activePrinterId, activePrinterIp, activePrinterPort, activeWarehouseId, activeWarehouseName } = useSettingsStore();

  const existingProduct = route.params?.product as Stock | undefined;
  const initialBarcode = route.params?.barcode || '';
  const isEditMode = !!existingProduct;

  const routeWarehouseId = route.params?.warehouseId ? Number(route.params.warehouseId) : null;
  const resolvedInitialWhId = isEditMode
    ? ((existingProduct?.warehouseId && Number(existingProduct.warehouseId) > 0)
        ? Number(existingProduct.warehouseId)
        : (routeWarehouseId && routeWarehouseId > 0 ? routeWarehouseId : (activeWarehouseId && activeWarehouseId > 0 ? activeWarehouseId : 1)))
    : (routeWarehouseId && routeWarehouseId > 0
        ? routeWarehouseId
        : (activeWarehouseId && activeWarehouseId > 0 ? activeWarehouseId : 1));

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number>(resolvedInitialWhId);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [showWarehousePicker, setShowWarehousePicker] = useState(false);

  const [barcode, setBarcode] = useState(existingProduct?.barCode || initialBarcode);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [stockCode, setStockCode] = useState(existingProduct?.stockCode || '');
  const [stockName, setStockName] = useState(existingProduct?.stockName || '');
  const [stockNameTr, setStockNameTr] = useState(existingProduct?.stockNameTr || '');
  const [brand, setBrand] = useState(existingProduct?.brand || '');
  const [model, setModel] = useState(existingProduct?.model || '');
  const [unit, setUnit] = useState(existingProduct?.unit || 'PCS');
  const [shelfAddress, setShelfAddress] = useState(existingProduct?.shelfAddress || '');
  const [qty, setQty] = useState(existingProduct?.qty !== undefined ? String(existingProduct.qty) : '0');
  const [impaCode, setImpaCode] = useState(existingProduct?.impaCode || '');
  const [description, setDescription] = useState(existingProduct?.description || existingProduct?.remarks || '');

  const [saving, setSaving] = useState(false);

  // Depo listesini yükle
  useEffect(() => {
    (async () => {
      try {
        const whList = await getWarehouses();
        if (Array.isArray(whList)) {
          setWarehouses(whList);
        }
      } catch {
        // Depo listesi alınamazsa seçili / varsayılan ID (1) ile devam edilir
      }
    })();
  }, []);

  // Yeni stok kartı oluştururken stok kodu boşsa arka planda sıradaki kodu hazırla
  useEffect(() => {
    if (!isEditMode && !stockCode) {
      (async () => {
        try {
          const allStocks = await getStocks();
          const nextCode = generateNextStockCode(allStocks);
          setStockCode(nextCode);
        } catch (e) {
          // Sessiz geç, kaydederken tekrar denenecek
        }
      })();
    }
  }, [isEditMode]);

  // Zebra DataWedge okuyucu entegrasyonu
  useBarcode((scannedBarcode) => {
    setBarcode(scannedBarcode.trim());
    FeedbackService.playLightImpact();
    showToast({ message: 'Barkod okundu: ' + scannedBarcode, type: 'success' });
  }, true);

  const handleSave = async () => {
    if (!stockName.trim()) {
      showToast({ message: 'Lütfen stok adını girin.', type: 'error' });
      return;
    }

    setSaving(true);
    try {
      let finalBarcode = barcode.trim();
      let finalStockCode = stockCode.trim();

      // Yalnızca yeni stok kartı eklenirken barkod veya stok kodu boşsa sistem otomatik üretir
      if (!isEditMode) {
        let allStocks: Stock[] = [];
        try {
          allStocks = await getStocks();
        } catch (err) {
          console.warn('Mevcut stoklar getirilemedi:', err);
        }

        // 1. Yeni üründe barkod boşsa otomatik üret
        if (!finalBarcode) {
          const existingBarcodes = new Set(
            allStocks.map(s => s.barCode?.trim()).filter(Boolean)
          );
          let generated = '';
          let attempts = 0;
          do {
            const timestamp = (Date.now() + attempts).toString();
            generated = '20' + timestamp.slice(-11);
            attempts++;
          } while (existingBarcodes.has(generated) && attempts < 100);

          finalBarcode = generated || ('20' + Date.now().toString().slice(-11));
          setBarcode(finalBarcode);
          showToast({ message: 'Barkodsuz ürün için benzersiz barkod üretildi: ' + finalBarcode, type: 'info' });
        }

        // 2. Yeni üründe stok kodu boşsa otomatik üret
        if (!finalStockCode) {
          finalStockCode = generateNextStockCode(allStocks);
          setStockCode(finalStockCode);
          showToast({ message: 'Stok kodu otomatik üretildi: ' + finalStockCode, type: 'info' });
        }
      } else {
        // Düzenleme modunda: Boş bırakıldıysa eski barkod/stok kodu korunsun veya boşsa null olsun
        finalBarcode = finalBarcode || existingProduct?.barCode || '';
        finalStockCode = finalStockCode || existingProduct?.stockCode || '';
      }

      const effectiveWarehouseId =
        selectedWarehouseId && Number(selectedWarehouseId) > 0
          ? Number(selectedWarehouseId)
          : resolveEffectiveStockWarehouseId(route.params?.warehouseId);

      const payload: any = {
        id: isEditMode ? existingProduct.id : 0,
        companyId: existingProduct?.companyId || route.params?.companyId || null,
        warehouseId: effectiveWarehouseId,
        barCode: finalBarcode || null,
        stockCode: finalStockCode,
        stockName: stockName.trim(),
        stockNameTr: stockNameTr.trim() || null,
        brand: brand.trim() || null,
        model: model.trim() || null,
        unit: unit.trim() || 'PCS',
        qty: parseFloat(qty) || 0,
        shelfAddress: shelfAddress.trim() || null,
        impaCode: impaCode.trim() || null,
        description: description.trim() || null,
        photoUrl: existingProduct?.photoUrl || existingProduct?.photo || existingProduct?.imageUrl || null,
      };

      let result;
      if (isEditMode) {
        try {
          result = await updateStock(payload);
        } catch (upErr: any) {
          // Eğer genel updateStock hata verirse ve raf adresi değiştirildiyse, UpdateShelf'i doğrudan çağır
          if (shelfAddress.trim() !== (existingProduct.shelfAddress || '').trim()) {
            await updateStockShelfAddress(existingProduct.id, shelfAddress.trim());
          } else {
            throw upErr;
          }
        }
        // Raf adresi değiştiyse raf konumunu doğrudan da doğrula
        if (shelfAddress.trim() && shelfAddress.trim() !== (existingProduct.shelfAddress || '').trim()) {
          try {
            await updateStockShelfAddress(existingProduct.id, shelfAddress.trim());
          } catch (shErr) {}
        }
        clearStocksCache();
        FeedbackService.playSuccess();
        showToast({ message: 'Stok kartı başarıyla güncellendi.', type: 'success' });
      } else {
        result = await addStock(payload);
        clearStocksCache();
        FeedbackService.playSuccess();
        showToast({ message: 'Stok kartı başarıyla eklendi.', type: 'success' });
      }

      // Aktif yazıcı varsa etiket yazdırmak isteyip istemediğini sor
      if (activePrinterId) {
        const codeToPrint = payload.barCode || payload.stockCode || String(result?.id || existingProduct?.id || '0');
        Alert.alert(
          'Etiket Yazdır',
          'Ürün kaydedildi. Barkod etiketi yazdırmak ister misiniz?',
          [
            {
              text: 'Hayır',
              onPress: () => navigation.goBack(),
              style: 'cancel',
            },
            {
              text: 'Yazdır',
              onPress: async () => {
                try {
                  await executePrintJob({
                    printerId: activePrinterId,
                    printerIp: activePrinterIp,
                    printerPort: activePrinterPort,
                    barcode: codeToPrint,
                    stockCode: payload.stockCode || codeToPrint,
                    title: stockName || 'BLUEHUB STOK ETİKETİ',
                    impaCode: payload.impaCode,
                    shelfAddress: payload.shelfAddress,
                    quantity: 1,
                  });
                  showToast({ message: 'Etiket yazıcıya gönderildi.', type: 'success' });
                } catch (printErr: any) {
                  showToast({ message: 'Etiket yazdırma hatası: ' + printErr.message, type: 'error' });
                } finally {
                  navigation.goBack();
                }
              },
            },
          ],
          { cancelable: false }
        );
      } else {
        navigation.goBack();
      }
    } catch (err: any) {
      console.error(err);
      FeedbackService.playError();
      showToast({ message: 'Kaydetme başarısız: ' + (err.message || 'Bilinmeyen hata'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const scrollRef = React.useRef<ScrollView>(null);
  const scrollTo = (y: number) => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y, animated: true });
    }, 150);
  };

  return (
    <View style={styles.container}>
      <TopAppBar
        title={isEditMode ? 'Stok Kartı Düzenle' : 'Yeni Stok Kartı Ekle'}
        onBack={() => navigation.goBack()}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <SafeKeyboardScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]}
          extraHeight={100}
        >
          {saving && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color={Colors.primary} />
              <Text style={styles.loadingText}>Kaydediliyor...</Text>
            </View>
          )}

          <View style={styles.card}>
            {/* Depo Seçimi (Varsayılan: Seçili depo veya ID = 1) */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>DEPO (SEÇİLMEZSE VARSAYILAN ID: 1)</Text>
              <TouchableOpacity
                style={styles.warehouseSelectBtn}
                onPress={() => setShowWarehousePicker(true)}
                activeOpacity={0.7}
              >
                <CustomIcon name="warehouse" size={18} color={Colors.primary} />
                <Text style={styles.warehouseSelectText} numberOfLines={1}>
                  {warehouses.find((w) => w.id === selectedWarehouseId)?.warehouseName ||
                    (selectedWarehouseId === activeWarehouseId && activeWarehouseName
                      ? activeWarehouseName
                      : `Varsayılan Depo (ID: ${selectedWarehouseId})`)}
                </Text>
                <View style={styles.warehouseIdBadge}>
                  <Text style={styles.warehouseIdBadgeText}>ID: {selectedWarehouseId}</Text>
                </View>
                <CustomIcon name="chevron-down" size={18} color={Colors.outline} />
              </TouchableOpacity>
            </View>

            {/* Barkod */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>BARKOD (OPSİYONEL)</Text>
              <View style={styles.barcodeInputRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Barkod okutun veya girin..."
                  placeholderTextColor={Colors.outline}
                  value={barcode}
                  onChangeText={setBarcode}
                  onFocus={() => scrollTo(0)}
                />
                <TouchableOpacity
                  style={[styles.barcodeIcon, { backgroundColor: Colors.secondaryContainer, width: 38, height: 38, borderRadius: BorderRadius.xs, alignItems: 'center', justifyContent: 'center' }]}
                  onPress={() => setShowCameraScanner(true)}
                  activeOpacity={0.7}
                >
                  <CustomIcon name="camera" size={20} color={Colors.onSecondaryContainer} />
                </TouchableOpacity>
              </View>
              <Text style={styles.infoText}>Kamera butonuna basarak veya fiziki okuyucuyla okutarak doldurabilirsiniz.</Text>
            </View>

            {/* Stok Kodu */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>STOK KODU (BOŞSA OTOMATİK ÜRETİLİR)</Text>
              <TextInput
                style={styles.input}
                placeholder="Örn: STK-005530"
                placeholderTextColor={Colors.outline}
                value={stockCode}
                onChangeText={setStockCode}
                autoCapitalize="characters"
                onFocus={() => scrollTo(60)}
              />
            </View>

            {/* Stok Adı (EN/Genel) */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>STOK ADI *</Text>
              <TextInput
                style={styles.input}
                placeholder="Örn: Anchor Chain 10mm"
                placeholderTextColor={Colors.outline}
                value={stockName}
                onChangeText={setStockName}
                onFocus={() => scrollTo(130)}
              />
            </View>

            {/* Stok Adı (TR) */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>STOK ADI (TR)</Text>
              <TextInput
                style={styles.input}
                placeholder="Örn: Çapa Zinciri 10mm"
                placeholderTextColor={Colors.outline}
                value={stockNameTr}
                onChangeText={setStockNameTr}
                onFocus={() => scrollTo(200)}
              />
            </View>

            {/* Marka & Model */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>MARKA</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Örn: Bosch"
                  placeholderTextColor={Colors.outline}
                  value={brand}
                  onChangeText={setBrand}
                  onFocus={() => scrollTo(270)}
                />
              </View>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>MODEL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Örn: GWS 9-115"
                  placeholderTextColor={Colors.outline}
                  value={model}
                  onChangeText={setModel}
                  onFocus={() => scrollTo(270)}
                />
              </View>
            </View>

            {/* Birim & Miktar */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>BİRİM</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Örn: PCS, MTR, SET"
                  placeholderTextColor={Colors.outline}
                  value={unit}
                  onChangeText={setUnit}
                  autoCapitalize="characters"
                  onFocus={() => scrollTo(340)}
                />
              </View>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>MİKTAR</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  placeholderTextColor={Colors.outline}
                  keyboardType="numeric"
                  value={qty}
                  onChangeText={setQty}
                  onFocus={() => scrollTo(340)}
                />
              </View>
            </View>

            {/* Raf Konumu & IMPA Kodu */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>RAF KONUMU</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Örn: A-01-C"
                  placeholderTextColor={Colors.outline}
                  value={shelfAddress}
                  onChangeText={setShelfAddress}
                  autoCapitalize="characters"
                  onFocus={() => scrollTo(420)}
                />
              </View>
              <View style={[styles.inputGroup, styles.flex1]}>
                <Text style={styles.label}>IMPA KODU</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Örn: 752401"
                  placeholderTextColor={Colors.outline}
                  value={impaCode}
                  onChangeText={setImpaCode}
                  keyboardType="numeric"
                  onFocus={() => scrollTo(420)}
                />
              </View>
            </View>

            {/* Açıklama */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>AÇIKLAMA</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Örn: 1 BOX / 144 PCS veya paketleme notu..."
                placeholderTextColor={Colors.outline}
                value={description}
                onChangeText={setDescription}
                multiline={true}
                numberOfLines={3}
                onFocus={() => scrollTo(490)}
              />
            </View>

            {/* Kaydet Butonu */}
            <TouchableOpacity
              style={styles.saveButton}
              activeOpacity={0.8}
              onPress={handleSave}
              disabled={saving}
            >
              <CustomIcon name="content-save" size={20} color={Colors.onPrimary} />
              <Text style={styles.saveButtonText}>Kartı Kaydet</Text>
            </TouchableOpacity>
          </View>
        </SafeKeyboardScrollView>
      </KeyboardAvoidingView>

      <CameraScannerModal
        visible={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={(scannedCode) => {
          setBarcode(scannedCode);
        }}
      />

      {/* Depo Seçim Modalı */}
      <Modal
        visible={showWarehousePicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowWarehousePicker(false)}
      >
        <View style={styles.whModalOverlay}>
          <View style={styles.whModalContainer}>
            <View style={styles.whModalHeader}>
              <Text style={styles.whModalTitle}>Depo Seçin</Text>
              <TouchableOpacity onPress={() => setShowWarehousePicker(false)} style={styles.whModalCloseBtn}>
                <CustomIcon name="close" size={22} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.whModalList}>
              {!warehouses.some((w) => w.id === 1) && (
                <TouchableOpacity
                  style={[styles.whModalItem, selectedWarehouseId === 1 && styles.whModalItemActive]}
                  onPress={() => {
                    setSelectedWarehouseId(1);
                    setShowWarehousePicker(false);
                  }}
                >
                  <CustomIcon
                    name={selectedWarehouseId === 1 ? 'radiobox-marked' : 'radiobox-blank'}
                    size={20}
                    color={selectedWarehouseId === 1 ? Colors.primary : Colors.outline}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.whModalItemName, selectedWarehouseId === 1 && { color: Colors.primary }]}>
                      Varsayılan Depo (Seçim Yok)
                    </Text>
                    <Text style={styles.whModalItemCode}>WarehouseId = 1</Text>
                  </View>
                  {selectedWarehouseId === 1 && <Text style={styles.whSelectedBadge}>SEÇİLİ</Text>}
                </TouchableOpacity>
              )}

              {warehouses.map((w) => {
                const isSelected = selectedWarehouseId === w.id;
                return (
                  <TouchableOpacity
                    key={w.id}
                    style={[styles.whModalItem, isSelected && styles.whModalItemActive]}
                    onPress={() => {
                      setSelectedWarehouseId(w.id);
                      setShowWarehousePicker(false);
                    }}
                  >
                    <CustomIcon
                      name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                      size={20}
                      color={isSelected ? Colors.primary : Colors.outline}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.whModalItemName, isSelected && { color: Colors.primary }]}>
                        {w.warehouseName || w.warehouseCode || `Depo #${w.id}`}
                      </Text>
                      <Text style={styles.whModalItemCode}>
                        ID: {w.id}{w.warehouseCode ? ` • ${w.warehouseCode}` : ''}
                      </Text>
                    </View>
                    {isSelected && <Text style={styles.whSelectedBadge}>SEÇİLİ</Text>}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: 12,
  },
  card: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    gap: 12,
    ...Shadow.card,
  },
  inputGroup: {
    gap: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: 'bold',
    color: Colors.onSurfaceVariant,
    letterSpacing: 0.5,
  },
  input: {
    height: 40,
    backgroundColor: Colors.surfaceContainerLow,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    paddingHorizontal: 12,
    fontSize: 14,
    color: Colors.onSurface,
  },
  textArea: {
    height: 68,
    textAlignVertical: 'top',
    paddingTop: 8,
  },
  barcodeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  barcodeIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.xs,
    backgroundColor: Colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: {
    fontSize: 10,
    color: Colors.outline,
    fontStyle: 'italic',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primaryContainer,
    borderRadius: BorderRadius.xs,
    height: 44,
    marginTop: 8,
  },
  saveButtonText: {
    ...Typography.labelLg,
    color: Colors.onPrimary,
    fontWeight: 'bold',
  },
  loadingOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: Colors.primary,
  },
  warehouseSelectBtn: {
    height: 42,
    backgroundColor: Colors.surfaceContainerLow,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  warehouseSelectText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onSurface,
  },
  warehouseIdBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  warehouseIdBadgeText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: Colors.primary,
  },
  whModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  whModalContainer: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
    maxHeight: '70%',
    paddingBottom: 20,
  },
  whModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  whModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  whModalCloseBtn: {
    padding: 4,
  },
  whModalList: {
    padding: 12,
    gap: 8,
  },
  whModalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    backgroundColor: Colors.surfaceContainerLowest,
  },
  whModalItemActive: {
    borderColor: Colors.primary,
    backgroundColor: '#F5F7FF',
  },
  whModalItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.onSurface,
  },
  whModalItemCode: {
    fontSize: 11,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  whSelectedBadge: {
    fontSize: 10,
    fontWeight: 'bold',
    color: Colors.primary,
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
});
