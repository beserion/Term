import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Dimensions,
} from 'react-native';
import { CustomIcon } from './CustomIcon';
import { Colors, Typography, Spacing, BorderRadius, Shadow } from '../theme';

interface ThermalLabelPreviewProps {
  stockCode?: string;
  stockName?: string;
  stockNameTr?: string;
  description?: string;
  impaCode?: string;
  shelfAddress?: string;
  barcode?: string;
  qrPayload?: string;
  printerName?: string;
  printerIp?: string;
  printerPort?: number;
  onPrint?: () => void;
  style?: any;
}

/**
 * 21x21 QR Kod Matrisi Üretici (Gerçekçi Köşe Bulucular ve Zamanlama Çizgileri)
 */
function generateQrMatrix(data: string): boolean[][] {
  const size = 21;
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (startX: number, startY: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (
          r === 0 || r === 6 || c === 0 || c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          matrix[startY + r][startX + c] = true;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  let hash = 0;
  const cleanData = data || 'BLUEHUB';
  for (let i = 0; i < cleanData.length; i++) {
    hash = ((hash << 5) - hash + cleanData.charCodeAt(i)) | 0;
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      const inTiming = r === 6 || c === 6;

      if (!inTopLeft && !inTopRight && !inBottomLeft && !inTiming) {
        const bit = ((hash ^ (r * 37 + c * 19)) & (1 << ((r + c) % 8))) !== 0;
        matrix[r][c] = bit;
      }
    }
  }

  return matrix;
}

export function ThermalLabelPreview({
  stockCode = 'STK-000000',
  stockName = 'ÜRÜN ADI BELİRTİLMEDİ',
  stockNameTr,
  description,
  impaCode,
  shelfAddress = 'TANIMSIZ',
  barcode = '0000000000000',
  qrPayload,
  printerName,
  printerIp,
  printerPort,
  onPrint,
  style,
}: ThermalLabelPreviewProps) {
  const [showZoomModal, setShowZoomModal] = useState(false);

  const effectiveQr = qrPayload || barcode || stockCode;
  const qrMatrix = useMemo(() => generateQrMatrix(effectiveQr), [effectiveQr]);

  // Barkod Çizgileri Deseni (Code 128 simülasyonu)
  const barcodeBars = useMemo(() => {
    const bars: { width: number; isBlack: boolean }[] = [];
    bars.push({ width: 3, isBlack: true });
    bars.push({ width: 1, isBlack: false });
    bars.push({ width: 2, isBlack: true });
    bars.push({ width: 2, isBlack: false });

    const str = barcode || '00000000';
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      bars.push({ width: (code % 3) + 1, isBlack: true });
      bars.push({ width: ((code >> 1) % 2) + 1, isBlack: false });
      bars.push({ width: ((code >> 2) % 3) + 1, isBlack: true });
      bars.push({ width: 1, isBlack: false });
    }

    bars.push({ width: 2, isBlack: true });
    bars.push({ width: 1, isBlack: false });
    bars.push({ width: 3, isBlack: true });
    return bars;
  }, [barcode]);

  // Etiket Gövdesi
  const renderStickerContent = (isZoomed: boolean = false) => {
    const scale = isZoomed ? 1.35 : 1;
    const qrCellSize = isZoomed ? 3.4 : 2.5;

    return (
      <View style={[styles.sticker, isZoomed && styles.stickerZoomed]}>
        {/* Termal rulo yan çentikleri (Perfore efekti) */}
        <View style={styles.notchLeft} />
        <View style={styles.notchRight} />

        {/* 1. Üst Satır: Stok Kodu ve QR Kod */}
        <View style={styles.stickerTopRow}>
          <View style={styles.stockCodeContainer}>
            <Text style={[styles.stickerLabelMini, isZoomed && { fontSize: 10 }]}>STOK KODU</Text>
            <Text
              style={[styles.stockCodeText, isZoomed && styles.stockCodeTextZoomed]}
              numberOfLines={1}
            >
              {stockCode || 'STK-000000'}
            </Text>

            {/* Ürün Ana Adı */}
            <Text
              style={[styles.productNameText, isZoomed && styles.productNameTextZoomed]}
              numberOfLines={2}
            >
              {stockName}
            </Text>

            {/* Varsa Türkçe İsim (İtalik) */}
            {!!stockNameTr && (
              <Text
                style={[styles.productNameTrText, isZoomed && styles.productNameTrTextZoomed]}
                numberOfLines={1}
              >
                {stockNameTr}
              </Text>
            )}

            {/* Varsa Açıklama */}
            {!!description && (
              <Text
                style={[styles.descriptionText, isZoomed && styles.descriptionTextZoomed]}
                numberOfLines={1}
              >
                {description}
              </Text>
            )}
          </View>

          {/* Gerçekçi QR Kod Kutusu */}
          <View style={[styles.qrWrapper, isZoomed && styles.qrWrapperZoomed]}>
            <View style={styles.qrGrid}>
              {qrMatrix.map((row, rIdx) => (
                <View key={`r-${rIdx}`} style={styles.qrRow}>
                  {row.map((cell, cIdx) => (
                    <View
                      key={`c-${cIdx}`}
                      style={{
                        width: qrCellSize,
                        height: qrCellSize,
                        backgroundColor: cell ? '#000000' : '#FFFFFF',
                      }}
                    />
                  ))}
                </View>
              ))}
            </View>
            <Text style={[styles.qrPayloadLabel, isZoomed && { fontSize: 8 }]}>CPCL QR</Text>
          </View>
        </View>

        {/* 2. Orta Bölüm: IMPA ve Büyük Raf Adresi */}
        <View style={styles.middleRow}>
          <View style={styles.impaBox}>
            <Text style={[styles.impaText, isZoomed && { fontSize: 13 }]}>
              IMPA: <Text style={{ fontWeight: 'bold' }}>{impaCode || '-'}</Text>
            </Text>
          </View>

          <View style={[styles.shelfBadge, isZoomed && styles.shelfBadgeZoomed]}>
            <Text style={[styles.shelfBadgeLabel, isZoomed && { fontSize: 9 }]}>RAF ADRESİ</Text>
            <Text
              style={[styles.shelfAddressText, isZoomed && styles.shelfAddressTextZoomed]}
              numberOfLines={1}
            >
              {shelfAddress || 'TANIMSIZ'}
            </Text>
          </View>
        </View>

        {/* Ayraç Çizgisi */}
        <View style={styles.divider} />

        {/* 3. Alt Bölüm: 1D Barkod Çizgileri ve Numarası */}
        <View style={styles.barcodeSection}>
          <View style={[styles.barcodeLinesRow, isZoomed && { height: 26 }]}>
            {barcodeBars.map((b, idx) => (
              <View
                key={`bar-${idx}`}
                style={{
                  width: b.width * (isZoomed ? 1.3 : 1),
                  height: '100%',
                  backgroundColor: b.isBlack ? '#000000' : 'transparent',
                }}
              />
            ))}
          </View>
          <Text style={[styles.barcodeValueText, isZoomed && styles.barcodeValueTextZoomed]}>
            * {barcode} *
          </Text>
        </View>

        {/* Sağ alt köşe ebat filigranı */}
        <View style={styles.dimensionWatermark}>
          <Text style={styles.dimensionWatermarkText}>70 × 40 mm</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, style]}>
      {/* Kart Başlığı ve Büyüt Butonu */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.liveDot} />
          <Text style={styles.headerTitle}>Baskı Önizlemesi</Text>
          <View style={styles.formatBadge}>
            <Text style={styles.formatBadgeText}>Zebra CPCL 70×40mm</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.zoomButton}
          onPress={() => setShowZoomModal(true)}
          activeOpacity={0.7}
        >
          <CustomIcon name="expand" size={14} color={Colors.primary} />
          <Text style={styles.zoomButtonText}>Büyüt</Text>
        </TouchableOpacity>
      </View>

      {/* Dokunulabilir Canlı Termal Etiket */}
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => setShowZoomModal(true)}
        style={styles.stickerTouchable}
      >
        {renderStickerContent(false)}
      </TouchableOpacity>

      {/* Yazıcı Bilgi Şeridi */}
      <View style={styles.footerInfo}>
        <View style={styles.footerPrinterInfo}>
          <CustomIcon name="printer" size={13} color={Colors.outline} />
          <Text style={styles.footerPrinterText} numberOfLines={1}>
            Hedef: <Text style={styles.boldText}>{printerName || 'Seçilmemiş'}</Text>
            {!!printerIp && ` (${printerIp}:${printerPort || 6101})`}
          </Text>
        </View>
        <Text style={styles.tapToZoomHint}>Detay için dokunun</Text>
      </View>

      {/* TAM EKRAN BÜYÜTÜLMÜŞ ÖNİZLEME MODALI */}
      <Modal
        visible={showZoomModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowZoomModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {/* Modal Başlığı */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Termal Etiket Detayı</Text>
                <Text style={styles.modalSubtitle}>Zebra ZQ521 / ZT410 (70mm × 40mm Termal Çıktı)</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowZoomModal(false)}
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
              >
                <CustomIcon name="close" size={20} color={Colors.onSurface} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Büyütülmüş Etiket */}
              <View style={styles.modalStickerContainer}>
                {renderStickerContent(true)}
              </View>

              {/* Teknik Özellikler Tablosu */}
              <View style={styles.techSpecsCard}>
                <Text style={styles.techSpecsTitle}>ETİKET BASKI PARAMETRELERİ</Text>

                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>Fiziksel Ebat:</Text>
                  <Text style={styles.specValue}>70 mm × 40 mm (560 × 320 dots)</Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>Baskı Dili / Komut:</Text>
                  <Text style={styles.specValue}>Zebra CPCL (Raw Socket / Port 6101)</Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>QR Kod İçeriği:</Text>
                  <Text style={styles.specValue} numberOfLines={1}>{effectiveQr}</Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>Okunan Barkod:</Text>
                  <Text style={styles.specValue}>{barcode || '-'}</Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>Raf Konumu:</Text>
                  <Text style={[styles.specValue, { color: Colors.primary, fontWeight: 'bold' }]}>
                    {shelfAddress || 'Tanımsız'}
                  </Text>
                </View>

                <View style={[styles.specRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.specLabel}>Aktif Yazıcı:</Text>
                  <Text style={styles.specValue}>{printerName || 'Tanımsız'}</Text>
                </View>
              </View>
            </ScrollView>

            {/* Modal Alt Butonları */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalDismissBtn}
                onPress={() => setShowZoomModal(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalDismissBtnText}>Kapat</Text>
              </TouchableOpacity>

              {onPrint && (
                <TouchableOpacity
                  style={styles.modalPrintBtn}
                  onPress={() => {
                    setShowZoomModal(false);
                    onPrint();
                  }}
                  activeOpacity={0.8}
                >
                  <CustomIcon name="printer" size={18} color="#FFFFFF" />
                  <Text style={styles.modalPrintBtnText}>Yazdır</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surfaceContainerLowest,
    borderRadius: BorderRadius.xs,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.surfaceContainer,
    ...Shadow.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16a34a', // Canlı yeşil durum
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: Colors.onSurface,
  },
  formatBadge: {
    backgroundColor: Colors.surfaceContainerLow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
  },
  formatBadgeText: {
    fontSize: 10,
    color: Colors.onSurfaceVariant,
    fontWeight: '600',
  },
  zoomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  zoomButtonText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: 'bold',
  },
  stickerTouchable: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 4,
  },
  // 70x40mm Fiziksel Termal Etiket Görünümü
  sticker: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    padding: 10,
    position: 'relative',
    ...Shadow.sm,
  },
  stickerZoomed: {
    maxWidth: 420,
    padding: 14,
    borderWidth: 2,
    borderColor: '#9CA3AF',
  },
  notchLeft: {
    position: 'absolute',
    left: -4,
    top: '50%',
    marginTop: -6,
    width: 7,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.surfaceContainerLowest,
    borderRightWidth: 1,
    borderRightColor: '#D1D5DB',
  },
  notchRight: {
    position: 'absolute',
    right: -4,
    top: '50%',
    marginTop: -6,
    width: 7,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.surfaceContainerLowest,
    borderLeftWidth: 1,
    borderLeftColor: '#D1D5DB',
  },
  stickerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  stockCodeContainer: {
    flex: 1,
    paddingRight: 4,
  },
  stickerLabelMini: {
    fontSize: 9,
    color: '#6B7280',
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  stockCodeText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#000000',
    fontFamily: Typography.dataMono.fontFamily,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  stockCodeTextZoomed: {
    fontSize: 20,
  },
  productNameText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 15,
  },
  productNameTextZoomed: {
    fontSize: 14,
    lineHeight: 18,
  },
  productNameTrText: {
    fontSize: 10,
    fontStyle: 'italic',
    color: '#4B5563',
    marginTop: 2,
  },
  productNameTrTextZoomed: {
    fontSize: 12,
  },
  descriptionText: {
    fontSize: 9,
    color: '#4B5563',
    fontWeight: '600',
    marginTop: 1,
    letterSpacing: 0.2,
  },
  descriptionTextZoomed: {
    fontSize: 12,
    marginTop: 2,
  },
  qrWrapper: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  qrWrapperZoomed: {
    padding: 6,
  },
  qrGrid: {
    backgroundColor: '#FFFFFF',
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrPayloadLabel: {
    fontSize: 7,
    color: '#9CA3AF',
    marginTop: 2,
    fontWeight: 'bold',
  },
  middleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 8,
  },
  impaBox: {
    flex: 1,
  },
  impaText: {
    fontSize: 11,
    color: '#374151',
    fontFamily: Typography.dataMono.fontFamily,
  },
  shelfBadge: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1.5,
    borderColor: '#111827',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignItems: 'center',
  },
  shelfBadgeZoomed: {
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  shelfBadgeLabel: {
    fontSize: 8,
    fontWeight: '800',
    color: '#4B5563',
    letterSpacing: 0.5,
  },
  shelfAddressText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#000000',
    letterSpacing: 0.5,
  },
  shelfAddressTextZoomed: {
    fontSize: 18,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 6,
  },
  barcodeSection: {
    alignItems: 'center',
    marginTop: 2,
  },
  barcodeLinesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 20,
    width: '90%',
    justifyContent: 'center',
  },
  barcodeValueText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#000000',
    fontFamily: Typography.dataMono.fontFamily,
    letterSpacing: 1.5,
    marginTop: 2,
  },
  barcodeValueTextZoomed: {
    fontSize: 13,
  },
  dimensionWatermark: {
    position: 'absolute',
    right: 6,
    bottom: 4,
  },
  dimensionWatermarkText: {
    fontSize: 8,
    color: '#D1D5DB',
    fontWeight: '600',
  },
  footerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingHorizontal: 2,
  },
  footerPrinterInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  footerPrinterText: {
    fontSize: 11,
    color: Colors.onSurfaceVariant,
  },
  boldText: {
    fontWeight: 'bold',
    color: Colors.onSurface,
  },
  tapToZoomHint: {
    fontSize: 10,
    color: Colors.outline,
    fontStyle: 'italic',
  },
  // Zoom Modal Stilleri
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    ...Shadow.card,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.outlineVariant,
  },
  modalTitle: {
    ...Typography.titleMedium,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  modalSubtitle: {
    ...Typography.bodySm,
    color: Colors.onSurfaceVariant,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceContainerHigh,
  },
  modalScrollContent: {
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.md,
  },
  modalStickerContainer: {
    width: '100%',
    alignItems: 'center',
  },
  techSpecsCard: {
    width: '100%',
    backgroundColor: Colors.surfaceContainerLow,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    padding: Spacing.sm,
  },
  techSpecsTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    color: Colors.outline,
    letterSpacing: 1,
    marginBottom: Spacing.xs,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceContainerHigh,
  },
  specLabel: {
    fontSize: 12,
    color: Colors.onSurfaceVariant,
  },
  specValue: {
    fontSize: 12,
    fontFamily: Typography.dataMono.fontFamily,
    color: Colors.onSurface,
    fontWeight: '600',
    maxWidth: '60%',
    textAlign: 'right',
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.outlineVariant,
  },
  modalDismissBtn: {
    flex: 1,
    height: 40,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    borderColor: Colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDismissBtnText: {
    fontSize: 13,
    color: Colors.onSurface,
    fontWeight: 'bold',
  },
  modalPrintBtn: {
    flex: 1,
    height: 40,
    borderRadius: BorderRadius.xs,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalPrintBtnText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});

