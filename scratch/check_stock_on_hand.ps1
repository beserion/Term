$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=10;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
$conn.Open()
$cmd = $conn.CreateCommand()
$cmd.CommandText = "SELECT Qty FROM INV_Stocks WHERE Id = 537"
Write-Host "INV_Stocks Qty: $($cmd.ExecuteScalar())"

$cmd.CommandText = "SELECT Qty, AvailableQty FROM INV_StockOnHand WHERE StockId = 537"
$r = $cmd.ExecuteReader()
while ($r.Read()) {
    Write-Host "INV_StockOnHand Qty: $($r[0]), Available: $($r[1])"
}
$r.Close()

$cmd.CommandText = "SELECT COUNT(*) FROM INV_StockMovements WHERE StockId = 537"
Write-Host "INV_StockMovements count: $($cmd.ExecuteScalar())"

$cmd.CommandText = "SELECT Id, DocumentNo, Status FROM INV_GoodsReceipts WHERE Id = 218"
$r = $cmd.ExecuteReader()
while ($r.Read()) {
    Write-Host "Receipt 218 Status: $($r[2])"
}
$r.Close()
$conn.Close()
