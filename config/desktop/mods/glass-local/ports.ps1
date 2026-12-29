# Lists the dev programs that listen on a local port, or stops one of them. Prints JSON.
#   ports.ps1 [-Known "pid:started,..."]     list (Known: programs whose folder the panel already has)
#   ports.ps1 -Stop <pid> -Started <ticks>   stop that program, its children and its launcher (npm, npx)
#   ports.ps1 -StopContainer <id>            stop a Docker container
param([string]$Known = "", [int]$Stop = 0, [string]$Started = "", [string]$StopContainer = "", [string]$Docker = "docker")
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

function Out-Result($value) { ConvertTo-Json -InputObject $value -Depth 5 -Compress; exit 0 }

$runners = '^(node|bun|deno|python[\d.]*w?|py|uv|uvicorn|npm|pnpm|yarn)$'
$devNames = '^(node|bun|deno|python[\d.]*w?|java|php|php-cgi|ruby|go|dotnet|air|cargo|workerd|esbuild|uvicorn|gunicorn|nginx|httpd|caddy|postgres|mysqld|mariadbd|mongod|redis-server|ollama|ngrok|supabase|gcloud|stripe)$'
$never = '^(herdr.*|hc|claude|codex|code|cursor)$'

if ($StopContainer) {
    if ($StopContainer -notmatch '^[0-9a-f]{6,64}$') { Out-Result @{ ok = $false; error = "That is not a container id" } }
    $ErrorActionPreference = "Continue"
    $text = & $Docker stop $StopContainer 2>&1 | Out-String
    Out-Result @{ ok = ($LASTEXITCODE -eq 0); error = $text.Trim() }
}

# netstat shows IPv4 and IPv6. A listener has a remote address with port 0 in every Windows language.
function Get-Listeners {
    $map = @{}
    foreach ($line in (netstat -ano)) {
        if ($line -match '^\s*TCP\s+(\S+):(\d+)\s+\S+:0\s+\S+\s+(\d+)\s*$') {
            $id = [int]$Matches[3]
            if (-not $map[$id]) { $map[$id] = @{ ports = @{}; lan = $false } }
            $map[$id].ports[[int]$Matches[2]] = $true
            if ($Matches[1] -notmatch '^(127\.|\[::1\])') { $map[$id].lan = $true }
        }
    }
    $map
}

function Test-Dev($process) {
    $path = $process.Path
    if (-not $path -or $process.ProcessName -match $never) { return $false }
    if ($path.StartsWith("$env:windir\", "OrdinalIgnoreCase") -or $path -match '\\Adobe\\') { return $false }
    if ($process.ProcessName -match $devNames) { return $true }
    $path -notmatch '\\(Program Files( \(x86\))?|ProgramData|AppData|WindowsApps)\\'
}

$listeners = Get-Listeners

if ($Stop) {
    $target = Get-Process -Id $Stop -ErrorAction SilentlyContinue
    # Windows gives old process ids to new programs, so the start time must match too.
    if (-not $target -or "$($target.StartTime.Ticks)" -ne $Started) { Out-Result @{ ok = $true; gone = $true } }
    if (-not (Test-Dev $target)) { Out-Result @{ ok = $false; error = "This is not a dev program" } }

    $all = @{}; $children = @{}
    foreach ($p in Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, CreationDate) {
        $all[[int]$p.ProcessId] = $p
        if (-not $children[[int]$p.ParentProcessId]) { $children[[int]$p.ParentProcessId] = @() }
        $children[[int]$p.ParentProcessId] += [int]$p.ProcessId
    }
    function Get-Tree([int]$id) {
        $seen = @{}; $queue = @($id)
        while ($queue.Count) {
            $next = @()
            foreach ($q in $queue) {
                if ($seen[$q]) { continue }
                $seen[$q] = $true
                foreach ($c in $children[$q]) { if ($all[$c].CreationDate -ge $all[$q].CreationDate) { $next += $c } }
            }
            $queue = $next
        }
        $seen.Keys
    }
    # Go up to the launcher (npm, npx, nodemon), so that it does not start the server again. Never go up
    # to a shell, an agent, or a launcher that also runs another server.
    $root = $Stop
    $own = @(Get-Tree $Stop)
    while ($true) {
        $parent = $all[[int]$all[$root].ParentProcessId]
        if (-not $parent -or $parent.CreationDate -gt $all[$root].CreationDate) { break }
        $name = $parent.Name -replace '\.exe$', ''
        if (-not ($name -match $runners -or ($name -eq 'cmd' -and $parent.CommandLine -match '\s/c\s'))) { break }
        if ($parent.CommandLine -match 'claude|codex|mcp|playwright') { break }
        if (@(Get-Tree $parent.ProcessId | Where-Object { $listeners[$_] -and $own -notcontains $_ }).Count) { break }
        $root = [int]$parent.ProcessId
    }
    $ErrorActionPreference = "Continue"
    $text = taskkill /PID $root /T /F 2>&1 | Out-String
    foreach ($i in 1..15) {
        if (-not (Get-Process -Id $Stop -ErrorAction SilentlyContinue)) { Out-Result @{ ok = $true } }
        Start-Sleep -Milliseconds 100
    }
    Out-Result @{ ok = $false; error = $text.Trim() }
}

$seenBefore = @($Known -split ',')
$found = @(foreach ($id in $listeners.Keys) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if (-not $p -or -not (Test-Dev $p)) { continue }
    [ordered]@{ pid = $id; started = "$($p.StartTime.Ticks)"; name = $p.ProcessName; ports = @($listeners[$id].ports.Keys | Sort-Object)
        lan = $listeners[$id].lan; age = [int]((Get-Date) - $p.StartTime).TotalSeconds; memory = [int]($p.WorkingSet64 / 1MB) }
})

$fresh = @($found | Where-Object { $seenBefore -notcontains "$($_.pid):$($_.started)" })
if ($fresh.Count) {
    # Read the folder from the program itself: Windows has no command for the folder.
    Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Cwd {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool b, int c);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr a, byte[] b, IntPtr n, out IntPtr r);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, IntPtr[] i, int n, out int r);
  static byte[] Read(IntPtr h, long at, int n) { var b = new byte[n]; IntPtr r; return ReadProcessMemory(h, new IntPtr(at), b, new IntPtr(n), out r) ? b : null; }
  static string Text(IntPtr h, long at) {
    var b = Read(h, at, 16); if (b == null) return null;
    b = Read(h, BitConverter.ToInt64(b, 8), BitConverter.ToUInt16(b, 0));
    return b == null ? null : Encoding.Unicode.GetString(b);
  }
  public static string Of(int pid) {
    IntPtr h = OpenProcess(0x410, false, pid); if (h == IntPtr.Zero) return null;
    try {
      var info = new IntPtr[6]; int got;
      if (NtQueryInformationProcess(h, 0, info, 6 * IntPtr.Size, out got) != 0) return null;
      var b = Read(h, info[1].ToInt64() + 0x20, 8); if (b == null) return null;
      long at = BitConverter.ToInt64(b, 0);
      return Text(h, at + 0x38);
    } finally { CloseHandle(h); }
  }
}
"@
    foreach ($f in $fresh) { $f.folder = [Cwd]::Of($f.pid) }
}

$containers = @()
if ($Docker -ne "docker" -or [IO.Directory]::GetFiles('\\.\pipe\') -match 'dockerDesktopLinuxEngine') {
    $ErrorActionPreference = "Continue"
    $containers = @(& $Docker ps --no-trunc --format '{{.ID}}|{{.Names}}|{{.Image}}|{{.Ports}}' 2>$null | ForEach-Object {
        $id, $name, $image, $map = $_ -split '\|', 4
        $ports = @([regex]::Matches("$map", ':(\d+)->') | ForEach-Object { [int]$_.Groups[1].Value } | Sort-Object -Unique)
        if ($ports.Count) { @{ container = $id; name = $name; image = $image; ports = $ports } }
    })
}
Out-Result @{ programs = $found; containers = $containers }
