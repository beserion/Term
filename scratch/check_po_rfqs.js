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

function isChildPurchaseOrder(item) {
  const oNo = String(item.orderNo || '').trim();
  if (isPurchaseOrder(oNo)) return true;
  const pStatus = String(item.purchaseOrderStatus || '').trim();
  if (pStatus && pStatus !== 'null' && pStatus !== '0') return true;
  return false;
}

function isWarehouseSupplier(name) {
  if (!name) return false;
  const s = name.toLowerCase();
  return s.includes('gemini') || s.includes('depo') || s.includes('store');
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

  const [ordersListRes, orderlistRes] = await Promise.all([
    request({ hostname: 'geminiapi.bluehub.tr', path: '/AppApi/api/terminal/Orders/List?pageSize=1000', method: 'GET', headers: authHeader }),
    request({ hostname: 'geminiapi.bluehub.tr', path: '/AppApi/api/terminal/Orderlist?startRow=0&endRow=500', method: 'GET', headers: authHeader }),
  ]);

  let ordersListData = JSON.parse(ordersListRes.body);
  if (ordersListData.data) ordersListData = ordersListData.data;

  let orderlistData = JSON.parse(orderlistRes.body);
  if (orderlistData.order) orderlistData = orderlistData.order;
  else if (orderlistData.data) orderlistData = orderlistData.data;

  const poInfoByRfq = new Map();
  const allRaw = [...ordersListData, ...orderlistData];
  allRaw.forEach(ord => {
    const oNo = String(ord.orderNo || '').trim();
    const rfq = ord.rfqNo ? String(ord.rfqNo).trim().toLowerCase() : '';
    const sName = ord.partnerName ? String(ord.partnerName).trim() : '';

    if (isChildPurchaseOrder(ord) && rfq) {
      if (!poInfoByRfq.has(rfq)) {
        poInfoByRfq.set(rfq, {
          poNumbers: [],
          supplierNames: [],
          totalProductCount: 0,
          totalOrderedQty: 0,
          totalReceivedQty: 0
        });
      }
      const entry = poInfoByRfq.get(rfq);
      if (oNo && !entry.poNumbers.includes(oNo)) entry.poNumbers.push(oNo);
      if (sName && !isWarehouseSupplier(sName) && !entry.supplierNames.includes(sName)) {
        entry.supplierNames.push(sName);
      }
      if (!isWarehouseSupplier(sName)) {
        entry.totalProductCount += Number(ord.productCount || 0);
        entry.totalOrderedQty += Number(ord.totalOrderedQty || 0);
        entry.totalReceivedQty += Number(ord.totalReceivedQty || 0);
      }
    }
  });

  console.log('=== Checking all 14 orders in orderlistData ===');
  for (const o of orderlistData) {
    const rfq = (o.rfqNo || '').toLowerCase();
    const po = poInfoByRfq.get(rfq);
    console.log(`${o.orderNo} (id: ${o.id}, rfq: ${o.rfqNo}) -> PO Info:`, po ? {
      suppliers: po.supplierNames,
      pCount: po.totalProductCount,
      ordQty: po.totalOrderedQty
    } : 'NO PO IN PO_INFO');

    // Also check Packing/Orders/{id}/Suppliers
    const ps = await request({
      hostname: 'geminiapi.bluehub.tr',
      path: `/AppApi/api/terminal/Packing/Orders/${o.id}/Suppliers`,
      method: 'GET',
      headers: authHeader
    });
    try {
      const pSupps = JSON.parse(ps.body);
      console.log(`   Packing Suppliers for ${o.id}:`, Array.isArray(pSupps) ? pSupps.map(x => ({ name: x.supplierName, isWh: isWarehouseSupplier(x.supplierName), isPo: x.isPurchaseOrder, qty: x.totalQty })) : ps.body);
    } catch {
      console.log(`   Packing Suppliers for ${o.id}: error or non-json`);
    }
  }
}

run();

