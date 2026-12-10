# Grand Taxi Rabat

Plateforme de réservation de places dans les grands taxis intra-ville de Rabat (PFA 5IIR, EMSI Rabat).

| Dossier | Contenu | État |
|---|---|---|
| `backend/` | API NestJS : REST, WebSocket, PostgreSQL + PostGIS, Redis | Parties 4A à 4C |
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
- `npm run migrer` : `Migrations appliquées : 1 extensions-enums, 2 referentiel, 3 exploitation, 4 annexes, 5 motif-annulation, 6 chauffeur-vehicule, 7 corridor` (puis `Base déjà à jour.` si on relance).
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
validation, service, refresh, suspension) avec l'extension VS Code REST Client. Le mot de passe admin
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
  inscription avec une immatriculation ou un agrément existant relie le chauffeur à l'existant.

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
du client, attente de 2 min à moins de 100 m), qui arrive avec le temps réel de la partie 4D.
En attendant, la prise en charge, la dépose et ces deux états sont couverts par les tests
d'intégration, qui appellent directement le service.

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

Limites en 4C, levées en 4D : pas de garde « taxi à l'arrêt » sur l'abandon, pas de contrôle « client
devant le taxi », pas d'annulation SYSTEME après 3 min sans position, pas de recherche de candidats.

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
npm run test:concurrence  # ENF-01 : 100 essais de 50 clients sur la dernière place
```

**Base de test séparée.** `test:int` et `test:concurrence` ne touchent jamais la base de
développement : ils utilisent `TEST_DATABASE_URL` (base `grandtaxi_test`, dans le même conteneur
PostGIS) et `TEST_REDIS_URL` (base Redis 1). Avant les tests, Jest crée la base si elle manque,
applique les migrations et importe les lignes. Il refuse de démarrer si le nom de la base ne finit
pas par `_test` ou si la base Redis est la 0.

Les tests d'intégration vérifient que la base refuse une surréservation, un compteur négatif, un
second service ouvert et une seconde réservation active. Ceux de l'API (`api-4b.int-spec.ts`,
`reservations-4c.int-spec.ts`) passent par HTTP : authentification, rôles, service, cycle de vie
complet de la réservation, idempotence, expiration, compteur +1/−1 et concurrence. Les données qu'ils
créent sont supprimées à la fin, refresh tokens et échéances Redis compris.

`npm run test:concurrence` applique ENF-01 tel qu'il est écrit dans le cahier des charges : 100 essais
où 50 clients envoient au même instant une demande pour la dernière place libre. Sortie attendue :

```
ENF-01 : 100 essais x 50 clients en ... s
  surréservations : 0 (attendu : 0)
  essais incorrects : 0 (attendu : 0)
```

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

```powershell
docker compose down -v            # supprime aussi les volumes pgdata et redisdata
docker volume rm grand-taxi-osrmdata   # seulement pour refaire la carte OSRM
```

## Conventions

Branches et messages de commit : voir [docs/conventions-git.md](docs/conventions-git.md).
