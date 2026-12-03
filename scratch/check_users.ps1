$conn = New-Object System.Data.SqlClient.SqlConnection("Server=149.34.201.53;Database=GEMINI;User Id=sa;Password=Oryx123!;TrustServerCertificate=True;Connect Timeout=10;")
try {
    $conn.Open()
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT TOP 10 Id, UserName, Email, CompanyId FROM AspNetUsers"
    $r = $cmd.ExecuteReader()
    while ($r.Read()) {
        Write-Output ("UserName={0} | Email={1} | CompanyId={2}" -f $r["UserName"], $r["Email"], $r["CompanyId"])
    }
    $r.Close()
} catch {
    Write-Output "Error: $_"
} finally {
    $conn.Close()
}
