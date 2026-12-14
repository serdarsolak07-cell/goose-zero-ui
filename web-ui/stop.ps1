# goose Web UI durdurucu (Windows)
$ErrorActionPreference = 'SilentlyContinue'
$Dir = $PSScriptRoot
$PidFile = Join-Path $Dir 'data\webui.pid'
$Log = Join-Path $Dir 'data\webui.log'
$stopped = $false
$DirNorm = $Dir.Replace('\', '/')

function Get-InstanceDir([string]$Url) {
  try { (Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 2).dir } catch { $null }
}

if (Test-Path $PidFile) {
  $pidText = Get-Content $PidFile | Select-Object -First 1
  if ($pidText) {
    $p = Get-Process -Id $pidText -ErrorAction SilentlyContinue
    if ($p) {
      Stop-Process -Id $pidText -Force
      Write-Host "goose web UI durduruldu (pid $pidText)."
      $stopped = $true
    }
  }
  Remove-Item $PidFile -Force
}

if (-not $stopped -and (Test-Path $Log)) {
  $ports = Select-String -Path $Log -Pattern 'http://127\.0\.0\.1:(\d+)' -AllMatches |
           ForEach-Object { $_.Matches } | ForEach-Object { [int]$_.Groups[1].Value } |
           Select-Object -Unique | Sort-Object -Descending
  foreach ($port in $ports) {
    if ((Get-InstanceDir "http://127.0.0.1:$port") -ne $DirNorm) { continue }
    $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
      Stop-Process -Id $conn.OwningProcess -Force
      Write-Host "goose web UI durduruldu (pid $($conn.OwningProcess), port $port)."
      $stopped = $true
      break
    }
  }
}

if (-not $stopped) { Write-Host "Çalışan goose web UI bulunamadı." }
