# Finds a project's favicon and saves a copy the app can draw. Prints its path relative to the app home,
# or nothing when the project has none. To choose an icon by hand, put a .herdr-icon.png in the project.
param([Parameter(Mandatory)][string]$Root, [Parameter(Mandatory)][string]$AppHome)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Root -PathType Container)) { exit 0 }
$names = 'favicon.svg', 'favicon.png', 'favicon.ico', 'favicon.webp', 'apple-touch-icon.png', 'icon.svg', 'icon.png', 'logo.svg', 'logo.png'
$dirs = @('', 'public', 'static', 'app', 'src\app', 'src', 'assets', 'src\assets', 'web', 'web\public', 'ui', 'ui\public',
  'client\public', 'frontend\public', 'docs')
foreach ($group in 'apps', 'packages') {
  $dirs += Get-ChildItem -LiteralPath (Join-Path $Root $group) -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { "$group\$($_.Name)\public"; "$group\$($_.Name)\app"; "$group\$($_.Name)\src\app" }
}
$found = Get-ChildItem -LiteralPath $Root -File -Force -Filter '.herdr-icon.*' | Select-Object -First 1
if (-not $found) {
  :search foreach ($name in $names) {
    foreach ($dir in $dirs) {
      $path = Join-Path (Join-Path $Root $dir) $name
      if (Test-Path -LiteralPath $path -PathType Leaf) { $found = Get-Item -LiteralPath $path; break search }
    }
  }
}
# A repo with one .ico at its top (a desktop app) uses that.
if (-not $found) {
  $icos = @(Get-ChildItem -LiteralPath $Root -File -Filter '*.ico')
  if ($icos.Count -eq 1) { $found = $icos[0] }
}
if (-not $found -or $found.Length -gt 5MB) { exit 0 }

# The name carries the source's path and time, so a changed icon gets a new file.
$sha = [Security.Cryptography.SHA1]::Create()
$bytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$($found.FullName)|$($found.LastWriteTimeUtc.Ticks)"))
$ext = $found.Extension.ToLower()
$outExt = if ($ext -eq '.ico') { '.png' } else { $ext }
$file = ([BitConverter]::ToString($bytes) -replace '-').Substring(0, 16).ToLower() + $outExt
$folder = Join-Path $AppHome 'favicons'
$out = Join-Path $folder $file
$made = -not (Test-Path -LiteralPath $out)
if ($made) {
  New-Item -ItemType Directory -Force $folder | Out-Null
  if ($ext -eq '.ico') {
    # Take the largest picture in the .ico. Modern ones hold PNG data, which can be saved as it is.
    $d = [IO.File]::ReadAllBytes($found.FullName)
    if ($d.Length -gt 8 -and $d[0] -eq 0x89 -and $d[1] -eq 0x50) { [IO.File]::WriteAllBytes($out, $d) }
    else {
      $best = -1; $size = 0
      for ($i = 0; $i -lt [BitConverter]::ToUInt16($d, 4); $i++) {
        $w = $d[6 + 16 * $i]; if ($w -eq 0) { $w = 256 }
        if ($w -gt $size) { $size = $w; $best = 6 + 16 * $i }
      }
      $length = [BitConverter]::ToInt32($d, $best + 8); $offset = [BitConverter]::ToInt32($d, $best + 12)
      if ($d[$offset] -eq 0x89 -and $d[$offset + 1] -eq 0x50) {
        $png = New-Object byte[] $length
        [Array]::Copy($d, $offset, $png, 0, $length)
        [IO.File]::WriteAllBytes($out, $png)
      } else {
        Add-Type -AssemblyName System.Drawing
        $icon = New-Object Drawing.Icon $found.FullName, $size, $size
        $bitmap = $icon.ToBitmap()
        $bitmap.Save($out, [Drawing.Imaging.ImageFormat]::Png)
        $bitmap.Dispose(); $icon.Dispose()
      }
    }
  } else { Copy-Item -LiteralPath $found.FullName $out }
}
# The app shrinks big pictures roughly, so keep a smooth small one (24 px drawn, up to 3x screens).
if ($made -and $outExt -eq '.png') {
  Add-Type -AssemblyName System.Drawing
  $stream = New-Object IO.MemoryStream (, [IO.File]::ReadAllBytes($out))
  $big = [Drawing.Image]::FromStream($stream)
  if ($big.Width -gt 72 -or $big.Height -gt 72) {
    $scale = 72 / [Math]::Max($big.Width, $big.Height)
    $w = [int]($big.Width * $scale); $h = [int]($big.Height * $scale)
    $small = New-Object Drawing.Bitmap 72, 72
    $g = [Drawing.Graphics]::FromImage($small)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
    $g.DrawImage($big, [int]((72 - $w) / 2), [int]((72 - $h) / 2), $w, $h)
    $g.Dispose(); $big.Dispose()
    $small.Save($out, [Drawing.Imaging.ImageFormat]::Png); $small.Dispose()
  } else { $big.Dispose() }
}
[Console]::Out.Write("favicons/$file")
