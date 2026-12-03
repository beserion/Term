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

  const issuePayload = JSON.stringify({
    documentDate: new Date().toISOString(),
    documentNo: 'CLEAN-ISS-' + Date.now(),
    warehouseId: 1,
    lines: [
      { stockId: 537, issuedQty: 6, requestedQty: 6 }
    ]
  });

  const issRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/Inventory/goods-issue`,
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Length': Buffer.byteLength(issuePayload)
    }
  }, issuePayload);

  console.log('Clean issue status:', issRes.statusCode, issRes.body);
}

run();

