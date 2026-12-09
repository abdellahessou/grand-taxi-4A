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
```

Si PowerShell refuse d'exécuter le script (politique d'exécution), lancer à la place :
`powershell -ExecutionPolicy Bypass -File .\osrm\preparer.ps1`

### Résultats attendus

- `docker compose ps` : `postgis`, `redis`, `osrm` et `backend` à l'état `healthy`.
- `npm run migrer` : `Migrations appliquées : 1 extensions-enums, 2 referentiel, 3 exploitation, 4 annexes, 5 motif-annulation` (puis `Base déjà à jour.` si on relance).
- `npm run importer:geojson` : `Import terminé : 4 lignes, 20 arrêts.` La commande peut être relancée sans créer de doublon.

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

## Repartir de zéro

```powershell
docker compose down -v            # supprime aussi les volumes pgdata et redisdata
docker volume rm grand-taxi-osrmdata   # seulement pour refaire la carte OSRM
```

## Conventions

Branches et messages de commit : voir [docs/conventions-git.md](docs/conventions-git.md).
