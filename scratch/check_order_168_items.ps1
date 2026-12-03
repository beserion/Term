$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT rsp.Id, rsp.RequestId, rsp.RequestDetailId, rsp.PartnerId, p.PartnerName, rsp.StockId, rsp.IsSelectedForQuote
FROM REQ_RequestSupplierProducts rsp
LEFT JOIN GNL_Partners p ON rsp.PartnerId = p.Id
WHERE rsp.RequestId = (SELECT o.RequestId FROM REQ_Offers o JOIN REQ_Orders ord ON ord.OfferId = o.Id WHERE ord.Id = 168)
  AND rsp.IsSelectedForQuote = 1
"@
    $r2 = $cmd.ExecuteReader()
    Write-Host "Selected RequestSupplierProducts for Request of Order 168:"
    while ($r2.Read()) {
        Write-Host ("RspId={0} | ReqDetailId={1} | PartnerId={2} | Partner={3} | StockId={4}" -f $r2["Id"], $r2["RequestDetailId"], $r2["PartnerId"], $r2["PartnerName"], $r2["StockId"])
    }
    $r2.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
