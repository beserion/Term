$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT DISTINCT OrderStatus FROM REQ_Orders WHERE OrderStatus IS NOT NULL AND OrderStatus <> ''"
    $r = $cmd.ExecuteReader()
    Write-Host "OrderStatuses in REQ_Orders:"
    while ($r.Read()) {
        Write-Host " - '$($r[0])'"
    }
    $r.Close()

    $cmd.CommandText = "SELECT DISTINCT PurchaseOrderStatus FROM REQ_Orders WHERE PurchaseOrderStatus IS NOT NULL AND PurchaseOrderStatus <> ''"
    $r2 = $cmd.ExecuteReader()
    Write-Host "`nPurchaseOrderStatuses in REQ_Orders:"
    while ($r2.Read()) {
        Write-Host " - '$($r2[0])'"
    }
    $r2.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
