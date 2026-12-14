# ==============================================================================
# goose Web UI — otomatik kurulum (Windows)
#
#   install.cmd                 kurulum (idempotent)
#   install.cmd -InstallDeps    eksik Node.js / Rust kurulumunu winget ile dene
#   install.cmd -Start          kurulumdan sonra başlat
#   install.cmd -Check          yalnızca denetim
#   install.cmd -Uninstall      kısayolları kaldır
# ==============================================================================
param(
  [switch]$Start,
  [switch]$InstallDeps,
  [switch]$Check,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$Dir = $PSScriptRoot
$Root = Split-Path $Dir -Parent
$Data = Join-Path $Dir 'data'
$IconPath = Join-Path $Dir 'goose.ico'

function Info($m) { Write-Host "[bilgi] $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "[hazır] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "[uyarı] $m" -ForegroundColor Yellow }

function Get-ShortcutPaths {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $programs = [Environment]::GetFolderPath('Programs')
  return @(
    (Join-Path $desktop 'goose Web UI.lnk'),
    (Join-Path $programs 'goose Web UI.lnk')
  )
}

function Remove-Launchers {
  foreach ($p in Get-ShortcutPaths) { Remove-Item $p -Force -ErrorAction SilentlyContinue }
  Ok "Kısayollar kaldırıldı. (data ve node_modules korundu)"
}

function New-Shortcuts {
  $shell = New-Object -ComObject WScript.Shell
  $target = Join-Path $Dir 'start.cmd'
  foreach ($path in Get-ShortcutPaths) {
    $lnk = $shell.CreateShortcut($path)
    $lnk.TargetPath = $target
    $lnk.WorkingDirectory = $Dir
    $lnk.Description = 'goose yapay zekâ ajanı için web arayüzü'
    if (Test-Path $IconPath) { $lnk.IconLocation = $IconPath }
    $lnk.Save()
    Ok "Kısayol: $path"
  }
}

function Test-Node {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { return $false }
  $major = [int](& node -p "process.versions.node.split('.')[0]")
  return ($major -ge 20)
}

if ($Uninstall) { Remove-Launchers; exit 0 }

if ($Check) {
  Write-Host "goose Web UI kurulum denetimi — Windows"
  Write-Host ("  {0,-24}{1}" -f "Dizin", $Dir)
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCmd) { Write-Host ("  {0,-24}{1}" -f "Node.js", (& node -v)) } else { Write-Host ("  {0,-24}{1}" -f "Node.js", "YOK (20+ gerekli)") }
  $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
  if ($npmCmd) { Write-Host ("  {0,-24}{1}" -f "npm", (& npm -v)) } else { Write-Host ("  {0,-24}{1}" -f "npm", "YOK") }
  $cargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
  if ($cargoCmd) { Write-Host ("  {0,-24}{1}" -f "cargo", (& cargo --version)) } else { Write-Host ("  {0,-24}{1}" -f "cargo", "YOK (goose derlemek için)") }
  $gooseExe = Join-Path $Root 'target\release\goose.exe'
  if (Test-Path $gooseExe) { Write-Host ("  {0,-24}{1}" -f "goose ikilisi", $gooseExe) }
  elseif (Get-Command goose -ErrorAction SilentlyContinue) { Write-Host ("  {0,-24}{1}" -f "goose ikilisi", (Get-Command goose).Source) }
  else { Write-Host ("  {0,-24}{1}" -f "goose ikilisi", "YOK") }
  if (Test-Path (Join-Path $Dir 'node_modules\express')) { Write-Host ("  {0,-24}{1}" -f "Node bağımlılıkları", "kurulu") } else { Write-Host ("  {0,-24}{1}" -f "Node bağımlılıkları", "eksik") }
  $shortcut = (Get-ShortcutPaths)[0]
  if (Test-Path $shortcut) { Write-Host ("  {0,-24}{1}" -f "Kısayol", "kurulu") } else { Write-Host ("  {0,-24}{1}" -f "Kısayol", "yok") }
  exit 0
}

if (-not (Test-Node)) {
  Warn "Node.js 20+ bulunamadı."
  if ($InstallDeps) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
      Info "Node.js LTS kuruluyor (winget)…"
      winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
      $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
    } else {
      Write-Error "winget yok. https://nodejs.org adresinden Node.js 20+ kurun."
      exit 1
    }
  }
  if (-not (Test-Node)) {
    Write-Error "Node.js 20+ gerekli. 'install.cmd -InstallDeps' veya https://nodejs.org"
    exit 1
  }
}
Ok "Node.js $(& node -v)"

# goose ikilisi
$gooseExe = Join-Path $Root 'target\release\goose.exe'
if (-not (Test-Path $gooseExe) -and -not (Get-Command goose -ErrorAction SilentlyContinue)) {
  if (-not (Get-Command cargo -ErrorAction SilentlyContinue) -and $InstallDeps) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
      Info "Rust kuruluyor (winget)…"
      winget install --id Rustlang.Rustup -e --accept-source-agreements --accept-package-agreements
      $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
    }
  }
  if (Get-Command cargo -ErrorAction SilentlyContinue) {
    Info "goose CLI derleniyor (birkaç dakika)…"
    Push-Location $Root
    try { & cargo build --release -p goose-cli --bin goose } finally { Pop-Location }
    Ok "Derlendi: $gooseExe"
  } else {
    Write-Error "goose ikilisi yok ve Rust bulunamadı. 'install.cmd -InstallDeps' veya https://rustup.rs"
    exit 1
  }
}

# Node bağımlılıkları
if (-not (Test-Path (Join-Path $Dir 'node_modules\express'))) {
  Info "Node bağımlılıkları kuruluyor…"
  Push-Location $Dir
  try {
    if (Test-Path (Join-Path $Dir 'package-lock.json')) { & npm ci --no-audit --no-fund } else { & npm install --no-audit --no-fund }
  } finally { Pop-Location }
}
Ok "Node bağımlılıkları hazır."

New-Item -ItemType Directory -Force -Path $Data | Out-Null
New-Shortcuts

Write-Host ""
Ok "Kurulum tamam."
Write-Host "  Başlat:  $(Join-Path $Dir 'start.cmd')"
Write-Host "  Durdur:  $(Join-Path $Dir 'stop.cmd')"
Write-Host "  Denetle: $(Join-Path $Dir 'install.cmd') -Check"

if ($Start) {
  Write-Host ""
  & (Join-Path $Dir 'start.cmd')
}
