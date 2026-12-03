$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=10;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME LIKE '%Goods%' OR TABLE_NAME LIKE '%INV_%' OR TABLE_NAME LIKE '%Stock%' ORDER BY TABLE_NAME"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host $r[0]
    }
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
