import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Animated, Image, Modal, FlatList, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { CustomIcon } from '../components/CustomIcon';
import { TopAppBar } from '../components/TopAppBar';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';
import { useBarcode } from '../hooks/useBarcode';
import { getStockByBarcode, getStocks, searchStocksPaged, Stock, uploadImage, updateStockBarcode, printLabel, getPrinters, PrinterDto } from '../services/inventory';
import { sendCpclToPrinter, executePrintJob } from '../services/printHelper';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { FeedbackService } from '../services/feedback';
import { Config } from '../config';
import {
  flexMatch,
  normalizeText,
  cleanScanInput,
  findStockByScanPriority,
  getStockMatchPriorityScore,
} from '../utils/searchHelper';
import { CameraScannerModal } from '../components/CameraScannerModal';
import { resolveImageUri as resolveImageUriUtil } from '../utils/imageHelper';
import { SafeKeyboardScrollView } from '../components/SafeKeyboardScrollView';
import { ThermalLabelPreview } from '../components/ThermalLabelPreview';

export function ProductCheckScreen() {
  const navigation = useNavigation<any>();
  const [product, setProduct] = useState<Stock | null>(null);
  const [manualBarcode, setManualBarcode] = useState('');
  const [scanning, setScanning] = useState(true);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const showToast = useUIStore((s) => s.showToast);
  const [baseUrl, setBaseUrl] = useState('');
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);

  const [stocks, setStocks] = useState<Stock[]>([]);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = React.useRef<TextInput>(null);

  const [fullApiUrl, setFullApiUrl] = useState('');
  const [authToken, setAuthToken] = useState<string | null>(null);

  const {
    activeWarehouseId,
    activePrinterId,
    activePrinterName,
    activePrinterIp,
    activePrinterPort,
    setActivePrinter,
    showLabelPreview,
    setShowLabelPreview,
  } = useSettingsStore();
  const [printing, setPrinting] = useState(false);
  const [showPrinterModal, setShowPrinterModal] = useState(false);
  const [printers, setPrinters] = useState<PrinterDto[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);

  const fetchPrinters = async () => {
    setLoadingPrinters(true);
    try {
      const list = await getPrinters();
      setPrinters(list);
      if (list.length > 0) {
        const target = (activePrinterId ? list.find(p => p.id === activePrinterId) : null) || list[0];
        if (target && (activePrinterId === null || !activePrinterIp || !activePrinterPort)) {
          setActivePrinter(target.id, target.name, target.ipAddress, target.port);
        }
      }
    } catch (err) {
      console.error("Yazıcılar yüklenemedi:", err);
      showToast({ message: 'Yazıcı listesi yüklenemedi.', type: 'error' });
    } finally {
      setLoadingPrinters(false);
    }
  };

  const handleOpenPrinterModal = () => {
    fetchPrinters();
    setShowPrinterModal(true);
  };

  const handlePrint = async (targetProduct?: Stock | null) => {
    const prod = targetProduct || product;
    if (!prod) return;

    let targetIp = activePrinterIp;
    let targetPort = activePrinterPort;

    if (!targetIp && printers.length > 0) {
      const found = (activePrinterId ? printers.find(p => p.id === activePrinterId) : null) || printers[0];
      if (found && found.ipAddress) {
        targetIp = found.ipAddress;
        targetPort = found.port || 6101;
        setActivePrinter(found.id, found.name, targetIp, targetPort);
      }
    }
    if (!targetIp) {
      targetIp = '20.34.5.254';
      targetPort = targetPort || 6101;
    }

    const codeToPrint = prod.barCode || prod.stockCode || String(prod.id);
    if (!codeToPrint) {
      showToast({ message: 'Yazdırılacak barkod veya stok kodu bulunamadı.', type: 'error' });
      return;
    }

    setPrinting(true);
    try {
      await executePrintJob({
        printerId: activePrinterId || 2,
        printerIp: targetIp,
        printerPort: targetPort,
        barcode: codeToPrint,
        stockCode: prod.stockCode,
        title: prod.stockName || 'BLUEHUB ETİKET',
        impaCode: prod.impaCode,
        shelfAddress: prod.shelfAddress,
        quantity: 1,
      });

      showToast({ message: 'Etiket yazıcıya başarıyla gönderildi.', type: 'success' });
      FeedbackService.playSuccess();
    } catch (err: any) {
      console.error("Yazdırma hatası:", err);
      showToast({ message: 'Etiket yazdırılamadı: ' + (err.message || 'Bilinmeyen hata'), type: 'error' });
      FeedbackService.playError();
    } finally {
      setPrinting(false);
    }
  };

  useEffect(() => {
    AsyncStorage.getItem(Config.STORAGE_KEYS.AUTH_TOKEN).then((token) => setAuthToken(token));

    Config.getApiBaseUrl().then((url) => {
      const cleanUrl = url.replace(/\/+$/, '');
      setFullApiUrl(cleanUrl);
      const origin = cleanUrl.replace(/\/api$/, '');
      setBaseUrl(origin);
    });

    const loadStocks = async () => {
      try {
        const list = await getStocks();
        setStocks(list || []);
      } catch (err) {
        console.error("Stoklar yüklenemedi:", err);
      }
    };
    loadStocks();
  }, []);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const resolveImageUri = (uri?: string) => {
    return resolveImageUriUtil(uri, baseUrl, fullApiUrl);
  };

  const handleTakePhoto = async () => {
    if (!product) return;

    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();

    if (permissionResult.granted === false) {
      showToast({ message: 'Kamera izni reddedildi!', type: 'error' });
      return;
    }

    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: 'images',
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.5,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const photoAsset = result.assets[0];
        setUploadingPhoto(true);
        try {
          const uploadedUrl = await uploadImage(photoAsset.uri, product.id);
          const photoToSet = uploadedUrl || photoAsset.uri;
          await updateStockBarcode(product.id, product.barCode || '', photoToSet);
          setProduct((prev) => (prev ? { ...prev, photo: photoToSet, imageUrl: photoToSet } : null));
          setStocks((prev) =>
            prev.map((s) => (s.id === product.id ? { ...s, photo: photoToSet, imageUrl: photoToSet } : s))
          );

          showToast({ message: 'Ürün fotoğrafı yüklendi ve güncellendi', type: 'success' });
          FeedbackService.playSuccess();
        } catch (uploadErr: any) {
          console.error(uploadErr);
          showToast({ message: 'Fotoğraf yüklenirken hata oluştu: ' + (uploadErr.message || ''), type: 'error' });
        } finally {
          setUploadingPhoto(false);
        }
      }
    } catch (error) {
      console.error(error);
      showToast({ message: 'Fotoğraf çekilirken hata oluştu.', type: 'error' });
    }
  };

  const executeSearch = async (rawCode: string) => {
    const cleanCode = cleanScanInput(rawCode);
    if (!cleanCode) return;

    setNotFoundBarcode(null);
    setManualBarcode(cleanCode);

    const normalizedScanned = normalizeText(cleanCode);
    // 1. Öncelik sırasına göre birebir lokal eşleşme: BarCode -> QrCode -> IMPACode -> StockCode -> Ürün Adı
    const exactLocalMatch = findStockByScanPriority(stocks, cleanCode, { allowPartial: false });

    if (exactLocalMatch) {
      // Yalnızca BarCode/QrCode (priority <= 2) ise anında aç; aksi halde önce sunucuda daha yüksek öncelikli (BarCode) eşleşme var mı kontrol et
      if (exactLocalMatch.priority <= 2) {
        setProduct(exactLocalMatch.item);
        setNotFoundBarcode(null);
        FeedbackService.playLightImpact();
        getStockByBarcode(cleanCode)
          .then((freshData) => {
            if (freshData && freshData.id === exactLocalMatch.item.id) {
              setProduct(freshData);
            }
          })
          .catch(() => {});
        return;
      }

      try {
        const serverData = await getStockByBarcode(cleanCode).catch(() => null);
        if (
          serverData &&
          serverData.id &&
          getStockMatchPriorityScore(serverData, cleanCode) < exactLocalMatch.priority
        ) {
          setProduct(serverData);
          setNotFoundBarcode(null);
          FeedbackService.playLightImpact();
          return;
        }
      } catch {}

      setProduct(exactLocalMatch.item);
      setNotFoundBarcode(null);
      FeedbackService.playLightImpact();
      return;
    }

    // 2. Lokal listede kısmi eşleşme ara (önce BarCode -> IMPACode -> StockCode -> Ürün Adı)
    const uniquePartialLocal = findStockByScanPriority(stocks, cleanCode, {
      allowPartial: true,
      requireUniquePartial: true,
    });
    if (uniquePartialLocal) {
      setProduct(uniquePartialLocal.item);
      setNotFoundBarcode(null);
      FeedbackService.playLightImpact();
      return;
    }

    const partialMatches = stocks.filter((item) => {
      const searchString = [
        item.barCode,
        item.qrCode,
        item.stockCode,
        item.stockName,
        item.stockNameTr,
        item.brand,
        item.model,
        item.description,
        item.remarks,
        item.impaCode,
        item.partNo,
        item.shelfAddress,
      ]
        .filter(Boolean)
        .join(' ');
      return flexMatch(searchString, cleanCode);
    });

    if (partialMatches.length > 1) {
      setSearchQuery(cleanCode);
      setShowSearchModal(true);
      return;
    }

    // 3. Lokal eşleşme yoksa backend API'yi çağır (öncelik BarCode -> IMPACode -> StockCode -> Ürün Adı)
    try {
      const singleStock = await getStockByBarcode(cleanCode).catch(() => null);
      if (singleStock && singleStock.id && singleStock.id !== 0) {
        setProduct(singleStock);
        setNotFoundBarcode(null);
        FeedbackService.playLightImpact();
        return;
      }

      const apiResults = await searchStocksPaged(cleanCode, 1, 20).catch(() => []);
      if (apiResults && apiResults.length > 0) {
        const exactApiMatch = findStockByScanPriority(apiResults, cleanCode, {
          allowPartial: false,
        });
        if (exactApiMatch) {
          setProduct(exactApiMatch.item);
          setNotFoundBarcode(null);
          FeedbackService.playLightImpact();
          return;
        }
        if (apiResults.length === 1) {
          setProduct(apiResults[0]);
          setNotFoundBarcode(null);
          FeedbackService.playLightImpact();
          return;
        }
        setStocks((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const newOnes = apiResults.filter((r: Stock) => !existingIds.has(r.id));
          return [...newOnes, ...prev];
        });
        setSearchQuery(cleanCode);
        setShowSearchModal(true);
        return;
      }
    } catch (e) {
      console.warn('API fallback search error:', e);
    }

    // Hiçbir yerde bulunamadı
    setProduct(null);
    setNotFoundBarcode(cleanCode);
    showToast({ message: `"${cleanCode}" ile eşleşen ürün bulunamadı.`, type: 'error' });
    FeedbackService.playError();
  };

  const handleScan = async (scannedBarcode: string) => {
    executeSearch(scannedBarcode);
  };

  // Zebra DataWedge dinle
  useBarcode(handleScan, scanning);

  const handleManualSearch = async (overrideTerm?: string) => {
    executeSearch(typeof overrideTerm === 'string' ? overrideTerm : manualBarcode);
  };

  // Arama filtreleme mantığı: barkod, qrcode, stockkodu, stokadı, marka, model, türkçe adı, açıklama
  const filteredStocks = stocks.filter((item) => {
    const q = cleanScanInput(searchQuery);
    if (!q) return true;
    const searchString = [
      item.barCode,
      item.qrCode,
      item.stockCode,
      item.stockName,
      item.stockNameTr,
      item.brand,
      item.model,
      item.description,
      item.remarks,
      item.impaCode,
      item.partNo,
      item.shelfAddress,
    ].filter(Boolean).join(' ');
    return flexMatch(searchString, q);
  });

  const handleSelectProductFromSearch = (selectedItem: Stock) => {
    setProduct(selectedItem);
    setNotFoundBarcode(null);
    setShowSearchModal(false);
    FeedbackService.playSuccess();
  };

  return (
    <View style={styles.container}>
      <TopAppBar title="Ürün Kontrol" onBack={() => navigation.goBack()} />

      <SafeKeyboardScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 60 }]}
        extraHeight={80}
      >
        {/* Manuel Giriş */}
        <View style={styles.manualInputRow}>
          <TextInput
            style={styles.manualInput}
            placeholder="Barkod, QR, stok kodu, adı, marka, açıklama..."
            placeholderTextColor={Colors.outline}
            value={manualBarcode}
            onChangeText={(text) => {
              // 1. Tarayıcı QR kodu okutup Enter/Newline (\n, \r) gönderdiyse:
              if (text.includes('\n') || text.includes('\r')) {
                const cleaned = cleanScanInput(text);
                setManualBarcode(cleaned);
                if (cleaned.length >= 2) {
                  handleManualSearch(cleaned);
                }
                return;
              }

              // 2. Tarayıcı QR kodu okutup sonunda boşluklar bıraktıysa (Örn: "8698207091505       "):
              if (/\s{2,}$/.test(text)) {
                const cleaned = cleanScanInput(text);
                setManualBarcode(cleaned);
                if (cleaned.length >= 2) {
                  handleManualSearch(cleaned);
                }
                return;
              }

              setManualBarcode(text);
            }}
            onSubmitEditing={() => handleManualSearch()}
            returnKeyType="search"
            keyboardType="default"
            autoFocus={true}
            showSoftInputOnFocus={true}
          />
          <TouchableOpacity
            style={[styles.searchButton, { backgroundColor: Colors.secondaryContainer, marginRight: 4 }]}
            onPress={() => setShowCameraScanner(true)}
            activeOpacity={0.7}
          >
            <CustomIcon name="camera" size={20} color={Colors.onSecondaryContainer} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.searchButton} onPress={() => handleManualSearch()} activeOpacity={0.7}>
            <CustomIcon name="magnify" size={24} color={Colors.onPrimary} />
          </TouchableOpacity>
        </View>

        {/* Sonuç Kartı */}
        {product && (
          <View style={styles.resultCard}>
            <View style={styles.resultHeader}>
              {/* Ürün Görseli */}
              <View style={styles.imageContainer}>
                <TouchableOpacity
                  onPress={handleTakePhoto}
                  disabled={uploadingPhoto}
                  activeOpacity={0.8}
                  style={styles.imageTouchable}
                >
                  {uploadingPhoto ? (
                    <View style={styles.imagePlaceholder}>
                      <ActivityIndicator size="small" color={Colors.primary} />
                    </View>
                  ) : resolveImageUri(product.photo || product.imageUrl) ? (
                    <Image
                      source={{
                        uri: resolveImageUri(product.photo || product.imageUrl),
                        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
                      }}
                      style={styles.productImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.imagePlaceholder}>
                      <CustomIcon name="camera-plus" size={24} color={Colors.primary} />
                      <Text style={{ fontSize: 9, color: Colors.primary, marginTop: 2, fontWeight: 'bold' }}>Foto Ekle</Text>
                    </View>
                  )}
                  <View style={styles.photoOverlayBadge}>
                    <CustomIcon name="camera" size={12} color="#FFF" />
                  </View>
                </TouchableOpacity>
              </View>

              <View style={{ flex: 1, justifyContent: 'center' }}>
                <Text style={styles.productName}>{product.stockName}</Text>
                {product.stockNameTr ? (
                  <Text style={styles.productNameTr}>{product.stockNameTr}</Text>
                ) : null}
              </View>
            </View>

            {/* Veri Grid */}
            <View style={styles.dataGrid}>
              <View style={styles.dataCell}>
                <Text style={styles.dataCellLabel}>STOK KODU</Text>
                <Text style={styles.dataCellValue}>{product.stockCode || '-'}</Text>
              </View>
              <View style={styles.dataCell}>
                <Text style={styles.dataCellLabel}>BARKOD</Text>
                <Text style={styles.dataCellValue}>{product.barCode || '-'}</Text>
              </View>
              {product.qrCode ? (
                <View style={styles.dataCell}>
                  <Text style={styles.dataCellLabel}>QR KOD</Text>
                  <Text style={styles.dataCellValue}>{product.qrCode}</Text>
                </View>
              ) : null}
              <View style={styles.dataCell}>
                <Text style={styles.dataCellLabel}>KONUM / RAF</Text>
                <Text style={styles.dataCellValue}>{product.shelfAddress || '-'}</Text>
              </View>
              {product.brand ? (
                <View style={styles.dataCell}>
                  <Text style={styles.dataCellLabel}>MARKA</Text>
                  <Text style={[styles.dataCellValue, styles.brandValue]}>{product.brand}</Text>
                </View>
              ) : null}
              {product.model ? (
                <View style={styles.dataCell}>
                  <Text style={styles.dataCellLabel}>MODEL</Text>
                  <Text style={styles.dataCellValue}>{product.model}</Text>
                </View>
              ) : null}
              {product.impaCode ? (
                <View style={styles.dataCell}>
                  <Text style={styles.dataCellLabel}>IMPA KODU</Text>
                  <Text style={styles.dataCellValue}>{product.impaCode}</Text>
                </View>
              ) : null}
              <View style={styles.dataCellFull}>
                <Text style={styles.dataCellLabel}>AÇIKLAMA</Text>
                <Text style={[styles.dataCellValue, { fontSize: 12, lineHeight: 18 }]}>
                  {product.description || product.remarks || '-'}
                </Text>
              </View>
              <View style={styles.dataCellFull}>
                <View style={styles.stockRow}>
                  <View>
                    <Text style={styles.dataCellLabel}>KART MİKTARI</Text>
                    <Text style={styles.stockValue}>{product.qty || 0} {product.unit || 'Adet'}</Text>
                  </View>
                  <CustomIcon name="package-variant" size={32} color={Colors.outlineVariant} />
                </View>
              </View>
            </View>

            {/* Aksiyon Butonları (Stok Güncelle & Kartı Düzenle) */}
            <View style={styles.actionButtonsRow}>
              {/* Stok Güncelle Butonu (Miktar Ekleme) */}
              <TouchableOpacity
                style={[styles.updateButton, { flex: 1, backgroundColor: Colors.secondaryContainer }]}
                activeOpacity={0.8}
                onPress={() => {
                  navigation.navigate('StockAdjust', {
                    product,
                    warehouseId: product?.warehouseId || activeWarehouseId || undefined,
                  });
                  setProduct(null);
                  setNotFoundBarcode(null);
                }}
              >
                <CustomIcon name="plus-circle-outline" size={18} color={Colors.onSecondaryContainer} />
                <Text style={[styles.updateButtonText, { color: Colors.onSecondaryContainer }]}>Stok Güncelle</Text>
              </TouchableOpacity>

              {/* Kartı Düzenle Butonu (Detay Güncelleme) */}
              <TouchableOpacity
                style={[styles.updateButton, { flex: 1 }]}
                activeOpacity={0.8}
                onPress={() => {
                  navigation.navigate('StockAddEdit', {
                    product,
                    warehouseId: product?.warehouseId || activeWarehouseId || undefined,
                  });
                  setProduct(null);
                  setNotFoundBarcode(null);
                }}
              >
                <CustomIcon name="pencil-box-outline" size={18} color={Colors.onPrimary} />
                <Text style={styles.updateButtonText}>Kartı Düzenle</Text>
              </TouchableOpacity>
            </View>

            {/* Canlı Termal Etiket Önizleme Bölümü (Parametrik - Ayarlardan ve Butonla Açılır/Kapanır) */}
            <View style={styles.previewSectionHeader}>
              <View style={styles.previewSectionTitleRow}>
                <CustomIcon name="barcode-scan" size={16} color={Colors.primary} />
                <Text style={styles.previewSectionTitle}>Etiket Baskı Önizlemesi</Text>
                <View style={styles.parametricBadge}>
                  <Text style={styles.parametricBadgeText}>70×40mm CPCL</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.previewToggleBtn}
                onPress={() => {
                  const nextVal = !showLabelPreview;
                  setShowLabelPreview(nextVal);
                  showToast({
                    message: nextVal ? 'Baskı önizlemesi açıldı.' : 'Baskı önizlemesi gizlendi.',
                    type: 'info',
                  });
                }}
                activeOpacity={0.7}
              >
                <CustomIcon
                  name={showLabelPreview ? 'eye-off-outline' : 'eye-outline'}
                  size={15}
                  color={showLabelPreview ? Colors.outline : Colors.primary}
                />
                <Text style={[styles.previewToggleBtnText, !showLabelPreview && { color: Colors.primary, fontWeight: '700' }]}>
                  {showLabelPreview ? 'Gizle' : 'Göster'}
                </Text>
              </TouchableOpacity>
            </View>

            {showLabelPreview && (
              <ThermalLabelPreview
                stockCode={product.stockCode || 'STK-000000'}
                stockName={product.stockName || 'İsimsiz Ürün'}
                stockNameTr={product.stockNameTr}
                description={product.description || product.remarks}
                impaCode={product.impaCode}
                shelfAddress={product.shelfAddress || 'Tanımsız'}
                barcode={product.barCode || product.stockCode || '000000'}
                qrPayload={product.barCode || `${product.stockCode}-${product.shelfAddress || ''}`}
                printerName={activePrinterName || undefined}
                printerIp={activePrinterIp || undefined}
                printerPort={activePrinterPort || undefined}
                onPrint={() => handlePrint()}
                style={{ marginHorizontal: 0, marginTop: Spacing.xs, marginBottom: Spacing.sm }}
              />
            )}

            {/* Büyük ETİKET YAZDIR Butonu */}
            <TouchableOpacity
              style={styles.fullWidthPrintButton}
              activeOpacity={0.8}
              disabled={printing}
              onPress={() => handlePrint()}
            >
              {printing ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <View style={styles.fullWidthPrintButtonContent}>
                  <CustomIcon name="printer" size={22} color="#FFF" />
                  <Text style={styles.fullWidthPrintButtonText}>ETİKET YAZDIR</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Aktif Yazıcı Göstergesi */}
            <TouchableOpacity
              style={styles.printerBadgeRow}
              onPress={handleOpenPrinterModal}
              activeOpacity={0.7}
            >
              <CustomIcon name="printer-pos" size={14} color={Colors.onSurfaceVariant} />
              <Text style={styles.printerBadgeText} numberOfLines={1}>
                {activePrinterName ? `Aktif Yazıcı: ${activePrinterName}` : 'Yazıcı Seçilmedi (Yazıcı Seç)'}
              </Text>
              <CustomIcon name="cog-outline" size={14} color={Colors.outline} />
            </TouchableOpacity>
          </View>
        )}

        {/* Bulunamadı Kartı */}
        {!product && notFoundBarcode && (
          <View style={styles.notFoundCard}>
            <View style={styles.notFoundHeader}>
              <CustomIcon name="alert-circle-outline" size={24} color={Colors.error} />
              <Text style={styles.notFoundTitle}>Ürün Bulunamadı</Text>
            </View>
            <Text style={styles.notFoundText}>
              "{notFoundBarcode}" barkoduna sahip herhangi bir ürün bulunamadı.
            </Text>
            <TouchableOpacity
              style={styles.addButton}
              activeOpacity={0.8}
              onPress={() => {
                navigation.navigate('StockAddEdit', {
                  barcode: notFoundBarcode,
                  warehouseId: activeWarehouseId || undefined,
                });
                setNotFoundBarcode(null);
              }}
            >
              <CustomIcon name="plus-circle" size={18} color={Colors.onPrimary} />
              <Text style={styles.addButtonText}>Yeni Stok Kartı Ekle</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Yardım/Kılavuz Kartı (Hiçbir ürün bulunamadığında genel ekleme imkanı sunar) */}
        {!product && (
          <View style={styles.helpCard}>
            <Text style={styles.helpText}>
              Barkod okutarak veya stok kodunu manuel aratarak ürün kontrolü yapabilirsiniz.
            </Text>
            <TouchableOpacity
              style={styles.generalAddButton}
              activeOpacity={0.8}
              onPress={() => {
                navigation.navigate('StockAddEdit', { warehouseId: activeWarehouseId || undefined });
                setNotFoundBarcode(null);
              }}
            >
              <CustomIcon name="plus-circle" size={16} color={Colors.primary} />
              <Text style={styles.generalAddButtonText}>Yeni Stok Kartı Ekle (Barkodsuz/Manuel)</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeKeyboardScrollView>

      {/* TAM EKRAN ÜRÜN ARAMA VE SEÇİM MODALİ */}
      <Modal
        visible={showSearchModal}
        animationType="slide"
        onRequestClose={() => setShowSearchModal(false)}
        onShow={() => {
          setTimeout(() => {
            searchInputRef.current?.focus();
          }, 150);
        }}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitleText}>Ürün Seçin</Text>
              {searchQuery ? (
                <Text style={styles.modalSubtitleText}>"{searchQuery}" için {filteredStocks.length} sonuç bulundu</Text>
              ) : (
                <Text style={styles.modalSubtitleText}>Barkod, QR, stok kodu, adı, marka, model, açıklama ile arayın</Text>
              )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <TouchableOpacity
                onPress={() => {
                  setShowSearchModal(false);
                  navigation.navigate('StockAddEdit', { warehouseId: activeWarehouseId || undefined });
                  setNotFoundBarcode(null);
                }}
                style={styles.modalAddHeaderBtn}
              >
                <CustomIcon name="plus-circle" size={26} color={Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowSearchModal(false)}
                style={styles.modalCloseBtn}
              >
                <CustomIcon name="close" size={24} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Modal Arama Çubuğu */}
          <View style={styles.modalSearchRow}>
            <TextInput
              style={styles.modalSearchInput}
              placeholder="Barkod, QR, stok kodu, adı, marka, model, açıklama..."
              placeholderTextColor={Colors.outline}
              value={searchQuery}
              onChangeText={(text) => {
                if (text.includes('\n') || text.includes('\r') || /\s{2,}$/.test(text)) {
                  setSearchQuery(cleanScanInput(text));
                  return;
                }
                setSearchQuery(text);
              }}
              ref={searchInputRef}
              autoFocus={true}
              showSoftInputOnFocus={true}
              clearButtonMode="while-editing"
            />
            <View style={styles.modalSearchIcon}>
              <CustomIcon name="magnify" size={20} color={Colors.outline} />
            </View>
          </View>

          {/* Yoğun Ürün Listesi */}
          <FlatList
            data={filteredStocks}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.modalListContent}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.modalListItem}
                onPress={() => handleSelectProductFromSearch(item)}
                activeOpacity={0.7}
              >
                <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                  <Text style={styles.modalItemName}>{item.stockName}</Text>
                  {item.stockNameTr ? (
                    <Text style={styles.modalItemNameTr}>{item.stockNameTr}</Text>
                  ) : null}
                  <Text style={styles.modalItemCode}>
                    {item.stockCode || 'KODSUZ'}
                    {item.barCode ? ` | Barkod: ${item.barCode}` : ''}
                    {item.qrCode ? ` | QR: ${item.qrCode}` : ''}
                    {item.brand ? (
                      <> | <Text style={styles.modalItemBrand}>{item.brand}</Text></>
                    ) : null}
                    {item.model ? ` | ${item.model}` : ''}
                    {item.shelfAddress ? ` | Raf: ${item.shelfAddress}` : ''}
                  </Text>
                  {item.description || item.remarks ? (
                    <Text style={styles.modalItemDesc} numberOfLines={1}>
                      Açıklama: {item.description || item.remarks}
                    </Text>
                  ) : null}
                </View>
                <CustomIcon name="chevron-right" size={16} color={Colors.outline} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <View style={styles.emptyList}>
                <Text style={styles.emptyListText}>Aranan ürün bulunamadı.</Text>
                <TouchableOpacity
                  style={styles.modalAddButton}
                  onPress={() => {
                    setShowSearchModal(false);
                    navigation.navigate('StockAddEdit', { warehouseId: activeWarehouseId || undefined });
                  }}
                >
                  <CustomIcon name="plus" size={16} color={Colors.onPrimaryContainer || '#21005d'} />
                  <Text style={styles.modalAddButtonText}>Yeni Stok Kartı Ekle</Text>
                </TouchableOpacity>
              </View>
            }
          />
        </View>
      </Modal>

      {/* Yazıcı Seçim Modalı */}
      <Modal
        visible={showPrinterModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPrinterModal(false)}
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerContainer}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>Yazıcı Seçin</Text>
              <TouchableOpacity onPress={() => setShowPrinterModal(false)} style={styles.pickerCloseBtn}>
                <CustomIcon name="close" size={24} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.pickerList} contentContainerStyle={styles.pickerListContent}>
              {loadingPrinters ? (
                <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: Spacing.xl }} />
              ) : printers.length === 0 ? (
                <Text style={{ textAlign: 'center', color: Colors.outline, marginTop: Spacing.xl }}>Yazıcı bulunamadı</Text>
              ) : (
                printers.map((p) => {
                  const isSelected = activePrinterId === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.pickerItem, isSelected && styles.pickerItemActive]}
                      onPress={() => {
                        setActivePrinter(p.id, p.name, p.ipAddress, p.port);
                        setShowPrinterModal(false);
                        showToast({ message: 'Aktif yazıcı: ' + p.name, type: 'success' });
                      }}
                      activeOpacity={0.7}
                    >
                      <CustomIcon
                        name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                        size={24}
                        color={isSelected ? Colors.primary : Colors.outline}
                      />
                      <Text style={[styles.pickerItemText, isSelected && styles.pickerItemTextActive]}>
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CameraScannerModal
        visible={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onScan={(scannedCode) => {
          setManualBarcode(scannedCode);
          handleScan(scannedCode);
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
  content: {
    padding: 8,
    paddingBottom: 40,
    gap: 8,
  },

  // Manual Input
  manualInputRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  manualInput: {
    flex: 1,
    height: 38,
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    paddingHorizontal: Spacing.md,
    fontSize: 13,
    color: Colors.onSurface,
  },
  searchButton: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Result Card
  resultCard: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    padding: 8,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    ...Shadow.card,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  imageContainer: {
    marginRight: 10,
    position: 'relative',
  },
  imageTouchable: {
    position: 'relative',
  },
  photoOverlayBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.surfaceContainerLowest,
  },
  productImage: {
    width: 60,
    height: 60,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  imagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.02)',
  },
  productName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: Colors.onSurface,
    marginBottom: 2,
  },
  productNameTr: {
    fontSize: 13,
    color: '#1d4ed8',
    fontStyle: 'italic',
    marginTop: 2,
  },
  brandValue: {
    color: '#b85c00',
    fontWeight: 'bold',
  },
  productCompany: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  verifiedText: {
    ...Typography.labelSm,
    color: Colors.onPrimaryFixedVariant,
  },
  // Data Grid
  dataGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  dataCell: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: Colors.surfaceContainerLow,
    padding: 6,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
  },
  dataCellFull: {
    width: '100%',
    backgroundColor: Colors.surfaceContainerLow,
    padding: 6,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
  },
  dataCellLabel: {
    fontSize: 9,
    color: Colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  dataCellValue: {
    fontSize: 13,
    fontFamily: Typography.dataMono.fontFamily,
    color: Colors.onSurface,
  },
  stockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stockValue: {
    fontSize: 16,
    color: Colors.primary,
    fontWeight: '700',
  },
  updateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primaryContainer,
    borderRadius: BorderRadius.sm,
    minHeight: 38,
  },
  updateButtonText: {
    ...Typography.labelLg,
    color: Colors.onPrimary,
    fontWeight: 'bold',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  fullWidthPrintButton: {
    backgroundColor: '#2e7d32',
    borderRadius: BorderRadius.sm,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
  },
  fullWidthPrintButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fullWidthPrintButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  notFoundCard: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.errorContainer,
    marginTop: 8,
    gap: 8,
    ...Shadow.card,
  },
  notFoundHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notFoundTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: Colors.error,
  },
  notFoundText: {
    fontSize: 13,
    color: Colors.onSurfaceVariant,
    lineHeight: 18,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primaryContainer,
    borderRadius: BorderRadius.sm,
    height: 38,
    marginTop: 4,
  },
  addButtonText: {
    ...Typography.labelLg,
    color: Colors.onPrimary,
    fontWeight: 'bold',
  },
  helpCard: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    marginTop: 8,
    alignItems: 'center',
    gap: 12,
    ...Shadow.card,
  },
  helpText: {
    fontSize: 13,
    color: Colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 18,
  },
  generalAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 16,
    height: 36,
  },
  generalAddButtonText: {
    ...Typography.labelMd,
    color: Colors.primary,
    fontWeight: 'bold',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
    backgroundColor: Colors.surface,
  },
  modalTitleText: {
    ...Typography.titleMedium,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  modalSubtitleText: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  printerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surfaceContainerLow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.xs,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
  },
  printerBadgeText: {
    flex: 1,
    fontSize: 11,
    color: Colors.onSurfaceVariant,
    marginHorizontal: 6,
    fontWeight: '500',
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  pickerContainer: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: BorderRadius.md,
    borderTopRightRadius: BorderRadius.md,
    maxHeight: '60%',
    minHeight: '40%',
    paddingBottom: Spacing.xl,
    ...Shadow.card,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  pickerTitle: {
    ...Typography.titleMedium,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  pickerCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerList: {
    flex: 1,
  },
  pickerListContent: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
  },
  pickerItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryFixed,
  },
  pickerItemText: {
    ...Typography.bodyMd,
    color: Colors.onSurface,
    fontWeight: '500',
  },
  pickerItemTextActive: {
    fontWeight: 'bold',
    color: Colors.onPrimaryFixed,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.surfaceContainerLow,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  modalSearchInput: {
    flex: 1,
    height: 40,
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    paddingLeft: 40,
    paddingRight: 12,
    fontSize: 14,
    color: Colors.onSurface,
  },
  modalSearchIcon: {
    position: 'absolute',
    left: Spacing.lg + 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalListContent: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  modalListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    ...Shadow.sm,
  },
  modalItemName: {
    ...Typography.bodyMd,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  modalItemNameTr: {
    ...Typography.bodySm,
    color: '#1d4ed8',
    fontStyle: 'italic',
    marginTop: 1,
  },
  modalItemBrand: {
    fontWeight: 'bold',
    color: '#b85c00',
  },
  modalItemCode: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    marginTop: 3,
  },
  modalItemDesc: {
    ...Typography.bodySm,
    fontSize: 11,
    color: Colors.outline,
    marginTop: 2,
  },
  emptyList: {
    padding: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyListText: {
    color: Colors.outline,
    ...Typography.bodyMd,
  },
  modalAddButton: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryContainer || '#e8def8',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 4,
    gap: 6,
  },
  modalAddButtonText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: Colors.onPrimaryContainer || '#21005d',
  },
  modalAddHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
    paddingHorizontal: 2,
  },
  previewSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  previewSectionTitle: {
    ...Typography.titleSm,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.onSurface,
  },
  parametricBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    marginLeft: 4,
  },
  parametricBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4338CA',
  },
  previewToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surfaceVariant,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
  },
  previewToggleBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.onSurfaceVariant,
  },
});
