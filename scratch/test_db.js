const sql = require('mssql');

const config = {
  user: 'sa',
  password: 'Oryx123!',
  server: '149.34.201.53',
  database: 'GEMINI',
  options: {
    encrypt: false,
    trustServerCertificate: true,
    connectTimeout: 10000,
  }
};

async function run() {
  const pool = await sql.connect(config);
  console.log('Connected to SQL Server 149.34.201.53 successfully');

  // 1. Check STK-006683
  const stockRes = await pool.request().query("SELECT Id, StockCode, StockName, BarCode, ShelfAddress, CompanyId, IsDeleted FROM INV_Stocks WHERE StockCode = 'STK-006683'");
  console.log('--- STK-006683 ---');
  console.table(stockRes.recordset);

  // 2. Check Printers
  const printerRes = await pool.request().query("SELECT Id, PrinterName, IpAddress, Port, Location, IsActive, IsDeleted, CompanyId FROM Printers");
  console.log('--- Printers ---');
  console.table(printerRes.recordset);

  pool.close();
}

run().catch(console.error);
