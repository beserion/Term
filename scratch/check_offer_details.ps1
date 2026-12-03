$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT TOP 5 od.Id, od.OfferId, od.RequestDetailId, od.StockId
FROM REQ_OfferDetails od
WHERE od.OfferId = (SELECT OfferId FROM REQ_Orders WHERE Id = 168)
"@
    $r = $cmd.ExecuteReader()
    Write-Host "REQ_OfferDetails for Offer of Order 168:"
    while ($r.Read()) {
        Write-Host ("OfferDetailId={0} | OfferId={1} | ReqDetailId={2} | StockId={3}" -f $r["Id"], $r["OfferId"], $r["RequestDetailId"], $r["StockId"])
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
