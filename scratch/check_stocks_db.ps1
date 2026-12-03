$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=10;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TOP 5 Id, StockCode, StockName, BarCode, Qty, WarehouseId FROM INV_Stocks WHERE StockName LIKE '%SOAP%TOILET%' OR StockCode LIKE '%SOAP%'"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "Id: $($r['Id']) | Code: $($r['StockCode']) | Name: $($r['StockName']) | Barcode: $($r['BarCode']) | Qty: $($r['Qty']) | WhId: $($r['WarehouseId'])"
    }
    $r.Close()

    Write-Host "`n--- Recent INV_GoodsReceipts ---"
    $cmd.CommandText = "SELECT TOP 5 Id, DocumentNo, WarehouseId, CreatedDate, IsDeleted FROM INV_GoodsReceipts ORDER BY Id DESC"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "Id: $($r['Id']) | Doc: $($r['DocumentNo']) | WhId: $($r['WarehouseId']) | Date: $($r['CreatedDate']) | Del: $($r['IsDeleted'])"
    }
    $r.Close()

    Write-Host "`n--- Recent INV_GoodsIssues ---"
    $cmd.CommandText = "SELECT TOP 5 Id, DocumentNo, WarehouseId, CreatedDate, IsDeleted FROM INV_GoodsIssues ORDER BY Id DESC"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "Id: $($r['Id']) | Doc: $($r['DocumentNo']) | WhId: $($r['WarehouseId']) | Date: $($r['CreatedDate']) | Del: $($r['IsDeleted'])"
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}

