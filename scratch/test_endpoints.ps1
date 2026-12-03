$auth = Get-Content "scratch/auth_result.json" | ConvertFrom-Json
$token = $auth.token
$headers = @{
    "Authorization" = "Bearer $token"
}

Write-Host "=== 1. /terminal/Orders/List ==="
try {
    $res = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/List?pageSize=20" -Headers $headers -TimeoutSec 10
    Write-Host "Count: $($res.Count)"
    foreach ($o in $res | Select-Object -First 10) {
        Write-Host "Id=$($o.orderId) | No=$($o.orderNo) | Partner=$($o.partnerName) | Status=$($o.orderStatus) | ProdCount=$($o.productCount) | OrderedQty=$($o.totalOrderedQty)"
    }
} catch {
    Write-Host "Orders/List Error: $_"
}

Write-Host "`n=== 2. /terminal/Orderlist ==="
try {
    $res2 = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orderlist?startRow=0&endRow=20" -Headers $headers -TimeoutSec 10
    $list = if ($res2.order) { $res2.order } elseif ($res2.data) { $res2.data } else { $res2 }
    Write-Host "Count: $($list.Count)"
    foreach ($o in $list | Select-Object -First 10) {
        Write-Host "Id=$($o.orderId) | No=$($o.orderNo) | Status=$($o.orderStatus) | DetailsCount=$($o.details.Count)"
    }
} catch {
    Write-Host "Orderlist Error: $_"
}
