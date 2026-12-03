$connStr = "Server=localhost;Database=BLUEHUB;Integrated Security=True;TrustServerCertificate=True;"
$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT Id, OrderId, StockId, StockCode, StockName, Qty FROM REQ_OrderDetails WHERE Id IN (799, 800, 801)"
$adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$dt = New-Object System.Data.DataTable
$adapter.Fill($dt) | Out-Null
$dt | Format-Table -AutoSize | Out-String -Width 200
$conn.Close()
