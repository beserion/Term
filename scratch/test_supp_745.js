const axios = require('axios');
const fs = require('fs');

const auth = JSON.parse(fs.readFileSync('scratch/auth_result_utf8.json', 'utf8').replace(/^\uFEFF/, ''));
const api = axios.create({
  baseURL: 'https://api.blackskyqore.com/AppApi/api',
  headers: { Authorization: `Bearer ${auth.token}` },
  timeout: 10000
});

async function testSupplierDetails(orderId, supplierId) {
  try {
    const res = await api.get(`/terminal/Orders/${orderId}/Supplier/${supplierId}/Details`);
    console.log(`Orders/${orderId}/Supplier/${supplierId}/Details: Count = ${res.data.length}`);
    for (const d of res.data) {
      console.log(` - StockId: ${d.stockId}, Code: ${d.stockCode}, Name: ${d.stockName}, Qty: ${d.orderedQty}`);
    }
  } catch (e) {
    console.log(`Orders/${orderId}/Supplier/${supplierId}/Details Error:`, e.response?.status, e.message);
  }
}

testSupplierDetails(168, 745);
