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

  const res126 = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Orders/126/Suppliers`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Suppliers for 126 (ORD-2026-00114):', res126.body);

  const res127 = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Orders/127/Suppliers`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Suppliers for 127 (PO-2026-0089):', res127.body);
}

run();
