$conn = New-Object System.Data.SqlClient.SqlConnection("Server=ERDAL;Database=GEMINI;User Id=sa;Password=BlueHub1!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT o.Id, o.OrderNo, o.PartnerId, p.Title, o.OrderStatus, o.PurchaseOrderStatus, o.RfqNo 
FROM REQ_Orders o 
LEFT JOIN B_Partner p ON o.PartnerId = p.Id 
WHERE o.RfqNo = 'RFQ-2026-9820'
ORDER BY o.Id
"@
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "$($r['Id']) | $($r['OrderNo']) | PartnerId:$($r['PartnerId']) | $($r['Title']) | OrderStatus:$($r['OrderStatus']) | POStatus:$($r['PurchaseOrderStatus']) | RFQ:$($r['RfqNo'])"
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
