import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApi } from './api';
import { isPurchaseOrder, isChildPurchaseOrder, isProposalOrOffer, isRealSalesOrder, isWarehouseSupplier } from './packing';
import { getStockDetailsForCode, ensureCompanyWarehousesLoaded, matchCompanyWarehouse } from './inventory';

/**
 * Sipariş API Servisleri
 */

export interface OrderLine {
  id: number;
  orderId: number;
  stockId: number;
  stockCode: string;
  stockName: string;
  stockNameTr?: string;
  brand?: string;
  model?: string;
  impaCode?: string;
  quantity: number;
  pickedQty?: number; // Terminalde toplanan/kabul edilen miktar
  orderedQty?: number;
  receivedQty?: number;
  unitPrice?: number; // Satılan fiyat
  purchasePrice?: number; // Satılan ürün maliyeti
  purchaseCurrency?: string; // Satılan ürün maliyet para birimi
  currency?: string;
  unit?: string;
  isPicked?: boolean;
  shelfAddress?: string;
  barcode?: string;
  isFromWarehouse?: boolean;
  warehouseId?: number | null;
  warehouseName?: string | null;
  supplierNote?: string | null;
  originalStockCode?: string;
  originalStockName?: string;
  isSubstituted?: boolean;
  substitutionStatus?: 'Pending' | 'Approved' | 'Rejected' | null;
  substituteStockId?: number;
  substituteStockCode?: string;
  substituteStockName?: string;
  substituteBrand?: string; // Önerilen ürünün markası
  substitutePurchasePrice?: number; // Önerilen ürün maliyeti
  substituteSalePrice?: number;
  substituteCurrency?: string;
  substituteRequestedQty?: number;
  substituteNote?: string;
  reviewerNote?: string;
}

export interface Order {
  id: number;
  documentNo: string;
  orderDate?: string;
  partnerId?: number;
  partnerName?: string;
  status?: string;
  totalAmount?: number;
  warehouseId?: number;
  warehouseName?: string | null;
  hasExternalSuppliers?: boolean;
  isWarehouseOnlyOrder?: boolean;
  lines?: OrderLine[];
  note?: string;
  rfqNo?: string;
  vesselName?: string;
  productCount?: number;
  totalOrderedQty?: number;
  totalReceivedQty?: number;
  isReceiptCompleted?: boolean;
  isPackingCompleted?: boolean;
  supplierNames?: string[];
  poNumbers?: string[];
}

export interface OrderSupplier {
  orderId: number;
  orderNo?: string;
  partnerId: number;
  partnerName: string;
  productCount?: number;
  totalOrderedQty?: number;
  totalReceivedQty?: number;
  totalQty?: number;
  isReceiptCompleted?: boolean;
  isWarehouseSupplier?: boolean;
  warehouseId?: number | null;
  warehouseName?: string | null;
}

export async function getOrderSuppliers(
  orderId: number,
  rfqNo?: string,
  customerName?: string,
  customerPartnerId?: number
): Promise<OrderSupplier[]> {
  const api = await getApi();
  await ensureCompanyWarehousesLoaded();
  const allSuppliers: OrderSupplier[] = [];
  const seenSupplierKeys = new Set<string>();

  let resolvedCustomerName = (customerName || '').trim();
  let resolvedCustomerPartnerId = customerPartnerId || 0;

  const isMatchingCustomer = (sPartnerId: number, sName: string): boolean => {
    if (resolvedCustomerPartnerId > 0 && sPartnerId > 0 && sPartnerId === resolvedCustomerPartnerId) {
      return true;
    }
    const cleanCust = resolvedCustomerName.replace(/\.+$/, '').trim().toLowerCase();
    const normName = (sName || '').trim().toLowerCase();
    if (!cleanCust || cleanCust.length < 4 || !normName) {
      return false;
    }
    return normName === cleanCust || normName.includes(cleanCust) || cleanCust.includes(normName);
  };

  const addSupplier = (s: OrderSupplier) => {
    // 1. Kendi aktif şirket depomuz / iç stok çıkışı mal kabul tedarikçi listesinde yer almaz
    if (isWarehouseSupplier(s.partnerName, undefined, s.warehouseId, s.isWarehouseSupplier, s.partnerId)) {
      return;
    }
    // 2. Müşteri bilgisi tedarikçi listesinde gözükmez (dinamik müşteri kimliği ile)
    if (isMatchingCustomer(s.partnerId, s.partnerName)) {
      return;
    }
    // 3. Satış siparişi (ORD-, SO-) kartları tedarikçi olarak listelenemez
    const docNo = String(s.orderNo || '').trim().toUpperCase();
    if (docNo.startsWith('ORD-') || docNo.startsWith('ORD/') || docNo.startsWith('SO-') || docNo.startsWith('SO/')) {
      return;
    }

    const key = `${s.orderId || 0}_${s.partnerId || 0}_${(s.orderNo || '').trim().toLowerCase()}`;
    if (seenSupplierKeys.has(key)) return;
    seenSupplierKeys.add(key);
    allSuppliers.push(s);
  };

  // 1. ÖNCELİK: /terminal/Orders/{orderId}/Suppliers endpoint'ini çağır
  if (orderId) {
    try {
      const oRes = await api.get(`/terminal/Orders/${orderId}/Suppliers`).catch(() => ({ data: [] }));
      let oData: any[] = [];
      if (Array.isArray(oRes.data)) oData = oRes.data;
      else if (Array.isArray(oRes.data?.data)) oData = oRes.data.data;

      for (const item of oData) {
        const flagWh = item.isWarehouseSupplier ?? item.IsWarehouseSupplier;
        if (flagWh === true) continue;
        const pId = Number(item.partnerId || item.PartnerId || 0);
        const whId = item.warehouseId ?? item.WarehouseId;
        let pCount = Number(item.productCount ?? item.ProductCount ?? 0);
        let tOrdered = Number(item.totalOrderedQty ?? item.TotalOrderedQty ?? item.totalQty ?? 0);
        let tReceived = Number(item.totalReceivedQty ?? item.TotalReceivedQty ?? 0);
        const poId = Number(item.orderId || item.OrderId || orderId);
        const sName = item.partnerName || item.PartnerName || item.supplierName || 'Tedarikçi Cari Adı Yok';
        if (isWarehouseSupplier(sName, undefined, whId, flagWh, pId)) continue;

        if (poId > 0) {
          try {
            const dRes = await api.get(`/terminal/Orders/Details?id=${poId}&excludeWarehouseItems=true`).catch(() => null);
            const rawD = Array.isArray(dRes?.data) ? dRes.data : (dRes?.data?.data || []);
            const dData = rawD.filter(
              (l: any) =>
                !l.isFromWarehouse &&
                !isWarehouseSupplier(l.supplierNote || l.warehouseName, undefined, l.warehouseId, l.isFromWarehouse, l.partnerId ?? pId)
            );
            if (rawD.length > 0 && dData.length === 0) {
              continue;
            }
            if (dData.length > 0) {
              pCount = dData.length;
              tOrdered = dData.reduce((sum: number, l: any) => sum + Number(l.orderedQty || l.quantity || 0), 0);
              tReceived = dData.reduce((sum: number, l: any) => sum + Number(l.receivedQty || 0), 0);
            }
          } catch { }
        }

        addSupplier({
          orderId: poId,
          orderNo: item.orderNo || item.OrderNo || undefined,
          partnerId: pId,
          partnerName: sName,
          productCount: pCount,
          totalOrderedQty: tOrdered,
          totalReceivedQty: tReceived,
          totalQty: tOrdered,
          isReceiptCompleted: tOrdered > 0 && tReceived >= tOrdered,
          isWarehouseSupplier: false,
        });
      }
    } catch (err) {
      console.log('[getOrderSuppliers] error from /terminal/Orders/Suppliers:', err);
    }
  }

  // 2. Eğer RFQ veya orderId varsa, /terminal/Orders/List?includeWarehouseOrders=true üzerindeki gerçek PO'ları da tara
  if (rfqNo || orderId) {
    try {
      const ordersRes = await api.get('/terminal/Orders/List?includeWarehouseOrders=true&pageSize=1000').catch(() => ({ data: [] }));
      const rawList: any[] = Array.isArray(ordersRes.data)
        ? ordersRes.data
        : (ordersRes.data?.data || []);

      const rfqClean = (rfqNo || '').trim().toLowerCase();

      // Ana satış siparişinden tam müşteri adı ve ID bilgisini zenginleştir
      const parentSalesOrder = rawList.find((ord: any) => {
        if (isChildPurchaseOrder(ord)) return false;
        const oId = Number(ord.id || ord.orderId || 0);
        const ordRfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
        return (orderId > 0 && oId === Number(orderId)) || (rfqClean && ordRfq === rfqClean);
      });
      if (parentSalesOrder) {
        const parentCustId = Number(parentSalesOrder.partnerId || 0);
        const parentCustName = String(parentSalesOrder.partnerName || '').trim();
        if (parentCustId > 0 && !resolvedCustomerPartnerId) resolvedCustomerPartnerId = parentCustId;
        if (parentCustName && (!resolvedCustomerName || resolvedCustomerName.endsWith('...'))) {
          resolvedCustomerName = parentCustName;
        }
      }

      for (const ord of rawList) {
        const oNo = String(ord.orderNo || '').trim();
        const ordRfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
        const sName = ord.partnerName ? String(ord.partnerName).trim() : '';
        const pId = Number(ord.partnerId || ord.PartnerId || 0);

        if (isWarehouseSupplier(sName, undefined, ord.outputWarehouseId || ord.warehouseId, ord.isWarehouseOnlyOrder, pId)) {
          continue;
        }

        if (isChildPurchaseOrder(ord) && rfqClean && ordRfq === rfqClean) {
          const poId = Number(ord.id || ord.orderId || 0);
          let pCount = Number(ord.productCount || 0);
          let tOrd = Number(ord.totalOrderedQty ?? ord.totalQty ?? 0);
          let tRec = Number(ord.totalReceivedQty ?? 0);

          if (poId > 0) {
            try {
              const dRes = await api.get(`/terminal/Orders/Details?id=${poId}&excludeWarehouseItems=true`).catch(() => null);
              const rawD = Array.isArray(dRes?.data) ? dRes.data : (dRes?.data?.data || []);
              const dData = rawD.filter(
                (l: any) =>
                  !l.isFromWarehouse &&
                  !isWarehouseSupplier(l.supplierNote || l.warehouseName, undefined, l.warehouseId, l.isFromWarehouse, l.partnerId ?? pId)
              );
              if (rawD.length > 0 && dData.length === 0) {
                continue;
              }
              if (dData.length > 0) {
                pCount = dData.length;
                tOrd = dData.reduce((sum: number, l: any) => sum + Number(l.orderedQty || l.quantity || 0), 0);
                tRec = dData.reduce((sum: number, l: any) => sum + Number(l.receivedQty || 0), 0);
              }
            } catch { }
          }

          addSupplier({
            orderId: poId || orderId,
            orderNo: oNo,
            partnerId: pId,
            partnerName: sName || `Tedarikçi (${oNo})`,
            productCount: pCount,
            totalOrderedQty: tOrd,
            totalReceivedQty: tRec,
            totalQty: tOrd,
            isReceiptCompleted: tOrd > 0 && tRec >= tOrd,
            isWarehouseSupplier: false,
          });
        }
      }
    } catch (poErr) {
      console.log('[getOrderSuppliers] PO search error:', poErr);
    }
  }

  // 3. /terminal/Packing/Orders/{orderId}/Suppliers endpoint'ini dene (yalnızca dış tedarikçileri al)
  if (allSuppliers.length === 0) {
    try {
      const pRes = await api.get(`/terminal/Packing/Orders/${orderId}/Suppliers?orderId=${orderId}`).catch(() => ({ data: [] }));
      let pData: any[] = [];
      if (Array.isArray(pRes.data)) pData = pRes.data;
      else if (Array.isArray(pRes.data?.data)) pData = pRes.data.data;

      for (const item of pData) {
        const sName = item.supplierName || item.partnerName || item.PartnerName || 'Tedarikçi Cari Adı Yok';
        const pId = Number(item.supplierId || item.partnerId || item.PartnerId || 0);
        if (item.isWarehouseSupplier === true || isWarehouseSupplier(item.warehouseName || sName, undefined, item.warehouseId, item.isWarehouseSupplier, pId)) {
          continue;
        }
        const pCount = item.productCount ?? item.ProductCount ?? 0;
        const tOrdered = Number(item.totalOrderedQty ?? item.TotalOrderedQty ?? item.totalQty ?? 0);
        const tReceived = Number(item.totalReceivedQty ?? item.TotalReceivedQty ?? item.receivedQty ?? 0);
        const isCompleted = item.isReceiptCompleted ?? item.IsReceiptCompleted ?? (tOrdered > 0 && tReceived >= tOrdered);

        addSupplier({
          orderId: Number(item.orderId || item.OrderId || orderId),
          orderNo: item.orderNo || item.OrderNo || undefined,
          partnerId: pId,
          partnerName: sName,
          productCount: pCount,
          totalOrderedQty: tOrdered,
          totalReceivedQty: tReceived,
          totalQty: tOrdered,
          isReceiptCompleted: !!isCompleted,
          isWarehouseSupplier: false,
        });
      }
    } catch (err) {
      console.log('[getOrderSuppliers] error from /terminal/Packing/Orders/Suppliers:', err);
    }
  }

  // 4. Dış tedarikçi bulunamadıysa yalnızca açıkça dış tedarikçi notu taşıyan satırları kontrol et (Müşteriyi veya şirket deposunu ASLA ekleme!)
  if (allSuppliers.length === 0) {
    try {
      const detailsRes = await api.get(`/terminal/Orders/Details?id=${orderId}&excludeWarehouseItems=true`).catch(() => ({ data: [] }));
      const rawD = Array.isArray(detailsRes.data) ? detailsRes.data : (detailsRes.data?.data || []);
      const externalDLines = rawD.filter(
        (l: any) =>
          !l.isFromWarehouse &&
          !isWarehouseSupplier(l.supplierNote || l.warehouseName, undefined, l.warehouseId, l.isFromWarehouse, l.partnerId)
      );
      if (externalDLines.length > 0) {
        const noteCounts = externalDLines.filter((l: any) => l.supplierNote && String(l.supplierNote).trim().length > 0);
        if (noteCounts.length > 0) {
          const totalOrd = externalDLines.reduce((s: number, l: any) => s + Number(l.orderedQty || l.quantity || 0), 0);
          const totalRec = externalDLines.reduce((s: number, l: any) => s + Number(l.receivedQty || 0), 0);
          const extLabel = String(noteCounts[0].supplierNote).trim();
          if (!isWarehouseSupplier(extLabel)) {
            addSupplier({
              orderId: Number(orderId),
              partnerId: -1000,
              partnerName: extLabel,
              productCount: externalDLines.length,
              totalOrderedQty: totalOrd,
              totalReceivedQty: totalRec,
              totalQty: totalOrd,
              isReceiptCompleted: totalOrd > 0 && totalRec >= totalOrd,
              isWarehouseSupplier: false,
            });
          }
        }
      }
    } catch { }
  }

  // AsyncStorage'daki tedarikçi bazlı tamamlandı durumlarını harmanla
  try {
    for (let s of allSuppliers) {
      const sDone = (await AsyncStorage.getItem(`@order_receipt_completed_${s.orderId}_${s.partnerId}`).catch(() => null))
        || (await AsyncStorage.getItem(`@order_receipt_completed_${orderId}_${s.partnerId}`).catch(() => null));
      // SADECE ve SADECE bu tedarikçi tamamlandıysa veya sunucudan tamamı teslim alındı geldiyse tamamlandı say
      const isDone = ((s.totalOrderedQty || 0) > 0 && (s.totalReceivedQty || 0) >= (s.totalOrderedQty || 0)) || sDone === 'true';
      s.isReceiptCompleted = isDone;
      if (sDone === 'true' && (s.totalReceivedQty || 0) < (s.totalOrderedQty || 0)) {
        s.totalReceivedQty = s.totalOrderedQty;
      }
    }
  } catch { }

  // Eğer bu siparişin tüm dış tedarikçileri tamamlandıysa siparişi tamamlandı olarak işaretle
  if (allSuppliers.length > 0 && allSuppliers.every(s => s.isReceiptCompleted)) {
    try {
      await AsyncStorage.setItem(`@order_receipt_completed_${orderId}`, 'true');
      const compStr = await AsyncStorage.getItem('@completed_orders_list');
      const compList: number[] = compStr ? JSON.parse(compStr) : [];
      if (!compList.includes(orderId)) {
        compList.push(orderId);
        await AsyncStorage.setItem('@completed_orders_list', JSON.stringify(compList));
      }
    } catch { }
  }

  return allSuppliers;
}

export async function getOrders(search?: string): Promise<Order[]> {
  const api = await getApi();
  await ensureCompanyWarehousesLoaded();
  const searchParam = search ? `?search=${encodeURIComponent(search)}&page=1&pageSize=1000` : '?page=1&pageSize=1000';

  try {
    const [resOrdersList, resOrderlist] = await Promise.all([
      api.get(`/terminal/Orders/List${searchParam}`).catch(() => ({ data: [] })),
      api.get('/terminal/Orderlist?startRow=0&endRow=500').catch(() => ({ data: null })),
    ]);

    let ordersListData: any[] = [];
    if (resOrdersList.data) {
      if (Array.isArray(resOrdersList.data)) ordersListData = resOrdersList.data;
      else if (Array.isArray(resOrdersList.data.data)) ordersListData = resOrdersList.data.data;
    }

    let orderlistData: any[] = [];
    if (resOrderlist.data) {
      if (Array.isArray(resOrderlist.data.order)) orderlistData = resOrderlist.data.order;
      else if (Array.isArray(resOrderlist.data.data)) orderlistData = resOrderlist.data.data;
      else if (Array.isArray(resOrderlist.data)) orderlistData = resOrderlist.data;
    }

    // 1. Harici PO satınalma siparişlerini RFQ bazında topla; şirketin kendi aktif depolarına / iç carisine ait PO'lar Mal Kabul listesine alınmaz
    const anyPoRfqSet = new Set<string>();
    const poInfoByRfq = new Map<
      string,
      {
        poNumbers: string[];
        supplierNames: string[];
        totalProductCount: number;
        totalOrderedQty: number;
        totalReceivedQty: number;
        sampleVesselName?: string;
        sampleOrderDate?: string;
        firstPoId?: number;
      }
    >();
    const allRaw = [...ordersListData, ...orderlistData];
    allRaw.forEach((ord: any) => {
      const oNo = String(ord.orderNo || '').trim();
      const rfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
      const sName = ord.partnerName ? String(ord.partnerName).trim() : '';
      const pId = Number(ord.partnerId || ord.PartnerId || 0);
      const vName = ord.vesselName ? String(ord.vesselName).trim() : '';
      const isChildPo = isChildPurchaseOrder(ord);
      if (isChildPo && rfq) {
        anyPoRfqSet.add(rfq);
      }

      const isWhPo = isWarehouseSupplier(
        sName,
        undefined,
        ord.outputWarehouseId || ord.warehouseId,
        ord.isWarehouseOnlyOrder,
        pId
      );

      if (isChildPo && rfq && !isWhPo) {
        if (!poInfoByRfq.has(rfq)) {
          poInfoByRfq.set(rfq, {
            poNumbers: [],
            supplierNames: [],
            totalProductCount: 0,
            totalOrderedQty: 0,
            totalReceivedQty: 0,
            sampleVesselName: vName,
            sampleOrderDate: ord.transactionDate || ord.orderDate,
            firstPoId: Number(ord.orderId || ord.id || 0),
          });
        }
        const entry = poInfoByRfq.get(rfq)!;
        if (oNo && !entry.poNumbers.includes(oNo)) entry.poNumbers.push(oNo);
        if (sName && !entry.supplierNames.includes(sName)) {
          entry.supplierNames.push(sName);
        }
        entry.totalProductCount += Number(ord.productCount || 0);
        entry.totalOrderedQty += Number(ord.totalOrderedQty || 0);
        entry.totalReceivedQty += Number(ord.totalReceivedQty || 0);
        if (!entry.sampleVesselName && vName) entry.sampleVesselName = vName;
      }
    });

    // 2. Birleşik havuz: Tedarikçiler (PO) tek tek GELMEYECEK! Teklife / Satış Siparişine (ORD/RFQ) bağlı gelecek!
    const seenDocs = new Set<string>();
    const seenIds = new Set<string>();
    const seenRfqs = new Set<string>();
    const mappedOrders: Order[] = [];

    // AsyncStorage'daki tamamlanan sipariş kimliklerini yükle
    let localCompletedOrderIds = new Set<number>();
    try {
      const compStr = await AsyncStorage.getItem('@completed_orders_list');
      if (compStr) {
        const arr = JSON.parse(compStr);
        if (Array.isArray(arr)) {
          arr.forEach((n: any) => localCompletedOrderIds.add(Number(n)));
        }
      }
    } catch { }

    // Önce /terminal/Orders/List kayıtları
    for (const item of ordersListData) {
      const docNo = String(item.orderNo || '').trim();
      const id = item.orderId || item.OrderId || item.id;
      if (isProposalOrOffer(docNo, item.orderStatus || item.status)) continue;
      if (isChildPurchaseOrder(item)) continue;
      if (item.isWarehouseOnlyOrder === true || item.hasExternalSuppliers === false) continue;

      const rfqKey = item.rfqNo ? String(item.rfqNo).trim().toLowerCase() : '';
      if (rfqKey && seenRfqs.has(rfqKey)) continue;

      if (docNo && seenDocs.has(docNo)) continue;
      if (id && seenIds.has(String(id))) continue;
      if (docNo) seenDocs.add(docNo);
      if (id) seenIds.add(String(id));
      if (rfqKey) seenRfqs.add(rfqKey);

      const poInfo = rfqKey ? poInfoByRfq.get(rfqKey) : null;

      // Mal kabul ekranına yalnızca dış tedarikçiden gelen ürünler düşer; tamamı şirket deposundan verilen siparişler alınmaz
      const hasExternalPo = !!(poInfo && poInfo.supplierNames.length > 0 && poInfo.totalOrderedQty > 0);
      if (rfqKey && anyPoRfqSet.has(rfqKey) && !hasExternalPo) {
        continue;
      }
      if (!hasExternalPo && item.hasExternalSuppliers !== true) {
        continue;
      }

      const numId = Number(id);
      const isLocallyDone = localCompletedOrderIds.has(numId);
      const isLocallyReceiptCompleted = (await AsyncStorage.getItem(`@order_receipt_completed_${numId}`).catch(() => null)) === 'true';

      // Sipariş kalem ve miktarı: Dış tedarikçi PO'ları varsa yalnızca dış tedarikçilerin toplam kalem ve miktarını esas al
      const pCount = (poInfo && poInfo.totalProductCount > 0)
        ? poInfo.totalProductCount
        : Number(item.productCount || 0);
      const totalOrdered = (poInfo && poInfo.totalOrderedQty > 0)
        ? poInfo.totalOrderedQty
        : Number(item.totalOrderedQty ?? item.TotalOrderedQty ?? 0);
      let totalReceived = (poInfo && poInfo.totalOrderedQty > 0)
        ? poInfo.totalReceivedQty
        : Number(item.totalReceivedQty ?? item.TotalReceivedQty ?? 0);

      const serverStatus = (item.orderStatus || item.purchaseOrderStatus || item.status || '').toLowerCase().trim();
      const serverDone = item.isReceiptCompleted || serverStatus.includes('tamamlandı') || serverStatus.includes('tamam');

      // Siparişin tüm tedarikçileri tamamlandı mı (yerel kayıt veya sunucu durumu veya miktar eşleşmesi)
      const isReceiptCompleted = isLocallyDone || isLocallyReceiptCompleted || serverDone || (totalOrdered > 0 && totalReceived >= totalOrdered);

      if (isReceiptCompleted && totalReceived < totalOrdered) {
        totalReceived = totalOrdered;
      }

      // Durum belirleme: Tamamlandı, Kısmen Kabul veya Bekliyor
      let orderStatus = item.orderStatus || 'Mal Kabul Bekliyor';
      if (isReceiptCompleted) {
        orderStatus = 'Mal Kabul Tamamlandı';
      } else if (totalReceived > 0 || orderStatus.toLowerCase().includes('kısmi') || orderStatus.toLowerCase().includes('kısmen')) {
        orderStatus = 'Kısmen Kabul';
      }
      const isPackingCompleted = item.isPackingCompleted ?? item.IsPackingCompleted ?? false;

      mappedOrders.push({
        id: numId,
        documentNo: docNo || `ORD-${id}`,
        orderDate: item.transactionDate || '',
        partnerId: item.partnerId || 0,
        partnerName: item.partnerName || 'Müşteri Belirtilmemiş',
        status: orderStatus,
        totalAmount: Number(item.ttlAmount || 0),
        warehouseId: item.outputWarehouseId ?? item.warehouseId,
        warehouseName: item.warehouseName ?? null,
        hasExternalSuppliers: item.hasExternalSuppliers ?? true,
        isWarehouseOnlyOrder: false,
        note: item.note,
        rfqNo: item.rfqNo ? String(item.rfqNo) : undefined,
        vesselName: item.vesselName ? String(item.vesselName) : (poInfo?.sampleVesselName || undefined),
        productCount: pCount,
        totalOrderedQty: totalOrdered,
        totalReceivedQty: totalReceived,
        isReceiptCompleted: !!isReceiptCompleted,
        isPackingCompleted: !!isPackingCompleted,
        lines: item.details || [],
        supplierNames: poInfo?.supplierNames || [],
        poNumbers: poInfo?.poNumbers || [],
      });
    }

    // Ardından /terminal/Orderlist'ten gelen ancak henüz listede olmayan satış siparişleri
    for (const item of orderlistData) {
      const docNo = String(item.orderNo || '').trim();
      const id = item.id || item.orderId || item.OrderId;
      if (isProposalOrOffer(docNo, item.orderStatus)) continue;
      if (isChildPurchaseOrder(item)) continue;
      if (item.isWarehouseOnlyOrder === true || item.hasExternalSuppliers === false) continue;

      const rfqVal = item.rfqNo || item.customerRefNo || item.offer?.partnerRefNo || item.offer?.rfqNo;
      const rfqKey = rfqVal ? String(rfqVal).trim().toLowerCase() : '';
      if (rfqKey && seenRfqs.has(rfqKey)) continue;

      if (docNo && seenDocs.has(docNo)) continue;
      if (id && seenIds.has(String(id))) continue;
      if (docNo) seenDocs.add(docNo);
      if (id) seenIds.add(String(id));
      if (rfqKey) seenRfqs.add(rfqKey);

      const poInfo = rfqKey ? poInfoByRfq.get(rfqKey) : null;

      // Dış tedarikçisi olmayan / tamamı şirket deposundan verilen siparişler Mal Kabul ekranına alınmaz
      const hasExternalPo = !!(poInfo && poInfo.supplierNames.length > 0 && poInfo.totalOrderedQty > 0);
      if (rfqKey && anyPoRfqSet.has(rfqKey) && !hasExternalPo) {
        continue;
      }
      if (!hasExternalPo && item.hasExternalSuppliers !== true) {
        continue;
      }

      const numId = Number(id);
      const isLocallyDone = localCompletedOrderIds.has(numId);
      const isLocallyReceiptCompleted = (await AsyncStorage.getItem(`@order_receipt_completed_${numId}`).catch(() => null)) === 'true';
      const pCount = (poInfo && poInfo.totalProductCount > 0)
        ? poInfo.totalProductCount
        : Number(item.productCount || (item.details?.length || 0));
      const tOrdered = (poInfo && poInfo.totalOrderedQty > 0)
        ? poInfo.totalOrderedQty
        : Number(item.totalOrderedQty || item.totalQty || 0);
      let tReceived = (poInfo && poInfo.totalOrderedQty > 0)
        ? poInfo.totalReceivedQty
        : Number(item.totalReceivedQty || 0);

      const serverStatus = (item.orderStatus || item.purchaseOrderStatus || item.status || '').toLowerCase().trim();
      const serverDone = item.isReceiptCompleted || serverStatus.includes('tamamlandı') || serverStatus.includes('tamam');

      const isReceiptCompleted = isLocallyDone || isLocallyReceiptCompleted || serverDone || (tOrdered > 0 && tReceived >= tOrdered);

      if (isReceiptCompleted && tReceived < tOrdered) {
        tReceived = tOrdered;
      }

      let orderStatus = item.orderStatus || 'Mal Kabul Bekliyor';
      if (isReceiptCompleted) {
        orderStatus = 'Mal Kabul Tamamlandı';
      } else if (tReceived > 0 || orderStatus.toLowerCase().includes('kısmi') || orderStatus.toLowerCase().includes('kısmen')) {
        orderStatus = 'Kısmen Kabul';
      }

      mappedOrders.push({
        id: numId,
        documentNo: docNo || `ORD-${id}`,
        orderDate: item.transactionDate || item.orderDate || '',
        partnerId: item.partnerId || item.partner?.id || 0,
        partnerName: item.partnerName || item.partner?.partnerName || 'Müşteri Belirtilmemiş',
        status: orderStatus,
        totalAmount: Number(item.ttlAmount || item.amount || 0),
        warehouseId: item.outputWarehouseId,
        note: item.note,
        rfqNo: rfqVal ? String(rfqVal) : undefined,
        vesselName: item.vesselName || item.offer?.vesselName || poInfo?.sampleVesselName || undefined,
        productCount: pCount,
        totalOrderedQty: tOrdered,
        totalReceivedQty: tReceived,
        isReceiptCompleted: !!isReceiptCompleted,
        isPackingCompleted: false,
        lines: item.details || [],
        supplierNames: poInfo?.supplierNames || [],
        poNumbers: poInfo?.poNumbers || [],
      });
    }

    // 3. Eğer henüz ORD'ye dönüşmemiş ancak PO'ları açılmış bir RFQ varsa, onu da RFQ bazında tek bir kart olarak ekle
    poInfoByRfq.forEach((poInfo, rfqKey) => {
      if (!seenRfqs.has(rfqKey)) {
        seenRfqs.add(rfqKey);
        const originalRfqNo =
          allRaw.find((x: any) => String(x.rfqNo || '').trim().toLowerCase() === rfqKey)?.rfqNo ||
          rfqKey.toUpperCase();

        const fakeId = poInfo.firstPoId || Math.floor(Math.random() * 100000);
        mappedOrders.push({
          id: fakeId,
          documentNo: originalRfqNo,
          orderDate: poInfo.sampleOrderDate || '',
          partnerId: 0,
          partnerName: 'Tedarikçi Satınalmaları',
          status: 'Teklif / Satınalma',
          totalAmount: 0,
          rfqNo: originalRfqNo,
          vesselName: poInfo.sampleVesselName,
          productCount: poInfo.totalProductCount,
          totalOrderedQty: poInfo.totalOrderedQty,
          totalReceivedQty: poInfo.totalReceivedQty,
          isReceiptCompleted: poInfo.totalOrderedQty > 0 && poInfo.totalReceivedQty >= poInfo.totalOrderedQty,
          isPackingCompleted: false,
          supplierNames: poInfo.supplierNames,
          poNumbers: poInfo.poNumbers,
        });
      }
    });

    // En yeni siparişleri en üstte göster
    mappedOrders.sort((a, b) => {
      const dateA = a.orderDate ? new Date(a.orderDate).getTime() : 0;
      const dateB = b.orderDate ? new Date(b.orderDate).getTime() : 0;
      if (dateB !== dateA) return dateB - dateA;
      return b.id - a.id;
    });

    let result = mappedOrders;
    if (search) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (o) =>
          (o.documentNo && o.documentNo.toLowerCase().includes(q)) ||
          (o.partnerName && o.partnerName.toLowerCase().includes(q)) ||
          (o.rfqNo && o.rfqNo.toLowerCase().includes(q)) ||
          (o.vesselName && o.vesselName.toLowerCase().includes(q)) ||
          (o.supplierNames && o.supplierNames.some((s) => s.toLowerCase().includes(q))) ||
          (o.poNumbers && o.poNumbers.some((p) => p.toLowerCase().includes(q)))
      );
    }

    return result;
  } catch (err) {
    console.warn('getOrders error:', err);
    return [];
  }
}

export async function getOrderDetail(
  id: number | string,
  options?: { excludeWarehouseLines?: boolean }
): Promise<Order> {
  const api = await getApi();
  await ensureCompanyWarehousesLoaded();
  const excludeQuery = options?.excludeWarehouseLines ? '&excludeWarehouseItems=true' : '';
  const response = await api.get(`/terminal/Orders/Details?id=${id}${excludeQuery}`);

  const rawLines = Array.isArray(response.data) ? response.data : (response.data?.data || []);
  const partnerName = rawLines.length > 0 ? (rawLines[0].partnerName || rawLines[0].partnername || 'Cari Yok') : 'Cari Yok';

  let lines: OrderLine[] = rawLines.map((item: any, index: number) => {
    const trimmedCode = String(item.stockCode || item.productCode || item.ProductCode || '').trim();
    const stockId = item.stockId || item.productId || item.ProductId || 0;
    const shelf = (item.shelfAddress && item.shelfAddress !== 'Tanımsız') ? String(item.shelfAddress).trim() : 'Tanımsız';
    const ordQty = Number(item.orderedQty ?? item.qty ?? item.quantity ?? 0);
    const recQty = Number(item.receivedQty ?? 0);
    const noteStr = item.supplierNote ? String(item.supplierNote).trim() : null;
    const matchedWh = matchCompanyWarehouse(item.warehouseName || noteStr, item.warehouseId);
    const isFromWh =
      Boolean(item.isFromWarehouse) ||
      isWarehouseSupplier(item.warehouseName || noteStr, undefined, item.warehouseId, item.isFromWarehouse, item.partnerId);

    return {
      id: item.id || item.orderDetailId || index,
      orderId: Number(id),
      stockId: Number(stockId),
      stockCode: trimmedCode || `CODE-${index}`,
      impaCode: item.impaCode || item.IMPACode || undefined,
      stockName: item.stockName || item.productName || 'Ürün Adı Yok',
      stockNameTr: item.stockNameTr || undefined,
      brand: item.brand || undefined,
      model: item.model || undefined,
      quantity: ordQty,
      orderedQty: ordQty,
      receivedQty: recQty,
      pickedQty: 0,
      unit: item.unit || 'PCS',
      unitPrice: Number(item.unitPrice || item.price || 0),
      purchasePrice: Number(item.purchasePrice || item.prchPrice || 0),
      purchaseCurrency: item.purchaseCurrency || item.currencyPurchase || undefined,
      currency: item.currency || 'EUR',
      isPicked: recQty >= ordQty && ordQty > 0,
      shelfAddress: shelf,
      barcode: item.barcode || undefined,
      isFromWarehouse: isFromWh,
      warehouseId: item.warehouseId ?? matchedWh?.id ?? null,
      warehouseName: item.warehouseName || matchedWh?.warehouseName || null,
      supplierNote: noteStr,
      substitutionStatus: item.substitutionStatus || undefined,
      substituteStockId: item.substituteStockId ? Number(item.substituteStockId) : undefined,
      substituteStockCode: item.substituteStockCode || undefined,
      substituteStockName: item.substituteStockName || undefined,
      substituteRequestedQty: item.substituteRequestedQty ? Number(item.substituteRequestedQty) : undefined,
      substituteNote: item.substituteNote || undefined,
      reviewerNote: item.reviewerNote || undefined,
    };
  });

  if (options?.excludeWarehouseLines) {
    lines = lines.filter((l) => !l.isFromWarehouse);
  }

  return {
    id: Number(id),
    documentNo: `ORD-${id}`,
    orderDate: '',
    partnerId: 0,
    partnerName: partnerName,
    status: 'Sipariş Detayı',
    totalAmount: lines.reduce((sum, l) => sum + (l.unitPrice || 0) * l.quantity, 0),
    lines,
  };
}

export async function getSupplierOrderDetail(
  orderId: number,
  supplierId: number,
  rfqNo?: string,
  poNumbers?: string[],
  options?: { excludeWarehouseLines?: boolean }
): Promise<Order> {
  const api = await getApi();
  await ensureCompanyWarehousesLoaded();
  if (options?.excludeWarehouseLines && isWarehouseSupplier(undefined, undefined, undefined, undefined, supplierId)) {
    return {
      id: orderId,
      documentNo: `ORD-${orderId}`,
      orderDate: '',
      partnerId: supplierId,
      partnerName: 'Depo',
      status: 'Sipariş Detayı',
      totalAmount: 0,
      lines: [],
    };
  }
  const response = await api.get(`/terminal/Orders/${orderId}/Supplier/${supplierId}/Details`);

  const rawLines = Array.isArray(response.data) ? response.data :
    (response.data && Array.isArray(response.data.data) ? response.data.data : []);

  // 1. Bu sipariş ve tedarikçiye ait PO (Satınalma Siparişi) varsa eşleştirilen gerçek stokları çek
  let poItems: any[] = [];
  try {
    const ordersListRes = await api.get('/terminal/Orders/List?pageSize=1000').catch(() => ({ data: [] }));
    const ordersData: any[] = Array.isArray(ordersListRes.data)
      ? ordersListRes.data
      : (ordersListRes.data?.data || []);

    const rfqClean = (rfqNo || '').trim().toLowerCase();
    const poListClean = (poNumbers || []).map((p) => p.trim().toLowerCase());

    const matchedPo = ordersData.find((o: any) => {
      const oNo = String(o.orderNo || '').trim();
      const pId = Number(o.partnerId || 0);
      const oRfq = String(o.rfqNo || '').trim().toLowerCase();
      if (!isChildPurchaseOrder(o)) return false;
      if (pId !== supplierId) return false;
      if (rfqClean && oRfq === rfqClean) return true;
      if (poListClean.includes(oNo.toLowerCase())) return true;
      return false;
    });

    if (matchedPo) {
      const poId = matchedPo.orderId || matchedPo.id;
      if (poId) {
        const poRes = await api.get(`/terminal/Orders/Details?id=${poId}`).catch(() => null);
        if (poRes?.data) {
          poItems = Array.isArray(poRes.data) ? poRes.data : (poRes.data?.lines || poRes.data?.data || []);
        }
      }
    }
  } catch (poErr) {
    console.log('[getSupplierOrderDetail] PO details fetch error:', poErr);
  }

  const lines: OrderLine[] = await Promise.all(
    rawLines.map(async (item: any, index: number) => {
      const trimmedCode = String(item.stockCode || item.productCode || item.ProductCode || '').trim();
      const stockId = item.stockId || item.productId || item.ProductId || 0;
      let shelf = (item.shelfAddress && item.shelfAddress !== 'Tanımsız') ? String(item.shelfAddress).trim() : 'Tanımsız';
      const ordQty = Number(item.orderedQty ?? item.qty ?? item.quantity ?? 0);
      const recQty = Number(item.receivedQty ?? 0);

      const isSubApproved = item.substitutionStatus === 'Approved';
      const subStockId = item.substituteStockId ? Number(item.substituteStockId) : undefined;
      const subStockCode = item.substituteStockCode ? String(item.substituteStockCode).trim() : undefined;
      const subStockName = item.substituteStockName ? String(item.substituteStockName).trim() : undefined;
      const subBrand = item.substituteBrand ? String(item.substituteBrand).trim() : undefined;
      const subReqQty = item.substituteRequestedQty ? Number(item.substituteRequestedQty) : undefined;

      // PO satırları ile eşleşme tespiti (Depoda eşleştirilen stok)
      let poMatchedItem: any = null;
      if (poItems.length > 0) {
        poMatchedItem = poItems.find(
          (pi: any) =>
            (item.offerDetailId && pi.offerDetailId === item.offerDetailId) ||
            (pi.stockId && pi.stockId === stockId) ||
            (pi.stockCode && pi.stockCode.trim().toLowerCase() === trimmedCode.toLowerCase())
        );
        if (!poMatchedItem && index < poItems.length) {
          poMatchedItem = poItems[index];
        }
      }

      // 1. ÖNCELİK: Muadil önerilmiş ve ONAYLANMIŞ ise (Approved) -> Muadil ürün detayları esastır!
      // 2. ÖNCELİK: PO/Depo eşleştirmesi yapılmış ürün varsa -> Eşleştirilen ürün detayları esastır!
      // 3. ÖNCELİK: Orijinal sipariş satırı
      let finalStockId = Number(stockId);
      let finalStockCode = trimmedCode || `CODE-${index}`;
      let finalStockName = item.stockName || item.productName || 'Ürün Adı Yok';
      let finalStockNameTr = item.stockNameTr || undefined;
      let finalBrand = item.brand || undefined;
      let finalModel = item.model || undefined;
      let finalBarcode = item.barcode || undefined;
      let finalOrdQty = ordQty;
      let isSubstituted = false;

      if (isSubApproved && subStockCode) {
        finalStockId = subStockId || Number(stockId);
        finalStockCode = subStockCode;
        finalStockName = subStockName || finalStockName;
        finalBrand = subBrand || finalBrand;
        finalOrdQty = subReqQty || ordQty;
        isSubstituted = true;
      } else if (poMatchedItem) {
        finalStockId = poMatchedItem.stockId || finalStockId;
        finalStockCode = poMatchedItem.stockCode ? String(poMatchedItem.stockCode).trim() : finalStockCode;
        finalStockName = poMatchedItem.stockName || poMatchedItem.productName || finalStockName;
        finalStockNameTr = poMatchedItem.stockNameTr || finalStockNameTr;
        finalBrand = poMatchedItem.brand || finalBrand;
        finalModel = poMatchedItem.model || finalModel;
        finalBarcode = poMatchedItem.barcode || finalBarcode;
        if (poMatchedItem.shelfAddress && poMatchedItem.shelfAddress !== 'Tanımsız') {
          shelf = String(poMatchedItem.shelfAddress).trim();
        }
      }

      // Eksik raf, marka, model veya barkod varsa getStockDetailsForCode ile zenginleştir
      if (!finalBrand || shelf === 'Tanımsız' || !finalBarcode) {
        try {
          const ext = await getStockDetailsForCode(finalStockCode);
          if (ext) {
            if (ext.shelfAddress && ext.shelfAddress !== 'Tanımsız' && shelf === 'Tanımsız') {
              shelf = ext.shelfAddress;
            }
            if (ext.brand && !finalBrand) {
              finalBrand = ext.brand;
            }
            if (ext.model && !finalModel) {
              finalModel = ext.model;
            }
            if (ext.stockNameTr && !finalStockNameTr) {
              finalStockNameTr = ext.stockNameTr;
            }
            if (ext.barcode && !finalBarcode) {
              finalBarcode = ext.barcode;
            }
          }
        } catch { }
      }

      const noteStr = item.supplierNote ? String(item.supplierNote).trim() : null;
      const matchedWh = matchCompanyWarehouse(item.warehouseName || noteStr, item.warehouseId);
      const isFromWh =
        Boolean(item.isFromWarehouse) ||
        isWarehouseSupplier(item.warehouseName || noteStr, undefined, item.warehouseId, item.isFromWarehouse, item.partnerId ?? supplierId);

      return {
        id: item.id || item.orderDetailId || index,
        orderId: orderId,
        stockId: finalStockId,
        stockCode: finalStockCode,
        impaCode: item.impaCode || item.IMPACode || undefined,
        stockName: finalStockName,
        stockNameTr: finalStockNameTr,
        brand: finalBrand,
        model: finalModel,
        quantity: finalOrdQty,
        orderedQty: finalOrdQty,
        receivedQty: recQty,
        pickedQty: 0,
        unit: item.unit || 'PCS',
        unitPrice: Number(item.unitPrice || item.price || 0),
        purchasePrice: Number(item.purchasePrice || item.prchPrice || 0),
        purchaseCurrency: item.purchaseCurrency || item.currencyPurchase || undefined,
        currency: item.currency || 'EUR',
        isPicked: recQty >= finalOrdQty && finalOrdQty > 0,
        shelfAddress: shelf,
        barcode: finalBarcode,
        isFromWarehouse: isFromWh,
        warehouseId: item.warehouseId ?? matchedWh?.id ?? null,
        warehouseName: item.warehouseName || matchedWh?.warehouseName || null,
        supplierNote: noteStr,
        originalStockCode: isSubstituted ? trimmedCode : undefined,
        originalStockName: isSubstituted ? (item.stockName || item.productName) : undefined,
        isSubstituted,
        substitutionStatus: item.substitutionStatus || undefined,
        substituteStockId: subStockId,
        substituteStockCode: subStockCode,
        substituteStockName: subStockName,
        substituteBrand: subBrand,
        substitutePurchasePrice: item.substitutePurchasePrice ? Number(item.substitutePurchasePrice) : (item.substitutePrchPrice ? Number(item.substitutePrchPrice) : undefined),
        substituteSalePrice: item.substituteSalePrice ? Number(item.substituteSalePrice) : undefined,
        substituteCurrency: item.substituteCurrency || undefined,
        substituteRequestedQty: subReqQty,
        substituteNote: item.substituteNote || undefined,
        reviewerNote: item.reviewerNote || undefined,
      };
    })
  );

  const filteredLines = options?.excludeWarehouseLines ? lines.filter((l) => !l.isFromWarehouse) : lines;

  return {
    id: orderId,
    documentNo: `ORD-${orderId}`,
    orderDate: '',
    partnerId: supplierId,
    partnerName: rawLines.length > 0 ? (rawLines[0].partnerName || rawLines[0].PartnerName || 'Tedarikçi') : 'Tedarikçi',
    status: 'Sipariş Detayı',
    totalAmount: filteredLines.reduce((sum, l) => sum + (l.unitPrice || 0) * l.quantity, 0),
    lines: filteredLines,
  };
}

export interface TerminalOrderReceiptLineDto {
  orderDetailId: number;
  receivedQty: number;
}

export interface TerminalOrderReceiptDto {
  orderId: number;
  supplierId: number;
  warehouseId: number;
  documentNo?: string;
  remarks?: string;
  lines: TerminalOrderReceiptLineDto[];
}

/** Sipariş toplama/kabul makbuzunu sunucuya kaydeder */
export async function saveOrderSupplierReceipt(payload: TerminalOrderReceiptDto): Promise<any> {
  const api = await getApi();
  const response = await api.post('/terminal/save-order-supplier-receipt', payload);

  if (response.data && response.data.success === false) {
    const err: any = new Error(response.data.message || 'Sipariş kabulü kaydedilemedi.');
    err.response = response;
    throw err;
  }
  return response.data;
}

