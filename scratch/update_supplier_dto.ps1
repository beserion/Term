$path = "D:\GITHUB\BLUEHUB\EDModels\TerminalModels.cs"
$lines = [System.IO.File]::ReadAllLines($path)
for ($i = 0; $i -lt $lines.Length; $i++) {
    if ($lines[$i] -match "public class TerminalOrderSupplierDto") {
        for ($j = $i; $j -lt $i + 10; $j++) {
            if ($lines[$j] -match "public int OrderId \{ get; set; \}") {
                $lines[$j] = $lines[$j] + [Environment]::NewLine + "    public string? OrderNo { get; set; }"
                break
            }
        }
        break
    }
}
[System.IO.File]::WriteAllLines($path, $lines)
Write-Host "Updated TerminalOrderSupplierDto"
