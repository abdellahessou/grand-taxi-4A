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

| Machine | p95 | ENF-03 |
|---|---|---|
| Environnement de développement (section 6) | 9 ms | respectée |
| Machine de l'étudiant (Windows, Docker Desktop) | 15 ms | respectée |

### Lecture et limites

Le p95 est de 9 ms dans l'environnement de développement et de 15 ms sur la machine de l'étudiant, très loin des 3 s dans les deux cas. Ce chiffre ne couvre pas tout ENF-03 :

- il n'y a pas de réseau mobile entre le téléphone et l'API, alors que c'est là que se jouera l'essentiel du délai réel (3G/4G, changement d'antenne) ;
- l'affichage dans l'app Flutter n'est pas compris ; il sera mesuré avec les apps (S8 à S10) ;
- une seule instance de l'API tourne, avec 11 taxis. Le passage par deux instances est vérifié par un test d'intégration, mais pas chronométré.

La mesure montre surtout que le serveur ne consomme presque rien du budget de 3 s. Le reste dépendra du réseau.

## 2. ENF-05 et ENF-06

ENF-05 (taxi « non à jour » après 20 s sans position, retiré après 60 s) est couvert par le test d'intégration « non à jour à 20 s, avertissement et retrait à 60 s, annulation SYSTEME à 180 s » de `temps-reel-4d.int-spec.ts`. Les seuils viennent de la table `parametre` (migration 008).

ENF-06 (reconnexion automatique moins de 10 s après le retour du réseau) n'est couvert qu'en partie. Le test « reconnexion : le client retrouve la salle du taxi et la dernière position » vérifie que l'état est rétabli après une reconnexion. Le test « ferme la connexion à l'expiration ; le client se reconnecte avec un jeton rafraîchi » vérifie le cas du jeton expiré. Le délai lui-même n'est pas chronométré : il dépend du client. Le simulateur se reconnecte avec l'attente progressive de socket.io (1 s, puis jusqu'à 4 s), donc en moins de 5 s en théorie, mais cette valeur n'a pas été mesurée.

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

## 4. Simulation de flotte (mode direct)

Commande : `npm run simulateur -- --acceleration 20 --duree-min 4 --heure 07:30`, avec 10 taxis sur les 4 lignes et 30 clients, soit 81 min simulées à partir de 07:30, en pleine pointe du matin (HR-7).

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

À la fin, les 10 services étaient fermés et aucune place réservée ne restait sur un service : les compteurs reviennent à l'équilibre. Les logs de l'API ne contiennent aucune erreur. Une première exécution avec les mêmes options, avant un changement du tirage du nombre de places, avait donné un résultat voisin (65 demandes, 53 sans taxi, 10 TERMINEE).

La plupart des recherches n'ont trouvé aucun taxi (48 sur 58). Ce résultat découle directement de deux hypothèses : le taxi quitte la station plein (indication des GeoJSON), et il n'y a que deux ou trois taxis par ligne. Une place ne se libère qu'aux arrêts, quand un passager hors app descend. Si l'étude de terrain confirme le départ plein, le taux de réussite d'une réservation dépendra surtout des descentes en route. Il faudra recalibrer ce point avant de tirer des conclusions sur l'appariement (S11 et S12).

## 5. Historique pour le module IA (EF-48)

Les réservations sont écrites directement dans PostgreSQL, sans passer par l'API. Deux générations de 28 jours avec la graine 42 : la première avec `--debut 2026-11-02` dans l'environnement de développement, la seconde sans `--debut` sur la machine de l'étudiant (les 28 jours qui précèdent la date du lancement). Les périodes diffèrent, donc les chiffres aussi.

| Mesure | Développement | Machine de l'étudiant |
|---|---|---|
| Période | du 02/11/2026 au 29/11/2026 | du 13/11/2026 au 10/12/2026 |
| Réservations (10 taxis, 30 clients) | 8 318 | 8 505 |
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
- l'heure légale est GMT+1 toute l'année : le passage à GMT pendant le ramadan n'est pas simulé ;
- aucun taxi n'est en service entre 01:00 et 05:00, donc aucune demande n'est générée dans ce créneau ;
- l'occupation des taxis n'est pas rejouée : deux réservations d'un même service peuvent se chevaucher au-delà de 6 places. Seule la demande est exploitée.

## 6. Environnement de mesure

| Élément | Environnement de développement | Machine de l'étudiant |
|---|---|---|
| Date | 11/12/2026 | 11/12/2026 |
| Système | Linux, 4 processeurs, 15 Go de mémoire, conteneurs Docker | Windows, Docker Desktop ; processeur et mémoire : à compléter |
| API | NestJS compilée (`node dist/main.js`), une instance, Node 24.23.0 (image `node:24.23.0-bookworm-slim`) | une instance, lancée comme décrit dans le README : à préciser |
| Simulateur | tsx, sur la même machine | tsx, PowerShell, sur la même machine |
| PostgreSQL + PostGIS | image `postgis/postgis:18-3.7` | image `postgis/postgis:18-3.7` |
| Redis | image `redis:8.8.6-alpine` | image `redis:8.8.6-alpine` |
| OSRM | serveur de test (durée fixe de 60 s) | OSRM v26.11.0, carte de Rabat |
| Réseau | `--network host`, tout sur la même machine | tout sur la même machine |

Sur la machine de l'étudiant, le même jour, les tests ont donné 214 tests unitaires et 91 tests d'intégration réussis, et ENF-01 0 surréservation sur 100 essais de 50 clients (18,2 s). Pour le rapport, il reste à préciser le processeur, la mémoire et la mémoire allouée à Docker Desktop.
