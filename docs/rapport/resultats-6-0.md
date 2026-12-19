# Résultats de la partie 6-0 : départ plein, RM-11 à la station et mesure de l'apport de l'app

Cette partie reprend le simulateur après les réponses de l'encadrant. HR-11 est rejetée : à la station, les clients présents passent en premier et le taxi part plein. RM-11 est modifiée : un taxi encore à la station peut être réservé par un client qui se trouve à côté. Le simulateur part donc plein par défaut (`placesGardeesDepart` = 0), le nombre de taxis par ligne est recalibré, et la mesure change d'objet. On ne cherche plus la part de recherches sans taxi, puisque l'app ne crée aucune place. On compare l'attente d'un client hors station qui utilise l'app à celle d'un client qui fait signe au bord de la route.

Toutes les valeurs du simulateur (vitesses, taux de demande, absences, délais de relance et d'abandon) restent des hypothèses de simulation, réunies dans `backend/simulateur/modele.ts`. Aucune ne vient d'une mesure sur le terrain.

## 1. RM-11 : réservation d'un taxi encore à la station

### Règle mise en œuvre

Un taxi dont l'état est `a_la_station` n'est proposé qu'aux clients situés à `station_rayon_m` (150 m, table `parametre`) ou moins du premier point de la trace de sa ligne (décision D1). Pour ces clients, la règle « le client est devant le taxi » ne s'applique pas, puisque le chauffeur peut l'accepter tout de suite. Ailleurs sur la ligne, la recherche et la réservation ne changent pas. La forme des réponses de l'API reste la même (D4) : la distance à la station est calculée en interne et retirée de la réponse.

| Fichier | Changement |
|---|---|
| `backend/src/temps-reel/regles.ts` | `clientALaStation(distanceStationM, seuils)` : distance ≤ `station_rayon_m` |
| `backend/src/recherche/classement.ts` | `exclusion(..., taxiALaStation)` : pas d'exclusion « déjà passé » pour un taxi à la station |
| `backend/src/recherche/recherche.service.ts` | `ST_Distance(ST_StartPoint(l.trace)::geography, ...)` ; un taxi à la station n'est gardé que pour les lignes où le client est dans le rayon |
| `backend/src/reservations/reservations.service.ts` | même calcul sous verrou (`FOR UPDATE`) ; la vérification « devant le taxi » est levée pour un client à la station |

### Tests

| Test | Ce qu'il vérifie |
|---|---|
| `test/integration/recherche-6-0.int-spec.ts` (4 tests) | taxi à la station proposé à un client à 100 m ; non proposé à 500 m alors qu'un taxi en route l'est ; exclusion faute de places ; parcours complet : recherche, `POST /reservations` (2 places), événement `demande` reçu sur le socket du chauffeur, acceptation immédiate (200), événement `reservation` ACCEPTEE chez le client, `places_reservees` = 2 |
| `classement.spec.ts` | exclusion pour un taxi à la station |
| `regles-temps-reel.spec.ts` | `clientALaStation` à 0, 150 et 150,5 m |

Une garde plus stricte (refuser en 409 la réservation d'un taxi à la station par un client hors rayon) a été essayée puis retirée : elle cassait 33 tests d'intégration existants qui créent des taxis à la station avec des clients plus loin. La recherche ne propose déjà plus ces taxis, et la garde pourra revenir avec une mise à jour de ces tests si l'encadrant la juge utile.

## 2. Méthode de mesure

### Deux modes de client

Le simulateur accepte `--mode app` ou `--mode signe`.

En mode app, le client cherche un taxi, réserve le premier candidat et attend. Si la recherche ne trouve rien, ou si la demande est refusée, expire ou est annulée, il relance toutes les 30 s (D3, `RELANCE_S`). Il abandonne après 30 min sans être à bord (`ABANDON_S`). L'attente va de sa première recherche jusqu'au passage `A_BORD`. On mesure aussi l'écart entre l'ETA affiché au moment de la réservation et l'heure réelle de montée.

En mode signe, le client se place au bord de la route et attend qu'un taxi de sa ligne passe avec une place libre. Chaque taxi plein qui passe devant lui est compté (« taxis pleins vus »). La règle d'abandon est la même, 30 min.

### Simulations jumelles (D2)

Les demandes sont tirées à l'avance avec leur propre graine (`graine + 1`) : heure, ligne, point de prise en charge, point de dépose, nombre de places et absence éventuelle. Les deux modes rejouent donc exactement le même plan de demandes, ce qui permet une comparaison par paires. Le point de prise en charge se situe entre 15 % et 60 % de la longueur de la ligne, donc hors station.

Les taxis, eux, gardent une part d'aléa liée au temps réel (ordre des messages, délais du serveur) : à partir de la même graine, les deux simulations divergent peu à peu côté flotte.

### Paramètres communs

`--acceleration 20 --duree-min 7 --heure 07:00 --clients 80 --graine 42`, soit 140 min simulées de 07:00 à 09:20. La confirmation de la section 5 garde les mêmes réglages à ×5 : `--acceleration 5 --duree-min 28`, soit les mêmes 140 min simulées en 28 min réelles. La mesure ne garde que les demandes faites avant les 30 dernières minutes, pour que chaque client ait eu ses 30 min avant la fin. La pointe est la fenêtre 07:30 à 09:30 de `modele.ts` (hypothèse HR-7, à confirmer). Les résultats ci-dessous portent sur la pointe : 79 demandes, dont 5 clients absents dans les deux modes.

Le taux de demande dépend du jour de la semaine (`demandesParHeure`) : pas de pointe le samedi, taux réduit le dimanche et les jours fériés. La mesure du 18/12/2026 tombait un vendredi. Pour la rejouer un autre jour, le simulateur accepte maintenant `--date AAAA-MM-JJ` ; toutes les mesures de ce document sont faites avec `--date 2026-12-18`. Sans cette option, une simulation lancée un samedi ne produit que 31 demandes au lieu de 112.

Aucune mesure de ce document n'utilise OSRM. L'API tourne avec `OSRM_URL` vide, et l'ETA vient du repli prévu par D8d : distance restante le long du tracé de la ligne, parcourue à 20 km/h (`backend/src/recherche/classement.ts`). Tout ce qui est dit plus bas sur la fiabilité de l'ETA porte sur cette ETA de repli, pas sur OSRM.

## 3. Calibrage du nombre de taxis par ligne

### Cible

La cible est une attente moyenne de 15 à 22 min en pointe pour un client qui fait signe hors station, abandons comptés à 30 min. Cette cible vient de l'étude de terrain simulée (entretiens U06 à U08 de l'étape 2B), que l'encadrant a jugée acceptable pour le rapport (point V5). Ce n'est pas une mesure réelle : aucune attente n'a été chronométrée à Rabat. Si une observation réelle est faite plus tard, le calibrage devra être repris avec elle.

### Résultats (mode signe, départ plein)

| Taxis par ligne | Servis | Abandons | Attente moyenne (servis) | Médiane | p90 | Moyenne, abandons à 30 min | Médiane, abandons à 30 min | Taxis pleins vus |
|---|---|---|---|---|---|---|---|---|
| 6 (24 taxis) | 41 | 33 (45 %) | 12 min | 12,6 | 22,1 | 20,0 | 22,1 | 3,6 |
| 8 (32 taxis) | 45 | 29 (39 %) | 9,5 min | 5,6 | 23,6 | 17,5 | 17,7 | 4,1 |
| 12 (48 taxis) | 51 | 23 (31 %) | 7,3 min | 5,4 | 17,6 | 14,4 | 9,4 | 4,7 |
| 16 (64 taxis) | 53 | 21 (28 %) | 6,7 min | 4,7 | 14,9 | 13,3 | 10 | 5,7 |

Avec 6 et 8 taxis par ligne, la moyenne avec abandons tombe dans la cible. Nous retenons 8 taxis par ligne, plus proche du milieu de l'intervalle (17,5 min). C'est le nouveau défaut de `TAXIS_PAR_LIGNE` dans `backend/simulateur/options.ts` (il était de 12 à l'étape 4, avec 2 places gardées au départ).

Le nombre d'abandons reste élevé même avec 16 taxis par ligne (28 %). En pointe, les taxis quittent la station pleins et ne libèrent des places qu'aux déposes, souvent en fin de ligne. Un client placé au milieu de la ligne voit surtout passer des taxis pleins, et ajouter des taxis ne change ce constat que lentement.

## 4. App contre signe, avec 8 taxis par ligne

### Résultats en pointe

| Mode | Servis | Abandons | Attente moyenne (servis) | Médiane | p90 | Moyenne, abandons à 30 min | Médiane, abandons à 30 min | Écart à l'ETA (médiane, p90) | Taxis pleins vus |
|---|---|---|---|---|---|---|---|---|---|
| Signe | 45 | 29 (39 %) | 9,5 min | 5,6 | 23,6 | 17,5 | 17,7 | sans objet | 4,1 |
| App | 46 | 28 (38 %) | 15 min | 11 | 28 | 20,7 | 21,1 | 0,6 min, 1,1 min | sans objet |

Sur toute la simulation en mode app, 93 premières recherches n'ont trouvé aucun taxi (86 des 101 recherches de pointe, soit 85 %), il y a eu 3 268 relances et 4 créations de réservation refusées par le serveur. Les réservations se répartissent en 62 TERMINEE, 7 REFUSEE, 6 ANNULEE et 3 NON_PRESENTE. Les 82 ETA sont des ETA de repli (tracé de la ligne à 20 km/h), sans OSRM.

### Comparaison par paires

Sur les 83 demandes où le client est présent, toutes fenêtres confondues (90 demandes moins 7 absents, les mêmes dans les deux simulations), l'app fait mieux de plus d'une minute dans 21 cas, moins bien dans 31 cas, et le résultat est le même (à une minute près) dans 31 cas. La différence moyenne (app moins signe) est de +2,0 min.

### Lecture à ×20

À ×20, l'app ne raccourcit pas l'attente. Le résultat est cohérent avec la réponse de l'encadrant : l'app ne crée aucune place, et un taxi parti plein reste plein jusqu'aux premières déposes. La section 5 vérifie si l'écart de +2 min tient à une vitesse plus réaliste.

## 5. Confirmation à ×5

### Pourquoi refaire la mesure

À ×20, un délai réel de 1 s devient 20 s simulées. Le chauffeur simulé ne peut pas répondre en moins de 1 s réelle, soit 20 s simulées au lieu des 3 à 8 s du modèle. Les positions partent toutes les 1,1 s réelles, soit une position toutes les 22 s simulées au lieu de 5 s. Ces délais pèsent surtout sur le mode app, qui passe par le serveur à chaque étape. À ×5, la même seconde réelle ne vaut plus que 5 s simulées, et les positions reviennent à une toutes les 5,5 s simulées.

Les quatre simulations ci-dessous (app et signe, ×20 et ×5) ont été lancées le 19/12/2026 sur le poste de l'étudiant, avec le code de `main` après la PR 10, PostgreSQL 18, PostGIS 3.7, Redis 8.8, sans OSRM, 8 taxis par ligne et `--date 2026-12-18`. Les deux simulations à ×20 refont la mesure de la section 4 avec l'instrumentation de la décomposition de l'attente.

### Résultats en pointe (79 demandes, 5 absents)

| Mode | Accélération | Servis | Abandons | Attente moyenne (servis) | Médiane | p90 | Moyenne, abandons à 30 min | Médiane, abandons à 30 min | Écart à l'ETA de repli (médiane, p90) | Taxis pleins vus |
|---|---|---|---|---|---|---|---|---|---|---|
| Signe | ×20 (18/12, section 4) | 45 | 29 (39 %) | 9,5 min | 5,6 | 23,6 | 17,5 | 17,7 | sans objet | 4,1 |
| App | ×20 (18/12, section 4) | 46 | 28 (38 %) | 15 min | 11 | 28 | 20,7 | 21,1 | 0,6 min, 1,1 min | sans objet |
| Signe | ×20 (19/12) | 43 | 31 (42 %) | 9,6 min | 7,3 | 18,3 | 18,1 | 17,9 | sans objet | 4,0 |
| App | ×20 (19/12) | 41 | 33 (45 %) | 13,7 min | 12,1 | 25,7 | 20,9 | 25,7 | 0,6 min, 1,2 min | sans objet |
| Signe | ×5 | 50 | 24 (32 %) | 8,9 min | 6,2 | 19,7 | 15,7 | 12,3 | sans objet | 4,4 |
| App | ×5 | 55 | 19 (26 %) | 8,9 min | 6,7 | 19,7 | 14,3 | 10,1 | 0,2 min, 1,1 min | sans objet |

Les deux passes à ×20 donnent des moyennes proches (17,5 et 18,1 min en signe, 20,7 et 20,9 min en app). L'aléa du temps réel déplace quelques clients entre servis et abandons, sans changer la conclusion de la section 4.

À ×5, le mode signe reste dans la cible du calibrage (15,7 min, entre 15 et 22 min) : le choix de 8 taxis par ligne tient. Il gagne lui aussi 2,4 min par rapport à ×20, ce qui montre que l'accélération biaise toute la flotte et pas seulement l'app.

### Comparaison par paires

Mêmes demandes, abandons comptés à 30 min, écart de plus d'une minute dans un sens ou dans l'autre :

| Accélération | Fenêtre | Paires | App mieux | App moins bien | Égalité (± 1 min) | Différence moyenne (app − signe) | Médiane |
|---|---|---|---|---|---|---|---|
| ×20 (18/12, section 4) | toutes | 83 | 21 | 31 | 31 | +2,0 min | non calculée |
| ×20 (19/12) | toutes | 83 | 19 | 30 | 34 | +2,0 min | 0 |
| ×20 (19/12) | pointe | 74 | 17 | 27 | 30 | +2,8 min | 0 |
| ×5 | toutes | 83 | 28 | 22 | 33 | −2,4 min | 0 |
| ×5 | pointe | 74 | 23 | 21 | 30 | −1,4 min | 0 |

Le signe de l'écart s'inverse entre ×20 et ×5. Dans les deux cas, la médiane des différences est nulle et le nombre de demandes où l'app fait mieux reste proche de celui où elle fait moins bien. Avec une seule graine, un écart de l'ordre de 2 min dans un sens ou dans l'autre ne permet pas de conclure : la simulation ne montre ni gain ni perte de temps nette pour l'app.

### Décomposition de l'attente en mode app

Le client app du simulateur enregistre maintenant, pour chaque demande, le nombre de recherches, les réservations refusées à la création (409), les réservations créées puis refusées, expirées ou annulées, et trois durées pour la réservation qui aboutit (`DecompositionApp` dans `backend/simulateur/contexte.ts`) :

- recherche : de la première recherche à la création de la réservation qui aboutit, attentes de 30 s entre deux relances comprises, temps des réservations échouées exclu ;
- réservations échouées : de leur création à leur refus ou à leur expiration ;
- acceptation : de la création de la réservation à l'acceptation par le chauffeur ;
- approche : de l'acceptation au passage `A_BORD` (trajet du taxi jusqu'au client et 10 s de prise en charge).

Pour un client servi, la somme des quatre durées redonne son attente. Moyennes sur les clients servis en pointe :

| Accélération | Servis | Recherche | Réservations échouées | Acceptation | Approche | Total | Recherches par demande (dont vides) | Servis après au moins un échec | Échecs en pointe |
|---|---|---|---|---|---|---|---|---|---|
| ×20 | 41 | 9,3 min | 0,0 min | 0,3 min | 4,0 min | 13,7 min | 37,1 (36,4) | 6 | 5 refusées, 5 refusées à la création, 0 expirée |
| ×5 | 55 | 5,5 min | 0,0 min | 0,1 min | 3,2 min | 8,9 min | 24,3 (23,4) | 8 | 10 refusées, 2 refusées à la création, 0 expirée |

Ce que montre ce tableau :

1. La recherche pèse le plus lourd. À ×20, un client servi passe en moyenne 9,3 min à relancer sa recherche avant de trouver un taxi avec assez de places devant lui, et 36 de ses 37 recherches reviennent vides. C'est le constat du calibrage : en pointe, les taxis partent pleins et ne libèrent des places qu'aux déposes.
2. Les refus et les expirations coûtent peu. Aucune demande n'a expiré dans les deux simulations. Une demande refusée l'est en 5 à 25 s simulées, puis le client relance après 30 s (compté dans la recherche). Ces échecs touchent 6 à 8 clients servis et ajoutent moins d'une minute à chacun.
3. L'acceptation est courte (0,3 min à ×20, 0,1 min à ×5). À ×20, elle vaut au moins 20 s simulées, à cause de la borne de 1 s réelle du chauffeur simulé.
4. L'approche dure 3 à 4 min : le taxi accepté roule encore jusqu'au client. Un client qui fait signe vit la même attente, mais elle est comptée avant la montée, sans réservation.

### D'où venaient les 2 min de plus à ×20

L'écart ne vient ni des refus, ni des expirations, ni de l'acceptation elle-même. Il vient de la phase de recherche, qui passe de 9,3 min à ×20 à 5,5 min à ×5, alors que la flotte et les demandes sont les mêmes. L'explication la plus probable, qui reste une hypothèse non isolée par une mesure dédiée, tient au retard de l'information à ×20. Une place libérée par une dépose n'apparaît au serveur qu'avec la position suivante du taxi, jusqu'à 22 s simulées plus tard. Le client ne la voit qu'à sa recherche suivante (toutes les 30 s), puis attend au moins 20 s l'acceptation. Pendant ce temps, le taxi a roulé et peut être passé devant le client : il sort alors des candidats (« le client est devant le taxi »). Le client qui fait signe n'a pas ce retard, puisque le simulateur le fait monter dès que le taxi passe à sa hauteur avec une place. À ×5, ce retard est divisé par quatre et l'écart disparaît.

## 6. Ce que l'app apporte, d'après la simulation

Les chiffres de cette partie viennent du simulateur. Celui-ci est calibré sur l'étude de terrain simulée (entretiens U06 à U08 de l'étape 2B), et non sur des mesures faites à Rabat. Ils indiquent un ordre de grandeur et un sens, pas une performance du système réel.

Dans ce modèle, l'app ne fait pas gagner de temps d'attente. À ×20, elle fait perdre 2 min en moyenne. À ×5, elle en fait gagner 1,4 min en pointe, avec une médiane des différences nulle dans les deux cas. L'app ne crée aucune place, et un taxi parti plein reste plein jusqu'aux premières déposes. Elle apporte autre chose :

- Place garantie : une fois la demande acceptée, la place est réservée sous verrou (places réservées ≤ places libres). Cette garantie vient de la transaction côté serveur et des tests de concurrence, pas de la simulation.
- Taxis pleins évités : au bord de la route, le client voit passer en moyenne 4,0 à 4,4 taxis pleins en pointe avant de monter ou d'abandonner. Avec l'app, il ne se place au bord de la route qu'une fois une place réservée. Les recherches vides (23 à 36 par client servi) restent un coût : elles ont lieu dans l'app au lieu de se faire au bord de la route.
- Fiabilité de l'ETA de repli : l'heure de montée annoncée à la réservation est juste à 0,2 min près en médiane à ×5 (p90 1,1 min) et à 0,6 min près à ×20 (p90 1,2 min). Il s'agit de l'ETA de repli (tracé de la ligne à 20 km/h), pas d'OSRM. Ce bon résultat est en partie construit : les taxis simulés roulent sur le même tracé, entre 20 et 30 km/h en pointe, sans feux ni embouteillages. Il ne vaut pas pour une ETA en conditions réelles.
- Information immédiate : le client qui ne trouve aucun taxi le sait tout de suite et peut décider d'attendre ou de changer de moyen de transport.

Le rapport peut défendre l'app sur ces points, pas sur un gain de temps que la simulation ne montre pas.

## 7. Limites

- Accélération : à ×20, un délai réel de 1 s côté serveur ou chauffeur simulé devient 20 s simulées. La confirmation à ×5 montre que ce biais suffit à inverser le signe de l'écart entre app et signe (section 5). Il touche aussi le mode signe (18,1 min à ×20, 15,7 min à ×5). Une passe à ×1 (140 min réelles) n'a pas été faite.
- Une seule graine (42) : les écarts entre 6, 8 et 12 taxis, et entre les deux modes, n'ont pas d'intervalle de confiance. Deux passes à ×20 avec la même graine donnent déjà des moyennes différentes de 0,2 à 0,6 min, et des répartitions servis / abandons différentes. Il faudrait répéter avec plusieurs graines avant d'en tirer une conclusion ferme.
- Pas d'OSRM : toutes les mesures, à ×20 comme à ×5, utilisent l'ETA de repli de D8d (distance le long du tracé à 20 km/h). L'écart de 0,2 à 0,6 min à l'ETA porte sur cette ETA de repli et sur des taxis simulés qui suivent le même tracé à une vitesse voisine. Il ne dit rien de la précision d'OSRM, ni de celle d'une ETA en conditions réelles (feux, embouteillages imprévus).
- Jour de la semaine : le taux de demande suit le jour simulé. Les mesures utilisent `--date 2026-12-18` (vendredi). Un samedi, sans pointe, aurait donné d'autres chiffres.
- L'explication du retard de la recherche à ×20 (section 5) est une hypothèse : elle est cohérente avec la décomposition mais n'a pas été isolée par une mesure dédiée.
- Le client de l'app peut réserver un taxi d'une autre ligne qui passe par son point, alors que le client qui fait signe ne monte que dans un taxi de sa ligne.
- Les abandons sont censurés à 30 min, et le choix de les compter à 30 min dans la moyenne est une convention.
- Les clients sont placés entre 15 % et 60 % de la ligne. Un client plus près de la fin de ligne trouverait plus de places libérées.
- Le plan de demandes est le même dans les deux modes, mais l'aléa des taxis diverge avec le temps réel. La comparaison par paires réduit ce bruit sans l'éliminer.
- Les tests d'intégration de RM-11 ont tourné localement sur PostgreSQL 16 et PostGIS 3.4, alors que la CI utilise PostgreSQL 18 et PostGIS 3.7.

## 8. Reproduire

Depuis `backend/`, avec PostgreSQL et Redis lancés (`docker compose up -d postgis redis` à la racine), une base migrée et les lignes importées. L'API doit tourner sans OSRM, comme pour les mesures ci-dessus :

```powershell
# Terminal 1 : l'API sans OSRM (ETA de repli)
npm run build
$env:OSRM_URL = ""; node --env-file=../.env dist/main.js
```

```powershell
# Terminal 2 : mêmes réglages pour toutes les passes
$C = @('--heure', '07:00', '--clients', '80', '--graine', '42', '--taxis-par-ligne', '8', '--date', '2026-12-18')

# ×20 (7 min réelles chacune)
npm run simulateur -- --acceleration 20 --duree-min 7 @C --mode signe --sortie signe-x20.json
npm run simulateur -- --acceleration 20 --duree-min 7 @C --mode app --sortie app-x20.json

# ×5 (28 min réelles chacune)
npm run simulateur -- --acceleration 5 --duree-min 28 @C --mode signe --sortie signe-x5.json
npm run simulateur -- --acceleration 5 --duree-min 28 @C --mode app --sortie app-x5.json

# Comparaison par paires (tableau de la section 5)
npm run simulateur:paires -- app-x20.json signe-x20.json
npm run simulateur:paires -- app-x5.json signe-x5.json

# Calibrage, mode signe (changer la valeur de --taxis-par-ligne dans $C : 6, 8, 12, 16)
```

Chaque exécution affiche un bilan et une section « Mesure 6-0 » (toutes les demandes, pointe, hors pointe). En mode app, une ligne « décomposition » suit chaque fenêtre. L'option `--sortie` écrit les résultats par demande en JSON, avec la décomposition. `simulateur:paires` apparie les demandes des deux modes par leur instant `tS`, unique dans le plan, et compte un abandon pour 30 min. Le simulateur signe ses jetons avec `JWT_SECRET` : il ne doit tourner que sur un environnement local, jamais contre la production.
