const axios = require('axios');
const fs = require('fs');

const auth = JSON.parse(fs.readFileSync('scratch/auth_result_utf8.json', 'utf8').replace(/^\uFEFF/, ''));
const client = axios.create({
  baseURL: 'https://api.blackskyqore.com/AppApi/api',
  headers: { Authorization: `Bearer ${auth.token}` },
  timeout: 10000
});

function isProposalOrOffer(orderNo, status) {
  if (!orderNo && !status) return false;
  const no = String(orderNo || '').trim().toUpperCase();
  const st = String(status || '').trim().toLowerCase();
  if (
    st.includes('teklif') ||
    st.includes('talep') ||
    st.includes('taslak') ||
    st.includes('draft') ||
    st.includes('onay bekliyor') ||
    st.includes('müşteriden onay') ||
    st.includes('iptal') ||
    st.includes('cancel')
  ) {
    return true;
  }
  if (
    no.startsWith('RFQ-') ||
    no.startsWith('RFQ/') ||
    no.startsWith('REQ-') ||
    no.startsWith('REQ/') ||
    no.startsWith('OFR-') ||
    no.startsWith('OFR/') ||
    no.startsWith('TEK-') ||
    no.startsWith('TEK/')
  ) {
    return true;
  }
  return false;
}

async function testMerged() {
  const [resList, resOrderlist] = await Promise.all([
    client.get('/terminal/Orders/List?pageSize=100').catch(() => ({ data: [] })),
    client.get('/terminal/Orderlist?startRow=0&endRow=100').catch(() => ({ data: [] }))
  ]);

  const listData = Array.isArray(resList.data) ? resList.data : (resList.data?.data || []);
  const oldData = resOrderlist.data?.order || resOrderlist.data?.data || (Array.isArray(resOrderlist.data) ? resOrderlist.data : []);

  console.log('Orders/List raw count:', listData.length);
  console.log('Orderlist raw count:', oldData.length);

  const pool = [];
  const seenIds = new Set();
  const seenDocs = new Set();

  for (const item of listData) {
    const docNo = String(item.orderNo || '').trim();
    const id = item.orderId || item.id;
    if (isProposalOrOffer(docNo, item.orderStatus)) continue;
    if (seenDocs.has(docNo)) continue;
    if (docNo) seenDocs.add(docNo);
    if (id) seenIds.add(String(id));
    pool.push({
      source: 'Orders/List',
      id,
      orderNo: docNo,
      rfqNo: item.rfqNo,
      partnerName: item.partnerName,
      status: item.orderStatus,
      prodCount: item.productCount,
      vesselName: item.vesselName
    });
  }

  for (const item of oldData) {
    const docNo = String(item.orderNo || '').trim();
    const id = item.id || item.orderId;
    if (isProposalOrOffer(docNo, item.orderStatus)) continue;
    if (seenDocs.has(docNo)) continue;
    if (docNo) seenDocs.add(docNo);
    if (id && seenIds.has(String(id))) continue;
    if (id) seenIds.add(String(id));

    pool.push({
      source: 'Orderlist',
      id,
      orderNo: docNo,
      rfqNo: item.rfqNo || item.customerRefNo || (item.offer?.partnerRefNo),
      partnerName: item.partnerName || item.partner?.partnerName,
      status: item.orderStatus,
      prodCount: item.productCount || (item.details?.length || 0),
      vesselName: item.vesselName || item.offer?.vesselName
    });
  }

  console.log('\nMerged pool count:', pool.length);
  const rfqMatches = pool.filter(p => p.rfqNo === 'RFQ-2026-0823' || p.orderNo.includes('0823') || p.orderNo.includes('0168') || p.orderNo.includes('0122') || p.orderNo.includes('0121') || p.orderNo.includes('0120'));
  console.log('RFQ-2026-0823 matches in pool:', JSON.stringify(rfqMatches, null, 2));
}

testMerged();
