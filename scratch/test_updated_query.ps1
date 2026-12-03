$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT TOP 25 o.Id, o.OrderNo, o.OrderStatus, o.PurchaseOrderStatus, o.ApprovalStatus, o.PartnerName, o.RfqNo,
       (SELECT COUNT(*) FROM REQ_OrderDetails d WHERE d.OrderId = o.Id AND d.IsDeleted = 0) AS DetailsCount
FROM REQ_Orders o
WHERE o.IsDeleted = 0
  AND o.Id > 0
  AND o.OrderNo IS NOT NULL
  AND o.OrderNo NOT LIKE 'RFQ-%'
  AND o.OrderNo NOT LIKE 'REQ-%'
  AND o.OrderNo NOT LIKE 'OFR-%'
  AND o.OrderNo NOT LIKE 'TEK-%'
  AND o.ApprovalStatus <> 3 -- Rejected
  AND (o.OrderStatus IS NULL OR o.OrderStatus NOT IN ('Teklif Hazırlanıyor', 'Teklif Gönderildi', 'Teklif Bekleniyor', 'Fiyat Araştırması', 'Taslak', 'Draft', 'İptal', 'İptal Edildi', 'Cancelled', 'Reddedildi', 'Rejected'))
  AND (o.PurchaseOrderStatus IS NULL OR o.PurchaseOrderStatus NOT IN ('Teklif Hazırlanıyor', 'Teklif Gönderildi', 'Teklif Bekleniyor', 'Fiyat Araştırması', 'Taslak', 'Draft', 'İptal', 'İptal Edildi', 'Cancelled', 'Reddedildi', 'Rejected'))
  AND (
      (o.PurchaseOrderStatus IS NOT NULL AND o.PurchaseOrderStatus <> '')
      OR o.OrderStatus IN ('Sipariş Oluşturuldu', 'Sipariş Onaylandı', 'Approved', 'Confirmed', 'Depoya Sevk Edildi', 'Mal Kabul Bekliyor', 'Kısmi Mal Kabul', 'Paketleniyor', 'Paketlemeye Hazır', 'Paketlendi', 'OrderSend')
      OR o.ApprovalStatus IN (1, 2)
  )
  AND EXISTS (SELECT 1 FROM REQ_OrderDetails d WHERE d.OrderId = o.Id AND d.IsDeleted = 0)
ORDER BY o.Id DESC
"@
    $r = $cmd.ExecuteReader()
    Write-Host "Orders that will be returned by updated query:"
    while ($r.Read()) {
        Write-Host ("Id={0} | No={1} | Status={2} | POStatus={3} | Appr={4} | Partner={5} | Details={6}" -f $r["Id"], $r["OrderNo"], $r["OrderStatus"], $r["PurchaseOrderStatus"], $r["ApprovalStatus"], $r["PartnerName"], $r["DetailsCount"])
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
