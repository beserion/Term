$c = "Server=149.34.201.53; Database=GEMINI; User ID=sa; Password=Oryx123!; TrustServerCertificate=True"
$conn = New-Object System.Data.SqlClient.SqlConnection($c)
$conn.Open()

$cmd = $conn.CreateCommand()
$cmd.CommandText = @"
SELECT rsp.Id, rsp.RequestId, rsp.RequestDetailId, rsp.PartnerId, p.PartnerName, rsp.StockId, rsp.Qty, rsp.IsSelectedForQuote
FROM REQ_RequestSupplierProducts rsp
LEFT JOIN GNL_Partners p ON p.Id = rsp.PartnerId
WHERE rsp.RequestId = 1089;
"@

$da = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$ds = New-Object System.Data.DataSet
$da.Fill($ds) | Out-Null

Write-Output "--- REQUEST SUPPLIER PRODUCTS FOR 1089 ---"
$ds.Tables[0] | Format-Table -AutoSize | Out-String | Write-Output

$conn.Close()
