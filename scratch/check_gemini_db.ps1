$connStr = "Server=localhost;Database=GEMINI;Integrated Security=True;TrustServerCertificate=True;"
$conn = New-Object System.Data.SqlClient.SqlConnection($connStr)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT o.Id as OrderId, o.OrderNo, o.OfferId, o.CompanyId, [off].RequestId, req.RequestNo FROM REQ_Orders o LEFT JOIN REQ_Offers [off] ON o.OfferId = [off].Id LEFT JOIN REQ_Requests req ON [off].RequestId = req.Id WHERE o.Id = 168"
$adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$dt = New-Object System.Data.DataTable
$adapter.Fill($dt) | Out-Null
$dt | Format-Table -AutoSize | Out-String -Width 220
$conn.Close()
