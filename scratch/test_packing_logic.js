const https = require('https');

async function request(options, postData) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({ statusCode: res.statusCode, headers: res.headers, body: data });
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

function isPurchaseOrder(orderNo) {
  if (!orderNo) return false;
  const upper = orderNo.toUpperCase();
  return upper.startsWith('PO-') || upper.startsWith('PO/') || upper.startsWith('SAS-') || upper.startsWith('SAT-');
}

function isProposalOrOffer(orderNo, status) {
  if (!orderNo) return false;
  const upper = orderNo.toUpperCase();
  if (upper.startsWith('OFR-') || upper.startsWith('TEK-') || upper.startsWith('PROP-') || upper.startsWith('REQ-')) {
    return true;
  }
  const s = (status || '').toLowerCase();
  if (s.includes('teklif') || s.includes('taslak') || s.includes('hazırlanıyor')) {
    return true;
  }
  return false;
}

async function run() {
  const loginBody = JSON.stringify({ userName: 'depo@geminimar.com', password: 'BlueHub1!' });
  const loginRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: '/AppApi/api/Auth/login',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(loginBody)
    }
  }, loginBody);

  const loginData = JSON.parse(loginRes.body);
  const token = loginData.token || loginData.data?.token;

  const authHeader = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  const [packingRes, ordersListRes, orderlistRes] = await Promise.all([
    request({ hostname: 'geminiapi.bluehub.tr', path: '/AppApi/api/terminal/Packing/Orders', method: 'GET', headers: authHeader }),
    request({ hostname: 'geminiapi.bluehub.tr', path: '/AppApi/api/terminal/Orders/List?pageSize=1000', method: 'GET', headers: authHeader }),
    request({ hostname: 'geminiapi.bluehub.tr', path: '/AppApi/api/terminal/Orderlist?startRow=0&endRow=500', method: 'GET', headers: authHeader }),
  ]);

  let packingData = JSON.parse(packingRes.body);
  if (packingData.data) packingData = packingData.data;

  let ordersListData = JSON.parse(ordersListRes.body);
  if (ordersListData.data) ordersListData = ordersListData.data;

  let orderlistData = JSON.parse(orderlistRes.body);
  if (orderlistData.order) orderlistData = orderlistData.order;
  else if (orderlistData.data) orderlistData = orderlistData.data;

  const allRaw = [...ordersListData, ...orderlistData];

  // See if 250 is in salesOrdersListData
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

  const ord250 = salesOrdersListData.find(o => o.orderId === 250);
  console.log('salesOrdersListData for 250:', ord250);

  // Now check validList logic:
  let validList = [];
  if (packingData.length > 0) {
    validList = packingData.filter((p) => {
      if (isPurchaseOrder(p.orderNo) || isProposalOrOffer(p.orderNo, p.status)) return false;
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
  }
  const v250 = validList.find(o => (o.orderId || o.id) === 250);
  console.log('validList for 250:', v250 ? { id: v250.id, orderId: v250.orderId, orderNo: v250.orderNo, productCount: v250.productCount, totalOrderedQty: v250.totalOrderedQty } : 'NOT FOUND');
}

run();

