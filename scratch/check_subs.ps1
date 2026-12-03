$connStr = "Server=localhost;Database=BLUEHUB;Integrated Security=True;TrustServerCertificate=True;"
$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT TOP 10 Id, RequestId, SupplierId, StockId, StockCode, SubstitutionStatus, SubstituteStockId, SubstituteStockCode, SubstituteStockName, SubstituteRequestedQty FROM REQ_RequestSupplierProducts WHERE SubstitutionStatus IS NOT NULL AND SubstitutionStatus != '' ORDER BY Id DESC"
$adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$dt = New-Object System.Data.DataTable
$adapter.Fill($dt) | Out-Null
$dt | Format-Table -AutoSize | Out-String -Width 220
$conn.Close()
