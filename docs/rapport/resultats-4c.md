# Résultats de la partie 4C : concurrence et temps de réponse

Ce fichier rassemble les mesures de la partie 4C qui servent au rapport. Deux exigences sont concernées : ENF-01 (aucune surréservation en concurrence) et ENF-02 (temps de réponse d'une demande de réservation).

## 1. ENF-01 et test de mutation

### Protocole

ENF-01 est formulé ainsi dans le cahier des charges : « 0 surréservation sur 100 essais où 50 clients visent en même temps la dernière place ». Le script `npm run test:concurrence` l'applique tel quel. À chaque essai, un taxi de 6 places a 5 places occupées et aucune réservation. 50 clients distincts envoient au même instant une requête HTTP `POST /reservations` pour 1 place sur l'API démarrée. Après l'essai, le script compte les places accordées dans PostgreSQL. Une surréservation est une place accordée au-delà de la seule place libre. Un essai est correct si on obtient exactement une réponse 201, 49 réponses 409, aucune autre réponse, et des compteurs `service_taxi` égaux à la somme des réservations actives.

Pour vérifier que ce test détecte bien une erreur, je l'ai lancé une fois sur un code volontairement cassé (test de mutation). Deux protections ont été retirées en même temps, et seulement dans la base de test :

- le verrou `SELECT ... FOR UPDATE` sur la ligne `service_taxi` dans la création d'une réservation ;
- la contrainte `CHECK service_taxi_places_max` (`places_occupees + places_reservees <= capacite`).

Le code et la contrainte ont été remis en place juste après.

### Résultats

| Version du code | Essais | Clients par essai | Surréservations | Essais incorrects |
|---|---|---|---|---|
| Verrou et CHECK retirés (mutation) | 10 | 50 | 86 | 10 |
| Verrou et CHECK en place | 100 | 50 | 0 | 0 |

Sans les protections, chaque essai est faux et le taxi accorde en moyenne 8,6 places de trop pour une seule place libre. Avec les protections, ENF-01 est respecté sur les 100 essais. La série complète a pris 7,8 s dans l'environnement décrit en section 3, et elle a aussi donné 0 surréservation sur la machine de l'étudiant.

### Limite

La mutation retire les deux protections ensemble. Le cas où seul le verrou est retiré, et où le CHECK resterait seul pour bloquer l'écriture en trop, n'a pas été mesuré.

## 2. ENF-02 : test de charge k6

### Conditions

| Paramètre | Valeur |
|---|---|
| Outil | k6 v2.4.0, image Docker `grafana/k6:2.4.0` |
| Scénario | `backend/charge/reservation.js`, exécuteur `constant-vus` |
| Clients virtuels | 50, en continu |
| Taxis en service | 10, répartis sur les 4 lignes, capacité 6, aucune place occupée au départ |
| Durée | 1 min |
| Boucle d'un client | `POST /reservations` (1 place), `POST /reservations/:id/accepter` par le chauffeur du taxi, `POST /reservations/:id/annuler`, puis pause de 1 s |
| Seuils | p95 < 500 ms sur `reserver` et sur `accepter` ; plus de 99 % de réponses attendues |
| API | NestJS compilée (`node dist/main.js`), une seule instance, Node 24 |
| Base et cache | PostGIS 18-3.7 et Redis 8.8.6 dans des conteneurs Docker sur la même machine |

### Résultats (environnement de développement, voir section 3)

| Mesure | `reserver` | `accepter` | Toutes requêtes |
|---|---|---|---|
| Requêtes | 2 950 | 2 950 | 8 850 |
| Moyenne | 11,48 ms | 8,04 ms | 8,72 ms |
| Médiane | 6,52 ms | 5,52 ms | 5,56 ms |
| p90 | 13,78 ms | 11,91 ms | 12,27 ms |
| p95 | 22,04 ms | 21,48 ms | 20,22 ms |
| Maximum | 287,98 ms | 123,2 ms | 287,98 ms |

Autres résultats de la même exécution : 2 950 itérations, 145,3 requêtes par seconde, 100 % de vérifications réussies (8 850 sur 8 850), 0 % de requêtes en échec, aucun refus pour manque de place.

| Machine | p95 `reserver` | p95 `accepter` | Seuils |
|---|---|---|---|
| Environnement de développement (section 3) | 22,04 ms | 21,48 ms | respectés |
| Machine de l'étudiant (Windows, Docker Desktop) | 107,54 ms | 87,22 ms | respectés |

### Lecture et limites

Les p95 sont environ 20 fois sous le seuil de 500 ms dans l'environnement de développement. Sur la machine de l'étudiant, ils valent 107,54 ms pour `reserver` et 87,22 ms pour `accepter`, avec 100 % de vérifications réussies : plus de 4 fois sous le seuil. Ces chiffres sont à lire avec prudence :

- tout tourne sur une seule machine, sans latence réseau entre l'API, PostgreSQL et Redis, et sans réseau mobile entre le client et l'API ;
- avec 50 clients pour 10 taxis de 6 places, un taxi n'est jamais plein : le test mesure le temps de réponse, pas la contention sur une même place (c'est le rôle d'ENF-01) ;
- la pause de 1 s entre deux tours représente le temps de réflexion d'un utilisateur ; sans elle, la charge serait plus forte que celle visée par ENF-02 ;
- une seule instance de l'API a été testée.

## 3. Environnement de mesure

| Élément | Valeur |
|---|---|
| Date | 10/12/2026 |
| Système | Linux, conteneurs Docker (environnement de développement utilisé pour écrire le code) |
| Node.js | 24.23.0 (image `node:24.23.0-bookworm-slim`) |
| PostgreSQL + PostGIS | image `postgis/postgis:18-3.7` |
| Redis | image `redis:8.8.6-alpine` |
| Réseau | `--network host`, tout sur la même machine |

Le processeur et la mémoire de cet environnement n'ont pas été relevés. Pour le rapport, il vaut mieux citer les chiffres mesurés sur la machine de l'étudiant : Windows, Docker Desktop, AMD Ryzen 7 170 with Radeon Graphics, 20 Go de mémoire, dont 9,6 Go alloués à Docker Desktop.
