$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TOP 30 Id, OrderNo, OrderStatus, PurchaseOrderStatus, PartnerId, PartnerName, RfqNo, VesselName, CreatedDate, IsDeleted FROM REQ_Orders ORDER BY Id DESC"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Output ("Id={0} | OrderNo={1} | Status={2} | POStatus={3} | Partner={4} | Rfq={5} | Vessel={6} | Deleted={7}" -f $r["Id"], $r["OrderNo"], $r["OrderStatus"], $r["PurchaseOrderStatus"], $r["PartnerName"], $r["RfqNo"], $r["VesselName"], $r["IsDeleted"])
    }
    $r.Close()
} catch {
    Write-Output "Error: $_"
} finally {
    $conn.Close()
}
