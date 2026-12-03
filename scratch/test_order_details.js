const https = require('https');

async function main() {
  const loginData = JSON.stringify({ email: 'depo@geminimar.com', password: 'BlueHub1!' });
  const loginRes = await makeRequest('POST', '/api/Auth/login', loginData);
  const token = loginRes.token;

  console.log('\n--- TEST A: Sending with originalStockId = 2197 (from terminal line.stockId) and substituteStockId = 3886 ---');
  const payloadA = JSON.stringify({
    orderId: 168,
    orderDetailId: 800,
    originalStockId: 2197,
    substituteStockId: 3886,
    substituteStockCode: '171163',
    substituteStockName: 'grill tongs',
    requestedQty: 3,
    note: 'Orijinal Stok Kalmadı'
  });
  const resA = await makeRequest('POST', '/terminal/Packing/RequestSubstitution', payloadA, token);
  console.log('Result A:', JSON.stringify(resA));

  console.log('\n--- TEST B: Sending WITHOUT originalStockId and substituteStockId = 3886 ---');
  const payloadB = JSON.stringify({
    orderId: 168,
    orderDetailId: 800,
    substituteStockId: 3886,
    substituteStockCode: '171163',
    substituteStockName: 'grill tongs',
    requestedQty: 3,
    note: 'Orijinal Stok Kalmadı'
  });
  const resB = await makeRequest('POST', '/terminal/Packing/RequestSubstitution', payloadB, token);
  console.log('Result B:', JSON.stringify(resB));
}

function makeRequest(method, path, data, token) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'api.blackskyqore.com',
      port: 443,
      path: '/AppApi' + path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      }
    };
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (data) opts.headers['Content-Length'] = Buffer.byteLength(data);

    const req = https.request(opts, (res) => {
      let body = '';
      res.on('data', (c) => body += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

main().catch(console.error);
