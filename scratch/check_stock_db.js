const { execSync } = require('child_process');
const sql = require('mssql');

async function testSql() {
  const configs = [
    { name: 'Local (localhost)', server: 'localhost', database: 'GEMINI', user: 'sa', password: 'BlueHub1!', options: { trustServerCertificate: true } },
    { name: 'Remote (149.34.201.53)', server: '149.34.201.53', database: 'GEMINI', user: 'sa', password: 'BlueHub1!', options: { trustServerCertificate: true, connectTimeout: 5000 } }
  ];

  for (const cfg of configs) {
    try {
      console.log(`Connecting to ${cfg.name}...`);
      const pool = await sql.connect(cfg);
      const res = await pool.request().query('SELECT Id, StockCode, StockName, ShelfAddress, ModifiedDate FROM Stock WHERE Id = 6683');
      console.log(`Success on ${cfg.name}:`, res.recordset);
      await pool.close();
    } catch (e) {
      console.log(`Failed on ${cfg.name}:`, e.message);
    }
  }
}

testSql().catch(console.error);

