param([string]$sql)
$conn = New-Object System.Data.SqlClient.SqlConnection("Server=ERDAL;Database=GEMINI;User Id=sa;Password=BlueHub1!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $sql
    $r = $cmd.ExecuteReader()
    $dt = New-Object System.Data.DataTable
    $dt.Load($r)
    $dt | Format-Table -AutoSize
    $r.Close()
} catch {
    Write-Host "Error: $_"
} finally {
    $conn.Close()
}
