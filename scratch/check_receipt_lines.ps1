$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=10;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TOP 10 * FROM INV_GoodsReceiptLines WHERE GoodsReceiptId IN (214, 215, 216)"
    $r = $cmd.ExecuteReader()
    $fields = 0..($r.FieldCount - 1) | ForEach-Object { $r.GetName($_) }
    Write-Host "INV_GoodsReceiptLines Columns: $($fields -join ', ')"
    while ($r.Read()) {
        $row = @()
        foreach ($f in $fields) {
            $row += "$($f)= $($r[$f])"
        }
        Write-Host ($row -join " | ")
    }
    $r.Close()

    Write-Host "`n--- Stock On Hand for StockId 537 ---"
    $cmd.CommandText = "SELECT * FROM INV_StockOnHand WHERE StockId = 537"
    $r = $cmd.ExecuteReader()
    $fields = 0..($r.FieldCount - 1) | ForEach-Object { $r.GetName($_) }
    Write-Host "INV_StockOnHand Columns: $($fields -join ', ')"
    while ($r.Read()) {
        $row = @()
        foreach ($f in $fields) {
            $row += "$($f)= $($r[$f])"
        }
        Write-Host ($row -join " | ")
    }
    $r.Close()

    Write-Host "`n--- Stock Movements for StockId 537 ---"
    $cmd.CommandText = "SELECT TOP 5 * FROM INV_StockMovements WHERE StockId = 537 ORDER BY Id DESC"
    $r = $cmd.ExecuteReader()
    $fields = 0..($r.FieldCount - 1) | ForEach-Object { $r.GetName($_) }
    Write-Host "INV_StockMovements Columns: $($fields -join ', ')"
    while ($r.Read()) {
        $row = @()
        foreach ($f in $fields) {
            $row += "$($f)= $($r[$f])"
        }
        Write-Host ($row -join " | ")
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
