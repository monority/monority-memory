# monomory — installeur 1 ligne Windows (sans droit admin, sans prérequis Node)
#
# Mode local (par défaut, recommandé) :
#   irm https://mory.monority.dev/install.ps1 | iex
#
# Mode conteneur Docker (pour agents IA isolés / homelab) :
#   $env:MONOMORY_MODE='docker'; irm https://mory.monority.dev/install.ps1 | iex
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$MonomoryVersion = if ($env:MONOMORY_VERSION) { $env:MONOMORY_VERSION } else { 'latest' }
$NodeVersion = if ($env:MONOMORY_NODE_VERSION) { $env:MONOMORY_NODE_VERSION } else { 'v22.14.0' }
$InstallRoot = if ($env:MONOMORY_HOME) { $env:MONOMORY_HOME } else { Join-Path $env:LOCALAPPDATA 'monomory' }
$InstallMode = if ($env:MONOMORY_MODE -and $env:MONOMORY_MODE.ToLowerInvariant() -eq 'docker') { 'docker' } else { 'local' }
$DockerDir = if ($env:MONOMORY_DOCKER_DIR) { $env:MONOMORY_DOCKER_DIR } else { Join-Path $InstallRoot 'docker' }
$RuntimeDir = Join-Path $InstallRoot 'runtime'
$AppDir = Join-Path $InstallRoot 'app'
$BinDir = Join-Path $InstallRoot 'bin'
$PortRaw = if ($env:MONOMORY_PORT) { $env:MONOMORY_PORT } else { '3300' }
$PortInt = 0
if (-not [int]::TryParse($PortRaw, [ref]$PortInt) -or $PortInt -lt 1 -or $PortInt -gt 65535) {
  throw "Port invalide : $PortRaw"
}
$Port = "$PortInt"
$AppUrl = "http://127.0.0.1:$Port"

if ($InstallMode -eq 'docker' -and -not (Get-Command docker.exe -ErrorAction SilentlyContinue)) {
  throw "Mode Docker demandé mais 'docker' est introuvable. Lancez Docker Desktop ou utilisez le mode local par défaut."
}

function Test-NodeMeetsMin {
  param([string]$NodeExe)
  if (-not $NodeExe -or -not (Test-Path $NodeExe)) { return $false }
  try {
    $raw = (& $NodeExe -v 2>$null).Trim().TrimStart('v')
    $parts = $raw.Split('.')
    $major = [int]$parts[0]
    $minor = [int]$parts[1]
    return ($major -gt 22) -or ($major -eq 22 -and $minor -ge 13)
  } catch {
    return $false
  }
}

$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }

Write-Host ""
Write-Host "monomory — installation automatique (windows/$Arch · mode $InstallMode)"

$NodeExe = $null
$NpmCmd = $null

if ($env:MONOMORY_FORCE_PORTABLE_NODE -ne '1') {
  $sysNode = Get-Command node.exe -ErrorAction SilentlyContinue
  $sysNpm = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if ($sysNode -and $sysNpm -and (Test-NodeMeetsMin $sysNode.Source)) {
    $NodeExe = $sysNode.Source
    $NpmCmd = $sysNpm.Source
    $ver = (& $NodeExe -v).Trim()
    Write-Host "  [1/3] Node.js détecté ($ver)"
  }
}

if (-not $NodeExe) {
  $portableNode = Join-Path $RuntimeDir 'node.exe'
  $portableNpm = Join-Path $RuntimeDir 'npm.cmd'
  if ((Test-Path $portableNpm) -and (Test-NodeMeetsMin $portableNode)) {
    $NodeExe = $portableNode
    $NpmCmd = $portableNpm
    $ver = (& $NodeExe -v).Trim()
    Write-Host "  [1/3] Runtime Node.js portable prêt ($ver)"
  } else {
    Write-Host "  [1/3] Téléchargement du runtime Node.js $NodeVersion portable (sans droit admin)..."
    $Archive = "node-$NodeVersion-win-$Arch.zip"
    $BaseUrl = "https://nodejs.org/dist/$NodeVersion"
    $TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("monomory-install-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $TmpDir -Force | Out-Null

    try {
      $ZipPath = Join-Path $TmpDir $Archive
      $ShaPath = Join-Path $TmpDir 'SHASUMS256.txt'
      Invoke-WebRequest -Uri "$BaseUrl/$Archive" -OutFile $ZipPath -UseBasicParsing
      Invoke-WebRequest -Uri "$BaseUrl/SHASUMS256.txt" -OutFile $ShaPath -UseBasicParsing

      $ExpectedLine = Get-Content $ShaPath | Where-Object { $_ -match ("\s+" + [regex]::Escape($Archive) + "$") } | Select-Object -First 1
      if (-not $ExpectedLine) { throw "Empreinte SHA-256 introuvable pour $Archive." }
      $ExpectedSha = ($ExpectedLine -split '\s+')[0].ToLowerInvariant()
      $ActualSha = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($ActualSha -ne $ExpectedSha) { throw "Échec de vérification SHA-256 pour $Archive." }

      $ExtractTmp = Join-Path $TmpDir 'extract'
      Expand-Archive -Path $ZipPath -DestinationPath $ExtractTmp -Force
      $InnerDir = Get-ChildItem -Path $ExtractTmp -Directory | Select-Object -First 1
      if (-not $InnerDir) { throw "Archive Node.js vide ou invalide." }

      New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null
      if (Test-Path $RuntimeDir) { Remove-Item -Path $RuntimeDir -Recurse -Force }
      Move-Item -Path $InnerDir.FullName -Destination $RuntimeDir

      $NodeExe = $portableNode
      $NpmCmd = $portableNpm
      if (-not (Test-NodeMeetsMin $NodeExe)) { throw "Le runtime Node.js extrait est invalide." }
    } finally {
      if (Test-Path $TmpDir) { Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }
}

Write-Host "  [2/3] Installation de monomory@$MonomoryVersion..."
New-Item -ItemType Directory -Path $AppDir -Force | Out-Null
New-Item -ItemType Directory -Path $BinDir -Force | Out-Null

$PkgJsonPath = Join-Path $AppDir 'package.json'
if (-not (Test-Path $PkgJsonPath)) {
  '{"name":"monomory-local-install","private":true}' | Set-Content -Path $PkgJsonPath -Encoding UTF8
}

$NodeDir = Split-Path -Parent $NodeExe
$OldPath = $env:Path
$env:Path = "$NodeDir;$OldPath"
try {
  & $NpmCmd install --prefix $AppDir --omit=dev --no-audit --no-fund --loglevel=error "monomory@$MonomoryVersion"
  if ($LASTEXITCODE -ne 0) { throw "Échec de npm install (code $LASTEXITCODE)." }
} finally {
  $env:Path = $OldPath
}

$CliEntry = Join-Path $AppDir 'node_modules\monomory\dist\cli\monomory.mjs'
if (-not (Test-Path $CliEntry)) {
  throw "Installation incomplète : $CliEntry introuvable."
}

$ShimCmd = Join-Path $BinDir 'monomory.cmd'
@"
@echo off
"$NodeExe" --disable-warning=ExperimentalWarning "$CliEntry" %*
"@ | Set-Content -Path $ShimCmd -Encoding ASCII

$DoubleClickLauncher = Join-Path $InstallRoot 'Monomory.cmd'
@"
@echo off
"$ShimCmd"
"@ | Set-Content -Path $DoubleClickLauncher -Encoding ASCII

# Ajouter %LOCALAPPDATA%\monomory\bin au PATH utilisateur de façon idempotente
$UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$PathEntries = if ($UserPath) { $UserPath -split ';' | Where-Object { $_ } } else { @() }
if (-not ($PathEntries -contains $BinDir)) {
  $NewUserPath = (($PathEntries + $BinDir) -join ';')
  [Environment]::SetEnvironmentVariable('Path', $NewUserPath, 'User')
}
if (-not (($env:Path -split ';') -contains $BinDir)) {
  $env:Path = "$BinDir;$env:Path"
}

if ($InstallMode -eq 'docker') {
  Write-Host "  [3/3] Génération et démarrage du kit Docker ($DockerDir)..."
  $dockerArgs = @('--disable-warning=ExperimentalWarning', $CliEntry, 'docker-init', '--dir', $DockerDir, '--port', $Port)
  if ($env:MONOMORY_NO_LAUNCH -ne '1') {
    $dockerArgs += '--up'
    if ($env:MONOMORY_NO_OPEN -eq '1') { $dockerArgs += '--no-open' }
  }
  & $NodeExe @dockerArgs
  if ($LASTEXITCODE -ne 0) { throw "Échec de monomory docker-init (code $LASTEXITCODE)." }
  Write-Host ""
  Write-Host "✓ Kit Docker monomory prêt → $AppUrl (dossier : $DockerDir)" -ForegroundColor Green
  Write-Host "  Pont MCP pour vos conteneurs : $(Join-Path $DockerDir 'monomory-mcp-bridge.mjs')"
  Write-Host ""
  return
}

Write-Host "  [3/3] Démarrage local de monomory et connexion des outils IA..."
if ($env:MONOMORY_NO_LAUNCH -ne '1') {
  $AlreadyUp = $false
  try {
    $null = Invoke-WebRequest -Uri "$AppUrl/api/health" -TimeoutSec 2 -UseBasicParsing
    $AlreadyUp = $true
  } catch {
    $AlreadyUp = $false
  }

  if (-not $AlreadyUp) {
    Start-Process -FilePath $NodeExe -ArgumentList @('--disable-warning=ExperimentalWarning', $CliEntry, 'app', '--port', $Port, '--no-open') -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 48; $i++) {
      Start-Sleep -Milliseconds 250
      try {
        $null = Invoke-WebRequest -Uri "$AppUrl/api/health" -TimeoutSec 2 -UseBasicParsing
        break
      } catch {
        # En attente du démarrage
      }
    }
  }

  if ($env:MONOMORY_NO_OPEN -ne '1' -and -not $env:CI) {
    Start-Process $AppUrl | Out-Null
  }
}

Write-Host ""
Write-Host "✓ monomory est installé et prêt → $AppUrl" -ForegroundColor Green
Write-Host "  Commande disponible : monomory (ex. monomory doctor, monomory setup)"
Write-Host ""
