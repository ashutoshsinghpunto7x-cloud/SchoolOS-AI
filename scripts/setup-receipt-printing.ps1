# One-time setup for the accountant's PC: creates a desktop shortcut that opens
# SchoolOS in Chrome with silent printing, so "Print & Save Receipt" sends both
# receipt copies straight to the DEFAULT printer with no print dialog.
#
#   1. Connect the receipt printer and set it as the Windows default printer.
#   2. Run:  powershell -ExecutionPolicy Bypass -File scripts\setup-receipt-printing.ps1
#   3. Always open SchoolOS from the new "SchoolOS (Receipt Printing)" shortcut.
#   4. In the receipt screen tick "Print automatically after every payment".
#
# If no printer is connected, Chrome silently skips printing - the PDF copy is
# still saved to Downloads, so nothing is lost.

param([string]$Url = 'https://fnicschool.com')

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $chrome) { Write-Error 'Google Chrome was not found.'; exit 1 }

# kiosk-printing is ignored if a normal Chrome is already running with the same
# profile, so the shortcut uses its own profile folder (sign in once).
$profile = "$env:LOCALAPPDATA\SchoolOS-ReceiptPrinting"
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'SchoolOS (Receipt Printing).lnk'

$shell = New-Object -ComObject WScript.Shell
$sc = $shell.CreateShortcut($lnk)
$sc.TargetPath = $chrome
$sc.Arguments = "--kiosk-printing --user-data-dir=`"$profile`" --app=$Url"
$sc.IconLocation = "$chrome,0"
$sc.Save()

Write-Host "Created: $lnk"
Write-Host 'Default printer is:' (Get-CimInstance Win32_Printer | Where-Object Default).Name
