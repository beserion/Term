const axios = require('axios');
const fs = require('fs');

const auth = JSON.parse(fs.readFileSync('scratch/auth_result_utf8.json', 'utf8').replace(/^\uFEFF/, ''));
const api = axios.create({
  baseURL: 'https://api.blackskyqore.com/AppApi/api',
  headers: { Authorization: `Bearer ${auth.token}` },
  timeout: 10000
});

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
    st.includes('teklif') ||
    st.includes('talep') ||
    st.includes('taslak') ||
    st.includes('draft') ||
    st.includes('onay bekliyor') ||
    st.includes('müşteriden onay') ||
    st.includes('iptal') ||
    st.includes('cancel')
  ) {
    return true;
  }
  if (
    no.startsWith('RFQ-') ||
    no.startsWith('RFQ/') ||
    no.startsWith('REQ-') ||
    no.startsWith('REQ/') ||
    no.startsWith('OFR-') ||
    no.startsWith('OFR/') ||
    no.startsWith('TEK-') ||
    no.startsWith('TEK/')
  ) {
    return true;
  }
  return false;
}

async function getOrders(search) {
  const searchParam = search ? `?search=${encodeURIComponent(search)}&page=1&pageSize=1000` : '?page=1&pageSize=1000';

  const [resOrdersList, resOrderlist] = await Promise.all([
    api.get(`/terminal/Orders/List${searchParam}`).catch(() => ({ data: [] })),
    api.get('/terminal/Orderlist?startRow=0&endRow=500').catch(() => ({ data: null }))
  ]);

  let ordersListData = [];
  if (resOrdersList.data) {
    if (Array.isArray(resOrdersList.data)) ordersListData = resOrdersList.data;
    else if (Array.isArray(resOrdersList.data.data)) ordersListData = resOrdersList.data.data;
  }

  let orderlistData = [];
  if (resOrderlist.data) {
    if (Array.isArray(resOrderlist.data.order)) orderlistData = resOrderlist.data.order;
    else if (Array.isArray(resOrderlist.data.data)) orderlistData = resOrderlist.data.data;
    else if (Array.isArray(resOrderlist.data)) orderlistData = resOrderlist.data;
  }

  const poInfoByRfq = new Map();
  const allRaw = [...ordersListData, ...orderlistData];
  allRaw.forEach((ord) => {
    const oNo = String(ord.orderNo || '').trim();
    const rfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
    const sName = ord.partnerName ? String(ord.partnerName).trim() : '';

    if (isPurchaseOrder(oNo) && rfq) {
      if (!poInfoByRfq.has(rfq)) {
        poInfoByRfq.set(rfq, { poNumbers: [], supplierNames: [], totalProductCount: 0, totalOrderedQty: 0 });
      }
      const entry = poInfoByRfq.get(rfq);
      if (oNo && !entry.poNumbers.includes(oNo)) entry.poNumbers.push(oNo);
      if (sName && !entry.supplierNames.includes(sName)) entry.supplierNames.push(sName);
      entry.totalProductCount += Number(ord.productCount || 0);
      entry.totalOrderedQty += Number(ord.totalOrderedQty || 0);
    }
  });

  const seenDocs = new Set();
  const seenIds = new Set();
  const mappedOrders = [];

  for (const item of ordersListData) {
    const docNo = String(item.orderNo || '').trim();
    const id = item.orderId || item.OrderId || item.id;
    if (isProposalOrOffer(docNo, item.orderStatus || item.status)) continue;
    if (docNo && seenDocs.has(docNo)) continue;
    if (id && seenIds.has(String(id))) continue;
    if (docNo) seenDocs.add(docNo);
    if (id) seenIds.add(String(id));

    const totalOrdered = Number(item.totalOrderedQty ?? item.TotalOrderedQty ?? 0);
    const totalReceived = Number(item.totalReceivedQty ?? item.TotalReceivedQty ?? 0);
    const isReceiptCompleted = item.isReceiptCompleted ?? item.IsReceiptCompleted ?? (totalOrdered > 0 && totalReceived >= totalOrdered);
    const isPackingCompleted = item.isPackingCompleted ?? item.IsPackingCompleted ?? false;
    const isPo = isPurchaseOrder(docNo);

    const rfqKey = item.rfqNo ? String(item.rfqNo).trim().toLowerCase() : '';
    const poInfo = rfqKey ? poInfoByRfq.get(rfqKey) : null;

    mappedOrders.push({
      id: Number(id),
      documentNo: docNo || (isPo ? `PO-${id}` : `ORD-${id}`),
      orderDate: item.transactionDate || '',
      partnerId: item.partnerId || 0,
      partnerName: item.partnerName || 'Cari Yok',
      status: item.orderStatus || (isPo ? 'Satınalma Siparişi' : 'Devam Ediyor'),
      totalAmount: Number(item.ttlAmount || 0),
      warehouseId: item.outputWarehouseId,
      note: item.note,
      rfqNo: item.rfqNo ? String(item.rfqNo) : undefined,
      vesselName: item.vesselName ? String(item.vesselName) : undefined,
      productCount: Number(item.productCount || 0),
      totalOrderedQty: totalOrdered,
      totalReceivedQty: totalReceived,
      isReceiptCompleted: !!isReceiptCompleted,
      isPackingCompleted: !!isPackingCompleted,
      lines: item.details || [],
      supplierNames: isPo ? [item.partnerName].filter(Boolean) : (poInfo?.supplierNames || []),
      poNumbers: isPo ? [docNo] : (poInfo?.poNumbers || []),
    });
  }

  for (const item of orderlistData) {
    const docNo = String(item.orderNo || '').trim();
    const id = item.id || item.orderId || item.OrderId;
    if (isProposalOrOffer(docNo, item.orderStatus)) continue;
    if (docNo && seenDocs.has(docNo)) continue;
    if (id && seenIds.has(String(id))) continue;
    if (docNo) seenDocs.add(docNo);
    if (id) seenIds.add(String(id));

    const isPo = isPurchaseOrder(docNo);
    const rfqVal = item.rfqNo || item.customerRefNo || item.offer?.partnerRefNo || item.offer?.rfqNo;
    const rfqKey = rfqVal ? String(rfqVal).trim().toLowerCase() : '';
    const poInfo = rfqKey ? poInfoByRfq.get(rfqKey) : null;

    const pCount = Number(item.productCount || (item.details?.length || 0)) || (poInfo?.totalProductCount || 0);
    const tOrdered = Number(item.totalOrderedQty || item.totalQty || 0) || (poInfo?.totalOrderedQty || 0);
    const tReceived = Number(item.totalReceivedQty || 0);

    mappedOrders.push({
      id: Number(id),
      documentNo: docNo || (isPo ? `PO-${id}` : `ORD-${id}`),
      orderDate: item.transactionDate || item.orderDate || '',
      partnerId: item.partnerId || item.partner?.id || 0,
      partnerName: item.partnerName || item.partner?.partnerName || 'Cari Yok',
      status: item.orderStatus || (isPo ? 'Satınalma Siparişi' : 'Devam Ediyor'),
      totalAmount: Number(item.ttlAmount || item.amount || 0),
      warehouseId: item.outputWarehouseId,
      note: item.note,
      rfqNo: rfqVal ? String(rfqVal) : undefined,
      vesselName: item.vesselName || item.offer?.vesselName || undefined,
      productCount: pCount,
      totalOrderedQty: tOrdered,
      totalReceivedQty: tReceived,
      isReceiptCompleted: tOrdered > 0 && tReceived >= tOrdered,
      isPackingCompleted: false,
      lines: item.details || [],
      supplierNames: isPo ? [item.partnerName || item.partner?.partnerName].filter(Boolean) : (poInfo?.supplierNames || []),
      poNumbers: isPo ? [docNo] : (poInfo?.poNumbers || []),
    });
  }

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
}

async function run() {
  console.log("=== Testing getOrders('') ===");
  const all = await getOrders('');
  console.log('Total orders returned:', all.length);

  console.log("\n=== Testing getOrders('RFQ-2026-0823') ===");
  const filtered = await getOrders('RFQ-2026-0823');
  console.log('Filtered count:', filtered.length);
  filtered.forEach(o => {
    console.log(`- Id: ${o.id}, DocNo: ${o.documentNo}, RFQ: ${o.rfqNo}, Partner: ${o.partnerName}, Vessel: ${o.vesselName}, Status: ${o.status}, Products: ${o.productCount}, Qty: ${o.totalOrderedQty}, Suppliers: [${o.supplierNames?.join(', ')}]`);
  });
}

run();
