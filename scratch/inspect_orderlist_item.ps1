$auth = Get-Content "scratch/auth_result.json" | ConvertFrom-Json
$token = $auth.token
$headers = @{
    "Authorization" = "Bearer $token"
}

$res = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orderlist?startRow=0&endRow=5" -Headers $headers -TimeoutSec 10
$item = $res.order[0]
$item | ConvertTo-Json -Depth 3 | Write-Host
