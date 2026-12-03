$auth = Get-Content "scratch/auth_result.json" | ConvertFrom-Json
$token = $auth.token
$headers = @{
    "Authorization" = "Bearer $token"
}

$testOrderIds = @(168, 166, 160, 171)

foreach ($id in $testOrderIds) {
    Write-Host "`n================ OrderId: $id ================"
    try {
        $det = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/Details?id=$id" -Headers $headers -TimeoutSec 10
        Write-Host "Orders/Details: Count = $($det.Count)"
        if ($det.Count -gt 0) {
            Write-Host "Sample item: id=$($det[0].id), stockCode=$($det[0].stockCode), name=$($det[0].stockName), qty=$($det[0].orderedQty)"
        }
    } catch {
        Write-Host "Orders/Details Error: $_"
    }

    try {
        $supps = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/$id/Suppliers" -Headers $headers -TimeoutSec 10
        Write-Host "Orders/$id/Suppliers: Count = $($supps.Count)"
        foreach ($s in $supps) {
            Write-Host "  SupplierId=$($s.partnerId), Name=$($s.partnerName), ProdCount=$($s.productCount), TotalQty=$($s.totalOrderedQty)"
            
            try {
                $suppDet = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/terminal/Orders/$id/Supplier/$($s.partnerId)/Details" -Headers $headers -TimeoutSec 10
                Write-Host "    -> Supplier/$($s.partnerId)/Details: Count = $($suppDet.Count)"
                if ($suppDet.Count -gt 0) {
                    Write-Host "       First line: stockCode=$($suppDet[0].stockCode), name=$($suppDet[0].stockName), qty=$($suppDet[0].orderedQty)"
                }
            } catch {
                Write-Host "    -> Supplier/$($s.partnerId)/Details Error: $_"
            }
        }
    } catch {
        Write-Host "Orders/$id/Suppliers Error: $_"
    }
}
