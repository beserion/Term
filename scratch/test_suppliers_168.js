const axios = require('axios');
const fs = require('fs');

const auth = JSON.parse(fs.readFileSync('scratch/auth_result_utf8.json', 'utf8').replace(/^\uFEFF/, ''));
const api = axios.create({
  baseURL: 'https://api.blackskyqore.com/AppApi/api',
  headers: { Authorization: `Bearer ${auth.token}` },
  timeout: 10000
});

async function testSuppliers(orderId) {
  try {
    const res1 = await api.get(`/terminal/Packing/Orders/${orderId}/Suppliers`).catch(e => ({ data: [] }));
    console.log(`Packing/Orders/${orderId}/Suppliers:`, res1.data);
  } catch (e) {}

  try {
    const res2 = await api.get(`/terminal/Orders/${orderId}/Suppliers`).catch(e => ({ data: [] }));
    console.log(`Orders/${orderId}/Suppliers:`, res2.data);
  } catch (e) {}
}

testSuppliers(168);
