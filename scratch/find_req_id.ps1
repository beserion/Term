$connStr = "Server=localhost;Database=BLUEHUB;Integrated Security=True;TrustServerCertificate=True;"
$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT o.Id as OrderId, o.OrderNo, o.OfferId, [off].RequestId, req.RequestNo FROM REQ_Orders o JOIN REQ_Offers [off] ON o.OfferId = [off].Id JOIN REQ_Requests req ON [off].RequestId = req.Id WHERE o.Id = 168"
$adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$dt = New-Object System.Data.DataTable
$adapter.Fill($dt) | Out-Null
$dt | Format-Table -AutoSize | Out-String -Width 200
$conn.Close()
