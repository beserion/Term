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

  const ordersRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: '/AppApi/api/terminal/Orders/List?pageSize=1000',
    method: 'GET',
    headers: authHeader
  });

  const orders = JSON.parse(ordersRes.body);
  const list = Array.isArray(orders) ? orders : (orders.data || []);
  const matched = list.filter(x => (x.rfqNo && x.rfqNo.includes('0217')) || (x.orderNo && (x.orderNo.includes('0143') || x.orderNo.includes('0103') || x.orderNo.includes('0104'))));
  console.log('Orders for 0217/0143:', JSON.stringify(matched, null, 2));

  for (const m of matched) {
    const id = m.orderId || m.id;
    const suppRes = await request({
      hostname: 'geminiapi.bluehub.tr',
      path: `/AppApi/api/terminal/Orders/${id}/Suppliers`,
      method: 'GET',
      headers: authHeader
    });
    console.log(`Suppliers for ${id} (${m.orderNo}):`, suppRes.body);
  }
}

run();

