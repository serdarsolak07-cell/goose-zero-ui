# goose Web UI başlatıcı (Windows)
$ErrorActionPreference = 'Stop'
$Dir = $PSScriptRoot
$Root = Split-Path $Dir -Parent
$Data = Join-Path $Dir 'data'
$PidFile = Join-Path $Data 'webui.pid'
$Log = Join-Path $Data 'webui.log'
$LogErr = Join-Path $Data 'webui.err.log'
New-Item -ItemType Directory -Force -Path $Data | Out-Null

$DirNorm = $Dir.Replace('\', '/')

# yalnızca bu dizinden çalışan örneği "bizim" say
function Get-InstanceDir([string]$Url) {
  try {
    $r = Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 2
    return $r.dir
  } catch { return $null }
}

function Get-WebUrlFromLog {
  if (-not (Test-Path $Log)) { return $null }
  $m = Select-String -Path $Log -Pattern 'goose web UI[^:]*http://127\.0\.0\.1:(\d+)' -AllMatches |
       Select-Object -Last 1
  if ($m) { return "http://127.0.0.1:$($m.Matches[0].Groups[1].Value)" }
  return $null
}

# zaten çalışıyor mu?
if (Test-Path $PidFile) {
  $old = Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($old -and (Get-Process -Id $old -ErrorAction SilentlyContinue)) {
    $url = Get-WebUrlFromLog
    if ($url -and (Get-InstanceDir $url) -eq $DirNorm) {
      Write-Host "goose web UI zaten çalışıyor: $url"
      Start-Process $url
      exit 0
    }
  }
  Remove-Item $PidFile -ErrorAction SilentlyContinue
}

# Node.js
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Error "Node.js 20+ bulunamadı. 'install.cmd -InstallDeps' ile kurun veya https://nodejs.org"
  exit 1
}
$nodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) {
  Write-Error "Node.js 20+ gerekli (şu an $(& node -v)). https://nodejs.org"
  exit 1
}

# goose ikilisi
$gooseExe = Join-Path $Root 'target\release\goose.exe'
if (-not (Test-Path $gooseExe)) {
  $gooseCmd = Get-Command goose -ErrorAction SilentlyContinue
  if (-not $gooseCmd) {
    $cargo = Get-Command cargo -ErrorAction SilentlyContinue
    if ($cargo) {
      Write-Host "goose CLI derleniyor (ilk sefer, birkaç dakika)…"
      Push-Location $Root
      try { & cargo build --release -p goose-cli --bin goose } finally { Pop-Location }
    } else {
      Write-Error "goose ikilisi yok ve Rust bulunamadı. 'install.cmd -InstallDeps' çalıştırın."
      exit 1
    }
  }
}

# Node bağımlılıkları
if (-not (Test-Path (Join-Path $Dir 'node_modules\express'))) {
  Write-Host "Web UI bağımlılıkları kuruluyor…"
  Push-Location $Dir
  try {
    if (Test-Path (Join-Path $Dir 'package-lock.json')) { & npm ci --no-audit --no-fund } else { & npm install --no-audit --no-fund }
  } finally { Pop-Location }
}

# başlat
Write-Host "goose web UI başlatılıyor…"
$proc = Start-Process -FilePath 'node' -ArgumentList 'server.js' -WorkingDirectory $Dir `
  -WindowStyle Hidden -PassThru -RedirectStandardOutput $Log -RedirectStandardError $LogErr
$proc.Id | Set-Content -Path $PidFile

$url = $null
for ($i = 0; $i -lt 80; $i++) {
  Start-Sleep -Milliseconds 500
  $candidate = Get-WebUrlFromLog
  if ($candidate -and (Get-InstanceDir $candidate) -eq $DirNorm) { $url = $candidate; break }
}

if (-not $url) {
  Write-Error "Başlatılamadı. Log: $Log / $LogErr"
  exit 1
}

Write-Host "Hazır:  $url"
Write-Host "Durdur: $(Join-Path $Dir 'stop.cmd')"
Start-Process $url
