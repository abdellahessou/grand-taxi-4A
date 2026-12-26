<#
.SYNOPSIS
  Démonstration des notifications push (partie 5E, D7 a) sur un seul émulateur.

.DESCRIPTION
  Démarre Docker (API, PostGIS, Redis, OSRM, back-office), installe au besoin les deux apps
  sur l'émulateur, puis joue les scénarios avec le simulateur (npm run demo:notifications) :
  - client : vous réservez dans l'app client le taxi simulé ; dès la demande, l'app passe en
    arrière-plan ; le taxi accepte puis fait la course, et les notifications arrivent. Un appui
    sur l'une d'elles rouvre le suivi. Le taxi attend la demande à -DistanceM mètres de vous.
  - chauffeur : votre service est ouvert dans l'app chauffeur (GPS qui roule avec
    scripts/emulateur/trajet-chauffeur.ps1) ; l'app passe en arrière-plan, un client simulé
    vous réserve, et « Nouvelle demande » arrive avec le son du canal « Demandes ».
  Prérequis : .env rempli (FIREBASE_IDENTIFIANTS, comptes DEMO_*), npm run creer:comptes-demo,
  google-services.json des deux saveurs (voir mobile/README.md), et les apps connectées avec
  les comptes de démo. Aucun droit administrateur.

.EXAMPLE
  .\scripts\demo\lancer-demo.ps1 -Installer
  .\scripts\demo\lancer-demo.ps1 -Scenario client
  .\scripts\demo\lancer-demo.ps1 -Scenario client -DistanceM 600
  .\scripts\demo\lancer-demo.ps1 -Scenario chauffeur
#>
param(
  [ValidateSet('client', 'chauffeur', 'les-deux')]
  [string]$Scenario = 'les-deux',
  [switch]$Installer,
  [ValidateRange(200, 2100)]
  [int]$DistanceM = 400,
  [string]$Appareil = 'emulator-5554',
  [string]$ApiUrl = 'http://localhost:3000'
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'commun.ps1')
$racine = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$adb = Find-Adb
Assert-Emulateur $adb $Appareil

Push-Location $racine
try {
  docker compose up -d
  if ($LASTEXITCODE -ne 0) { throw 'docker compose up a échoué (Docker Desktop lancé ?).' }
  Wait-Api $ApiUrl

  if ($Installer) {
    Push-Location (Join-Path $racine 'mobile')
    try {
      foreach ($s in 'client', 'chauffeur') {
        & flutter build apk --debug --flavor $s -t "lib/main_$s.dart" --dart-define=API_URL=http://10.0.2.2:3000
        if ($LASTEXITCODE -ne 0) { throw "Build de l'APK $s en échec." }
        & $adb -s $Appareil install -r "build\app\outputs\flutter-apk\app-$s-debug.apk"
        if ($LASTEXITCODE -ne 0) { throw "Installation de l'APK $s en échec." }
      }
    } finally {
      Pop-Location
    }
    Write-Host 'Apps installées : connectez-vous avec les comptes de démo, puis relancez sans -Installer.'
    return
  }

  $env:ADB = $adb
  $env:APPAREIL = $Appareil
  $env:API_URL = $ApiUrl
  Push-Location (Join-Path $racine 'backend')
  try {
    $liste = if ($Scenario -eq 'les-deux') { @('client', 'chauffeur') } else { @($Scenario) }
    foreach ($s in $liste) {
      if ($s -eq 'client') {
        Read-Host 'Scénario client : ouvrez l''app client (compte de démo), puis Entrée'
      } else {
        Read-Host 'Scénario chauffeur : service ouvert dans l''app chauffeur, taxi sorti de la station, puis Entrée'
      }
      npm run demo:notifications -- --scenario $s --distance-m $DistanceM
      if ($LASTEXITCODE -ne 0) { throw "Scénario $s en échec." }
    }
  } finally {
    Pop-Location
  }
} finally {
  Pop-Location
}
