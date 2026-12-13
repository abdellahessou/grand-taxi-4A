<#
.SYNOPSIS
  Place le GPS de l'émulateur Android sur un point de Rabat (tests de l'app client, 5B).

.DESCRIPTION
  Envoie « adb emu geo fix <longitude> <latitude> » à l'émulateur. Les points sont à quelques
  mètres d'un arrêt réel des lignes de démonstration, pour que l'app affiche
  « Près de <arrêt> ». Ne demande aucun droit administrateur.

.EXAMPLE
  .\scripts\emulateur\position-client.ps1 souissi
  .\scripts\emulateur\position-client.ps1 -Latitude 33.9900 -Longitude -6.8530
#>
param(
  [ValidateSet('souissi', 'ibn-sina', 'avenue-de-france', 'station-agdal')]
  [string]$Lieu = 'souissi',
  [double]$Latitude,
  [double]$Longitude,
  [string]$Appareil = 'emulator-5554'
)

$ErrorActionPreference = 'Stop'

# Arrêts des lignes de démo (table arret), décalés de 20 à 30 m : un client attend rarement
# pile sur le point de l'arrêt.
$lieux = @{
  'souissi'          = @(33.98460, -6.86240)  # Rond-point Souissi (4 lignes)
  'ibn-sina'         = @(33.99230, -6.85500)  # Avenue Ibn Sina (Agdal → Hay Riad)
  'avenue-de-france' = @(34.00215, -6.84680)  # Agdal, avenue de France (Bab Chellah → Hay Riad)
  'station-agdal'    = @(33.99880, -6.85030)  # Station Agdal
}

if ($PSBoundParameters.ContainsKey('Latitude') -xor $PSBoundParameters.ContainsKey('Longitude')) {
  throw 'Donner -Latitude et -Longitude ensemble.'
}
if (-not $PSBoundParameters.ContainsKey('Latitude')) {
  $Latitude, $Longitude = $lieux[$Lieu]
}

$adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
if (-not $adb -and $env:ANDROID_HOME) { $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' }
if (-not $adb -or -not (Test-Path $adb)) {
  throw 'adb introuvable : ajouter platform-tools au PATH ou définir ANDROID_HOME.'
}

$inv = [Globalization.CultureInfo]::InvariantCulture
$lon = $Longitude.ToString($inv)
$lat = $Latitude.ToString($inv)
# Attention à l'ordre : geo fix attend la longitude d'abord.
& $adb -s $Appareil emu geo fix $lon $lat
if ($LASTEXITCODE -ne 0) { throw "adb a échoué (code $LASTEXITCODE). L'émulateur $Appareil est-il démarré ?" }
Write-Host "GPS de $Appareil : $lat, $lon"
