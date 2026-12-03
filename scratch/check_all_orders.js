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

  console.log('Orders/List sales orders:');
  const s1 = ordersListData.filter(o => !isPurchaseOrder(o.orderNo));
  console.log('Count:', s1.length);
  s1.slice(0, 10).forEach(o => {
    console.log(`- ${o.orderNo} (id: ${o.id || o.orderId}, rfq: ${o.rfqNo}, pCount: ${o.productCount}, ordQty: ${o.totalOrderedQty})`);
  });

  console.log('\nOrderlist orders:');
  console.log('Count:', orderlistData.length);
  orderlistData.forEach(o => {
    console.log(`- ${o.orderNo} (id: ${o.id || o.orderId}, rfq: ${o.rfqNo}, pCount: ${o.productCount}, ttlQty: ${o.totalQty})`);
  });
}

run();

