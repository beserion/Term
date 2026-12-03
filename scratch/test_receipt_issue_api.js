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

  // 1. Check current stock of 537
  const stockRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Stocks/537`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Stock 537 before:', stockRes.body);

  // 2. Try goods-receipt
  const receiptPayload = JSON.stringify({
    documentDate: new Date().toISOString(),
    documentNo: 'TEST-REC-' + Date.now(),
    warehouseId: 1,
    lines: [
      { stockId: 537, receivedQty: 5, qty: 5, orderedQty: 5 }
    ]
  });

  const recRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Inventory/goods-receipt`,
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Length': Buffer.byteLength(receiptPayload)
    }
  }, receiptPayload);
  console.log('Goods receipt response status:', recRes.statusCode);
  console.log('Goods receipt response body:', recRes.body);

  // 3. Try goods-issue
  const issuePayload = JSON.stringify({
    documentDate: new Date().toISOString(),
    documentNo: 'TEST-ISS-' + Date.now(),
    warehouseId: 1,
    lines: [
      { stockId: 537, issuedQty: 2, qty: 2, requestedQty: 2 }
    ]
  });

  const issRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Inventory/goods-issue`,
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Length': Buffer.byteLength(issuePayload)
    }
  }, issuePayload);
  console.log('Goods issue response status:', issRes.statusCode);
  console.log('Goods issue response body:', issRes.body);

  // 4. Check stock again
  const stockAfterRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Stocks/537`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Stock 537 after:', stockAfterRes.body);
}

run();

