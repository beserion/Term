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

async function run() {
  const [packingRes, ordersListRes, orderlistRes] = await Promise.all([
    api.get('/terminal/Packing/Orders').catch(() => ({ data: [] })),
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
      orderNo: docNo || ('ORD-' + oId),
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

  const ord168 = salesOrdersListData.find(x => x.orderId === 168);
  console.log('salesOrdersListData ORD-168:', ord168 ? {
    id: ord168.orderId,
    no: ord168.orderNo,
    rfq: ord168.rfqNo,
    partner: ord168.partnerName,
    staff: ord168.assignedOperatorName,
    status: ord168.orderStatus
  } : 'Not found');

  const rfqKey = String(ord168?.rfqNo || '').trim().toLowerCase();
  const poInfo = poInfoByRfq.get(rfqKey);
  console.log('PO info for RFQ-2026-0823:', poInfo);
}
run();
