const axios = require('axios');
const fs = require('fs');
const auth = JSON.parse(fs.readFileSync('scratch/auth_result_utf8.json', 'utf8').replace(/^\uFEFF/, ''));
const api = axios.create({ baseURL: 'https://api.blackskyqore.com/AppApi/api', headers: { Authorization: 'Bearer ' + auth.token } });

function isPurchaseOrder(orderNo) {
  if (!orderNo) return false;
  const upper = String(orderNo).trim().toUpperCase();
  return upper.startsWith('PO-') || upper.startsWith('PO/');
}

function isProposalOrOffer(orderNo, status) {
  if (!orderNo && !status) return false;
  const no = String(orderNo || '').trim().toUpperCase();
  const st = String(status || '').trim().toLowerCase();
  if (
    st.includes('teklif') || st.includes('talep') || st.includes('taslak') ||
    st.includes('draft') || st.includes('onay bekliyor') || st.includes('iptal') || st.includes('cancel')
  ) return true;
  if (
    no.startsWith('RFQ-') || no.startsWith('RFQ/') || no.startsWith('REQ-') ||
    no.startsWith('REQ/') || no.startsWith('OFR-') || no.startsWith('OFR/') ||
    no.startsWith('TEK-') || no.startsWith('TEK/')
  ) return true;
  return false;
}

async function testGetActivePackingOrders(search) {
  const queryString = search ? `?search=${encodeURIComponent(search)}` : '';
  const [packingRes, ordersListRes, orderlistRes] = await Promise.all([
    api.get(`/terminal/Packing/Orders${queryString}`).catch(() => ({ data: [] })),
    api.get('/terminal/Orders/List?pageSize=1000').catch(() => ({ data: [] })),
    api.get('/terminal/Orderlist?startRow=0&endRow=500').catch(() => ({ data: null }))
  ]);

  const packingData = Array.isArray(packingRes.data) ? packingRes.data : (packingRes.data?.data || []);
  const ordersListData = Array.isArray(ordersListRes.data) ? ordersListRes.data : (ordersListRes.data?.data || []);
  const orderlistData = Array.isArray(orderlistRes.data?.order) ? orderlistRes.data.order : (orderlistRes.data?.data || []);

  const allRaw = [...ordersListData, ...orderlistData];

  const poInfoByRfq = new Map();
  allRaw.forEach((ord) => {
    const oNo = String(ord.orderNo || '').trim();
    const rfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
    const sName = ord.partnerName ? String(ord.partnerName).trim() : '';

    if (isPurchaseOrder(oNo) && rfq) {
      if (!poInfoByRfq.has(rfq)) {
        poInfoByRfq.set(rfq, { poNumbers: [], supplierNames: [], totalProductCount: 0, totalOrderedQty: 0, totalReceivedQty: 0 });
      }
      const entry = poInfoByRfq.get(rfq);
      if (oNo && !entry.poNumbers.includes(oNo)) entry.poNumbers.push(oNo);
      if (sName && !entry.supplierNames.includes(sName)) entry.supplierNames.push(sName);
      entry.totalProductCount += Number(ord.productCount || 0);
      entry.totalOrderedQty += Number(ord.totalOrderedQty || 0);
      entry.totalReceivedQty += Number(ord.totalReceivedQty || 0);
    }
  });

  const seenSalesIds = new Set();
  const seenSalesDocs = new Set();
  const salesOrdersListData = [];

  for (const ord of allRaw) {
    const docNo = String(ord.orderNo || '').trim();
    if (isPurchaseOrder(docNo)) continue;
    if (isProposalOrOffer(docNo, ord.orderStatus || ord.status)) continue;
    const oId = Number(ord.orderId || ord.id || 0);
    const oDoc = docNo.toLowerCase();
    if (oId > 0 && seenSalesIds.has(oId)) continue;
    if (oDoc && seenSalesDocs.has(oDoc)) continue;
    if (oId > 0) seenSalesIds.add(oId);
    if (oDoc) seenSalesDocs.add(oDoc);

    const rfqVal = ord.rfqNo || ord.customerRefNo || ord.offer?.partnerRefNo || ord.offer?.rfqNo;
    salesOrdersListData.push({
      ...ord,
      orderId: oId,
      id: oId,
      orderNo: docNo || `ORD-${oId}`,
      rfqNo: rfqVal ? String(rfqVal) : undefined,
      vesselName: ord.vesselName || ord.offer?.vesselName,
      partnerName: ord.partnerName || ord.partner?.partnerName,
      partnerId: ord.partnerId || ord.partner?.id,
      orderStatus: ord.orderStatus || 'Sipariş Oluşturuldu',
      assignedOperatorName: ord.warehouseStaff || ord.assignedOperatorName || undefined,
      productCount: Number(ord.productCount || (ord.details?.length || 0)),
      totalOrderedQty: Number(ord.totalOrderedQty || ord.totalQty || 0),
      totalReceivedQty: Number(ord.totalReceivedQty || 0),
    });
  }

  const realOrdersById = new Map();
  const realOrdersByOrderNo = new Map();
  const realOrdersByRfq = new Map();

  salesOrdersListData.forEach((ord) => {
    const oId = Number(ord.orderId || ord.id || 0);
    if (oId > 0) realOrdersById.set(oId, ord);
    if (ord.orderNo) realOrdersByOrderNo.set(String(ord.orderNo).trim().toLowerCase(), ord);
    if (ord.rfqNo) realOrdersByRfq.set(String(ord.rfqNo).trim().toLowerCase(), ord);
  });

  let validList = [];
  if (packingData.length > 0) {
    validList = packingData.filter((p) => {
      if (isPurchaseOrder(p.orderNo) || isProposalOrOffer(p.orderNo, p.status)) return false;
      const pOrderId = Number(p.orderId || 0);
      const pOrderNo = (p.orderNo || '').trim().toLowerCase();
      const pRfq = (p.rfqNo || '').trim().toLowerCase();
      const matchedReal = realOrdersById.get(pOrderId) || realOrdersByOrderNo.get(pOrderNo) || realOrdersByRfq.get(pRfq);
      if (!matchedReal && p.orderId === p.requestId) return false;
      return true;
    });

    for (const sOrd of salesOrdersListData) {
      const sId = Number(sOrd.orderId || sOrd.id || 0);
      const sDoc = (sOrd.orderNo || '').trim().toLowerCase();
      const alreadyIn = validList.some((v) => {
        const vId = Number(v.orderId || v.id || 0);
        const vDoc = (v.orderNo || '').trim().toLowerCase();
        return (sId > 0 && vId === sId) || (sDoc && vDoc === sDoc);
      });
      if (!alreadyIn) {
        validList.push(sOrd);
      }
    }
  } else if (salesOrdersListData.length > 0) {
    validList = salesOrdersListData;
  }

  let mapped = validList.map((o) => {
    const ratio = Number(o.packedRatio ?? 0);
    const isDone = o.isPackingCompleted ?? (ratio >= 100);
    const statusText = isDone ? 'Paketlendi' : (ratio > 0 ? `%${ratio} Paketlendi` : 'Paketlenecek');

    const pOrderId = Number(o.orderId || 0);
    const pOrderNo = (o.orderNo || '').trim().toLowerCase();
    const pRfq = (o.rfqNo || '').trim().toLowerCase();
    const matchedReal = realOrdersById.get(pOrderId) || realOrdersByOrderNo.get(pOrderNo) || realOrdersByRfq.get(pRfq);

    const realId = matchedReal?.orderId || o.orderId || o.id;
    const realDocNo = matchedReal?.orderNo || o.orderNo || `ORD-${realId}`;
    const realRfq = matchedReal?.rfqNo || o.rfqNo;
    const realVessel = matchedReal?.vesselName || o.vesselName;
    const realPartner = matchedReal?.partnerName || o.partnerName || 'Müşteri Belirtilmemiş';

    const rfqKey = String(realRfq || '').trim().toLowerCase();
    const poInfo = rfqKey ? poInfoByRfq.get(rfqKey) : null;

    const pCount = Number(o.productCount || matchedReal?.productCount || 0) || (poInfo?.totalProductCount || 0);
    const totalOrd = Number(o.totalOrderedQty ?? o.totalQty ?? matchedReal?.totalOrderedQty ?? 0) || (poInfo?.totalOrderedQty || 0);
    const totalRec = Number(o.totalReceivedQty ?? matchedReal?.totalReceivedQty ?? 0) || (poInfo?.totalReceivedQty || 0);

    let isReceiptVal;
    if (o.isReceiptCompleted !== undefined) {
      isReceiptVal = !!o.isReceiptCompleted;
    } else if (matchedReal?.isReceiptCompleted !== undefined) {
      isReceiptVal = !!matchedReal.isReceiptCompleted;
    } else if (totalOrd > 0) {
      isReceiptVal = totalRec >= totalOrd;
    } else {
      isReceiptVal = false;
    }

    return {
      id: o.requestId || realId,
      orderId: realId,
      documentNo: realDocNo,
      partnerId: o.partnerId || matchedReal?.partnerId,
      partnerName: realPartner,
      status: statusText,
      rfqNo: realRfq,
      vesselName: realVessel,
      productCount: pCount,
      totalPackedRatio: ratio,
      packedRatio: ratio,
      boxCount: o.boxCount || 0,
      palletCount: o.palletCount || 0,
      isReceiptCompleted: isReceiptVal,
      isPackingCompleted: isDone,
      isConvertedOrder: true,
      supplierNames: poInfo?.supplierNames || [],
      poNumbers: poInfo?.poNumbers || [],
      assignedOperatorName: o.warehouseStaff || matchedReal?.assignedOperatorName || null,
    };
  });

  mapped = mapped.filter((o) => !o.isPackingCompleted && (o.packedRatio === undefined || o.packedRatio < 100));

  if (search) {
    const searchLower = search.toLowerCase().trim();
    mapped = mapped.filter(
      (o) =>
        (o.documentNo && o.documentNo.toLowerCase().includes(searchLower)) ||
        (o.partnerName && o.partnerName.toLowerCase().includes(searchLower)) ||
        (o.rfqNo && o.rfqNo.toLowerCase().includes(searchLower)) ||
        (o.vesselName && o.vesselName.toLowerCase().includes(searchLower)) ||
        (o.supplierNames && o.supplierNames.some((s) => s.toLowerCase().includes(searchLower))) ||
        (o.poNumbers && o.poNumbers.some((p) => p.toLowerCase().includes(searchLower)))
    );
  }

  return mapped;
}

async function run() {
  console.log('=== Test search empty ===');
  const all = await testGetActivePackingOrders();
  console.log('Total packing orders:', all.length);
  const found0823 = all.find(x => x.rfqNo === 'RFQ-2026-0823');
  console.log('Found 0823 in all:', found0823);

  console.log('\n=== Test search RFQ-2026-0823 ===');
  const filtered = await testGetActivePackingOrders('RFQ-2026-0823');
  console.log('Found in search:', filtered);
}
run();
