<#
.SYNOPSIS
  Mesure d'ENF-07 (partie 5E, D8 a) : délai de livraison de la notification « Demande acceptée ».

.DESCRIPTION
  Fait accepter -N réservations du compte client de démo par un taxi simulé, lit l'heure de
  réception écrite par l'app client dans adb logcat, corrige l'écart d'horloge entre le PC et
  l'émulateur (adb shell date, mesuré au début et à la fin), puis affiche la médiane et le
  95e centile (cible : moins de 10 s pour 95 % des notifications). Le résultat dépend du
  réseau et de FCM : c'est une mesure sur ce poste, pas une garantie.
  Prérequis : API lancée avec FIREBASE_IDENTIFIANTS, app client installée avec son
  google-services.json et connectée avec le compte de démo. Les réservations de mesure sont
  supprimées à la fin. Aucun droit administrateur.

.EXAMPLE
  .\scripts\demo\mesurer-enf07.ps1
  .\scripts\demo\mesurer-enf07.ps1 -N 30
#>
param(
  [ValidateRange(1, 100)] [int]$N = 20,
  [string]$Appareil = 'emulator-5554',
  [string]$ApiUrl = 'http://localhost:3000'
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'commun.ps1')
$racine = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$adb = Find-Adb
Assert-Emulateur $adb $Appareil
Wait-Api $ApiUrl 10

$env:ADB = $adb
$env:APPAREIL = $Appareil
$env:API_URL = $ApiUrl
Push-Location (Join-Path $racine 'backend')
try {
  npm run mesure:enf07 -- --n $N
  exit $LASTEXITCODE
} finally {
  Pop-Location
}
