# Fonctions partagées par lancer-demo.ps1 et mesurer-enf07.ps1 (partie 5E). Aucun droit
# administrateur demandé.

function Find-Adb {
  $adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
  if (-not $adb -and $env:ANDROID_HOME) { $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' }
  if (-not $adb -or -not (Test-Path $adb)) {
    throw 'adb introuvable : ajouter platform-tools au PATH ou définir ANDROID_HOME.'
  }
  return $adb
}

function Assert-Emulateur([string]$Adb, [string]$Appareil) {
  $liste = & $Adb devices
  if (-not ($liste | Select-String -SimpleMatch "$Appareil`tdevice")) {
    throw "Émulateur $Appareil absent (flutter emulators --launch pixel, puis adb devices)."
  }
}

function Wait-Api([string]$Url, [int]$DelaiS = 120) {
  $limite = (Get-Date).AddSeconds($DelaiS)
  while ((Get-Date) -lt $limite) {
    try {
      Invoke-RestMethod -Uri "$Url/sante" -TimeoutSec 3 | Out-Null
      return
    } catch {
      Start-Sleep -Seconds 2
    }
  }
  throw "L'API ne répond pas sur $Url/sante."
}
