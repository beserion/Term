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
  // 1. Login
  console.log('Logging in...');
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

  console.log('Login status:', loginRes.statusCode);
  const loginData = JSON.parse(loginRes.body);
  const token = loginData.token || loginData.data?.token;
  console.log('Token received:', !!token);

  const authHeader = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  // 2. Get Printers
  console.log('\n--- Checking Printers ---');
  const printersRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: '/AppApi/api/terminal/Settings/Printers',
    method: 'GET',
    headers: authHeader
  });
  console.log('Printers status:', printersRes.statusCode);
  console.log('Printers body:', printersRes.body);

  // 3. Find Stock STK-006683
  console.log('\n--- Finding Stock STK-006683 ---');
  const codeBody = JSON.stringify("STK-006683");
  const stockRes = await request({
    hostname: 'geminiapi.bluehub.tr',
    path: '/AppApi/api/terminal/Inventory/Stock/QrCode',
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Length': Buffer.byteLength(codeBody)
    }
  }, codeBody);
  console.log('Stock status:', stockRes.statusCode);
  console.log('Stock body:', stockRes.body);

  const stockObj = JSON.parse(stockRes.body)?.data || JSON.parse(stockRes.body);

  // 4. Test Update with shelfAddress 'F5-1'
  if (stockObj && stockObj.id) {
    console.log('\n--- Testing Stock Update with shelfAddress F5-1 ---');
    const updatePayload = JSON.stringify({
      id: stockObj.id,
      companyId: stockObj.companyId || 1,
      barCode: stockObj.barCode || null,
      stockCode: stockObj.stockCode || 'STK-006683',
      stockName: stockObj.stockName || 'NAYLON HALAT-16MM',
      stockNameTr: stockObj.stockNameTr || null,
      brand: stockObj.brand || 'EGE',
      model: stockObj.model || null,
      unit: stockObj.unit || 'KG',
      qty: stockObj.qty || 0,
      shelfAddress: 'F5-1',
      impaCode: '210506',
      photoUrl: stockObj.photoUrl || stockObj.photo || null
    });

    const updateRes = await request({
      hostname: 'geminiapi.bluehub.tr',
      path: '/AppApi/api/terminal/Inventory/Stock/Update',
      method: 'POST',
      headers: {
        ...authHeader,
        'Content-Length': Buffer.byteLength(updatePayload)
      }
    }, updatePayload);

    console.log('Update status:', updateRes.statusCode);
    console.log('Update headers:', updateRes.headers);
    console.log('Update body:', updateRes.body);
  }
}

run().catch(console.error);
