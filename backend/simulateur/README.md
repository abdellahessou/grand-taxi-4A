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
| `npm run demo:notifications -- --scenario S` | Un seul émulateur, l'autre rôle est simulé (voir plus bas) |
| `npm run simulateur -- --historique`      | Historique de réservations écrit en base (EF-48)            |
| `npm run simulateur -- --nettoyer`        | Supprime tout ce que le simulateur a créé                   |
| `npm run mesure:temps-reel`               | Mesures ENF-03 et ENF-06 (D14d)                             |
| `npm run simulateur:paires -- a.json s.json` | Comparaison par paires app / signe (6-0)                 |
| `npm run mesure:classement`               | Sonde du classement, pendant une simulation (6-C)           |

Scénarios de `demo:notifications`, lancés par `scripts/demo/lancer-demo.ps1` :

| Scénario                | Dans l'app                          | Joué par le simulateur                                  |
| ----------------------- | ----------------------------------- | ------------------------------------------------------- |
| `client`                | le client réserve                   | un taxi accepte et fait la course                       |
| `chauffeur`             | le chauffeur accepte                | un client envoie une demande                            |
| `proposition-client`    | le client cherche un taxi et répond | un taxi propose, puis fait la course après un Oui       |
| `proposition-chauffeur` | le chauffeur touche PROPOSER        | trois clients attendent, le choisi accepte ; le GPS roule |

Options :

| Option                  | Défaut                    | Effet                                                |
| ----------------------- | ------------------------- | ---------------------------------------------------- |
| `--taxis-par-ligne N`   | 8                         | Taxis par ligne active (1 à 25), calibré en 6-0      |
| `--taxis N`             | 8 × nombre de lignes      | Nombre total imposé (1 à 100), remplace le précédent |
| `--clients N`           | 30                        | Clients virtuels (1 à 500)                           |
| `--acceleration X`      | 1                         | Facteur de temps, de ×1 à ×20                        |
| `--duree-min N`         | 30                        | Durée du mode direct, en minutes réelles             |
| `--heure HH:MM`         | 08:00                     | Heure simulée au lancement                           |
| `--acceptation P`       | 0.9                       | Probabilité qu'un chauffeur accepte une demande      |
| `--absence P`           | 0.05                      | Probabilité qu'un client soit absent au point        |
| `--attente-station-s N` | modèle                    | Attente imposée à la station, en secondes simulées   |
| `--jours N`             | 28                        | Historique : nombre de jours                         |
| `--debut AAAA-MM-JJ`    | aujourd'hui moins N jours | Historique : premier jour                            |
| `--date AAAA-MM-JJ`     | aujourd'hui               | Mode direct : jour simulé (semaine, fériés, pointes) |
| `--graine N`            | 42                        | Graine du générateur pseudo-aléatoire                |
| `--absent`              |                           | Démo : le client ne vient pas (NON_PRESENTE)         |
| `--mode app\|signe`     | app                       | Clients qui réservent par l'app, ou qui font signe (6-0) |
| `--places-gardees N`    | 0                         | Places gardées au départ en pointe (2 : scénario HR-11 écarté) |
| `--sortie fichier.json` |                           | Écrit le bilan et chaque demande en JSON (6-0)       |
| `--hors-corridor P`     | 0                         | 6-C : part des destinations tirées entre 300 et 500 m du tracé (HR-23) |
| `--choix premier`       | meme-ligne                | 6-C : le client prend le premier taxi du classement (mesure V1 / V2) |
| `--deviation N`         | 0                         | 6-C : déviations par heure simulée sur toute la flotte (RM-16) |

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
- Un taxi attend à la station puis part plein (6-0 : l'encadrant a rejeté HR-11, les clients de
  la station passent en premier ; `--places-gardees 2` rejoue le scénario écarté), roule sur le tracé de sa ligne et envoie sa position toutes les 5 s simulées en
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
- Les demandes suivent un processus de Poisson par ligne, au taux de l'heure simulée. Elles sont
  planifiées au lancement avec leur propre générateur (graine + 1) : deux simulations lancées avec
  la même graine, l'une en `--mode app`, l'autre en `--mode signe`, jouent les mêmes demandes aux
  mêmes instants. Chaque demande est confiée au premier client virtuel libre (sinon elle est
  comptée « sans client libre »).
- `--mode app` : le client cherche (`POST /recherches`), réserve le premier taxi à jour et suit sa
  réservation par le WebSocket. Sans taxi, ou après un refus ou une expiration, il relance toutes
  les 30 s simulées et abandonne après 30 min.
- `--mode signe` : le client attend au bord de la ligne. Le premier taxi qui passe devant lui avec
  assez de places s'arrête, le prend (compteur +1 par place) et le dépose à sa destination ; les
  taxis qui passent sans assez de places sont comptés (« taxis pleins vus »). Il abandonne lui
  aussi après 30 min.
- Mesure 6-0 : sur les demandes faites au moins 30 min avant la fin, le bilan donne l'attente
  (de la demande à la montée) en moyenne, médiane et p90, le taux d'abandon, les taxis pleins vus
  (signe) et l'écart entre l'ETA annoncée et l'arrivée (app). Les clients absents sont exclus
  dans les deux modes.
- À la fin (durée écoulée ou Ctrl+C), les clients annulent ce qui n'est pas à bord, les taxis
  déposent leurs passagers et ferment leur service, puis le bilan s'affiche. Les données restent
  en base jusqu'au prochain lancement ou à `--nettoyer`.

Les délais fixés par le serveur ne sont pas accélérés : expiration d'une demande (30 s), attente
avant « client absent » (120 s), seuils ENF-05 (20 s et 60 s).

## Mesures de la partie 6-C

- Destinations hors corridor (HR-23, hypothèse de simulation) : avec `--hors-corridor 0.2`, une
  demande sur cinq a sa destination à 300 à 500 m du tracé de la ligne du client,
  perpendiculairement au point de dépose. Le tirage a son propre générateur (graine + 2) : les
  demandes de 6-0 ne changent pas pour une même graine.
- Classement : l'API lit `CLASSEMENT=v1|v2` et `POIDS_CLASSEMENT=attente,aBord,marche` au
  démarrage (variables réservées aux mesures). Le bilan donne le temps porte-à-porte des
  clients servis (attente ou marche jusqu'à la montée, la plus longue des deux, plus le temps à
  bord et la marche après la dépose, à 1,2 m/s), la part des trajets croisés, la marche moyenne
  et la part des recherches où le premier taxi n'est pas celui du classement V1.
- Déviations (RM-16) : un taxi tiré au hasard quitte le tracé (500 m de côté, rejoint 1,5 km
  plus loin), seulement sans client de l'app en cours. Le détour est géométrique, faute d'OSRM
  dans l'environnement de mesure. Le seuil `deviation_s` est en temps réel : à ×20, un détour
  dure moins de 30 s réelles et n'est pas détecté. La mesure du délai de détection se fait donc
  à ×1. Hors déviation jouée, toute position déclarée hors tracé et toute entrée en déviation
  sont comptées comme fausses alertes.
- Sonde du classement : `npm run mesure:classement -- --tours 10 --pause-s 60`, pendant qu'une
  simulation tourne. Elle lance 80 recherches par tour et reclasse chaque liste reçue avec V1 et
  trois jeux de poids. Tous les jeux voient les mêmes candidats, ce que deux simulations jumelles ne
  garantissent pas. L'API doit tourner en `CLASSEMENT=v2`.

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
| Départ de la station                         | plein (HR-11 rejetée par l'encadrant) ; `--places-gardees` pour rejouer le scénario écarté                            |
| Démarrage du mode direct                     | chaque taxi à un point au hasard de sa ligne, 3 à 6 places occupées                                                   |
| Taxis par ligne                              | 8 (calibré en 6-0 sur l'attente au bord de la route de l'étude simulée, voir `docs/rapport/resultats-6-0.md`)         |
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
