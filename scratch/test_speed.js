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

function isWarehouseSupplier(name) {
  if (!name) return false;
  const s = name.toLowerCase();
  return s.includes('gemini') || s.includes('depo') || s.includes('store');
}

async function run() {
  const start = Date.now();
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

  const ps = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Packing/Orders/250/Suppliers`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Took:', Date.now() - start, 'ms');
  console.log('Result for 250:', ps.body);
}

run();

