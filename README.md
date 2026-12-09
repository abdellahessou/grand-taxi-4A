# Grand Taxi Rabat

Plateforme de réservation de places dans les grands taxis intra-ville de Rabat (PFA 5IIR, EMSI Rabat).

| Dossier | Contenu | État |
|---|---|---|
| `backend/` | API NestJS : REST, WebSocket, PostgreSQL + PostGIS, Redis | Partie 4A |
| `simulateur/` | Flotte de taxis virtuels et demandes de clients | Partie 4D |
| `mobile/` | Apps Flutter client et chauffeur (une base, deux flavors) | Étape 5 |
| `backoffice/` | Back-office React | Étape 5 |
| `osrm/` | Préparation de la carte de Rabat pour OSRM | Partie 4A |
| `docs/` | Conventions, textes pour le rapport | |

## Prérequis (Windows)

- Git for Windows
- Docker Desktop (moteur WSL 2), au moins 4 Go de mémoire alloués
- Node.js 24 LTS (`node -v` doit afficher v24.x)

Toutes les commandes ci-dessous se tapent dans PowerShell.

## De git clone à une base remplie

```powershell
git clone <url-du-depot> grand-taxi
cd grand-taxi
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
- `npm run migrer` : `Migrations appliquées : 1 extensions-enums, 2 referentiel, 3 exploitation, 4 annexes, 5 motif-annulation, 6 chauffeur-vehicule` (puis `Base déjà à jour.` si on relance).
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
| `POST /auth/inscription`, `POST /auth/inscription/chauffeur` | public | EF-01, EF-14 |
| `POST /auth/connexion`, `/auth/rafraichir`, `/auth/deconnexion` | public | |
| `GET /admin/chauffeurs?statut=`, `PATCH /admin/{chauffeurs,vehicules,agrements}/:id/statut` | ADMIN | EF-27 |
| `PATCH /admin/utilisateurs/:id/suspension` | ADMIN, SUPPORT | EF-32 |
| `GET /lignes`, `GET /lignes/:id` | connecté | EF-03 |
| `POST /admin/lignes` (GeoJSON), `PATCH /admin/lignes/:id` | ADMIN | EF-28 |
| `POST /services`, `GET /services/courant`, `PATCH /services/courant/ligne`, `POST /services/courant/fin` | CHAUFFEUR | EF-15, EF-23, EF-26 |

Le fichier `backend/requetes.http` déroule le parcours complet (admin, inscription chauffeur,
validation, service, refresh, suspension) avec l'extension VS Code REST Client.

Choix et limites :

- Jeton d'accès JWT de 15 min, refresh token de 30 jours à usage unique (rotation), révocable car
  son identifiant est stocké dans Redis.
- **Suspension** : elle bloque la connexion et supprime les refresh tokens, mais un jeton d'accès
  déjà émis reste valable jusqu'à son expiration, soit 15 min au plus après la suspension. Limite
  acceptée pour garder une vérification des jetons sans accès à la base à chaque requête.
- Les routes `/auth` sont limitées à 5 requêtes par minute et par adresse IP (réponse 429). Le
  compteur est en mémoire : il ne serait pas partagé entre plusieurs instances de l'API.
- Un même véhicule peut être relié à plusieurs chauffeurs (table `chauffeur_vehicule`) ; une
  inscription avec une immatriculation ou un agrément existant relie le chauffeur à l'existant.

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
npm test          # tests unitaires, sans base
npm run test:int  # tests d'intégration contre PostGIS et Redis du docker compose
```

Les tests d'intégration appliquent les migrations, relancent l'import, puis vérifient que la base
refuse une surréservation, un compteur négatif, un second service ouvert et une seconde réservation
active. Ils travaillent dans des transactions annulées : les données de la base ne changent pas.

Les tests de l'API (`api-4b.int-spec.ts`) passent par HTTP : inscription, connexion, rotation du
refresh token, rôles, validation, service, suspension, import de ligne et limite de débit. Les
comptes qu'ils créent ont des numéros aléatoires et sont supprimés à la fin, refresh tokens compris.

## Repartir de zéro

```powershell
docker compose down -v            # supprime aussi les volumes pgdata et redisdata
docker volume rm grand-taxi-osrmdata   # seulement pour refaire la carte OSRM
```

## Conventions

Branches et messages de commit : voir [docs/conventions-git.md](docs/conventions-git.md).
