# Copies this setup into the Herdr desktop app on this computer. It sends nothing anywhere.
#   .\install.ps1             layout, theme, sounds and mods; settings and keys only if there are none yet
#   .\install.ps1 -Settings   also replaces settings.json and keys.json
#   .\install.ps1 -Claude     also installs the Claude Code status line script (needed for the Claude pill)
#   .\install.ps1 -Menu       also adds "Open in Herdr" to the Explorer right-click menu
# Files it replaces are first copied to a backup folder.
param([switch]$Settings, [switch]$Claude, [switch]$Menu)
$ErrorActionPreference = "Stop"
$from = Join-Path $PSScriptRoot "config"
$app = Join-Path $env:USERPROFILE ".config\herdr-app"
$backup = Join-Path $env:USERPROFILE ".config\herdr-setup-backup\$(Get-Date -Format yyyyMMdd-HHmmss)"

if (-not (Test-Path -LiteralPath $app)) { throw "Start the Herdr desktop app one time first. This folder does not exist: $app" }

# Copies one file or folder. A replaced one goes to the backup folder first.
function Install-Item($source, $target, $name) {
    if (Test-Path -LiteralPath $target) {
        $old = Join-Path $backup $name
        New-Item -ItemType Directory -Force (Split-Path $old) | Out-Null
        Move-Item -LiteralPath $target $old
    }
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    Copy-Item -LiteralPath $source $target -Recurse
    Write-Host "Installed $name"
}

$desktop = Join-Path $from "desktop"
foreach ($group in "layouts", "themes", "mods") {
    foreach ($item in Get-ChildItem -LiteralPath (Join-Path $desktop $group)) {
        Install-Item $item.FullName (Join-Path (Join-Path $app $group) $item.Name) "$group\$($item.Name)"
    }
}
Install-Item (Join-Path $desktop "sounds") (Join-Path $app "sounds") "sounds"

foreach ($name in "settings.json", "keys.json") {
    $target = Join-Path $app $name
    if ($Settings -or -not (Test-Path -LiteralPath $target)) { Install-Item (Join-Path $desktop $name) $target $name }
    else { Write-Host "Kept your $name (use -Settings to replace it)" }
}

if ($Claude) {
    Install-Item (Join-Path (Join-Path $from "claude") "statusline.js") (Join-Path $env:USERPROFILE ".claude\statusline.js") "claude\statusline.js"
    Write-Host 'Claude Code uses it when ~\.claude\settings.json has a "statusLine" command. See the README.'
}

if ($Menu) {
    $exe = Join-Path $env:LOCALAPPDATA "Programs\herdr-app\herdr-app.exe"
    $script = Join-Path $PSScriptRoot "open-in-herdr-app.ps1"
    foreach ($kind in @("Directory", "%1"), @("Directory\Background", "%V"), @("Drive", "%1")) {
        $key = "HKCU:\Software\Classes\$($kind[0])\shell\OpenInHerdr"
        New-Item -Path "$key\command" -Force | Out-Null
        Set-Item -Path $key -Value "Open in Herdr"
        Set-ItemProperty -Path $key -Name "Icon" -Value $exe
        Set-Item -Path "$key\command" -Value "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" `"$($kind[1])`""
    }
    Write-Host "Added the Explorer menu. Keep this folder where it is: the menu uses it."
}

if (Test-Path -LiteralPath $backup) { Write-Host "Your old files are in $backup" }
Write-Host 'Now choose the "Callum Glass" layout in Herdr (Ctrl+Shift+L).'
