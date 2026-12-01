$key = [Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey('JSFile\shell\open\command', $true)
if ($key) {
    $key.SetValue('', 'C:\Program Files\nodejs\node.exe ""%1"""')
    $key.Close()
    Write-Host "Registry updated successfully"
} else {
    Write-Host "Key not found"
}