$connStr = "Server=localhost;Database=BLUEHUB;Integrated Security=True;TrustServerCertificate=True;"
$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT TOP 10 Id, OrderId, StockId, StockCode, StockName, Qty FROM REQ_OrderDetails ORDER BY Id DESC"
$adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$dt = New-Object System.Data.DataTable
$adapter.Fill($dt) | Out-Null
$dt | Format-Table -AutoSize | Out-String -Width 220

$cmd2 = $conn.CreateCommand()
$cmd2.CommandText = "SELECT TOP 10 Id, RequestId, StockId, StockCode, StockName, Qty FROM REQ_RequestDetails ORDER BY Id DESC"
$adapter2 = New-Object System.Data.SqlClient.SqlDataAdapter($cmd2)
$dt2 = New-Object System.Data.DataTable
$adapter2.Fill($dt2) | Out-Null
$dt2 | Format-Table -AutoSize | Out-String -Width 220

$conn.Close()
