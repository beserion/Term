const axios = require('axios');

const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2N2NlNzJlOC1kZWVjLTQzMTUtOGQ3Zi1jZDgyZDE2ZWIxOTIiLCJlbWFpbCI6ImRlcG9AZ2VtaW5pbWFyLmNvbSIsImh0dHA6Ly9zY2hlbWFzLnhtbHNvYXAub3JnL3dzLzIwMDUvMDUvaWRlbnRpdHkvY2xhaW1zL25hbWVpZGVudGlmaWVyIjoiNjdjZTcyZTgtZGVlYy00MzE1LThkN2YtY2Q4MmQxNmViMTkyIiwiY29tcGFueUlkIjoiMSIsImJyYW5jaElkIjoiMCIsImh0dHA6Ly9zY2hlbWFzLm1pY3Jvc29mdC5jb20vd3MvMjAwOC8wNi9pZGVudGl0eS9jbGFpbXMvcm9sZSI6WyJBZG1pbiIsIlN1cGVyQWRtaW4iLCJXYXJlaG91c2VNYW5hZ2VyIl0sImV4cCI6MTc4ODk0NjQ3MCwiaXNzIjoiQXBwQXBpIiwiYXVkIjoiQXBwQXBpIn0.9ysEHvA9NtJi8zObt90gw0uR9J3a9hryC8ldWQCN6d8";

const client = axios.create({
  baseURL: 'https://api.blackskyqore.com/AppApi/api',
  headers: {
    Authorization: `Bearer ${token}`
  },
  timeout: 10000
});

async function run() {
  try {
    console.log('Testing /terminal/Orders/List:');
    const res = await client.get('/terminal/Orders/List?pageSize=20');
    console.log('Orders/List Status:', res.status, 'Count:', res.data.length);
    for (const o of res.data.slice(0, 10)) {
      console.log(`OrderId: ${o.orderId}, OrderNo: ${o.orderNo}, Partner: ${o.partnerName}, Status: ${o.orderStatus}, Products: ${o.productCount}, Ordered: ${o.totalOrderedQty}, Recv: ${o.totalReceivedQty}`);
    }
  } catch (err) {
    console.log('Orders/List failed:', err.response?.status, err.message, err.response?.data);
  }

  try {
    console.log('\nTesting /terminal/Orderlist:');
    const res2 = await client.get('/terminal/Orderlist?startRow=0&endRow=20');
    console.log('Orderlist Status:', res2.status, 'Keys:', Object.keys(res2.data || {}));
    const list = res2.data.order || res2.data.data || res2.data;
    console.log('Orderlist Count:', list.length);
    for (const o of list.slice(0, 5)) {
      console.log(`Id: ${o.orderId || o.id}, OrderNo: ${o.orderNo}, Status: ${o.orderStatus}, Details: ${o.details?.length}`);
    }
  } catch (err) {
    console.log('Orderlist failed:', err.response?.status, err.message);
  }
}

run();
