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

  // Check /terminal/Orders/Details?id=250
  const dRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Orders/Details?id=250`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Orders/Details 250:', dRes.body);

  // Check /terminal/Packing/Orders/250/Suppliers
  const pRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: `/AppApi/api/terminal/Packing/Orders/250/Suppliers`,
    method: 'GET',
    headers: authHeader
  });
  console.log('Packing/Orders/250/Suppliers:', pRes.body);

  // Search for IsSelf in the responses
  console.log('IsSelf in Details?', /isself/i.test(dRes.body));
  console.log('IsSelf in Packing Suppliers?', /isself/i.test(pRes.body));
}

run();

