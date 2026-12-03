const fs = require('fs');
const file = 'd:/GITHUB/BLUEHUB/AppApi/Controllers/TerminalController.cs';
let content = fs.readFileSync(file, 'utf8');

const target = `            if (orderRequestMap.TryGetValue(o.Id, out var rId))
            {
                packedQty += packedByReq.Where(p => p.RequestId == rId).Sum(p => p.Qty);
            }
            bool isPo = (o.OrderNo != null && (o.OrderNo.StartsWith("PO-") || o.OrderNo.StartsWith("PO/")))
                || (!string.IsNullOrEmpty(o.PurchaseOrderStatus) && string.IsNullOrEmpty(o.OrderStatus));
            return new TerminalOrderListDto`;

const rep = `            if (orderRequestMap.TryGetValue(o.Id, out var rId))
            {
                packedQty += packedByReq.Where(p => p.RequestId == rId).Sum(p => p.Qty);
            }
            return new TerminalOrderListDto`;

const isCRLF = content.includes('\r\n');
content = content.replace(/\r\n/g, '\n');
const normT = target.replace(/\r\n/g, '\n');
const normR = rep.replace(/\r\n/g, '\n');

if (content.includes(normT)) {
    content = content.replace(normT, normR);
    console.log('Removed duplicate successfully');
} else {
    console.log('Not found');
}

if (isCRLF) {
    content = content.replace(/\n/g, '\r\n');
}
fs.writeFileSync(file, content, 'utf8');
console.log('Done');
