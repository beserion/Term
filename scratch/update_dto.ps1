$filePath = "D:\GITHUB\BLUEHUB\EDModels\TerminalModels.cs"
$content = [System.IO.File]::ReadAllText($filePath)
$target = "    public bool IsPackingCompleted { get; set; }"
$replacement = @"
    public bool IsPackingCompleted { get; set; }
    public string? PurchaseOrderStatus { get; set; }
    public bool IsPurchaseOrder { get; set; }
"@

if ($content.Contains($target)) {
    $newContent = $content.Replace($target, $replacement)
    [System.IO.File]::WriteAllText($filePath, $newContent)
    Write-Host "Updated TerminalModels.cs successfully"
} else {
    Write-Host "Target string not found!"
}
