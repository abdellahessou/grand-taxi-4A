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

`--acceleration 20 --duree-min 7 --heure 07:00 --clients 80 --graine 42`, soit 140 min simulées de 07:00 à 09:20. La mesure ne garde que les demandes faites avant les 30 dernières minutes, pour que chaque client ait eu ses 30 min avant la fin. La pointe est la fenêtre 07:30 à 09:30 de `modele.ts` (hypothèse HR-7, à confirmer). Les résultats ci-dessous portent sur la pointe : 79 demandes, dont 5 clients absents dans les deux modes.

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

Sur toute la simulation en mode app, 93 premières recherches n'ont trouvé aucun taxi (86 des 101 recherches de pointe, soit 85 %), il y a eu 3 268 relances et 4 créations de réservation refusées par le serveur. Les réservations se répartissent en 62 TERMINEE, 7 REFUSEE, 6 ANNULEE et 3 NON_PRESENTE. Les 82 ETA ont été calculés par la trace de la ligne, faute d'OSRM dans cet environnement.

### Comparaison par paires

Sur les 83 demandes où le client est présent, toutes fenêtres confondues (90 demandes moins 7 absents, les mêmes dans les deux simulations), l'app fait mieux de plus d'une minute dans 21 cas, moins bien dans 31 cas, et le résultat est le même (à une minute près) dans 31 cas. La différence moyenne (app moins signe) est de +2,0 min.

### Lecture

Dans ce modèle, l'app ne raccourcit pas l'attente. Le résultat est cohérent avec la réponse de l'encadrant : l'app ne crée aucune place, et un taxi parti plein reste plein jusqu'aux premières déposes. Deux effets expliquent l'écart en défaveur de l'app. Le client qui fait signe monte dans le premier taxi qui passe avec une place, alors que le client de l'app doit d'abord voir ce taxi dans une recherche, réserver, puis attendre l'acceptation et l'approche. Avec une relance toutes les 30 s, une place libérée juste devant lui peut aussi être prise par un client qui fait signe ou par un autre utilisateur.

L'apport de l'app est ailleurs, dans l'information donnée au client :

- l'heure de montée est connue à l'avance, avec un écart médian de 0,6 min à l'ETA (p90 1,1 min) ;
- la place est garantie une fois la demande acceptée, alors qu'au bord de la route le client voit passer en moyenne 4,1 taxis pleins ;
- le client qui ne trouve aucun taxi le sait tout de suite et peut décider d'attendre ailleurs ou de changer de moyen de transport.

C'est sur ces trois points que le rapport peut défendre l'app, plutôt que sur un gain de temps que la simulation ne montre pas.

## 5. Limites

- Accélération ×20 : un délai réel de 1 s côté serveur ou chauffeur simulé devient 20 s simulées (acceptation, relance, positions toutes les 1,1 s réelles). Ce biais pénalise surtout le mode app, qui passe par le serveur à chaque étape. Une simulation à ×5 sur la machine de l'étudiant permettrait de mesurer ce biais.
- Une seule graine (42) : les écarts entre 6, 8 et 12 taxis, et entre les deux modes, n'ont pas d'intervalle de confiance. Il faudrait répéter avec plusieurs graines avant d'en tirer une conclusion ferme.
- Pas d'OSRM : les ETA viennent de la trace de la ligne et de la vitesse simulée, ce qui rend l'écart à l'ETA plus favorable qu'en conditions réelles (pas de feux ni d'embouteillage imprévu).
- Le client de l'app peut réserver un taxi d'une autre ligne qui passe par son point, alors que le client qui fait signe ne monte que dans un taxi de sa ligne.
- Les abandons sont censurés à 30 min, et le choix de les compter à 30 min dans la moyenne est une convention.
- Les clients sont placés entre 15 % et 60 % de la ligne. Un client plus près de la fin de ligne trouverait plus de places libérées.
- Le plan de demandes est le même dans les deux modes, mais l'aléa des taxis diverge avec le temps réel. La comparaison par paires réduit ce bruit sans l'éliminer.
- Les tests d'intégration de RM-11 ont tourné localement sur PostgreSQL 16 et PostGIS 3.4, alors que la CI utilise PostgreSQL 18 et PostGIS 3.7.

## 6. Reproduire

Depuis `backend/`, avec l'API lancée sur une base migrée et les lignes importées :

```bash
# Calibrage, mode signe (changer --taxis-par-ligne : 6, 8, 12, 16)
npm run simulateur -- --acceleration 20 --duree-min 7 --heure 07:00 --clients 80 \
  --mode signe --taxis-par-ligne 8 --sortie /tmp/signe-8.json

# Simulation jumelle, mode app
npm run simulateur -- --acceleration 20 --duree-min 7 --heure 07:00 --clients 80 \
  --mode app --taxis-par-ligne 8 --sortie /tmp/app-8.json

# Confirmation conseillée à ×5 (28 min réelles)
npm run simulateur -- --acceleration 5 --duree-min 28 --heure 07:00 --clients 80 --mode app
```

Chaque exécution affiche un bilan et une section « Mesure 6-0 » (toutes les demandes, pointe, hors pointe). L'option `--sortie` écrit les résultats par demande en JSON, ce qui permet de refaire la comparaison par paires. Le simulateur signe ses jetons avec `JWT_SECRET` : il ne doit tourner que sur un environnement local, jamais contre la production.
