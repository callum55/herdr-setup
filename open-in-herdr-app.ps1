# Opens a folder as a new space in the Herdr desktop app. Invoked from the Explorer right-click menu.
param([Parameter(Mandatory)][string]$Folder)

$app = Join-Path $env:LOCALAPPDATA "Programs\herdr-app\herdr-app.exe"

function Show-Error($text) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($text, "Open in Herdr") | Out-Null
    exit 1
}

if (-not (Test-Path -LiteralPath $app)) { Show-Error "The Herdr desktop app was not found at:`n$app" }

# "%1" for a drive arrives as C:" because the backslash escapes the closing quote.
$Folder = $Folder.TrimEnd([char[]]"`" \")
if ($Folder -match '^[A-Za-z]:$') { $Folder += '\' }
$name = Split-Path $Folder -Leaf
if ([string]::IsNullOrWhiteSpace($name)) { $name = $Folder }

# herdr-app.exe is a GUI program: piping its output makes PowerShell wait for it.
function Test-Window {
    & $app status 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

if (-not (Test-Window)) {
    Start-Process $app
    $deadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 300
        $ready = Test-Window
    } until ($ready -or (Get-Date) -gt $deadline)
    if (-not $ready) { Show-Error "The Herdr window did not become ready. Finish its setup if it asks, then try again." }
}

# One JSON object, so a folder called 2024 stays text. The command line is built by hand
# because PowerShell 5.1 splits an argument that holds both quotes and spaces.
$json = @{ name = $name; folder = $Folder } | ConvertTo-Json -Compress
$start = New-Object System.Diagnostics.ProcessStartInfo $app
$start.Arguments = 'do space.new "' + ($json -replace '(\\*)"', '$1$1\"') + '"'
$start.UseShellExecute = $false
$start.RedirectStandardOutput = $true
$call = [System.Diagnostics.Process]::Start($start)
$reply = $call.StandardOutput.ReadToEnd()
$call.WaitForExit()
if ($call.ExitCode -ne 0) { Show-Error "Herdr could not open this folder:`n$Folder`n`n$reply" }

# A second launch brings the open window to the front.
Start-Process $app
