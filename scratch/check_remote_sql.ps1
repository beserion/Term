$cs = "Server=149.34.201.53;Database=GEMINI;User ID=sa;Password=BlueHub1!;TrustServerCertificate=True;Connection Timeout=5;"
$conn = New-Object System.Data.SqlClient.SqlConnection($cs)
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'REQ_OrderDetails'"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Host "$($r['COLUMN_NAME'])"
    }
    $r.Close()
} catch {
    Write-Host "Remote Error: $_"
} finally {
    $conn.Close()
}
