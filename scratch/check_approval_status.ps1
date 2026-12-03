$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TOP 10 Id, OrderNo, OrderStatus, PurchaseOrderStatus, ApprovalStatus FROM REQ_Orders WHERE OrderNo LIKE 'ORD-%' ORDER BY Id DESC"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Output ("Id={0} | OrderNo={1} | Status={2} | POStatus={3} | ApprovalStatus={4}" -f $r["Id"], $r["OrderNo"], $r["OrderStatus"], $r["PurchaseOrderStatus"], $r["ApprovalStatus"])
    }
    $r.Close()
} catch {
    Write-Output "Error: $_"
} finally {
    $conn.Close()
}
