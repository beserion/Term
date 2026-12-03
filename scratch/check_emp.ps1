$loginBody = @{
    email = "admin@bluehub.com" # veya uygun bir kullanıcı
    password = "..."
}
# Doğrudan DB'den token veya test yapalım
$c = "Server=149.34.201.53; Database=GEMINI; User ID=sa; Password=Oryx123!; TrustServerCertificate=True"
$conn = New-Object System.Data.SqlClient.SqlConnection($c)
$conn.Open()

$cmd = $conn.CreateCommand()
$cmd.CommandText = @"
SELECT TOP 5 Id, Email, Name, Surname FROM HRE_Employees WHERE EmploymentStatus = 1;
"@
$da = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
$ds = New-Object System.Data.DataSet
$da.Fill($ds) | Out-Null
$ds.Tables[0] | Format-Table | Out-String | Write-Output
$conn.Close()
