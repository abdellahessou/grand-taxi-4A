# TaxiKbir

Plateforme de réservation de places dans les grands taxis intra-ville de Rabat (PFA 5IIR, EMSI Rabat).

| Dossier | Contenu | État |
|---|---|---|
| `backend/` | API NestJS : REST, WebSocket, PostgreSQL + PostGIS, Redis | Parties 4A à 4D |
| `backend/simulateur/` | Flotte de taxis virtuels, demandes de clients, historique, mesure ENF-03 | Partie 4D-2 |
| `mobile/` | Apps Flutter client et chauffeur (une base, deux flavors) | Étape 5 |
| `backoffice/` | Back-office React | Étape 5 |
| `osrm/` | Préparation de la carte de Rabat pour OSRM | Partie 4A |
| `docs/` | Conventions, textes pour le rapport | |

## Prérequis (Windows)

- Git for Windows
- Docker Desktop (moteur WSL 2), au moins 4 Go de mémoire alloués
- Node.js 24 LTS (`node -v` doit afficher v24.x)

Toutes les commandes ci-dessous se tapent dans PowerShell.

## Environnement mobile

Pour développer les apps Flutter (`mobile/`) sans Android Studio : VS Code, un émulateur Android et Chrome. Tout s'installe en ligne de commande dans `C:\Android`, sans droits administrateur sauf l'hyperviseur.

| Composant | Version | Emplacement |
|---|---|---|
| Flutter | 3.50.3 stable (Dart 3.14.3) | `C:\src\flutter` |
| JDK | Temurin 17.0.21.1+2 (ZIP) | `C:\Android\jdk-17` |
| Android command-line tools | **19.0** | `C:\Android\cmdline-tools\latest` |
| platform-tools, plateforme, build-tools | 37.0.3, `android-36`, 37.0.0 | `C:\Android` |
| Émulateur, image système | 37.3.10, `android-36;google_apis;x86_64` | `C:\Android` |
| Appareil virtuel | `pixel` (profil pixel_7, 2 Go de RAM) | `%USERPROFILE%\.android\avd` |

La plateforme `android-36` correspond au `compileSdk` par défaut de Flutter 3.50 (`packages/flutter_tools/gradle/src/main/kotlin/FlutterExtension.kt`). L'image `google_apis` contient les services Google Play, nécessaires à Firebase Cloud Messaging.

**Pourquoi les command-line tools 19.0 et pas la 24.0 (« latest »).** Depuis la version 23.0, `sdkmanager.bat` délègue au nouveau binaire `android.exe`. Au premier lancement, ce binaire décompresse une bibliothèque que le contrôle intelligent des applications de Windows 11 bloque (`LoadLibraryExW failed`, os error 4551). Les versions 23.0 et 24.0 ne contiennent plus que `android.exe`. La 22.0 contient les deux. La 19.0 ne contient que le sdkmanager Java, qui tourne avec le JDK installé et que Windows laisse passer. On garde donc la 19.0 plutôt que de désactiver cette protection.

**Vérification des téléchargements.** Chaque ZIP est contrôlé avant d'être décompressé :
- JDK : SHA-256 publié par Adoptium (fichier `.sha256.txt` de la release et API `api.adoptium.net`), `eafba0944f777abdc74d5aad16049c9b5a1275b6ce99e2939ba9f7f3e6f08c87`.
- Command-line tools : Google ne publie pas de SHA-256. On compare le SHA-1 et la taille avec le manifeste officiel `https://dl.google.com/android/repository/repository2-3.xml`, celui que `sdkmanager` utilise lui-même : `54a582f3bf73e04253602f2d1c80bd5868aac115`, 143 040 480 octets (SHA-256 calculé : `98b565cb657b012dae6794cefc0f66ae1efb4690c699b78a614b4a6a3505b003`).
- Les paquets installés ensuite par `sdkmanager` sont vérifiés par `sdkmanager` lui-même avec le même manifeste.

### 1. Hyperviseur (administrateur, une seule fois)

Dans un PowerShell administrateur : `Get-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform`. Si l'état est `Disabled`, ouvrir `optionalfeatures.exe`, cocher « Plateforme de l'hyperviseur Windows », puis redémarrer. Docker Desktop (WSL 2) occupe déjà l'hyperviseur, donc l'émulateur ne peut accélérer qu'avec WHPX.

### 2. Flutter et JDK

```powershell
flutter upgrade

# JDK 17 Temurin en ZIP (sans droits administrateur)
$d = "$env:TEMP\android-dl"; New-Item -ItemType Directory -Force $d, C:\Android | Out-Null
$u = "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip"
curl.exe -sSL -o "$d\jdk.zip" $u
curl.exe -sSL "$u.sha256.txt"                                   # empreinte publiée
(Get-FileHash "$d\jdk.zip" -Algorithm SHA256).Hash.ToLower()    # doit être identique
Expand-Archive "$d\jdk.zip" -DestinationPath "$d\jdk"
Move-Item "$d\jdk\jdk-17.0.21.1+2" C:\Android\jdk-17
```

### 3. Android SDK

```powershell
curl.exe -sSL -o "$d\cmdline.zip" https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip
(Get-FileHash "$d\cmdline.zip" -Algorithm SHA1).Hash.ToLower()  # 54a582f3bf73e04253602f2d1c80bd5868aac115
Expand-Archive "$d\cmdline.zip" -DestinationPath "$d\cmdline"
New-Item -ItemType Directory -Force C:\Android\cmdline-tools | Out-Null
Move-Item "$d\cmdline\cmdline-tools" C:\Android\cmdline-tools\latest

# Variables d'environnement de l'utilisateur (rouvrir le terminal et VS Code ensuite)
[Environment]::SetEnvironmentVariable('JAVA_HOME', 'C:\Android\jdk-17', 'User')
[Environment]::SetEnvironmentVariable('ANDROID_HOME', 'C:\Android', 'User')
$p = [Environment]::GetEnvironmentVariable('Path', 'User')
[Environment]::SetEnvironmentVariable('Path', "$p;C:\Android\cmdline-tools\latest\bin;C:\Android\platform-tools;C:\Android\emulator", 'User')
$env:JAVA_HOME = 'C:\Android\jdk-17'; $env:ANDROID_HOME = 'C:\Android'

# Licences : sdkmanager lit les réponses sur l'entrée standard, d'où le fichier
Set-Content "$d\yes.txt" ((1..30 | % { 'y' }) -join "`r`n") -Encoding ascii
Start-Process sdkmanager.bat -ArgumentList '--sdk_root=C:\Android', '--licenses' -RedirectStandardInput "$d\yes.txt" -NoNewWindow -Wait

cmd /c "sdkmanager.bat --sdk_root=C:\Android platform-tools platforms;android-36 platforms;android-34 build-tools;37.0.0 emulator system-images;android-36;google_apis;x86_64 < NUL"

flutter config --android-sdk C:\Android --jdk-dir C:\Android\jdk-17
```

`platforms;android-34` : demandée par un plugin Android au premier build de la partie 5E.
Si elle manque, Gradle l'installe seul pendant `flutter build apk` (c'est arrivé le 16/12/2026,
et la plateforme a été gardée) ; l'avoir dans la commande ci-dessus évite cette surprise.

### 4. Émulateur « pixel »

```powershell
cmd /c "echo no| avdmanager.bat create avd -n pixel -d pixel_7 -k system-images;android-36;google_apis;x86_64"
```

Dans `%USERPROFILE%\.android\avd\pixel.avd\config.ini`, régler `hw.ramSize=2048`, `disk.dataPartition.size=6G`, `hw.gpu.enabled=yes`, `hw.keyboard=yes` et supprimer la ligne `disk.dataPartition.path=<temp>` écrite par avdmanager 19.0. Si l'émulateur est trop lent, passer `hw.ramSize` à 3072.

### 5. VS Code

```powershell
code --install-extension Dart-Code.dart-code
code --install-extension Dart-Code.flutter
```

### 6. Vérification

```powershell
emulator -accel-check        # « WHPX(...) is installed and usable. »
flutter doctor               # aucune croix, « All Android licenses accepted. »
flutter emulators --launch pixel
flutter devices              # emulator-5554 (Android 16, API 36) et Chrome
```

Le premier démarrage à froid de l'émulateur prend environ 2 min 30. Le premier `flutter run` sur Android télécharge tout seul Gradle 9.5.0, le NDK 28.2.13676358 (r28c) et les build-tools 36.0.0 que demande le plugin Android de Gradle : environ 9 min la première fois, ensuite quelques secondes. Place occupée après l'installation : `C:\Android` 8,3 Go (NDK compris), `%USERPROFILE%\.gradle` 3,4 Go, AVD 2,6 Go.

## De git clone à une base remplie

```powershell
git clone <url-du-depot>      # dépôt GitHub grand-taxi-4A
cd grand-taxi-4A
Copy-Item .env.example .env

# 1. Carte OSRM de Rabat (une seule fois, quelques minutes)
.\osrm\preparer.ps1

# 2. PostGIS, Redis, OSRM et l'API
docker compose up -d --build
docker compose ps

# 3. Schéma et lignes
cd backend
npm ci
npm run migrer
npm run importer:geojson
npm run creer:admin -- ADMIN
```

Si PowerShell refuse d'exécuter le script (politique d'exécution), lancer à la place :
`powershell -ExecutionPolicy Bypass -File .\osrm\preparer.ps1`

### Résultats attendus

- `docker compose ps` : `postgis`, `redis`, `osrm` et `backend` à l'état `healthy`.
- `npm run migrer` : `Migrations appliquées : 1 extensions-enums, 2 referentiel, …`, une par fichier de `backend/migrations/` (puis `Base déjà à jour.` si on relance).
- `npm run importer:geojson` : `Import terminé : 4 lignes, 20 arrêts.` La commande peut être relancée sans créer de doublon.
- `npm run creer:admin -- ADMIN` : `Compte créé : +2126... (ADMIN)` avec `ADMIN_TELEPHONE` et `ADMIN_MOT_DE_PASSE` du `.env`.

## Recaler les tracés sur le réseau routier

Les fichiers `backend/data/geojson/*.geojson` ont été dessinés à la main : leurs tracés coupent
parfois à travers les îlots. Le script suivant demande à OSRM l'itinéraire réel qui passe par les
5 arrêts de chaque fichier, puis remplace la `LineString` dans le fichier. Les points (départ,
arrêts, arrivée) et leurs propriétés ne changent pas.

```powershell
# OSRM doit être healthy (docker compose ps)
cd backend
npm run recaler:traces
npm run importer:geojson
```

Résultat attendu : un tableau avec, pour chaque fichier, la longueur avant, la longueur après et
la longueur de l'étude (`longueur_km`, qui n'est pas modifiée), puis `Import terminé : 4 lignes, 20 arrêts.`
Le script réécrit les fichiers : vérifier le diff avec `git diff --stat` avant de committer.

## API : authentification, validation, service, lignes (partie 4B)

Avant le premier lancement, remplacer `JWT_SECRET` dans `.env` (32 caractères minimum, l'API refuse
de démarrer sinon) :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Comptes du back-office :

```powershell
npm run creer:admin -- ADMIN                                  # téléphone et mot de passe du .env
npm run creer:admin -- SUPPORT 0611223344 "mot de passe"      # autre compte, autre rôle
```

| Route | Rôle | Réf. |
|---|---|---|
| `POST /auth/inscription` (client : prénom et consentement depuis 6-A) | public | EF-01, EF-49, EF-60 |
| `POST /auth/connexion`, `/auth/rafraichir`, `/auth/deconnexion` | public | |
| `GET /admin/chauffeurs?statut=`, `PATCH /admin/{chauffeurs,vehicules,agrements}/:id/statut` | ADMIN | EF-27 |
| `PATCH /admin/utilisateurs/:id/suspension` | ADMIN, SUPPORT | EF-32 |
| `GET /lignes`, `GET /lignes/:id` | connecté | EF-03 |
| `POST /admin/lignes` (GeoJSON), `PATCH /admin/lignes/:id` | ADMIN | EF-28 |
| `POST /services`, `GET /services/courant`, `PATCH /services/courant/ligne`, `POST /services/courant/fin` | CHAUFFEUR | EF-15, EF-23, EF-26 |

Le fichier `backend/requetes.http` déroule le parcours complet (admin, création du chauffeur,
mot de passe temporaire, service, refresh, suspension) avec l'extension VS Code REST Client. Le mot de passe admin
est lu depuis l'environnement REST Client `dev` de `.vscode/settings.json` (non versionné, voir l'en-tête du fichier).

Choix et limites :

- Jeton d'accès JWT de 15 min, refresh token de 30 jours à usage unique (rotation), révocable car
  son identifiant est stocké dans Redis.
- **Suspension** : elle bloque la connexion et supprime les refresh tokens, mais un jeton d'accès
  déjà émis reste valable jusqu'à son expiration, soit 15 min au plus après la suspension. Limite
  acceptée pour garder une vérification des jetons sans accès à la base à chaque requête.
- Les routes `/auth` sont limitées à 5 requêtes par minute et par adresse IP (réponse 429). Le
  compteur est en mémoire : il ne serait pas partagé entre plusieurs instances de l'API.
- Un même véhicule peut être relié à plusieurs chauffeurs (table `chauffeur_vehicule`) ; une
  création avec une immatriculation ou un agrément existant relie le chauffeur à l'existant.
- Depuis 6-A, la route publique `POST /auth/inscription/chauffeur` n'existe plus (404) : le
  compte chauffeur est créé par l'ADMIN (voir plus bas).

## API : réservations, compteur de places, expiration (partie 4C)

| Route | Rôle | Réf. |
|---|---|---|
| `POST /reservations` (201, ou 200 si la clé d'idempotence est rejouée) | CLIENT | EF-05, RM-01, RM-03, RM-05 |
| `GET /reservations/courante`, `GET /reservations` (50 dernières) | CLIENT | EF-06, EF-10 |
| `GET /reservations/:id` (avec l'historique des transitions) | CLIENT, CHAUFFEUR (les leurs), ADMIN, SUPPORT | EF-31 |
| `GET /services/courant/reservations` | CHAUFFEUR | EF-16, EF-19 |
| `POST /reservations/:id/accepter`, `/refuser` | CHAUFFEUR | EF-17, RM-15 |
| `POST /reservations/:id/annuler` | CLIENT | EF-08, RM-08 |
| `POST /reservations/:id/abandonner`, `/prise-en-charge`, `/depose` | CHAUFFEUR | RM-06, EF-20, EF-21 |
| `PATCH /services/courant/places` `{ "delta": 1 }` ou `{ "delta": -1 }` | CHAUFFEUR | RM-02, EF-18 |

Les étapes 20 à 37 de `backend/requetes.http` déroulent ce parcours. EN_APPROCHE et NON_PRESENTE
n'y sont pas accessibles : leur déclencheur dépend de la position du taxi (moins de 500 m ou 2 min
du client, attente de 2 min à moins de 100 m). Depuis la partie 4D-1, ces positions arrivent par
WebSocket, que REST Client ne sait pas envoyer : le parcours complet est couvert par
`temps-reel-4d.int-spec.ts` et montré par la démo du simulateur (`npm run simulateur -- --demo`).

Fonctionnement :

- Chaque opération sur les places verrouille la ligne `service_taxi` (`SELECT ... FOR UPDATE`), puis
  la réservation, toujours dans cet ordre (pas d'interblocage). Le `CHECK` de la migration 003 reste
  le dernier rempart.
- Une demande expire après `expiration_demande_s` (30 s). L'échéance est dans un ZSET Redis lu chaque
  seconde, et un balayage SQL toutes les 10 s rattrape une échéance perdue par Redis. Une acceptation
  arrivée après l'échéance fait expirer la demande et renvoie 409, même si la tâche n'est pas passée.
- La prise en charge et la dépose doivent être à moins de `corridor_m` (300 m, migration 007) du tracé
  de la ligne, et la dépose après la prise en charge dans le sens de la ligne.
- Une réservation d'un autre client ou d'un autre taxi renvoie 404, pas 403.

Limites en 4C, levées en 4D-1 (section suivante) : pas de garde « taxi à l'arrêt » sur l'abandon, pas de contrôle « client
devant le taxi », pas d'annulation SYSTEME après 3 min sans position, pas de recherche de candidats.

## Temps réel, recherche et notifications (partie 4D-1)

| Route ou message | Rôle | Réf. |
|---|---|---|
| WebSocket socket.io, même port que l'API, jeton d'accès dans `auth.token` | tous | D1d, D3d |
| message `position` `{ lat, lon, vitesse, horodatage }` (avec accusé de réception) | CHAUFFEUR avec un service ouvert | EF-20, D6d |
| `POST /recherches` `{ position, destination, nbPlaces }` (200) | CLIENT | EF-03, EF-04, D8d |
| `POST /reservations/:id/absent` (après 2 min d'attente au point) | CHAUFFEUR | RM-07, D10d |
| `POST /appareils` `{ jetonFcm, plateforme: "android" \| "ios" }` (201) | CLIENT, CHAUFFEUR | D12d |

Événements poussés par le serveur (les actions restent en REST, D4d) :

| Événement | Destinataire | Quand |
|---|---|---|
| `demande` | chauffeur | nouvelle demande sur son taxi |
| `reservation` | client et chauffeur | chaque changement d'état |
| `taxi:position` | clients qui suivent le taxi (ACCEPTEE, EN_APPROCHE) | chaque position, et à l'abonnement |
| `attente` `{ reservationId, absentPossibleDansS }` | chauffeur | taxi à moins de 100 m du point |
| `taxi:au-point` | client | même moment |
| `taxi:non-a-jour`, `taxi:position-indisponible` | clients qui suivent le taxi | 20 s, puis 60 s sans position |

Fonctionnement :

- L'app chauffeur envoie sa position toutes les 5 s en mouvement et toutes les 15 s à l'arrêt
  (ENF-04), donc toujours avant le seuil « non à jour » de 20 s (ENF-05).
- Une position est refusée hors de `RABAT_BBOX` ou datée de plus de 5 s dans le futur. Une position
  plus ancienne que la dernière, ou arrivée moins d'1 s après elle, est ignorée sans erreur.
- PostGIS calcule l'abscisse du taxi sur sa ligne avec `projeter_sur_ligne` (migration 012, partie
  5B-bis) : recherche dans une fenêtre autour de la position précédente et départage par l'abscisse
  attendue, pour les tracés qui repassent près d'eux-mêmes. Les arrêts, la recherche, la réservation
  et « Je descends ici » utilisent la même fonction. Mesure : `npm run mesure:projection` (lecture
  seule, ~1 min), résultats dans [`docs/rapport/resultats-5bbis.md`](docs/rapport/resultats-5bbis.md).
  L'état vivant est dans Redis : `taxi:{serviceId}`
  (hash), `taxis:ligne:{id}` (GEO), `taxis:vus` (ZSET trié par dernière réception, pour la
  surveillance), `resa:{id}` (début de l'attente). Le canal `taxi:{serviceId}:position` et le canal
  `ws:diffusion` relient les instances de l'API (pub/sub Redis, sans adaptateur).
- Le taxi quitte la station au-delà de `station_rayon_m` (150 m) ; il redevient « à la station » au
  démarrage et au changement de ligne. RM-11, modifiée par l'encadrant (6-0) : un taxi encore à la
  station n'est proposé qu'aux clients situés à moins de `station_rayon_m` du premier point du
  tracé, à vol d'oiseau ; le chauffeur les a à côté de lui et peut accepter tout de suite. Pour ces
  clients, le contrôle « le client est devant le taxi » ne s'applique pas (recherche et
  réservation). Ailleurs sur la ligne, le taxi n'apparaît qu'après avoir quitté la station.
- Chaque position fait avancer les réservations du taxi : EN_APPROCHE à moins de 500 m (ou ETA OSRM
  ≤ 120 s), début de l'attente à moins de 100 m, dépose automatique (acteur SYSTEME) à moins de 100 m
  de la destination.
- Surveillance toutes les 5 s : taxi grisé à 20 s sans position, avertissement et retrait de la carte
  à 60 s, annulation SYSTEME des réservations ACCEPTEE et EN_APPROCHE à 180 s.
- L'abandon est refusé si le taxi roule à plus de `arret_vitesse_kmh` (5 km/h), sauf si sa dernière
  position a plus de 60 s. Une demande est refusée (409) si le taxi a déjà dépassé le point de prise
  en charge.
- Recherche V1 : lignes à moins de `corridor_m` du client et de la destination, dans le bon sens ;
  taxis hors station avec assez de places, position de moins de 60 s (`nonAJour: true` entre 20 et
  60 s), pas encore passés devant le client. ETA par une seule requête OSRM `/table` ; si OSRM ne
  répond pas en 1 s, ETA le long du tracé à 20 km/h (`etaSource: "trace"`). Tri par ETA, puis note.
- Les notifications push passent par l'interface `Notificateur`. Sans clé Firebase, l'adaptateur
  « journal » les écrit dans les logs de l'API (`[Notifications] → ...`) ; avec la clé, FCM (5E).
- Une connexion WebSocket ne survit pas à son jeton d'accès (15 min). À l'expiration, le serveur
  envoie `jeton:expire` puis ferme la connexion ; l'app appelle `POST /auth/rafraichir` et se
  reconnecte avec le nouveau jeton (4D-2).
- Un jeton FCM n'appartient qu'à un appareil (migration 009, `jeton_fcm` unique). S'il arrive avec un
  autre compte, par exemple après un changement d'utilisateur sur le même téléphone, il est
  réattribué au nouveau compte (4D-2).

`OSRM_URL` est lu par l'API : `http://localhost:5000` depuis le poste, `http://osrm:5000` dans
docker compose. Sans OSRM, l'API démarre quand même et prend le repli le long du tracé.

Les étapes 38 et 39 de `backend/requetes.http` appellent `/appareils` et `/recherches`. Tant
qu'aucun taxi n'envoie de position, la recherche renvoie les lignes trouvées et une liste de
candidats vide ; avec le simulateur lancé (section suivante), elle renvoie des taxis.

## Simulateur, démo et mesure ENF-03 (partie 4D-2)

Depuis `backend/`, avec `docker compose` lancé, l'API sur le port 3000 (`docker compose up -d
--build backend`) et OSRM prêt. Le détail des options et des hypothèses est dans
[`backend/simulateur/README.md`](backend/simulateur/README.md).

```powershell
npm run migrer                                   # applique les migrations manquantes
npm run simulateur -- --demo --acceleration 10   # scénario de soutenance, ~1 min 30
npm run simulateur -- --demo --absent --acceleration 10   # client absent, ~2 min 20
npm run simulateur -- --acceleration 10          # 8 taxis par ligne et 30 clients pendant 30 min réelles
npm run simulateur -- --acceleration 20 --duree-min 7 --heure 07:00 --clients 80 --mode signe   # 6-0, ~8 min
npm run simulateur -- --acceleration 20 --duree-min 7 --heure 07:00 --clients 80 --mode app     # 6-0, jumelle de la précédente
npm run simulateur -- --historique --jours 28    # historique pour le module IA, quelques secondes
npm run mesure:temps-reel                        # ENF-03 puis ENF-06, ~5 min
npm run simulateur -- --nettoyer                 # supprime tout ce que le simulateur a créé
```

Résultats attendus :

- démo : les états `DEMANDEE`, `ACCEPTEE`, `EN_APPROCHE`, `A_BORD`, `TERMINEE` s'affichent avec
  leur temps, la ligne `Recherche Avenue Ibn Sina → Avenue Annakhil : ETA ... s, source osrm`,
  puis `Démo réussie`. Si l'ETA vient du repli le long du tracé (OSRM absent ou `OSRM_URL` vide),
  la démo s'arrête sur `ÉCHEC` avec le code de sortie 1 ;
- `--absent` : `NON_PRESENTE` environ 2 min après `Le taxi est au point de prise en charge` ;
- mode direct : un bilan toutes les minutes réelles, puis le bilan final (positions, montées et
  descentes hors app, demandes, part des recherches sans taxi en heure de pointe, réservations
  par état, source des ETA) ;
- 6-0 (`--mode signe` puis `--mode app`, même graine) : après le bilan, `Mesure 6-0` donne pour
  toutes les demandes, la pointe et hors pointe l'attente moyenne, médiane et p90, le taux
  d'abandon, puis les taxis pleins vus (signe) ou l'écart à l'ETA (app). Les deux lancements
  jouent les mêmes demandes ; voir [`docs/rapport/resultats-6-0.md`](docs/rapport/resultats-6-0.md) ;
- historique : `Historique généré du ... au ... (28 jours, graine 42)`, le nombre de réservations
  par état et par ligne ;
- mesure : `reçues par le client : 200 / 200`, la médiane et le p95, puis
  `ENF-03 (p95 < 3000 ms) : respectée` ; ensuite 5 lignes `coupure i : reconnecté en ... ms,
  état retrouvé en ... ms`, puis `ENF-06 (< 10 s) : respectée` et
  `Comptes de mesure supprimés : 12` ;
- `--nettoyer` : `Données du simulateur supprimées : N comptes.`

Les comptes du simulateur ont des numéros `+21269991xxxx` (`+212699910xxx` pour le mode direct et
la démo, `+212699911xxx` pour l'historique) et ceux de la mesure `+21269992xxxx`. Ils sont créés en
SQL dans la base de développement, comme ceux du test de charge. Les mesures de la partie 4D sont
dans [`docs/rapport/resultats-4d.md`](docs/rapport/resultats-4d.md).

## Apps mobiles (partie 5A)

Lancement, comptes de démo et tests : [mobile/README.md](mobile/README.md). Côté API, deux
ajouts :

- `npm run creer:comptes-demo` (dans `backend/`) crée ou met à jour un CLIENT et un CHAUFFEUR
  validé avec véhicule et agrément ; téléphones et mots de passe lus dans `.env` (`DEMO_*`).
- `CORS_ORIGINES` : origines exactes autorisées pour REST et socket.io. Vide par défaut, donc
  CORS désactivé ; en développement `http://localhost:5580` pour Flutter sur Chrome.

## App client (partie 5B)

Écrans et démo : [mobile/README.md](mobile/README.md#app-client-partie-5b). Côté API :

| Route | Rôle | Réf. |
|---|---|---|
| `POST /reservations/:id/evaluation` `{ note: 1..5 }` (201, une note par course TERMINEE) | CLIENT | A1, EF-11 |
| `POST /reservations/:id/signalement` `{ motif }` (201, une fois par course acceptée) | CLIENT | A2, EF-12 |
| `PATCH /reservations/:id/point-depose` (« Je descends ici », À bord seulement) | CLIENT | A5, RM-17 |
| `GET /parametres/publics` : `corridor_m`, `position_mouvement_s`, `position_arret_s` | tout utilisateur connecté | A6 |

- Les réponses de réservation portent aussi `numeroTaxi`, `ligneNom`, `noteChauffeur` et
  `noteDonnee` (A3).
- La moyenne du chauffeur est recalculée par une seule fonction (`recalculerNoteMoyenne`,
  `apres-course.service.ts`), sur les évaluations non masquées ; le support la réutilisera
  quand il masquera une évaluation (5D).
- Motifs de signalement : `CONDUITE_DANGEREUSE`, `COMPORTEMENT`, `TARIF_NON_RESPECTE`,
  `ABSENT_AU_RENDEZ_VOUS`, `AUTRE`.
- `point-depose` : nouveau point = dernière position du taxi projetée sur le tracé après la
  prise en charge (`ST_LineSubstring`) ; 409 si cette position date de plus de
  `position_non_a_jour_s` (20 s). La dépose automatique existante termine ensuite la course
  avec une tolérance propre à la réservation (100 m + 10 s à la dernière vitesse, migration 011).
- `/parametres/publics` renvoie une liste blanche de clés, jamais toute la table.
- `creer:comptes-demo` crée aussi un deuxième client (`DEMO_CLIENT2_*`, `0610000003` par
  défaut) pour le test de la dernière place disputée.

## App chauffeur (partie 5C)

Écrans, permissions et démo : [mobile/README.md](mobile/README.md#app-chauffeur-partie-5c).
Côté API :

| Route | Rôle | Réf. |
|---|---|---|
| `GET /services/vehicules` : véhicules validés du chauffeur, agrément en cours de validité | CHAUFFEUR | D1 a |
| `POST /services/courant/terminus` (200 : `{ service, terminees }`) | CHAUFFEUR | D6 a, RM-13 |
| `GET /parametres/publics` : en plus, `arret_vitesse_kmh` et `terminus_distance_m` | tout utilisateur connecté | A6 |

- Terminus, en une transaction (`FOR UPDATE` sur le service) : chaque réservation À bord passe
  à TERMINEE (acteur CHAUFFEUR) et `places_occupees` revient à 0 (passagers hors app compris).
  409 si le taxi est à plus de `terminus_distance_m` (300 m, migration 013) de la fin du tracé,
  si sa position date de plus de `position_non_a_jour_s`, ou si une réservation attend encore
  sa prise en charge. Le chauffeur choisit ensuite la ligne du sens inverse avec
  `PATCH /services/courant/ligne`.
- `arret_vitesse_kmh` est publié pour que l'app ne recopie pas le seuil « à l'arrêt » de l'API
  (cadence de 15 s, bouton d'abandon) : une seule valeur, dans la table `parametre`.

## Back-office (partie 5D)

React (Vite) servi par nginx sur http://localhost:8080 avec `docker compose up -d --build`.
nginx relaie `/api` vers le backend : une seule origine, aucun CORS à ouvrir. Connexion avec un
compte ADMIN ou SUPPORT (`npm run creer:admin` depuis `backend/`). Détails, développement et
tests : [backoffice/README.md](backoffice/README.md). Routes ajoutées :

| Route | Rôle | Réf. |
|---|---|---|
| `GET /admin/utilisateurs?telephone=&nom=&role=&suspendu=` (50 au plus) | ADMIN, SUPPORT | EF-32 |
| `GET /admin/utilisateurs/compteurs?telephone=&nom=&role=` : `{ total, actifs, suspendus }` | ADMIN, SUPPORT | EF-32 |
| `GET /admin/signalements?statut=`, `PATCH /admin/signalements/:id` `{ statut }` | ADMIN, SUPPORT | EF-31 |
| `GET /admin/signalements/compteurs` : `{ total, OUVERT, TRAITE, CLASSE }` | ADMIN, SUPPORT | EF-31 |
| `GET /admin/evaluations?masquee=&note=&telephone=` (200 au plus), `PATCH /admin/evaluations/:reservationId` `{ masquee }` | ADMIN, SUPPORT | EF-33 |
| `GET /admin/evaluations/resume?note=&telephone=` : `{ total, visibles, masquees, moyenne, repartition }` | ADMIN, SUPPORT | EF-33 |
| `GET /admin/annulations?jours=30&min=3` | ADMIN, SUPPORT | EF-34, RM-08 |
| `GET /admin/parametres`, `PATCH /admin/parametres/:cle` `{ valeur }` | ADMIN | EF-29 |
| `GET /admin/statistiques?du=&au=&ligneId=` | ADMIN | EF-30 |
| `GET /admin/previsions` (6-E) | ADMIN | EF-45 |
| `GET /admin/villes` | ADMIN | EF-28 |

- Comptes : la recherche par nom ignore les accents et les majuscules (`normalize` de PostgreSQL,
  sans extension ni migration) ; `%` et `_` sont cherchés comme du texte. Les compteurs portent sur
  tous les comptes de la recherche, pas seulement sur les 50 affichés.
- Signalements : la liste (200 au plus) donne le prénom et le nom du client et du chauffeur, vides pour
  un compte sans nom ; jamais le CIN.
- Signalements (migration 014) : OUVERT, TRAITE ou CLASSE ; `traite_par` et `traite_le` gardent
  qui a traité et quand. L'historique de la course reste `GET /reservations/:id` (4C).
- Évaluations : masquer ou réafficher recalcule la note du chauffeur dans la même transaction
  (`recalculerNoteMoyenne`, 5B). Dans `resume`, la moyenne et la répartition ne comptent que les
  notes visibles ; elles suivent le téléphone cherché, pas la note choisie. Comme les signalements,
  les évaluations et les annulations donnent prénom et nom, jamais le CIN.
- Annulations : annulations par le client après ACCEPTEE. Seuil de 3 en 30 jours : hypothèse,
  réglable dans la requête, sans sanction automatique.
- Paramètres : liste blanche de trois clés, bornes en hypothèse (HR-13) :
  `expiration_demande_s` 15 à 120 s, `corridor_m` 100 à 800 m, `attente_absent_s` 60 à 600 s.
  Une autre clé donne 404, une valeur hors bornes 400. Chaque changement garde `modifie_par` et
  `modifie_le` (migration 014) et vide le cache de 5 s des seuils. `detour_max_s` est retirée
  (migration 015) : aucun détour du taxi (RM-09, réponse de l'encadrant).
- Statistiques : SQL à la demande, jours UTC `[du, au]` (7 derniers jours par défaut), créneaux
  d'une heure sur l'heure UTC de la demande, puisque l'heure de Rabat est UTC depuis le 20/09/2026
  (décision de 4D). La prévision (EF-45) a sa propre route depuis 6-E.
- Suspension : le support ne suspend ni un ADMIN (403) ni son propre compte (409).
- Adresse réelle derrière nginx : nginx transmet `X-Forwarded-For` et `X-Real-IP`, et le
  backend reçoit `TRUST_PROXY=1` dans docker-compose (Express fait confiance à un seul proxy).
  La limite de 5 requêtes `/auth` par minute (D9a) compte donc chaque client à part. Sans
  `TRUST_PROXY` (vide par défaut), un `X-Forwarded-For` envoyé par un client est ignoré.

## Notifications push FCM et démo (partie 5E)

Firebase est facultatif : sans ses fichiers, l'API écrit les notifications dans son journal et
les deux APK se construisent sans notifications. Les trois fichiers restent hors Git
(`.gitignore`) :

| Fichier | Rôle | Créé dans la console Firebase |
|---|---|---|
| `secrets/firebase-admin.json` | clé du compte de service (API, firebase-admin) | Paramètres du projet, Comptes de service |
| `mobile/android/app/src/client/google-services.json` | app `ma.emsi.grandtaxi.client` | Paramètres du projet, Vos applications |
| `mobile/android/app/src/chauffeur/google-services.json` | app `ma.emsi.grandtaxi.chauffeur` | idem |

- `.env` : `FIREBASE_IDENTIFIANTS=../secrets/firebase-admin.json` (chemin relatif à `backend/`).
  Au démarrage, l'API vérifie que le fichier est un JSON avec `project_id`, `client_email` et
  `private_key`, sans jamais afficher son contenu. Dans docker compose, `secrets/` est monté en
  lecture seule dans le conteneur (`/run/secrets/grandtaxi`) : la clé n'entre jamais dans
  l'image (contexte de build `backend/`, et `secrets` dans `.dockerignore`).
- Messages : notification plus données `{ reservationId, etat, numeroTaxi }`, sans téléphone ni
  position. Canal Android `demandes` (chauffeur, importance haute, son `demande.wav`) ou
  `reservations`. Tag et `collapseKey` = id de la réservation : les notifications d'une même
  course se remplacent. Durée de vie (`android.ttl`) = temps restant avant `expire_le` pour une
  nouvelle demande (rien n'est envoyé si elle a déjà expiré), une heure sinon.
- Jetons : l'app envoie son jeton (`POST /appareils`) après chaque connexion et à chaque
  renouvellement, et le retire à la déconnexion (`DELETE /appareils/:jeton`, réservé au
  propriétaire : 404 sinon). Un jeton refusé par FCM (`registration-token-not-registered`,
  `invalid-registration-token`) est supprimé de la base.
- Démo sur un seul émulateur : [docs/demo/scenario-soutenance.md](docs/demo/scenario-soutenance.md).

```powershell
.\scripts\demo\lancer-demo.ps1 -Installer
.\scripts\demo\lancer-demo.ps1 -Scenario client      # taxi simulé à 400 m, ou -DistanceM 600
.\scripts\demo\lancer-demo.ps1 -Scenario chauffeur
.\scripts\demo\lancer-demo.ps1 -Scenario propositions   # ou proposition-client, proposition-chauffeur
.\scripts\demo\mesurer-enf07.ps1
```

`mesurer-enf07.ps1` fait accepter 20 réservations du compte client de démo par un taxi simulé
et mesure le délai jusqu'à la réception de « Demande acceptée » par l'app (heure écrite dans
`adb logcat`). L'écart d'horloge entre le PC et l'émulateur est mesuré par `adb shell date`
au début et à la fin, puis retiré. Le résultat dépend du réseau et de FCM : c'est une mesure
sur ce poste, pas une garantie.

## Comptes et profils (partie 6-A)

Décisions du 19/12/2026 (option B, D1 à D13 en option a), détaillées dans le CDC (EF-49 à EF-60,
RM-19 à RM-22). Migration `016.do.comptes-profils.sql`.

| Route | Rôle | Réf. |
|---|---|---|
| `POST /admin/chauffeurs` : identité, CIN, permis de confiance, véhicule, agrément ; tout est VALIDE (D1) ; 409 si téléphone ou CIN déjà pris, 400 si une pièce est déjà expirée | ADMIN | EF-50, RM-19 |
| `POST /admin/utilisateurs/:id/mot-de-passe-temporaire` : nouveau mot de passe temporaire, renvoyé une seule fois (D5) et envoyé par SMS | ADMIN, SUPPORT | EF-59, EF-52, D6 |
| `GET /admin/echeances` : agréments et permis de confiance qui finissent dans `alerte_echeance_j` jours (30) | ADMIN | EF-54, RM-22, D11 |
| `GET /moi` : profil (sans CIN), nombre de courses, note et pièces pour un chauffeur | connecté | EF-55, EF-56 |
| `PATCH /moi/mot-de-passe` `{ ancien, nouveau }` : nouvelle paire de jetons, les autres sessions sont révoquées | connecté | EF-51, EF-55, D9 |
| `DELETE /moi` `{ motDePasse }` : anonymisation du compte (409 si une réservation est en cours) | CLIENT | EF-55, D7 |
| `GET /services?page&taille`, `GET /services/:id` : historique des services terminés et détail | CHAUFFEUR | EF-57, EF-58 |

- **Mot de passe temporaire** (RM-20, D4 à D6) : `connexion` renvoie `doitChangerMotDePasse: true`
  et le jeton d'accès porte l'indicateur. Tant qu'il est là, toute route autre que
  `PATCH /moi/mot-de-passe` répond 403 avec le code `MOT_DE_PASSE_A_CHANGER`. Il expire après
  `mdp_temporaire_duree_h` heures (72) : la connexion répond alors 401
  `MOT_DE_PASSE_TEMPORAIRE_EXPIRE`, et le support en génère un autre.
- **SMS** : `SMS_ADAPTATEUR=journal` (seule valeur actuelle) écrit le message dans le journal de
  l'API ; une autre valeur empêche le démarrage. Un vrai fournisseur reste une extension.
- **CIN** (EF-53, RM-21, loi 09-08) : en entier pour l'ADMIN, masqué pour le SUPPORT (`AB12****`), jamais
  renvoyé aux apps ni par `GET /moi`.
- **Prénom du client** (option B) : le chauffeur le reçoit seulement dans les états ACCEPTEE,
  EN_APPROCHE et A_BORD (`prenomClient`), jamais dans une notification.
- **Suppression d'un compte client** (D7) : téléphone, prénom et mot de passe effacés,
  `supprime_le` renseigné, jetons FCM supprimés ; les réservations restent, sans identité, pour les
  statistiques. Comme pour la suspension, un jeton d'accès déjà émis reste valable 15 min au plus
  après la suppression ; les refresh tokens sont révoqués tout de suite.
- **Apps** : changement obligatoire du mot de passe à la première connexion ; profil et
  historique du chauffeur accessibles seulement hors service (D8, règle de l'app) ; inscription,
  profil et suppression dans l'app client. La page de confidentialité se lit sans compte dans les
  deux apps, avec un texte propre au chauffeur (6-E). Elle ne promet aucune durée : rien n'est
  supprimé automatiquement. Les 24 mois et 30 jours de HR-15 sont un objectif pour une mise en
  production, à confirmer avant la soutenance.
- **Comptes de démo** : `npm run creer:comptes-demo` remplit des identités et des CIN fictifs
  (`ZZ` suivi des 6 derniers chiffres du téléphone, D12).

## Lignes du back-office (partie 6-B)

Plan 6-B validé le 20/12/2026 en version réduite (EF-72, EF-78 à EF-83). Migration
`017.do.lignes-tarifs.sql`. Résultats : [docs/rapport/resultats-6b.md](docs/rapport/resultats-6b.md).

| Route | Rôle | Réf. |
|---|---|---|
| `PUT /admin/lignes/:id/tarifs` `{ tarifDh, tarifNuitDh \| null }`, `GET /admin/lignes/:id/tarifs` (historique) | ADMIN | EF-72 |
| `PATCH /admin/lignes/:id` `{ nom?, active? }` : renommage ; désactivation refusée (409 `SERVICES_OUVERTS`) avec des services ouverts | ADMIN | EF-80, EF-81 |
| `PATCH /admin/arrets/:id` `{ nom }` | ADMIN | EF-80 |
| `DELETE /admin/lignes/:id` : seulement une ligne qui n'a jamais servi, sinon 409 `LIGNE_UTILISEE` | ADMIN | EF-82 |
| `GET /admin/lignes/:id/geojson` : la ligne au format de l'import (avec `tarif_nuit_dh`) | ADMIN | EF-83 |

- **Prix figé** (EF-79) : un trigger `BEFORE INSERT` sur `reservation` copie le tarif de la ligne
  du taxi (`tarif_place_dh`, `tarif_nuit`). Les réponses de réservation ajoutent `tarifPlaceDh`,
  `tarifNuit` et `montantDh`. Les prix des réservations antérieures à 6-B sont reconstitués avec
  le tarif de la ligne au moment de la migration (D2).
- **Montant dû** (RM-23) : `montantDh` est le prix annoncé, quel que soit l'état. `montantDuDh` est
  ce que le client doit : le même prix en `A_BORD` et `TERMINEE`, 0 dans les autres états.
- **Nuit** : de `nuit_debut_h` (20) à `nuit_fin_h` (6), heure UTC de `demandee_le`, hypothèse HR-18.
- **Tarifs et import** : seule une nouvelle ligne prend les tarifs du fichier (`tarif_dh`, et
  `tarif_nuit_dh` s'il est présent). Pour une ligne qui existe déjà, `POST /admin/lignes` et
  `npm run importer:geojson` remplacent le sens, le tracé et les arrêts, mais ne modifient pas les
  tarifs : ils se changent seulement dans le back-office, avec leur historique. Un réimport ne
  peut donc pas écraser un tarif choisi par l'administrateur.
- **Réimport** (`POST /admin/lignes`) : refusé avec des services ouverts (409 `SERVICES_OUVERTS`).
  Le script `npm run importer:geojson` reste sans cette garde (outil d'exploitation, à lancer
  hors service) et ne change pas `modifie_par` ni `modifie_le`.
- **Renommage** : l'import reconnaît une ligne par sa ville et son nom (sans tenir compte de la
  casse, index uniques de la migration 017). Réimporter l'ancien fichier après un renommage crée
  une seconde ligne.

## Trajet croisé, déviation et classement V2 (partie 6-C)

Plan 6-C validé en version réduite (EF-29, EF-40, EF-41, RM-09, RM-16). Migration
`018.do.appariement-v2.sql`. Résultats : [docs/rapport/resultats-6c.md](docs/rapport/resultats-6c.md).

- **Points projetés** : `POST /recherches` et `POST /reservations` reçoivent les points choisis par
  le client. Le serveur calcule la montée et la descente sur le tracé de chaque ligne
  (`points_trajet`). `priseEnCharge` et `depose` sont donc des points du tracé ; les points d'origine
  sont dans `positionClient` et `destinationClient`, avec `marcheDepartM` et `marcheArriveeM`.
  Depuis 6-E, seul le client les reçoit : ni le chauffeur (`pourChauffeur`, REST et WebSocket), ni
  l'ADMIN et le SUPPORT (`pourAdministration`).
- **Trajet croisé** (RM-09) : destination à plus de `corridor_m` (300 m) et au plus `marche_max_m`
  (500 m) du tracé. Le taxi ne fait aucun détour, le client finit à pied. Une ligne qui ne raccourcit
  pas la marche est écartée.
- **Classement V2** (RM-10) : coût = 1,5 × attente + temps à bord + 1,5 × marche + 30 s × (5 − note),
  poids en hypothèse HR-21. `CLASSEMENT=v1` et `POIDS_CLASSEMENT=attente,aBord,marche` ne servent
  qu'aux mesures du simulateur.
- **Déviation** (RM-16) : un taxi à plus de `corridor_m` de son tracé pendant `deviation_s` (30 s)
  sort de la recherche et refuse les réservations (409 `TAXI_EN_DEVIATION`). Événements
  `taxi:deviation` et `taxi:retour-ligne` vers le client, `deviation` vers le chauffeur.
- **Seuils** : `marche_max_m` (100 à 1000 m, jamais sous `corridor_m`) et `deviation_s` (15 à 120 s)
  se règlent dans le back-office.
- **Mesures** : options `--hors-corridor`, `--choix` et `--deviation` du
  [simulateur](backend/simulateur/README.md), et `npm run mesure:classement`.

## Identification du taxi et carte en direct (partie 6-D)

Plan 6-D validé (EF-65, EF-70, RM-24, RM-25), sans migration ni dépendance. Résultats :
[docs/rapport/resultats-6d.md](docs/rapport/resultats-6d.md).

| Route | Rôle | Réf. |
|---|---|---|
| `GET /admin/taxis` : taxis en service, états, places libres, position et son ancienneté, seuils lus dans `parametre` | ADMIN | EF-70 |

- **Immatriculation** (RM-24) : champ `immatriculation` ajouté aux réponses et aux événements
  `reservation` destinés au client de la réservation. Il vaut `null` avant l'acceptation et après
  la dépose. Le chauffeur, l'ADMIN et le SUPPORT ne reçoivent pas ce champ.
- **Carte** : interrogation toutes les 5 s, arrêtée quand l'onglet est caché, jamais deux requêtes à
  la fois. Les positions sont lues dans Redis en une seule requête groupée.
- **Reconnexion** : le serveur renvoie `taxi:au-point` au client et `attente` au chauffeur, avec le
  temps qui reste vraiment avant « client absent » (RM-07).

Voir un taxi passer en déviation sur la carte (http://localhost:8080, compte ADMIN, « Carte en
direct »), depuis `backend/` :

```powershell
npm run simulateur -- --deviation 60 --attente-station-s 40 --duree-min 10
npm run simulateur -- --nettoyer    # ensuite : supprime les taxis et clients simulés
```

Le simulateur écrit « taxi N … : déviation à … m » ; le marqueur devient un triangle « D » une fois
`deviation_s` (30 s) passé hors de la ligne. Garder l'accélération à 1 : ce délai est en temps réel.

## Prévision de la demande (partie 6-E)

Plan 6-E validé (EF-45). Migration `019.do.prevision-demande.sql`, sans nouvelle dépendance.
Résultats : [docs/rapport/resultats-6e.md](docs/rapport/resultats-6e.md). Dans `backend/` :

```powershell
npm run migrer
npm run simulateur -- --historique --debut 2026-09-21 --jours 91 --graine 42   # remplace l'ancien historique
npm run prevision                                                              # évalue, puis écrit les prévisions
npm run prevision:evaluer                                                      # 10 graines, environ 30 s
```

- **`npm run prevision`** affiche la MAE du modèle et des deux références, puis écrit 1 120 lignes
  par version dans `prevision_demande`. Il peut être relancé : les prévisions sont remplacées. Sans
  historique, il affiche la commande à lancer et ne modifie rien.
- **`npm run prevision:evaluer`** crée des bases temporaires `prevision_eval_*` sur le serveur de
  `DATABASE_URL`, puis les supprime. La base de développement n'est ni lue ni modifiée.
- **Page Statistiques** : la section « Prévision de la demande » lit `GET /admin/previsions`. Elle
  montre la semaine de test (demande réelle et prévue), la MAE du modèle et des deux références, et
  les 7 jours suivants. Les MAE sont recalculées depuis la base. La réponse vaut `AUCUNE` sans
  prévision et `PERIMEE` si l'historique a changé de dates depuis : la page donne alors les commandes.
  Après chaque nouvel historique, relancer `npm run prevision`.

## Cartes et propositions

Demandes de l'encadrant du 30/12/2026 (EF-84 à EF-89, RM-26 à RM-30). Migration
`020.do.propositions.sql` : table `proposition` et deux paramètres, sans changer les tables
existantes. Aucune nouvelle dépendance. Diagrammes :
[séquence](docs/uml/images/15_sequence_proposition.png) et
[états d'une proposition](docs/uml/images/16_etats_proposition.png).

| Route | Rôle | Réf. |
|---|---|---|
| `GET /taxis/disponibles` : taxis en service avec au moins une place libre, position récente, hors déviation ; ni nom du chauffeur, ni immatriculation. `?ouvert=<serviceId>` garde le taxi dont la fiche est ouverte, même complet | CLIENT | EF-84 |
| `PUT /attente` `{ position, destination, nbPlaces }` : devenir visible ou le rester | CLIENT | EF-86 |
| `DELETE /attente` : ne plus être visible | CLIENT | EF-86 |
| `GET /propositions/courante` : proposition reçue, relue après une coupure ; `etaS` : temps d'arrivée estimé une fois, à la proposition | CLIENT | EF-89 |
| `POST /propositions/:id/accepter`, `/refuser` | CLIENT | EF-89, RM-30 |
| `GET /services/courant/clients-en-attente` : point de montée sur le tracé, distance, places, arrêt de descente ; ni nom, ni téléphone, ni position exacte | CHAUFFEUR | EF-87 |
| `POST /propositions` `{ attenteId }`, `POST /propositions/:id/annuler`, `GET /services/courant/proposition` | CHAUFFEUR | EF-88 |

- **Places** (RM-26) : la proposition prend le même verrou que la réservation (`SELECT … FOR UPDATE`
  sur `service_taxi`) et bloque les places pendant `reservation_expiration_s` (30 s). Un Oui crée une
  réservation ACCEPTEE au tarif annoncé, sans compter les places une deuxième fois (RM-30). Toute
  autre fin rend les places une seule fois (RM-29).
- **Une seule proposition en attente** par client et par chauffeur (RM-27), garantie par deux index
  uniques partiels. Après un refus, le même chauffeur attend `proposition_delai_refus_s` (300 s) avant
  de proposer de nouveau à ce client (RM-28).
- **Attente** : gardée dans Redis pendant `attente_client_s` (60 s) et renouvelée par l'app toutes les
  20 s. Elle disparaît donc seule si l'app se ferme.
- **Statistiques et prévision** : une proposition seule n'entre dans aucun chiffre. Une réservation née
  d'un Oui compte dans le total, mais pas dans le calcul des taux de refus et d'expiration (elle naît
  acceptée), ni dans l'historique du modèle de prévision.
- **Station** (RM-11) : un taxi à la station ne peut proposer qu'aux clients présents à la station.
  L'API répond 409 (`TAXI_A_LA_STATION`), et la carte du chauffeur montre quand même les autres.

Revenir avant la migration 020 (les propositions enregistrées sont perdues, les réservations restent),
depuis `backend/` :

```powershell
npm run migrer -- --revenir 19
```

## Vérifications

```powershell
# API : PostgreSQL, PostGIS et Redis répondent
Invoke-RestMethod http://localhost:3000/sante
# postgres postgis redis
# -------- ------- -----
# ok       3.7.0   ok

# Lignes importées
docker compose exec postgis psql -U grandtaxi -d grandtaxi -c "SELECT nom, sens, longueur_m FROM ligne ORDER BY nom;"

# OSRM : trajet Station Agdal -> Hay Riad (distance en m, durée en s)
(Invoke-RestMethod "http://localhost:5000/route/v1/driving/-6.8505,33.999;-6.872,33.959?overview=false").routes | Select-Object distance, duration
```

## Tests

Depuis `backend/`, avec `docker compose` lancé :

```powershell
npm run lint
npm test                # tests unitaires, sans base
npm run test:int        # tests d'intégration, sur la base de test grandtaxi_test
npm run test:concurrence  # ENF-01 : 100 essais de 50 clients sur la dernière place, puis avec des propositions
npm run test:e2e        # vraies apps sur l'émulateur, voir mobile/README.md
```

Résultats des tests sur l'émulateur :
[`docs/rapport/resultats-e2e.md`](docs/rapport/resultats-e2e.md). Mesures d'ENF-03 et d'ENF-06 dans les
apps : [`docs/rapport/resultats-6f.md`](docs/rapport/resultats-6f.md). Cartes et propositions :
[`docs/rapport/resultats-7.md`](docs/rapport/resultats-7.md).

**Base de test séparée.** `test:int` et `test:concurrence` ne touchent jamais la base de
développement : ils utilisent `TEST_DATABASE_URL` (base `grandtaxi_test`, dans le même conteneur
PostGIS) et `TEST_REDIS_URL` (base Redis 1). Avant les tests, Jest crée la base si elle manque,
applique les migrations et importe les lignes. Il refuse de démarrer si le nom de la base ne finit
pas par `_test` ou si la base Redis est la 0.

**Pas de vrai push ni d'OSRM pendant les tests.** `test/support/env-test.ts` force `OSRM_URL` et
`FIREBASE_IDENTIFIANTS` à vide pour `test:int` et `test:concurrence`, même si le `.env` du poste les
remplit : l'API écrit alors les notifications et les SMS dans son journal, que les tests relisent.
Le test « adaptateurs des tests » (`notifications-5e.int-spec.ts`) vérifie que le notificateur et
l'adaptateur SMS sont bien ceux du journal.

Les tests d'intégration vérifient que la base refuse une surréservation, un compteur négatif, un
second service ouvert et une seconde réservation active. Ceux de l'API (`api-4b.int-spec.ts`,
`reservations-4c.int-spec.ts`) passent par HTTP : authentification, rôles, service, cycle de vie
complet de la réservation, idempotence, expiration, compteur +1/−1 et concurrence.
`temps-reel-4d.int-spec.ts` ouvre de vrais clients socket.io : positions, suivi par le client,
approche, attente et client absent, dépose automatique, gardes, surveillance, recherche, deux
instances de l'API, changement de ligne et notifications. `app-client-5b.int-spec.ts` couvre la note
et le recalcul de la moyenne, le signalement, « Je descends ici » (droits, état, position non à
jour, point projeté, fin de course automatique) et la liste blanche de `/parametres/publics`. `backoffice-5d.int-spec.ts` couvre les droits ADMIN et SUPPORT, la recherche de comptes, la suspension (pas d'ADMIN, pas soi-même), le suivi des signalements, le masquage d'une évaluation, les annulations répétées, les bornes des paramètres et les créneaux en UTC (une réservation à 08:30 UTC tombe dans le créneau 08h). `backoffice-recherche.int-spec.ts` couvre la recherche par nom, les filtres, les compteurs, la moyenne des notes, les noms sans CIN et les refus pour CLIENT et CHAUFFEUR. `trust-proxy-5d.int-spec.ts` garde le vrai limiteur de `/auth` : sans `TRUST_PROXY`, un `X-Forwarded-For` inventé est ignoré ; avec `TRUST_PROXY=1`, deux adresses ont chacune leur limite de 5 par minute. `lignes-6b.int-spec.ts` couvre les tarifs et leur historique, les tarifs inchangés par un réimport (API et script), le prix figé dans la réservation (jour, nuit, sans tarif de nuit, inchangé après une modification), `est_de_nuit` aux bornes, les renommages, la désactivation et le réimport refusés avec un service ouvert, la course entre une désactivation et une ouverture de service (rejouée 5 fois) et la suppression d'une ligne jamais utilisée. `appariement-6c.int-spec.ts` couvre l'attente et la dépose d'un client à 200 m du tracé, le trajet croisé, la déviation (exclusion, avertissements, annulation non comptée, retour, station, terminus) et la course entre une réservation et une entrée en déviation (rejouée 5 fois). `identification-6d.int-spec.ts` couvre « taxi au point » après une reconnexion et les droits sur l'immatriculation (REST, WebSocket, notifications). `carte-6d.int-spec.ts` couvre les droits de `/admin/taxis`, chaque état, un taxi plein et en déviation, les seuils et la lecture groupée. `propositions-7b.int-spec.ts` couvre l'attente, les droits de chaque rôle, les données personnelles absentes des réponses, la double réponse, la réponse au moment de l'expiration, le tarif gardé, la station, le délai après un refus et chaque façon de fermer une proposition. Les données créées sont supprimées à la
fin, refresh tokens et clés Redis compris.

`npm run test:concurrence` applique ENF-01 tel qu'il est écrit dans le cahier des charges : 100 essais
où 50 clients envoient au même instant une demande pour la dernière place libre. Sortie attendue :

```
ENF-01 : 100 essais x 50 clients en ... s
  surréservations : 0 (attendu : 0)
  essais incorrects : 0 (attendu : 0)
```

Le même lancement mélange ensuite 50 clients et des propositions sur la dernière place
(`propositions.conc-spec.ts`), puis envoie en même temps le Oui, le Non, l'annulation et l'expiration :
là aussi, 0 surréservation attendue et les places rendues une seule fois.

`ENF01_ESSAIS` et `ENF01_CLIENTS` changent les volumes (`$env:ENF01_ESSAIS=10; npm run test:concurrence`).

### Test de charge (ENF-02)

Critère : p95 < 500 ms sur `POST /reservations` et `POST /reservations/:id/accepter`, avec 10 taxis
et 50 clients. k6 tourne dans Docker (image `grafana/k6:2.4.0`), sans dépendance npm. L'API doit
tourner sur le port 3000 (`docker compose up -d --build backend`, ou `npm run build` puis `npm start`).

```powershell
npm run charge:preparer            # 10 taxis en service, 50 clients, jetons dans charge/donnees.json
npm run charge:k6                  # 50 clients virtuels pendant 1 min
npm run charge:preparer -- --nettoyer   # supprime les comptes et réservations de charge
```

Chaque client virtuel demande une place, le chauffeur accepte, puis le client annule et recommence
après 1 s. Le test échoue si un des deux p95 dépasse 500 ms ou si plus de 1 % des réponses sont
inattendues. Les données de charge sont écrites dans la base de développement (comptes
`+21269990xxxx`) ; `charge/donnees.json` contient des jetons et n'est pas versionné. Les jetons
expirent après `JWT_ACCES_DUREE_S` (15 min) : relancer `charge:preparer` avant chaque série.

## Repartir de zéro

Ne pas utiliser `docker compose down -v` : la commande supprime aussi le volume
`grand-taxi-osrmdata`, et il faudrait refaire la carte OSRM (`.\osrm\preparer.ps1`). Les commandes
ci-dessous se lancent depuis la racine du dépôt, dans l'ordre. La restauration a
été essayée dans une base à part. Les étapes 1 à 3 ont été faites en entier le 26/12/2026 : le volume
`grand-taxi-osrmdata` est resté en place et OSRM a répondu sans refaire la carte.

### 1. Sauvegarder la base

```powershell
New-Item -ItemType Directory -Force sauvegardes | Out-Null
$fichier = "grandtaxi-$(Get-Date -Format 'yyyy-MM-dd-HHmm').dump"
docker compose exec -T postgis sh -c 'pg_dump -U $POSTGRES_USER -Fc -f /tmp/base.dump $POSTGRES_DB'
docker compose cp postgis:/tmp/base.dump "sauvegardes/$fichier"
```

Le fichier est écrit dans le conteneur puis copié, parce que la redirection `>` de PowerShell 5.1
abîme un fichier binaire. Avant de continuer, vérifier qu'il existe, qu'il n'est pas vide et qu'il
est lisible :

```powershell
Get-Item "sauvegardes/$fichier" | Select-Object Name, Length
docker compose cp "sauvegardes/$fichier" postgis:/tmp/controle.dump
docker compose exec -T postgis pg_restore --list /tmp/controle.dump
docker compose exec -T postgis rm /tmp/base.dump /tmp/controle.dump
```

`pg_restore --list` doit afficher les tables (`TABLE DATA public reservation`…). En cas d'erreur, ne
rien supprimer. La sauvegarde contient des données personnelles et les empreintes des mots de
passe : `sauvegardes/` et `*.dump` sont dans `.gitignore`, et le fichier ne doit être ni versionné
ni partagé.

### 2. Supprimer la base et l'état Redis, garder la carte

```powershell
docker compose down
docker volume ls --filter name=grand-taxi
docker volume rm grand-taxi_pgdata grand-taxi_redisdata
```

### 3. Recréer une base propre

```powershell
docker compose up -d --build
cd backend
npm run migrer
npm run importer:geojson
npm run creer:admin -- ADMIN
npm run creer:comptes-demo
npm run simulateur -- --historique --debut 2026-09-21 --jours 91 --graine 42
npm run prevision
cd ..
```

Faire ensuite une nouvelle sauvegarde (étape 1). Un commentaire de la migration 012 a été corrigé
juste avant cette recréation, et `npm run migrer` compare l'empreinte de chaque fichier avec celle
notée dans la base. Une sauvegarde faite avant cette correction garde l'ancienne empreinte : elle se
restaure, mais `npm run migrer` la refuse ensuite. La base de test `grandtaxi_test` est dans le même
volume : elle est supprimée aussi, et `npm run test:int` la recrée.

### 4. Restaurer une sauvegarde

La base actuelle est remplacée. L'API est arrêtée pendant l'opération, et Redis est vidé parce que
les positions et les sessions qu'il contient ne correspondent plus à la base : il faut ensuite se
reconnecter dans les apps et le back-office.

```powershell
$fichier = 'grandtaxi-AAAA-MM-JJ-HHMM.dump'    # nom du fichier dans sauvegardes/
docker compose stop backend
docker compose cp "sauvegardes/$fichier" postgis:/tmp/restauration.dump
docker compose exec -T postgis sh -c 'pg_restore --list /tmp/restauration.dump > /dev/null && dropdb -U $POSTGRES_USER --force $POSTGRES_DB && createdb -U $POSTGRES_USER -T template0 $POSTGRES_DB && pg_restore -U $POSTGRES_USER -d $POSTGRES_DB --exit-on-error /tmp/restauration.dump'
docker compose exec -T redis redis-cli FLUSHALL
docker compose exec -T postgis rm /tmp/restauration.dump
docker compose up -d
```

Le fichier est relu avant la suppression de la base : s'il est illisible, la base reste en place.

## Conventions

Branches et messages de commit : voir [docs/conventions-git.md](docs/conventions-git.md).
