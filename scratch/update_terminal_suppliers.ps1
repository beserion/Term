$path = "D:\GITHUB\BLUEHUB\AppApi\Controllers\TerminalController.cs"
$content = [System.IO.File]::ReadAllText($path)

$oldSuppliersBlock = @"
        var suppliersList = new List<TerminalOrderSupplierDto>();
        bool isPO = order.OrderNo != null && (order.OrderNo.StartsWith("PO-", StringComparison.OrdinalIgnoreCase) || order.OrderNo.StartsWith("PO/", StringComparison.OrdinalIgnoreCase));
        if (isPO && order.PartnerId.HasValue && order.PartnerId.Value > 0)
        {
            var pId = order.PartnerId.Value;
            var pName = !string.IsNullOrWhiteSpace(order.PartnerName) ? order.PartnerName : (order.Partner?.PartnerName ?? "Tedarikçi");
            if (pName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) < 0)
            {
                decimal totalOrdered = orderDetails.Sum(d => d.Qty ?? 0m);
                decimal totalReceived = grLines.Where(g => g.PartnerId == pId).Sum(g => g.ReceivedQty);
                suppliersList.Add(new TerminalOrderSupplierDto
                {
                    OrderId = orderId,
                    PartnerId = pId,
                    PartnerName = pName,
                    ProductCount = orderDetails.Count,
                    TotalOrderedQty = totalOrdered,
                    TotalReceivedQty = totalReceived,
                    IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                });
            }
        }
        else
        {
            // 1. ÖNCELİK: Bu siparişe veya RFQ'ya ait açılmış GERÇEK PO'lar (Satınalma Siparişleri) var mı?
            // KULLANICI KURALI: Yalnızca fiilen sipariş (PO) verilmiş tedarikçiler listelenir! Teklif aşamasındaki tedarikçiler listelenmez.
            var poOrders = uofw.Context.Order
                .AsNoTracking()
                .Include(x => x.Partner)
                .Include(x => x.Offer)
                .Where(x => !x.IsDeleted
                    && x.Id != order.Id
                    && (
                        (x.OrderNo != null && (x.OrderNo.StartsWith("PO-") || x.OrderNo.StartsWith("PO/"))) ||
                        (x.PurchaseOrderStatus != null && x.PartnerId.HasValue && x.PartnerId.Value != order.PartnerId)
                    )
                    && (
                        (rfqClean != "" && x.RfqNo == rfqClean) ||
                        (reqId.HasValue && x.Offer != null && x.Offer.RequestId == reqId.Value)
                    )
                )
                .ToList();

            if (poOrders.Any())
            {
                var poIds = poOrders.Select(p => p.Id).ToList();
                var poDetails = uofw.Context.OrderDetail
                    .AsNoTracking()
                    .Where(d => d.OrderId.HasValue && poIds.Contains(d.OrderId.Value) && !d.IsDeleted)
                    .ToList();

                var poGrLines = (from gr in uofw.Context.GoodsReceipt.AsNoTracking()
                                 join grl in uofw.Context.GoodsReceiptLine.AsNoTracking() on gr.Id equals grl.GoodsReceiptId
                                 where gr.PurchaseOrderId.HasValue && (poIds.Contains(gr.PurchaseOrderId.Value) || gr.PurchaseOrderId == orderId) && !gr.IsDeleted && !grl.IsDeleted
                                 select new { gr.PurchaseOrderId, gr.PartnerId, grl.ReceivedQty })
                                .ToList();

                foreach (var po in poOrders)
                {
                    int sId = po.PartnerId ?? 0;
                    string sName = !string.IsNullOrWhiteSpace(po.PartnerName) ? po.PartnerName : (po.Partner?.PartnerName ?? ("Tedarikçi #" + sId));
                    // Gemini kendi depomuz olduğu için mal kabul tedarikçi listesinde yer almaz
                    if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                        continue;

                    var detailsForPo = poDetails.Where(d => d.OrderId == po.Id).ToList();
                    decimal totalOrdered = detailsForPo.Sum(d => d.Qty ?? 0m);
                    decimal totalReceived = poGrLines.Where(g => g.PurchaseOrderId == po.Id || g.PartnerId == sId).Sum(g => g.ReceivedQty);

                    suppliersList.Add(new TerminalOrderSupplierDto
                    {
                        OrderId = orderId,
                        PartnerId = sId,
                        PartnerName = sName,
                        ProductCount = detailsForPo.Count,
                        TotalOrderedQty = totalOrdered,
                        TotalReceivedQty = totalReceived,
                        IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                    });
                }
            }
            else
            {
                // 2. AŞAMA: Teklif ve Talep üzerinden tedarikçi eşleştirmesi
                var offerDetails = order.OfferId.HasValue
                    ? uofw.Context.Set<OfferDetails>().AsNoTracking().Where(d => d.OfferId == order.OfferId && !d.IsDeleted).ToList()
                    : new List<OfferDetails>();

                var requestProducts = reqId.HasValue
                    ? uofw.Context.RequestSupplierProduct.AsNoTracking().Where(p => p.RequestId == reqId && p.IsSelectedForQuote && !p.IsDeleted).ToList()
                    : new List<RequestSupplierProduct>();

                if (requestProducts.Any())
                {
                    var supplierGroups = requestProducts.GroupBy(p => p.PartnerId);
                    foreach (var group in supplierGroups)
                    {
                        int sId = group.Key ?? 0;
                        if (sId == 0) continue;
                        var partner = uofw.Context.Partner.AsNoTracking().FirstOrDefault(p => p.Id == sId);
                        string sName = partner?.PartnerName ?? ("Tedarikçi #" + sId);
                        // Gemini kendi depomuz olduğu için mal kabul tedarikçi listesinde yer almaz
                        if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                            continue;
                        var reqDetailIds = group.Where(x => x.RequestDetailId.HasValue).Select(x => x.RequestDetailId!.Value).ToHashSet();
                        var supplierDetails = orderDetails.Where(d => d.OfferDetailId.HasValue && reqDetailIds.Contains(d.OfferDetailId.Value)).ToList();
                        if (!supplierDetails.Any())
                        {
                            var stockIds = group.Where(x => x.StockId.HasValue).Select(x => x.StockId!.Value).ToHashSet();
                            supplierDetails = orderDetails.Where(d => d.StockId.HasValue && stockIds.Contains(d.StockId.Value)).ToList();
                        }
                        int count = supplierDetails.Any() ? supplierDetails.Count : group.Count();
                        decimal totalOrdered = supplierDetails.Any() ? supplierDetails.Sum(d => d.Qty ?? 0m) : group.Sum(g => g.Qty ?? 0m);
                        decimal totalReceived = grLines.Where(g => g.PartnerId == sId).Sum(g => g.ReceivedQty);
                        suppliersList.Add(new TerminalOrderSupplierDto
                        {
                            OrderId = orderId,
                            PartnerId = sId,
                            PartnerName = sName,
                            ProductCount = count,
                            TotalOrderedQty = totalOrdered,
                            TotalReceivedQty = totalReceived,
                            IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                        });
                    }
                }
            }
        }
"@

$newSuppliersBlock = @"
        var suppliersList = new List<TerminalOrderSupplierDto>();

        // 1. ÖNCELİK: Bu sipariş veya RFQ'ya ait açılmış GERÇEK PO'lar (Satınalma Siparişleri) var mı?
        // KULLANICI KURALI: Yalnızca fiilen sipariş (PO) verilmiş tedarikçiler listelenir!
        var poOrders = uofw.Context.Order
            .AsNoTracking()
            .Include(x => x.Partner)
            .Include(x => x.Offer)
            .Where(x => !x.IsDeleted
                && (
                    (x.OrderNo != null && (x.OrderNo.StartsWith("PO-") || x.OrderNo.StartsWith("PO/"))) ||
                    (!string.IsNullOrEmpty(x.PurchaseOrderStatus))
                )
                && (
                    (!string.IsNullOrEmpty(rfqClean) && x.RfqNo == rfqClean) ||
                    (order.OfferId.HasValue && x.OfferId == order.OfferId) ||
                    (reqId.HasValue && x.Offer != null && x.Offer.RequestId == reqId.Value) ||
                    x.Id == orderId
                )
            )
            .OrderBy(x => x.Id)
            .ToList();

        if (poOrders.Any())
        {
            var poIds = poOrders.Select(p => p.Id).ToList();
            var poDetails = uofw.Context.OrderDetail
                .AsNoTracking()
                .Where(d => d.OrderId.HasValue && poIds.Contains(d.OrderId.Value) && !d.IsDeleted)
                .ToList();

            var poGrLines = (from gr in uofw.Context.GoodsReceipt.AsNoTracking()
                             join grl in uofw.Context.GoodsReceiptLine.AsNoTracking() on gr.Id equals grl.GoodsReceiptId
                             where gr.PurchaseOrderId.HasValue && poIds.Contains(gr.PurchaseOrderId.Value) && !gr.IsDeleted && !grl.IsDeleted
                             select new { gr.PurchaseOrderId, gr.PartnerId, grl.ReceivedQty })
                            .ToList();

            foreach (var po in poOrders)
            {
                int sId = po.PartnerId ?? 0;
                string sName = !string.IsNullOrWhiteSpace(po.PartnerName) ? po.PartnerName : (po.Partner?.PartnerName ?? ("Tedarikçi #" + sId));
                // Gemini kendi depomuz olduğu için mal kabul tedarikçi listesinde yer almaz
                if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                    continue;

                var detailsForPo = poDetails.Where(d => d.OrderId == po.Id).ToList();
                decimal totalOrdered = detailsForPo.Sum(d => d.Qty ?? 0m);
                decimal totalReceived = poGrLines.Where(g => g.PurchaseOrderId == po.Id).Sum(g => g.ReceivedQty);

                suppliersList.Add(new TerminalOrderSupplierDto
                {
                    OrderId = po.Id,
                    OrderNo = po.OrderNo,
                    PartnerId = sId,
                    PartnerName = sName,
                    ProductCount = detailsForPo.Count,
                    TotalOrderedQty = totalOrdered,
                    TotalReceivedQty = totalReceived,
                    IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                });
            }
        }
        else
        {
            // 2. AŞAMA: Teklif ve Talep üzerinden tedarikçi eşleştirmesi veya doğrudan sipariş kalemleri
            var requestProducts = reqId.HasValue
                ? uofw.Context.RequestSupplierProduct.AsNoTracking().Where(p => p.RequestId == reqId && p.IsSelectedForQuote && !p.IsDeleted).ToList()
                : new List<RequestSupplierProduct>();

            if (requestProducts.Any())
            {
                var supplierGroups = requestProducts.GroupBy(p => p.PartnerId);
                foreach (var group in supplierGroups)
                {
                    int sId = group.Key ?? 0;
                    if (sId == 0) continue;
                    var partner = uofw.Context.Partner.AsNoTracking().FirstOrDefault(p => p.Id == sId);
                    string sName = partner?.PartnerName ?? ("Tedarikçi #" + sId);
                    if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                        continue;
                    var reqDetailIds = group.Where(x => x.RequestDetailId.HasValue).Select(x => x.RequestDetailId!.Value).ToHashSet();
                    var supplierDetails = orderDetails.Where(d => d.OfferDetailId.HasValue && reqDetailIds.Contains(d.OfferDetailId.Value)).ToList();
                    if (!supplierDetails.Any())
                    {
                        var stockIds = group.Where(x => x.StockId.HasValue).Select(x => x.StockId!.Value).ToHashSet();
                        supplierDetails = orderDetails.Where(d => d.StockId.HasValue && stockIds.Contains(d.StockId.Value)).ToList();
                    }
                    int count = supplierDetails.Any() ? supplierDetails.Count : group.Count();
                    decimal totalOrdered = supplierDetails.Any() ? supplierDetails.Sum(d => d.Qty ?? 0m) : group.Sum(g => g.Qty ?? 0m);
                    decimal totalReceived = grLines.Where(g => g.PartnerId == sId).Sum(g => g.ReceivedQty);
                    suppliersList.Add(new TerminalOrderSupplierDto
                    {
                        OrderId = orderId,
                        OrderNo = order.OrderNo,
                        PartnerId = sId,
                        PartnerName = sName,
                        ProductCount = count,
                        TotalOrderedQty = totalOrdered,
                        TotalReceivedQty = totalReceived,
                        IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                    });
                }
            }
            else
            {
                decimal totalOrdered = orderDetails.Sum(d => d.Qty ?? 0m);
                decimal totalReceived = grLines.Sum(g => g.ReceivedQty);
                string pName = !string.IsNullOrWhiteSpace(order.PartnerName) ? order.PartnerName : (order.Partner?.PartnerName ?? "Tedarikçi");
                if (pName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    suppliersList.Add(new TerminalOrderSupplierDto
                    {
                        OrderId = orderId,
                        OrderNo = order.OrderNo,
                        PartnerId = order.PartnerId ?? 0,
                        PartnerName = pName,
                        ProductCount = orderDetails.Count,
                        TotalOrderedQty = totalOrdered,
                        TotalReceivedQty = totalReceived,
                        IsReceiptCompleted = totalOrdered > 0 && totalReceived >= totalOrdered
                    });
                }
            }
        }
"@

$oldDetailsBlock = @"
        List<OrderDetail> details;
        if (order.PartnerId == supplierId)
        {
            details = orderDetailsQuery.OrderBy(x => x.RowNo ?? x.Id).ToList();
        }
        else if (order.RequestId.HasValue)
        {
            var selectedRequestDetailIds = uofw.Context.RequestSupplierProduct
                .AsNoTracking()
                .Where(x => x.RequestId == order.RequestId && x.PartnerId == supplierId && x.IsSelectedForQuote && !x.IsDeleted)
                .Select(x => x.RequestDetailId)
                .Where(id => id != null)
                .Select(id => id!.Value)
                .ToHashSet();
            var selectedOfferDetailIds = uofw.Context.Set<OfferDetails>()
                .AsNoTracking()
                .Where(x => x.OfferId == order.OfferId && x.RequestDetailId != null && selectedRequestDetailIds.Contains(x.RequestDetailId.Value) && !x.IsDeleted)
                .Select(x => x.Id)
                .ToHashSet();
            details = orderDetailsQuery
                .Where(x => x.OfferDetailId != null && selectedOfferDetailIds.Contains(x.OfferDetailId.Value))
                .OrderBy(x => x.RowNo ?? x.Id)
                .ToList();
            if (!details.Any())
            {
                var selectedStockIds = uofw.Context.RequestSupplierProduct
                    .AsNoTracking()
                    .Where(x => x.RequestId == order.RequestId && x.PartnerId == supplierId && x.IsSelectedForQuote && !x.IsDeleted && x.StockId != null)
                    .Select(x => x.StockId!.Value)
                    .ToHashSet();
                details = orderDetailsQuery
                    .Where(x => x.StockId != null && selectedStockIds.Contains(x.StockId.Value))
                    .OrderBy(x => x.RowNo ?? x.Id)
                    .ToList();
            }
        }
        else
        {
            details = orderDetailsQuery.OrderBy(x => x.RowNo ?? x.Id).ToList();
        }

        // Eğer bu sipariş altında satır bulunamadıysa (örneğin alt PO seçilmiş ama başka tedarikçi sorgulanmışsa), aynı RFQ'ya ait o tedarikçinin sipariş satırlarını bulalım
        if (!details.Any() && !string.IsNullOrEmpty(rfqClean))
        {
            var targetPo = uofw.Context.Order.AsNoTracking()
                .FirstOrDefault(o => !o.IsDeleted && o.RfqNo == rfqClean && o.PartnerId == supplierId);
            if (targetPo != null)
            {
                details = uofw.Context.OrderDetail
                    .AsNoTracking()
                    .Include(x => x.Stock)
                    .Where(x => x.OrderId == targetPo.Id && !x.IsDeleted)
                    .OrderBy(x => x.RowNo ?? x.Id)
                    .ToList();
            }
        }
"@

$newDetailsBlock = @"
        List<OrderDetail> details = new();

        // 1. Önce bu siparişin doğrudan o tedarikçiye ait olup olmadığına bakalım
        if (order.PartnerId == supplierId)
        {
            details = orderDetailsQuery.OrderBy(x => x.RowNo ?? x.Id).ToList();
        }

        // 2. Eğer bu siparişin PartnerId'si tedarikçiyle eşleşmiyorsa veya satır bulunamadıysa:
        // Aynı RFQ altındaki o tedarikçiye ait PO'ların satırlarını çekelim
        if (!details.Any() && !string.IsNullOrEmpty(rfqClean))
        {
            var targetPoIds = uofw.Context.Order.AsNoTracking()
                .Where(o => !o.IsDeleted && o.RfqNo == rfqClean && o.PartnerId == supplierId)
                .Select(o => o.Id)
                .ToList();
            if (targetPoIds.Any())
            {
                details = uofw.Context.OrderDetail
                    .AsNoTracking()
                    .Include(x => x.Stock)
                    .Where(x => x.OrderId.HasValue && targetPoIds.Contains(x.OrderId.Value) && !x.IsDeleted)
                    .OrderBy(x => x.RowNo ?? x.Id)
                    .ToList();
            }
        }

        // 3. Hala bulunamadıysa (Satış siparişi üzerinden teklif eşleşmesi)
        if (!details.Any() && order.RequestId.HasValue)
        {
            var selectedRequestDetailIds = uofw.Context.RequestSupplierProduct
                .AsNoTracking()
                .Where(x => x.RequestId == order.RequestId && x.PartnerId == supplierId && x.IsSelectedForQuote && !x.IsDeleted)
                .Select(x => x.RequestDetailId)
                .Where(id => id != null)
                .Select(id => id!.Value)
                .ToHashSet();
            var selectedOfferDetailIds = uofw.Context.Set<OfferDetails>()
                .AsNoTracking()
                .Where(x => x.OfferId == order.OfferId && x.RequestDetailId != null && selectedRequestDetailIds.Contains(x.RequestDetailId.Value) && !x.IsDeleted)
                .Select(x => x.Id)
                .ToHashSet();
            details = orderDetailsQuery
                .Where(x => x.OfferDetailId != null && selectedOfferDetailIds.Contains(x.OfferDetailId.Value))
                .OrderBy(x => x.RowNo ?? x.Id)
                .ToList();
            if (!details.Any())
            {
                var selectedStockIds = uofw.Context.RequestSupplierProduct
                    .AsNoTracking()
                    .Where(x => x.RequestId == order.RequestId && x.PartnerId == supplierId && x.IsSelectedForQuote && !x.IsDeleted && x.StockId != null)
                    .Select(x => x.StockId!.Value)
                    .ToHashSet();
                details = orderDetailsQuery
                    .Where(x => x.StockId != null && selectedStockIds.Contains(x.StockId.Value))
                    .OrderBy(x => x.RowNo ?? x.Id)
                    .ToList();
            }
        }

        // 4. Son çare siparişin kendi satırları
        if (!details.Any())
        {
            details = orderDetailsQuery.OrderBy(x => x.RowNo ?? x.Id).ToList();
        }
"@

$cNorm = $content.Replace("`r`n", "`n")
$oldSuppNorm = $oldSuppliersBlock.Replace("`r`n", "`n")
$newSuppNorm = $newSuppliersBlock.Replace("`r`n", "`n")
$oldDetNorm = $oldDetailsBlock.Replace("`r`n", "`n")
$newDetNorm = $newDetailsBlock.Replace("`r`n", "`n")

if ($cNorm.Contains($oldSuppNorm)) {
    $cNorm = $cNorm.Replace($oldSuppNorm, $newSuppNorm)
    Write-Host "Updated GetOrderSuppliers successfully"
} else {
    Write-Host "GetOrderSuppliers block not found"
}

if ($cNorm.Contains($oldDetNorm)) {
    $cNorm = $cNorm.Replace($oldDetNorm, $newDetNorm)
    Write-Host "Updated GetOrderSupplierDetails successfully"
} else {
    Write-Host "GetOrderSupplierDetails block not found"
}

[System.IO.File]::WriteAllText($path, $cNorm.Replace("`n", "`r`n"))
Write-Host "Saved TerminalController.cs"
