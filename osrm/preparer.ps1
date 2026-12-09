<#
  Prépare les données OSRM pour Rabat-Salé-Témara (à lancer une fois, puis à chaque mise à jour de la carte).

  1. Télécharge l'extrait OpenStreetMap du Maroc (Geofabrik).
  2. Le découpe sur le rectangle RABAT_BBOX du fichier .env (osmium, dans un conteneur Debian).
  3. Lance osrm-extract (profil voiture), osrm-partition et osrm-customize (algorithme MLD).

  Tout se passe dans le volume Docker grand-taxi-osrmdata : rien n'est écrit sur le disque Windows,
  ce qui évite les problèmes de chemins et de droits entre Windows et les conteneurs Linux.

  Usage (PowerShell, depuis la racine du dépôt) :
    .\osrm\preparer.ps1           # ne refait rien si les données existent déjà
    .\osrm\preparer.ps1 -Force    # retélécharge et recalcule tout
#>
param([switch]$Force)

$ErrorActionPreference = 'Stop'
$Volume = 'grand-taxi-osrmdata'
$ImageOsrm = 'ghcr.io/project-osrm/osrm-backend:v26.11.0-debian'
$ImageDebian = 'debian:trixie-slim'
$UrlMaroc = 'https://download.geofabrik.de/africa/morocco-latest.osm.pbf'

function Invoke-Docker {
  param([string[]]$Arguments)
  & docker @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Échec de : docker $($Arguments -join ' ')"
  }
}

# Lecture de RABAT_BBOX dans .env : le même rectangle sert d'emprise à la ville Rabat.
$Racine = Split-Path -Parent $PSScriptRoot
$FichierEnv = Join-Path $Racine '.env'
if (-not (Test-Path $FichierEnv)) {
  throw "Fichier .env introuvable. Lancer d'abord : Copy-Item .env.example .env"
}
$Ligne = Get-Content $FichierEnv | Where-Object { $_ -match '^\s*RABAT_BBOX\s*=' } | Select-Object -First 1
if (-not $Ligne) {
  throw 'RABAT_BBOX absent du fichier .env'
}
$Bbox = ($Ligne -split '=', 2)[1].Trim()
if ($Bbox -notmatch '^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$') {
  throw "RABAT_BBOX invalide : $Bbox (attendu minLon,minLat,maxLon,maxLat)"
}
Write-Host "Rectangle de découpe : $Bbox"

Invoke-Docker @('volume', 'create', $Volume) | Out-Null

if (-not $Force) {
  & docker run --rm -v "${Volume}:/data" $ImageDebian test -f /data/rabat.osrm.mldgr
  if ($LASTEXITCODE -eq 0) {
    Write-Host 'Données OSRM déjà prêtes (utiliser -Force pour tout refaire).'
    exit 0
  }
}

Write-Host '1/4 Téléchargement du Maroc et découpe sur Rabat (plusieurs minutes)...'
# Une seule ligne de commandes enchaînées par && : Windows PowerShell transmet mal les
# arguments sur plusieurs lignes aux programmes externes.
$Script = @(
  'apt-get update -qq',
  'apt-get install -y -qq --no-install-recommends ca-certificates curl osmium-tool > /dev/null',
  "curl -fL --retry 3 -o /data/maroc.osm.pbf $UrlMaroc",
  "osmium extract --bbox $Bbox --overwrite -o /data/rabat.osm.pbf /data/maroc.osm.pbf",
  'rm -f /data/maroc.osm.pbf',
  'ls -lh /data/rabat.osm.pbf'
) -join ' && '
Invoke-Docker @('run', '--rm', '-v', "${Volume}:/data", $ImageDebian, 'bash', '-c', $Script)

Write-Host '2/4 osrm-extract (profil voiture)...'
Invoke-Docker @('run', '--rm', '-v', "${Volume}:/data", $ImageOsrm, 'osrm-extract', '-p', '/opt/car.lua', '/data/rabat.osm.pbf')

Write-Host '3/4 osrm-partition...'
Invoke-Docker @('run', '--rm', '-v', "${Volume}:/data", $ImageOsrm, 'osrm-partition', '/data/rabat.osrm')

Write-Host '4/4 osrm-customize...'
Invoke-Docker @('run', '--rm', '-v', "${Volume}:/data", $ImageOsrm, 'osrm-customize', '/data/rabat.osrm')

Write-Host 'Données OSRM prêtes. Lancer ensuite : docker compose up -d osrm'
