$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=10;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT gr.Id as GrId, gr.DocumentNo, gr.PurchaseOrderId, gr.PartnerId as GrPartnerId, gr.CreatedDate,
       grl.Id as LineId, grl.StockId, grl.OrderedQty, grl.ReceivedQty
FROM INV_GoodsReceipts gr
JOIN INV_GoodsReceiptLines grl ON grl.GoodsReceiptId = gr.Id
WHERE gr.PurchaseOrderId IN (143, 146, 147) AND gr.IsDeleted = 0
"@
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "GrId: $($r['GrId']) | Doc: $($r['DocumentNo']) | PO: $($r['PurchaseOrderId']) | Partner: $($r['GrPartnerId']) | Stock: $($r['StockId']) | Qty: $($r['ReceivedQty'])"
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
