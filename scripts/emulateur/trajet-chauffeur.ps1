<#
.SYNOPSIS
  Fait rouler le GPS de l'émulateur le long d'une ligne de démo (tests de l'app chauffeur, 5C).

.DESCRIPTION
  Lit le tracé de la ligne dans PostGIS (conteneur postgis du docker compose), le découpe en
  points espacés d'environ -PasM mètres (ST_LineInterpolatePoint à la fraction abscisse /
  longueur_m : écart de quelques mètres, sans effet sur les tests), puis envoie un
  « adb emu geo fix » par point toutes les -IntervalleS secondes. Avec les valeurs par défaut
  (50 m toutes les 5 s, soit 36 km/h), l'app envoie sa position à la cadence « en mouvement ».
  -ArretA marque une pause (vitesse nulle) à une abscisse donnée : cadence « à l'arrêt »,
  bouton d'abandon visible sur l'écran de prise en charge.
  Ne demande aucun droit administrateur. Ctrl+C arrête le trajet.

.EXAMPLE
  .\scripts\emulateur\trajet-chauffeur.ps1 -Ligne 'Agdal → Hay Riad'
  .\scripts\emulateur\trajet-chauffeur.ps1 -Ligne 'Agdal → Hay Riad' -DepuisM 6000 -ArretA 7000 -PauseS 40
#>
param(
  [Parameter(Mandatory)] [string]$Ligne,
  [int]$PasM = 50,
  [double]$IntervalleS = 5,
  [int]$DepuisM = 0,
  [int]$ArretA = -1,
  [int]$PauseS = 30,
  [string]$Appareil = 'emulator-5554'
)

$ErrorActionPreference = 'Stop'
$racine = Resolve-Path (Join-Path $PSScriptRoot '..\..')

$adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
if (-not $adb -and $env:ANDROID_HOME) { $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' }
if (-not $adb -or -not (Test-Path $adb)) {
  throw 'adb introuvable : ajouter platform-tools au PATH ou définir ANDROID_HOME.'
}

# PowerShell 5.1 abîme les arguments natifs qui contiennent des guillemets ou des caractères
# non ASCII (la flèche « → »). Le nom de la ligne passe donc dans le SQL, sur l'entrée
# standard, en échappement Unicode U&'...' : texte 100 % ASCII, apostrophes doublées, donc
# pas d'injection SQL possible.
$nomSql = -join ($Ligne.ToCharArray() | ForEach-Object {
    $c = [int]$_
    if ($_ -eq '\') { '\\' }
    elseif ($_ -eq "'") { "''" }
    elseif ($c -lt 128) { [string]$_ }
    else { '\{0:X4}' -f $c }
  })
$sql = @"
SELECT round(d)::int, ST_Y(p)::numeric(9,6), ST_X(p)::numeric(9,6)
FROM ligne l,
     generate_series($DepuisM, l.longueur_m, $PasM) AS d,
     LATERAL (SELECT ST_LineInterpolatePoint(l.trace, LEAST(1, d / l.longueur_m::float)) AS p) x
WHERE l.nom = U&'$nomSql'
ORDER BY d;
"@
Push-Location $racine
try {
  # Utilisateur et base lus dans le conteneur ; séparateur « ; » (pas de guillemets à passer).
  $lignes = $sql | docker compose exec -T postgis sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -At -F\; -v ON_ERROR_STOP=1'
  if ($LASTEXITCODE -ne 0) { throw 'Lecture du tracé impossible : docker compose up -d postgis ?' }
} finally {
  Pop-Location
}
$points = @($lignes | Where-Object { $_ -match ';' })
if ($points.Count -eq 0) { throw "Ligne introuvable : « $Ligne » (voir SELECT nom FROM ligne)." }

Write-Host "$($points.Count) points sur « $Ligne », un toutes les $IntervalleS s. Ctrl+C pour arrêter."
foreach ($p in $points) {
  $abscisse, $lat, $lon = $p.Split(';')
  # geo fix attend la longitude d'abord ; les valeurs de psql sont déjà au format invariant.
  & $adb -s $Appareil emu geo fix $lon $lat | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "adb a échoué (code $LASTEXITCODE). L'émulateur $Appareil est-il démarré ?" }
  Write-Host ("{0,6} m  {1}, {2}" -f $abscisse, $lat, $lon)
  if ($ArretA -ge 0 -and [int]$abscisse -ge $ArretA -and [int]$abscisse -lt $ArretA + $PasM) {
    Write-Host "Arrêt de $PauseS s (vitesse nulle)."
    # Même point répété : l'émulateur calcule une vitesse nulle.
    $fin = (Get-Date).AddSeconds($PauseS)
    while ((Get-Date) -lt $fin) {
      Start-Sleep -Seconds 3
      & $adb -s $Appareil emu geo fix $lon $lat | Out-Null
    }
  }
  Start-Sleep -Milliseconds ([int]($IntervalleS * 1000))
}
Write-Host 'Fin du tracé.'
