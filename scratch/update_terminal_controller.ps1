$path = "D:\GITHUB\BLUEHUB\AppApi\Controllers\TerminalController.cs"
$content = [System.IO.File]::ReadAllText($path)

# 1. Update sibling pos query in GetOrdersList
$target1 = @"
            var pos = uofw.Context.Order.AsNoTracking()
                .Where(o => !o.IsDeleted && (o.OrderNo.StartsWith("PO-") || o.OrderNo.StartsWith("PO/")) && rfqList.Contains(o.RfqNo))
                .Select(o => new { o.Id, o.RfqNo })
                .ToList();
"@
$rep1 = @"
            var pos = uofw.Context.Order.AsNoTracking()
                .Where(o => !o.IsDeleted && rfqList.Contains(o.RfqNo) && (
                    o.OrderNo.StartsWith("PO-") || 
                    o.OrderNo.StartsWith("PO/") || 
                    (!string.IsNullOrEmpty(o.PurchaseOrderStatus) && string.IsNullOrEmpty(o.OrderStatus))
                ))
                .Select(o => new { o.Id, o.RfqNo })
                .ToList();
"@

# 2. Update DTO mapping in GetOrdersList
$target2 = @"
            return new TerminalOrderListDto
            {
                OrderId = o.Id,
                OrderNo = o.OrderNo ?? ("ORD-2026-" + o.Id.ToString("D5")),
                RfqNo = !string.IsNullOrWhiteSpace(o.RfqNo) ? o.RfqNo : (o.Offer?.RfqNo ?? ""),
                VesselName = !string.IsNullOrWhiteSpace(o.VesselName) ? o.VesselName : (o.Offer?.VesselName ?? ""),
                CustomerRefNo = !string.IsNullOrWhiteSpace(o.CustomerRefNo) ? o.CustomerRefNo : (o.Offer?.PartnerRefNo ?? ""),
                PartnerId = o.PartnerId,
                PartnerName = !string.IsNullOrWhiteSpace(o.PartnerName) ? o.PartnerName : (o.Partner?.PartnerName ?? ""),
                OrderStatus = o.OrderStatus ?? "Sipariş Onaylandı",
                TransactionDate = o.TransactionDate,
                TtlAmount = o.TTLAmount,
                OutputWarehouseId = o.OutputWarehouseId,
                Note = o.Note,
                ProductCount = pCount,
                TotalOrderedQty = totalOrdered,
                TotalReceivedQty = totalReceived,
                IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered,
                IsPackingCompleted = totalOrdered > 0 && packedQty >= totalOrdered
            };
"@
$rep2 = @"
            bool isPo = (o.OrderNo != null && (o.OrderNo.StartsWith("PO-") || o.OrderNo.StartsWith("PO/")))
                || (!string.IsNullOrEmpty(o.PurchaseOrderStatus) && string.IsNullOrEmpty(o.OrderStatus));
            return new TerminalOrderListDto
            {
                OrderId = o.Id,
                OrderNo = o.OrderNo ?? ("ORD-2026-" + o.Id.ToString("D5")),
                RfqNo = !string.IsNullOrWhiteSpace(o.RfqNo) ? o.RfqNo : (o.Offer?.RfqNo ?? ""),
                VesselName = !string.IsNullOrWhiteSpace(o.VesselName) ? o.VesselName : (o.Offer?.VesselName ?? ""),
                CustomerRefNo = !string.IsNullOrWhiteSpace(o.CustomerRefNo) ? o.CustomerRefNo : (o.Offer?.PartnerRefNo ?? ""),
                PartnerId = o.PartnerId,
                PartnerName = !string.IsNullOrWhiteSpace(o.PartnerName) ? o.PartnerName : (o.Partner?.PartnerName ?? ""),
                OrderStatus = o.OrderStatus ?? (isPo ? o.PurchaseOrderStatus ?? "Mal Kabul Bekleyenler" : "Sipariş Onaylandı"),
                PurchaseOrderStatus = o.PurchaseOrderStatus,
                IsPurchaseOrder = isPo,
                TransactionDate = o.TransactionDate,
                TtlAmount = o.TTLAmount,
                OutputWarehouseId = o.OutputWarehouseId,
                Note = o.Note,
                ProductCount = pCount,
                TotalOrderedQty = totalOrdered,
                TotalReceivedQty = totalReceived,
                IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered,
                IsPackingCompleted = totalOrdered > 0 && packedQty >= totalOrdered
            };
"@

# 3. Update external sibling pos check in SaveOrderSupplierReceipt
$target3 = @"
                    // KULLANICI KURALI: Eğer tüm tedarikçilerin (alt PO'ların) mal kabulü bittiyse veya tüm satış kalemleri teslim alındıysa satış siparişi de tamamlandı olur!
                    bool allPosCompleted = siblingPos.Any() && siblingPos.All(p =>
                        (p.Id == matchedPo?.Id ? poStatus == "Mal Kabul Tamamlandı" :
                            ((p.PurchaseOrderStatus != null && (p.PurchaseOrderStatus.Contains("Tamamlandı") || p.PurchaseOrderStatus.Contains("Teslim Alındı"))) ||
                             (p.OrderStatus != null && (p.OrderStatus.Contains("Tamamlandı") || p.OrderStatus.Contains("Teslim Alındı"))))
                        )
                    );
"@
$rep3 = @"
                    // KULLANICI KURALI: Gemini kendi depomuz olduğu için alt tedarikçi kontrolünde elenmeli!
                    var externalSiblingPos = siblingPos.Where(p => 
                        p.PartnerId != 745 && 
                        (string.IsNullOrEmpty(p.PartnerName) || p.PartnerName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) < 0)
                    ).ToList();

                    // KULLANICI KURALI: Eğer tüm dış tedarikçilerin mal kabulü bittiyse veya tüm satış kalemleri teslim alındıysa satış siparişi de tamamlandı olur!
                    bool allPosCompleted = externalSiblingPos.Any() && externalSiblingPos.All(p =>
                        (p.Id == matchedPo?.Id ? poStatus == "Mal Kabul Tamamlandı" :
                            ((p.PurchaseOrderStatus != null && (p.PurchaseOrderStatus.Contains("Tamamlandı") || p.PurchaseOrderStatus.Contains("Teslim Alındı"))) ||
                             (p.OrderStatus != null && (p.OrderStatus.Contains("Tamamlandı") || p.OrderStatus.Contains("Teslim Alındı"))))
                        )
                    );
"@

# Normalize CRLF
$target1Norm = $target1.Replace("`r`n", "`n")
$rep1Norm = $rep1.Replace("`r`n", "`n")
$target2Norm = $target2.Replace("`r`n", "`n")
$rep2Norm = $rep2.Replace("`r`n", "`n")
$target3Norm = $target3.Replace("`r`n", "`n")
$rep3Norm = $rep3.Replace("`r`n", "`n")

$cNorm = $content.Replace("`r`n", "`n")

if ($cNorm.Contains($target1Norm)) {
    $cNorm = $cNorm.Replace($target1Norm, $rep1Norm)
    Write-Host "Replaced target 1"
} else {
    Write-Host "Target 1 not found"
}

if ($cNorm.Contains($target2Norm)) {
    $cNorm = $cNorm.Replace($target2Norm, $rep2Norm)
    Write-Host "Replaced target 2"
} else {
    Write-Host "Target 2 not found"
}

if ($cNorm.Contains($target3Norm)) {
    $cNorm = $cNorm.Replace($target3Norm, $rep3Norm)
    Write-Host "Replaced target 3"
} else {
    Write-Host "Target 3 not found"
}

[System.IO.File]::WriteAllText($path, $cNorm.Replace("`n", "`r`n"))
Write-Host "Done"
