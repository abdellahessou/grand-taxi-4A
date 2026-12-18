# Résultats de la partie 4D : temps réel et simulateur

Ce fichier rassemble les mesures et les essais de la partie 4D qui servent au rapport : le délai de diffusion des positions (ENF-03), la couverture de ENF-05 et ENF-06, le scénario de démonstration, une simulation de flotte et l'historique généré pour le module IA. Les valeurs du simulateur (vitesses, taux de demande, attentes, issues des demandes) sont des hypothèses de simulation, réunies dans `backend/simulateur/modele.ts`. Aucune ne vient de l'étude de terrain.

## 1. ENF-03 : délai d'une position jusqu'au client

### Protocole

ENF-03 demande un p95 inférieur à 3 s entre l'envoi d'une position par l'app chauffeur et son affichage chez le client, sur un réseau normal. Le script `npm run mesure:temps-reel` mesure la partie serveur de ce chemin.

Un taxi mesuré a une réservation acceptée par un client connecté au WebSocket, qui suit donc ce taxi. Dix autres taxis envoient eux aussi une position toutes les 1,1 s sur les quatre lignes, pour que le serveur ne traite pas un flux unique. Le taxi mesuré fait des allers-retours entre 200 et 700 m de la station, loin du point de prise en charge : aucune transition ne se déclenche pendant la mesure. Chaque position porte l'heure d'envoi, et le client calcule le délai à la réception de `taxi:position`. Ce délai comprend la validation, la requête PostGIS, l'écriture dans Redis, la publication pub/sub et l'envoi socket.io. L'émetteur et le client tournent sur la même machine, avec la même horloge.

### Résultats (machines décrites en section 6)

| Machine et exécution | Positions envoyées | Reçues | Min | Médiane | p95 | Max |
|---|---|---|---|---|---|---|
| Développement, `--positions 100` | 100 | 100 | 4 ms | 7 ms | 10 ms | 16 ms |
| Développement, par défaut (200) | 200 | 200 | 3 ms | 6 ms | 9 ms | 14 ms |
| Machine de l'étudiant, par défaut (200) | 200 | 200 | 7 ms | 11 ms | 15 ms | 22 ms |
| Machine de l'étudiant, par défaut (200), après les corrections de 4D-2 | 200 | 200 | 6 ms | 9 ms | 13 ms | 120 ms |

| Machine | p95 | ENF-03 |
|---|---|---|
| Environnement de développement (section 6) | 9 ms | respectée |
| Machine de l'étudiant (Windows, Docker Desktop) | 15 ms, puis 13 ms | respectée |

### Lecture et limites

Le p95 est de 9 ms dans l'environnement de développement et de 13 à 15 ms sur la machine de l'étudiant, très loin des 3 s dans les deux cas. La seconde exécution sur la machine de l'étudiant a un pic isolé à 120 ms, sans effet sur le p95. Ce chiffre ne couvre pas tout ENF-03 :

- il n'y a pas de réseau mobile entre le téléphone et l'API, alors que c'est là que se jouera l'essentiel du délai réel (3G/4G, changement d'antenne) ;
- l'affichage dans l'app Flutter n'est pas compris ; il sera mesuré avec les apps (S8 à S10) ;
- une seule instance de l'API tourne, avec 11 taxis. Le passage par deux instances est vérifié par un test d'intégration, mais pas chronométré.

La mesure montre surtout que le serveur ne consomme presque rien du budget de 3 s. Le reste dépendra du réseau.

## 2. ENF-05 et ENF-06

ENF-05 (taxi « non à jour » après 20 s sans position, retiré après 60 s) est couvert par le test d'intégration « non à jour à 20 s, avertissement et retrait à 60 s, annulation SYSTEME à 180 s » de `temps-reel-4d.int-spec.ts`. Les seuils viennent de la table `parametre` (migration 008).

ENF-06 demande une reconnexion automatique moins de 10 s après le retour du réseau. Deux tests d'intégration vérifient le comportement : « reconnexion : le client retrouve la salle du taxi et la dernière position » et « ferme la connexion à l'expiration ; le client se reconnecte avec un jeton rafraîchi ». Le délai est mesuré par la seconde partie de `npm run mesure:temps-reel`.

Protocole. Le client qui suit le taxi mesuré passe par un relais TCP local écrit avec le module `node:net`. Couper le réseau revient à fermer toutes les connexions du relais et à refuser les nouvelles pendant 10 s. Pendant ce temps, socket.io réessaie avec son attente progressive (1 s, puis jusqu'à 4 s, avec une part de hasard). Au retour du réseau, on chronomètre deux délais : jusqu'à la reconnexion (événement `connect`), puis jusqu'au premier `taxi:position` reçu. Ce second délai est celui de l'état retrouvé : le serveur a rattaché le client à la salle du taxi. Le taxi continue d'envoyer sa position pendant les coupures, sinon la surveillance (ENF-05) le retirerait.

Résultats (`npm run mesure:temps-reel`, 5 coupures de 10 s) :

| Coupure | Reconnexion (dév.) | État retrouvé (dév.) | Reconnexion (étudiant) | État retrouvé (étudiant) |
|---|---|---|---|---|
| 1 | 1 840 ms | 1 882 ms | 954 ms | 955 ms |
| 2 | 1 249 ms | 1 292 ms | 520 ms | 521 ms |
| 3 | 2 707 ms | 2 749 ms | 2 362 ms | 2 363 ms |
| 4 | 390 ms | 434 ms | 709 ms | 710 ms |
| 5 | 775 ms | 816 ms | 788 ms | 789 ms |

| Machine | Médiane (état retrouvé) | Maximum | ENF-06 (< 10 s) |
|---|---|---|---|
| Environnement de développement | 1 292 ms | 2 749 ms | respectée |
| Machine de l'étudiant | 789 ms | 2 363 ms | respectée |

Le délai dépend surtout de l'attente progressive du client : au retour du réseau, socket.io attend la fin de son délai en cours avant de réessayer. Une fois connecté, l'état revient en une quarantaine de millisecondes dans l'environnement de développement et en 1 ms sur la machine de l'étudiant. Pendant cette mesure, une simulation de flotte tournait en même temps sur la même API pendant les premières minutes ; la mesure ENF-03 de cette exécution n'est donc pas reprise ici. Comme pour ENF-03, la coupure est simulée sur la machine : un vrai réseau mobile ajoutera le temps de rétablir la connexion radio.

## 3. Scénario de démonstration

Commande : `npm run simulateur -- --demo --acceleration 10`, sur « Agdal → Hay Riad ». Le taxi part avec 2 places occupées ; le client cherche de l'arrêt 2 (Avenue Ibn Sina) à l'arrêt 4 (Avenue Annakhil), soit de 912 m à 5231 m sur la ligne, et réserve 1 place. Le temps est indiqué en secondes réelles depuis le lancement.

| Étape | Présent (dév.) | Présent (étudiant) | Absent (dév.) | Absent (étudiant) |
|---|---|---|---|---|
| Taxi à plus de 300 m de la station | 2,6 s | 2,8 s | 2,5 s | 2,6 s |
| Recherche : ETA et source | 60 s, `osrm` | 61 s, `osrm` | 60 s, `osrm` | 61 s, `osrm` |
| DEMANDEE | 3,0 s | 3,0 s | 2,6 s | 2,6 s |
| ACCEPTEE | 4,0 s | 4,0 s | 3,6 s | 3,6 s |
| EN_APPROCHE | 4,6 s | 4,9 s | 4,5 s | 4,6 s |
| Taxi au point de prise en charge (`taxi:au-point`) | 11,2 s | 11,5 s | 11,2 s | 11,2 s |
| A_BORD | 13,4 s | 13,7 s | | |
| NON_PRESENTE | | | 133,6 s | 133,9 s |
| TERMINEE (dépose détectée, acteur SYSTEME) | 81,3 s | 81,6 s | | |
| Positions reçues par le client pendant le suivi | 10 | 10 | 34 | 34 |
| Code de sortie | 0 | 0 | 0 | 0 |

« dév. » : environnement de développement ; « étudiant » : machine de l'étudiant (section 6).

Points à noter :

- Dans l'environnement de développement, OSRM est remplacé par un petit serveur de test qui répond 60 s à toute requête `/table` : la valeur `osrm` y prouve seulement que l'API a pris l'ETA d'OSRM et non le repli le long du tracé. Sur la machine de l'étudiant, avec la carte OSRM de Rabat, l'ETA vaut 61 s pour un taxi à 323 m de la station et un client à l'arrêt 2 (912 m sur la ligne). Le repli le long du tracé à 20 km/h donnait 118 s pour la même situation.
- Lancée contre une API sans OSRM, la démo s'arrête avec le message « l'ETA vient du repli le long du tracé, pas d'OSRM » et le code de sortie 1 (ETA de repli : 118 s).
- Le marquage « client absent » arrive 122 s après l'arrivée au point, même en ×10 : l'attente de 120 s (RM-07) est vérifiée par le serveur en temps réel.
- Relancée sur la machine de l'étudiant après les corrections de 4D-2, la démo « présent » passe par les mêmes étapes : ETA 61 s (`osrm`), A_BORD à 13,5 s, TERMINEE à 82,6 s, 10 positions reçues.

## 4. Simulation de flotte et calibrage du nombre de taxis

### Première simulation (avant calibrage)

Commande : `npm run simulateur -- --acceleration 20 --duree-min 4 --heure 07:30`, avec l'ancien défaut de 10 taxis sur les 4 lignes et 30 clients, soit 81 min simulées à partir de 07:30, en pleine pointe du matin (HR-7).

| Mesure | Valeur |
|---|---|
| Positions envoyées | 2 014, aucune ignorée par le serveur |
| Passagers hors app | 232 montées, 181 descentes |
| Demandes de clients | 58 |
| Recherches sans taxi disponible | 48 |
| Réservations refusées à la création (409 ou 400) | 0 |
| Source de l'ETA du taxi choisi | `osrm` 10, `trace` 0 |
| Réservations TERMINEE | 8 |
| NON_PRESENTE (client absent, 2 min d'attente réelle) | 1 |
| ANNULEE (client encore en attente à l'arrêt de la simulation) | 1 |

À la fin, les 10 services étaient fermés et aucune place réservée ne restait sur un service : les compteurs reviennent à l'équilibre. Les logs de l'API ne contiennent aucune erreur. En revanche, 48 recherches sur 58 (83 %) n'ont trouvé aucun taxi.

### Calibrage HR-11 : un scénario écarté par l'encadrant

Cette partie garde la trace d'un calibrage fait à l'étape 4 sur l'hypothèse HR-11 du CDC : en heure de pointe, le taxi quitte la station avec 2 places gardées pour l'app au lieu de partir plein. L'encadrant a rejeté cette hypothèse : « Non, la priorité est toujours pour les clients de la station. Si le taxi est plein, le client qui n'est pas à la station doit attendre qu'un taxi soit libre sur le trajet pour le commander. » Les essais 5 à 7 décrivent donc un fonctionnement qui n'existe pas à Rabat, et le défaut du simulateur qui en découle (2 places gardées, 12 taxis par ligne) est à reprendre (plan 6-0).

L'objectif « moins de 30 % de recherches sans taxi en heure de pointe » est retiré. Il supposait que l'app pouvait faire baisser ce taux, alors que l'app ne crée aucune place : un taxi plein reste plein, que le client ait l'app ou non. Ce qu'elle apporte au client hors station, c'est l'information. Il sait quels taxis ont une place libre sur son trajet et quand ils arrivent, au lieu de faire signe à des taxis pleins. La part de recherches sans taxi dépend surtout du nombre de places qui se libèrent en route, donc des descentes hors app, et elle ne mesure pas ce que l'app apporte.

Les essais sont gardés tels qu'ils ont été mesurés. Le simulateur compte à part les demandes faites entre 07:30 et 09:30 (HR-7). Sauf mention contraire, chaque essai part de 07:00 (30 min de mise en route), en ×20, avec 30 clients et la graine 42.

| Essai | Taxis | Position au lancement | Départ de la station en pointe | Sans taxi en pointe |
|---|---|---|---|---|
| 1 (07:00 à 09:20 simulées) | 20 (5 par ligne) | tous à la station | plein | 86 / 105 (82 %) |
| 2 (07:00 à 09:20 simulées) | 48 (12 par ligne) | tous à la station | plein | 57 / 106 (54 %) |
| 3 | 32 (8 par ligne) | point au hasard de la ligne | plein | 64 / 94 (68 %) |
| 4 | 96 (24 par ligne) | point au hasard de la ligne | plein | 41 / 90 (46 %) |
| 5 | 32 (8 par ligne) | point au hasard de la ligne | 2 places gardées (toute la journée) | 25 / 110 (23 %) |
| 6 | 32 (8 par ligne) | point au hasard de la ligne | 2 places gardées en pointe seulement | 38 / 110 (35 %) |
| 7, défaut de l'étape 4 (écarté) | 48 (12 par ligne) | point au hasard de la ligne | 2 places gardées en pointe seulement | 18 / 107 (17 %) |
| 7, machine de l'étudiant | 48 (12 par ligne) | point au hasard de la ligne | 2 places gardées en pointe seulement | 19 / 106 (18 %) |

L'essai 1 couvre 07:00 à 09:20 ; seules les demandes de 07:30 à 09:20 comptent dans la dernière colonne.

Sur la machine de l'étudiant, l'essai 7 a été relancé avec `npm run simulateur -- --acceleration 20 --duree-min 8 --heure 07:00` (162 min simulées). Il donne 19 recherches sans taxi sur 106 en pointe (18 %) et 23 sur 115 sur toute la simulation, avec 20 709 positions envoyées (aucune ignorée), 78 réservations TERMINEE, 7 REFUSEE, 4 NON_PRESENTE, 2 ANNULEE, une réservation refusée à la création (409 ou 400) et 92 ETA venant d'OSRM. L'écart avec l'environnement de développement (17 %) vient de ce que la graine fixe seulement les tirages du simulateur : les ETA viennent du vrai OSRM sur la machine de l'étudiant et du serveur de test en développement, et les temps de réponse réels changent l'ordre des événements.

Trois constats, valables dans ce scénario :

- Quand tous les taxis partent de la station au même instant, ils roulent ensuite par vagues. Sur l'essai 2, la part de recherches sans taxi passe de 23 % à 80 % d'une tranche de 20 min à l'autre. Le simulateur place donc maintenant chaque taxi à un point tiré au hasard de sa ligne au lancement, avec 3 à 6 places occupées.
- Avec un départ plein, multiplier les taxis par trois (essais 3 et 4) ne fait baisser la part sans taxi que de 68 % à 46 %. Un taxi qui part plein n'a de place qu'après les descentes aux arrêts, alors que les clients simulés attendent dans la première moitié de la ligne (entre 15 % et 60 % du tracé). Les taxis qui passent devant eux sont donc presque tous pleins.
- Garder 2 places pour l'app au départ en pointe faisait baisser la part sans taxi (règle `placesGardeesDepart` de `modele.ts`). L'encadrant a rejeté cette règle (HR-11) : à la station, les clients présents passent en premier et le taxi part plein. Gardées toute la journée (essai 5), ces 2 places suffisent avec 8 taxis par ligne. Gardées seulement en pointe (essais 6 et 7, code livré), elles ne suffisent pas avec 8 taxis : les taxis partis pleins juste avant 07:30 roulent encore au début de la pointe, et entre 07:30 et 07:40 presque toutes les recherches échouent. Avec 12 taxis par ligne, la part tombe à 17 % sur toute la pointe (18 % sur la machine de l'étudiant), et à environ 10 % entre 08:00 et 09:20 (7 sur 72).

Le code livré à l'étape 4 a pour défaut 12 taxis par ligne (48 sur les 4 lignes), avec 2 places gardées au départ en pointe. Depuis la réponse de l'encadrant, ce calibrage est à refaire avec un départ plein (`placesGardeesDepart` = 0). Avec un départ plein, même 24 taxis par ligne laissent 46 % de recherches sans taxi (essai 4) : ce chiffre décrit le manque de places en pointe, que l'app ne peut pas combler. Le nouveau calibrage cherchera un nombre de taxis réaliste, et la mesure portera sur le temps d'attente du client hors station avec l'app, comparé à celui d'un client qui fait signe au hasard (plan 6-0). Les 30 clients peuvent aussi freiner la demande : un client qui a déjà une réservation en cours ne fait pas de nouvelle demande.

## 5. Historique pour le module IA (EF-48)

Les réservations sont écrites directement dans PostgreSQL, sans passer par l'API. Deux générations de 28 jours avec la graine 42 : la première avec `--debut 2026-11-02` dans l'environnement de développement, la seconde sans `--debut` sur la machine de l'étudiant (les 28 jours qui précèdent la date du lancement). Les périodes diffèrent, donc les chiffres aussi.

| Mesure | Développement | Machine de l'étudiant |
|---|---|---|
| Période | du 02/11/2026 au 29/11/2026 | du 13/11/2026 au 10/12/2026 |
| Réservations (30 clients ; mêmes totaux avec 10 ou 48 taxis) | 8 318 | 8 505 |
| TERMINEE | 5 955 | 6 120 |
| EXPIREE | 825 | 832 |
| REFUSEE | 805 | 789 |
| ANNULEE | 392 | 441 |
| NON_PRESENTE | 341 | 323 |
| Par ligne | de 2 058 à 2 100 | de 2 084 à 2 156 |
| Durée de génération | 1,2 s | 2,7 s |

Réservations par heure, toutes lignes confondues, cumulées sur les quatre mardis et les quatre dimanches de la première période :

| Heure | 06 h | 07 h | 08 h | 09 h | 11 h | 15 h | 17 h | 18 h | 19 h | 21 h |
|---|---|---|---|---|---|---|---|---|---|---|
| Mardi | 74 | 134 | 194 | 131 | 80 | 60 | 138 | 155 | 125 | 60 |
| Dimanche | 20 | 22 | 27 | 25 | 27 | 35 | 29 | 31 | 20 | 20 |

Les pointes du matin et de la sortie des bureaux sont visibles en semaine ; le dimanche reste plat, comme le prévoit le modèle. Le 18 novembre (Fête de l'Indépendance) est traité comme un dimanche.

Limites de ces données :

- elles reproduisent le modèle et rien d'autre : un modèle de prévision entraîné dessus retrouvera les règles du simulateur. L'intérêt est de tester la démarche, la métrique et l'intégration, comme le demande le sujet ;
- les fêtes religieuses (Aïd al-Fitr, Aïd al-Adha, 1er Moharram, Aïd al-Mawlid) ne sont pas dans la liste des jours fériés, car leur date change chaque année ;
- l'heure légale est GMT (UTC+0) toute l'année, sans changement pendant le ramadan, comme le fixe le décret n° 2.26.530 depuis le 20 septembre 2026. Le générateur écrit donc l'heure locale directement en UTC et refuse une période qui commence avant cette date. La première version supposait GMT+1 : ses horodatages étaient écrits une heure trop tôt. L'historique a été régénéré après la correction ; les totaux et la répartition par heure locale ci-dessus sont inchangés ;
- aucun taxi n'est en service entre 01:00 et 05:00, donc aucune demande n'est générée dans ce créneau ;
- l'occupation des taxis n'est pas rejouée : deux réservations d'un même service peuvent se chevaucher au-delà de 6 places. Seule la demande est exploitée.

## 6. Environnement de mesure

| Élément | Environnement de développement | Machine de l'étudiant |
|---|---|---|
| Date | 11/12/2026 | 11/12/2026 |
| Système | Linux, 4 processeurs, 15 Go de mémoire, conteneurs Docker | Windows, Docker Desktop, AMD Ryzen 7 170 with Radeon Graphics, 20 Go de mémoire, dont 9,6 Go alloués à Docker Desktop |
| API | NestJS compilée (`node dist/main.js`), une instance, Node 24.23.0 (image `node:24.23.0-bookworm-slim`) | NestJS dans Docker (`docker compose up -d --build backend`), une instance, image `node:24.23.0-alpine` |
| Simulateur | tsx, sur la même machine | tsx, PowerShell, sur la même machine |
| PostgreSQL + PostGIS | image `postgis/postgis:18-3.7` | image `postgis/postgis:18-3.7` |
| Redis | image `redis:8.8.6-alpine` | image `redis:8.8.6-alpine` |
| OSRM | serveur de test (durée fixe de 60 s) | OSRM v26.11.0, carte de Rabat |
| Réseau | `--network host`, tout sur la même machine | tout sur la même machine |

Sur la machine de l'étudiant, le même jour, les tests ont donné 214 tests unitaires (216 après les corrections de 4D-2, en 5,2 s) et 91 tests d'intégration réussis, et ENF-01 0 surréservation sur 100 essais de 50 clients (18,2 s).
