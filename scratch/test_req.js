const https = require('https');

async function main() {
  const loginData = JSON.stringify({ email: 'depo@geminimar.com', password: 'BlueHub1!' });
  const loginRes = await makeRequest('POST', '/api/Auth/login', loginData);
  const token = loginRes.token;

  console.log('--- Test CreateBox with requestId: 0 ---');
  const boxRes = await makeRequest('POST', '/terminal/Packing/CreateBox', JSON.stringify({ requestId: 0, boxName: 'Koli-Test' }), token);
  console.log('CreateBox:', JSON.stringify(boxRes));

  console.log('\n--- Test CreatePallet with requestId: 0 ---');
  const pltRes = await makeRequest('POST', '/terminal/Packing/CreatePallet', JSON.stringify({ requestId: 0, vesselName: 'Palet-Test' }), token);
  console.log('CreatePallet:', JSON.stringify(pltRes));

  const pltId = pltRes.palletId || pltRes.data?.id;

  console.log('\n--- Test AssignItemsBulk with requestId: 0 and palletId: ' + pltId + ' ---');
  const assignRes = await makeRequest('POST', '/terminal/Packing/AssignItemsBulk', JSON.stringify({
    requestId: 0,
    palletId: pltId,
    items: [
      {
        orderDetailId: 801,
        stockCode: 'STK-014384',
        qty: 5
      }
    ]
  }), token);
  console.log('AssignItemsBulk:', JSON.stringify(assignRes));
}

function makeRequest(method, path, data, token) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'api.blackskyqore.com',
      port: 443,
      path: '/AppApi' + path,
      method: method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (data) opts.headers['Content-Length'] = Buffer.byteLength(data);

    const req = https.request(opts, (res) => {
      let body = '';
      res.on('data', (c) => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch { resolve({ status: res.statusCode, body }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

main().catch(console.error);
