# Simulateur de flotte (partie 4D-2)

Taxis et clients virtuels qui utilisent l'API comme le feront les apps (D13d, EF-46 à EF-48), un
générateur d'historique pour le module IA et la mesure ENF-03. Le code est en TypeScript, lancé
par tsx depuis `backend/`, avec les dépendances déjà présentes dans l'API (socket.io-client, pg,
ioredis, @nestjs/jwt) : aucune dépendance ajoutée.

## Modes

| Commande (depuis `backend/`)              | Rôle                                                        |
| ----------------------------------------- | ----------------------------------------------------------- |
| `npm run simulateur`                      | Mode direct : taxis et clients virtuels sur l'API en marche |
| `npm run simulateur -- --demo [--absent]` | Scénario de soutenance sur « Agdal → Hay Riad »             |
| `npm run simulateur -- --historique`      | Historique de réservations écrit en base (EF-48)            |
| `npm run simulateur -- --nettoyer`        | Supprime tout ce que le simulateur a créé                   |
| `npm run mesure:temps-reel`               | Mesures ENF-03 et ENF-06 (D14d)                             |

Options :

| Option                  | Défaut                    | Effet                                                |
| ----------------------- | ------------------------- | ---------------------------------------------------- |
| `--taxis-par-ligne N`   | 12                        | Taxis par ligne active (1 à 25), calibré en 4D-2     |
| `--taxis N`             | 12 × nombre de lignes     | Nombre total imposé (1 à 100), remplace le précédent |
| `--clients N`           | 30                        | Clients virtuels (1 à 500)                           |
| `--acceleration X`      | 1                         | Facteur de temps, de ×1 à ×20                        |
| `--duree-min N`         | 30                        | Durée du mode direct, en minutes réelles             |
| `--heure HH:MM`         | 08:00                     | Heure simulée au lancement                           |
| `--acceptation P`       | 0.9                       | Probabilité qu'un chauffeur accepte une demande      |
| `--absence P`           | 0.05                      | Probabilité qu'un client soit absent au point        |
| `--attente-station-s N` | modèle                    | Attente imposée à la station, en secondes simulées   |
| `--jours N`             | 28                        | Historique : nombre de jours                         |
| `--debut AAAA-MM-JJ`    | aujourd'hui moins N jours | Historique : premier jour                            |
| `--graine N`            | 42                        | Graine du générateur pseudo-aléatoire                |
| `--absent`              |                           | Démo : le client ne vient pas (NON_PRESENTE)         |

`mesure:temps-reel` a ses propres options : `--positions N` (200 par défaut),
`--taxis-fond N` (10 par défaut), `--coupures N` (5 par défaut) et `--duree-coupure-s N`
(10 par défaut).

L'API appelée est `API_URL` (par défaut `http://localhost:3000`). `DATABASE_URL`, `REDIS_URL` et
`JWT_SECRET` sont lus dans `../.env`, comme pour les autres scripts.

## Fonctionnement du mode direct

- Les comptes, chauffeurs, agréments et véhicules sont créés en SQL (préfixe `+212699910`),
  comme pour le test de charge, parce que l'inscription est limitée à 5 requêtes par minute (D9a).
  Les services, les positions et toutes les actions passent par l'API.
- Les jetons d'accès sont signés par le simulateur avec `JWT_SECRET`, de la même façon que
  l'API, et renouvelés une minute avant leur expiration. `POST /auth/rafraichir` n'est pas appelé
  pour la même raison de limite de débit ; le rafraîchissement réel est couvert par le test
  d'intégration « expiration du jeton sur le WebSocket ». Après `jeton:expire`, le simulateur
  signe un nouveau jeton et se reconnecte.
- Cette signature directe est réservée au développement et aux tests, sur une base locale. Le
  simulateur, la mesure et `charge:preparer` lisent le secret de signature des jetons de l'API :
  quiconque le détient peut fabriquer un jeton valide pour n'importe quel compte, y compris ADMIN.
  Ne jamais les lancer contre un serveur de production ni copier ce secret hors du `.env` local
  (il n'est ni dans git ni dans `.env.example`). Les apps et le back-office, eux, n'obtiennent
  leurs jetons que par `POST /auth/connexion` et `POST /auth/rafraichir`.
- Au lancement, chaque taxi part d'un point tiré au hasard de sa ligne, avec 3 à 6 places
  occupées. Une flotte qui partirait toute de la station au même instant roulerait ensuite par
  vagues, et les places libres n'apparaîtraient qu'à certains moments (constaté au calibrage).
- Un taxi attend à la station, part plein hors pointe et avec 2 places gardées pour l'app en
  pointe, roule sur le tracé de sa ligne et envoie sa position toutes les 5 s simulées en
  mouvement, toutes les 15 s à l'arrêt (ENF-04, sous le seuil « non à jour » de 20 s d'ENF-05).
  Il ne descend jamais
  sous 1,1 s réelle entre deux positions, car le serveur ignore une position arrivée moins de 1 s
  après la précédente : au-delà de ×4, une position couvre donc plus de 5 s simulées.
- Il s'arrête exactement sur les arrêts, les points de prise en charge et les points de dépose,
  pour que la détection (100 m) fonctionne même à ×20. Aux arrêts, des passagers hors app
  descendent (0 à 2) et montent (0 ou 1) par `PATCH /services/courant/places`.
- Il accepte une demande avec la probabilité `--acceptation`, après 3 à 8 s simulées (bornées
  entre 1 et 20 s réelles, car une demande expire au bout de 30 s réelles). Client présent : prise
  en charge après 10 s ; client absent : `POST /reservations/:id/absent` jusqu'à ce que le serveur
  l'accepte (120 s réelles). La dépose est détectée par le serveur.
- Au terminus, les passagers hors app descendent et le taxi passe sur la ligne retour.
- Les clients font des demandes selon un processus de Poisson par ligne, au taux de l'heure
  simulée. Chacun cherche (`POST /recherches`), réserve le premier taxi à jour et suit sa
  réservation par le WebSocket.
- À la fin (durée écoulée ou Ctrl+C), les clients annulent ce qui n'est pas à bord, les taxis
  déposent leurs passagers et ferment leur service, puis le bilan s'affiche. Les données restent
  en base jusqu'au prochain lancement ou à `--nettoyer`.

Les délais fixés par le serveur ne sont pas accélérés : expiration d'une demande (30 s), attente
avant « client absent » (120 s), seuils ENF-05 (20 s et 60 s).

## Mode historique

Il écrit directement dans PostgreSQL des services fermés et des réservations à leur état final,
avec leurs transitions (diagramme 03), sur `--jours` jours. L'API n'est pas nécessaire. Préfixe
`+212699911` : le mode direct ne l'efface pas, une nouvelle génération le remplace. L'heure
légale est GMT depuis le 20/09/2026 (décret n° 2.26.530) : l'heure locale est l'heure UTC, et une
période qui commence avant cette date est refusée. Requête de départ pour le module IA (demandes
par ligne et par heure locale) :

```sql
SELECT l.nom AS ligne,
       date_trunc('hour', r.demandee_le AT TIME ZONE 'UTC') AS heure,
       count(*) AS demandes
  FROM reservation r
  JOIN service_taxi s ON s.id = r.service_id
  JOIN ligne l ON l.id = s.ligne_id
  JOIN chauffeur ch ON ch.id = s.chauffeur_id
  JOIN utilisateur u ON u.id = ch.utilisateur_id
 WHERE u.telephone LIKE '+212699911%'
 GROUP BY 1, 2
 ORDER BY 1, 2;
```

## Hypothèses de simulation

Toutes les valeurs ci-dessous sont des hypothèses, pas des résultats de l'étude de terrain. Elles
sont dans `modele.ts` pour être recalibrées.

| Hypothèse                                    | Valeur                                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Heures de pointe (HR-7, à confirmer)         | 07:30–09:30 et 17:30–19:30                                                                                            |
| Vitesse sur la ligne                         | 20–30 km/h en pointe, 25–40 km/h hors pointe                                                                          |
| Attente à la station (remarques terrain C07) | 3–5 min en pointe, 20–30 min en heure creuse                                                                          |
| Départ de la station                         | plein hors pointe (indication des GeoJSON) ; 2 places gardées pour l'app en pointe (choix 4D-2, à valider)            |
| Démarrage du mode direct                     | chaque taxi à un point au hasard de sa ligne, 3 à 6 places occupées                                                   |
| Taxis par ligne                              | 12 (calibré : moins de 30 % de recherches sans taxi en pointe, voir `docs/rapport/resultats-4d.md`)                   |
| Arrêt intermédiaire                          | 20 s, 0 à 2 descentes et 0 ou 1 montée hors app                                                                       |
| Demandes par ligne                           | 4/h de 06:00 à 22:00, 0,5/h la nuit ; ×3 en pointe en semaine ; ×0,6 le samedi ; ×0,4 le dimanche et les jours fériés |
| Jours fériés                                 | nationaux à date fixe ; fêtes religieuses non couvertes                                                               |
| Trajet d'un client                           | prise en charge entre 15 % et 60 % du tracé, dépose au moins 1000 m plus loin                                         |
| Places demandées                             | 1 (70 %), 2 (20 %) ou 3 (10 %)                                                                                        |
| Issues dans l'historique                     | 71 % TERMINEE, 10 % REFUSEE, 10 % EXPIREE, 5 % ANNULEE, 4 % NON_PRESENTE                                              |
| Historique                                   | GMT toute l'année (décret n° 2.26.530), à partir du 20/09/2026 ; aucun service entre 01:00 et 05:00                   |

## Mesures ENF-03 et ENF-06

ENF-03 : un taxi mesuré envoie `--positions` positions toutes les 1,1 s, pendant que
`--taxis-fond` autres taxis en envoient au même rythme. Un client qui a une réservation acceptée
sur ce taxi reçoit `taxi:position` ; le délai est l'heure de réception moins l'heure d'envoi. Le
script affiche le minimum, la médiane, le p95 et le maximum.

ENF-06 : le même client passe ensuite par un relais TCP local (module `node:net`). Le script
coupe ce relais `--coupures` fois pendant `--duree-coupure-s` secondes, puis le rétablit. Pour
chaque coupure, il affiche le délai entre le retour du réseau et la reconnexion, puis le délai
jusqu'au premier `taxi:position` reçu (le serveur a rattaché le client au taxi : état retrouvé).

Le script sort avec le code 1 si le p95 d'ENF-03 atteint 3 s, si moins de 95 % des positions
arrivent, ou si un état retrouvé prend 10 s ou plus. Ses
comptes (`+21269992`) sont supprimés à la fin.
