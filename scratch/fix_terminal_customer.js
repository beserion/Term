const fs = require('fs');

const path = 'D:\\GITHUB\\BLUEHUB\\AppApi\\Controllers\\TerminalController.cs';
let content = fs.readFileSync(path, 'utf8');

const targetStr = `        // 1. ÖNCELİK: Bu sipariş veya RFQ'ya ait açılmış GERÇEK PO'lar (Satınalma Siparişleri) var mı?
        // KULLANICI KURALI: Yalnızca fiilen sipariş (PO) verilmiş tedarikçiler listelenir! Teklif aşamasındaki tedarikçiler listelenmez.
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
            .ToList();`;

const replacementStr = `        // 1. ÖNCELİK: Bu sipariş veya RFQ'ya ait açılmış GERÇEK PO'lar (Satınalma Siparişleri) var mı?
        // KULLANICI KURALI: 
        // - Yalnızca fiilen sipariş (PO) verilmiş tedarikçiler listelenir!
        // - Satış siparişinin müşterisi (Customer / Partner) ASLA tedarikçi olarak listelenemez!
        // - ORD- ile başlayan satış siparişleri PO değildir!
        int customerPartnerId = (order.OrderNo != null && order.OrderNo.StartsWith("ORD-", StringComparison.OrdinalIgnoreCase))
            ? (order.PartnerId ?? 0)
            : 0;
        string customerName = (order.OrderNo != null && order.OrderNo.StartsWith("ORD-", StringComparison.OrdinalIgnoreCase))
            ? (order.PartnerName ?? order.Partner?.PartnerName ?? "")
            : "";

        var poOrders = uofw.Context.Order
            .AsNoTracking()
            .Include(x => x.Partner)
            .Include(x => x.Offer)
            .Where(x => !x.IsDeleted
                && (x.OrderNo == null || !x.OrderNo.StartsWith("ORD-", StringComparison.OrdinalIgnoreCase))
                && (
                    (x.OrderNo != null && (x.OrderNo.StartsWith("PO-", StringComparison.OrdinalIgnoreCase) || x.OrderNo.StartsWith("PO/", StringComparison.OrdinalIgnoreCase))) ||
                    (!string.IsNullOrEmpty(x.PurchaseOrderStatus) && x.PartnerId.HasValue && (customerPartnerId == 0 || x.PartnerId.Value != customerPartnerId))
                )
                && (
                    (!string.IsNullOrEmpty(rfqClean) && x.RfqNo == rfqClean) ||
                    (order.OfferId.HasValue && x.OfferId == order.OfferId) ||
                    (reqId.HasValue && x.Offer != null && x.Offer.RequestId == reqId.Value) ||
                    (x.Id == orderId && (x.OrderNo == null || !x.OrderNo.StartsWith("ORD-", StringComparison.OrdinalIgnoreCase)))
                )
            )
            .OrderBy(x => x.Id)
            .ToList();`;

const loopFilterTarget = `                // Gemini kendi depomuz olduğu için mal kabul tedarikçi listesinde yer almaz
                if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                    continue;`;

const loopFilterReplacement = `                // Gemini kendi depomuz olduğu için mal kabul tedarikçi listesinde yer almaz
                if (sName.IndexOf("gemini", StringComparison.OrdinalIgnoreCase) >= 0)
                    continue;
                // Müşteri bilgisi tedarikçi olarak listelenemez
                if (customerPartnerId > 0 && sId == customerPartnerId)
                    continue;
                if (!string.IsNullOrEmpty(customerName) && sName.Equals(customerName, StringComparison.OrdinalIgnoreCase))
                    continue;`;

if (content.includes(targetStr)) {
  content = content.replace(targetStr, replacementStr);
  console.log('poOrders query replaced successfully!');
} else {
  console.log('targetStr not found in file!');
}

if (content.includes(loopFilterTarget)) {
  content = content.replace(loopFilterTarget, loopFilterReplacement);
  console.log('loopFilter replaced successfully!');
} else {
  console.log('loopFilterTarget not found in file!');
}

fs.writeFileSync(path, content, 'utf8');
console.log('Saved TerminalController.cs');
