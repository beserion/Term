$auth = Get-Content "scratch/auth_result.json" | ConvertFrom-Json
$token = $auth.token
$headers = @{
    "Authorization" = "Bearer $token"
}

$det = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/Details?id=169" -Headers $headers -TimeoutSec 10
Write-Host "Orders/Details for 169: Count = $($det.Count)"
foreach ($d in $det) {
    Write-Host " - Code=$($d.stockCode), Name=$($d.stockName), Qty=$($d.orderedQty)"
}

$supps = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/169/Suppliers" -Headers $headers -TimeoutSec 10
Write-Host "Orders/169/Suppliers: Count = $($supps.Count)"
