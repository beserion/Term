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

  const sRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Inventory/Stocks`,
    method: 'GET',
    headers: authHeader
  });
  const data = JSON.parse(sRes.body);
  const list = Array.isArray(data) ? data : (data.data || data.items || []);
  console.log('terminal/Inventory/Stocks count:', list.length);
  if (list.length > 0) {
    console.log('Sample item:', Object.keys(list[0]));
    console.log('Sample item values:', JSON.stringify(list[0], null, 2));
  }
}

run();

