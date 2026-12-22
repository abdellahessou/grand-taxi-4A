# Résultats de la partie 6-C : trajet croisé, déviation imposée et appariement V2

Ce fichier résume ce qui a été construit et mesuré dans la partie 6-C, les 21 et 22/12/2026, sur la branche `feat/appariement-v2`. Le plan a été validé en version réduite : sans l'heure d'arrivée dans l'app (D8) ni les sons distincts du chauffeur, mais avec le bandeau visuel. La proposition P1 (journal des déviations) passe en extension. Les décisions D1 à D7 suivent les recommandations du plan, et les hypothèses HR-20 à HR-23 sont dans le cahier des charges.

Exigences couvertes : EF-41 (trajet croisé, RM-09), EF-40 (score à poids fixes, qui remplace RM-10), EF-29 (seuils `marche_max_m` et `deviation_s`) et RM-16 (déviation imposée).

## 1. Deux défauts confirmés avant la correction

Avant 6-C, l'API enregistrait comme points de prise en charge et de dépose les points envoyés par l'app. L'attente et la dépose automatique se déclenchent quand le taxi est à moins de 100 m de ces points. Or le corridor accepte un client jusqu'à 300 m du tracé. Pour un client à 200 m, le taxi reste sur sa ligne et ne passe jamais assez près : l'attente ne démarrait pas et la course ne se terminait pas toute seule.

Les deux tests qui reproduisent ces défauts ont été écrits et lancés sur le code de `main`, avant toute correction (`test/integration/appariement-6c.int-spec.ts`).

| Étape | Commit | Résultat |
|---|---|---|
| Tests seuls, code de `main` | `5a3b57c` | les 2 tests échouent |
| Correction (points projetés sur le tracé, D2) | `286c3db` | les 2 tests passent |

Sortie du premier test avant la correction (attente) :

```
● client et destination à 200 m du tracé (défauts d’avant 6-C) › l’attente démarre quand le taxi arrive au droit du client
    « attente » non reçu en 3000 ms
```

Sortie du second test avant la correction (dépose) :

```
● client et destination à 200 m du tracé (défauts d’avant 6-C) › la dépose automatique a lieu au droit de la destination
    Expected: "TERMINEE"
    Received: "A_BORD"
```

Les deux commits sont consultables dans la pull request de la partie 6-C. La fusion se fait avec un commit de fusion, donc ils restent aussi visibles dans `main`.

## 2. Base de données : migration 018

`018.do.appariement-v2.sql` ajoute :

- les paramètres `marche_max_m` (500) et `deviation_s` (30) ;
- les colonnes `position_client`, `destination_client`, `marche_depart_m`, `marche_arrivee_m` et `pendant_deviation` sur `reservation`. Les quatre premières sont vides pour les réservations antérieures, dont on ne connaît pas les points d'origine ;
- la fonction `points_trajet(ligne, client, destination)`, qui donne la montée, la descente et les deux marches. La recherche et la réservation l'utilisent toutes les deux, pour ne pas calculer la même chose de deux façons.

`point_prise_en_charge` et `point_depose` contiennent maintenant des points du tracé. L'attente, la dépose et l'approche les lisaient déjà, elles ont donc été corrigées sans changement de leur code.

## 3. Trajet croisé (RM-09)

La projection se fait côté serveur, ligne par ligne (D1). Le même client a en effet un point de descente différent selon la ligne du taxi, et l'app ne connaît pas encore la ligne au moment de la recherche.

| Distance entre la destination et le tracé | Résultat |
|---|---|
| au plus `corridor_m` (300 m) | trajet ordinaire |
| entre `corridor_m` et `marche_max_m` (500 m) | trajet croisé, avec une fin à pied affichée |
| plus de `marche_max_m` | ligne non proposée ; 400 à la réservation |

Une ligne est aussi écartée quand la marche totale est au moins égale à la distance directe entre le client et sa destination (D4) : prendre le taxi ne ferait rien gagner. Le back-office refuse une valeur de `marche_max_m` inférieure à `corridor_m`, et l'inverse.

Dans l'app client, la liste affiche « Ligne croisée · descente à N m de votre destination » et le temps de marche. Le suivi trace la fin à pied en pointillé et l'écran de fin rappelle la distance qui reste.

## 4. Score V2 (EF-40)

```
coût (s) = 1,5 × attente + 1 × temps à bord + 1,5 × marche + 30 × (5 − note)
```

Le candidat au plus petit coût passe en premier. À coût égal, c'est la plus petite ETA. Un chauffeur sans note compte pour 4. Le terme « détour imposé aux passagers » du sujet vaut zéro, puisque le taxi ne quitte jamais sa ligne pour un client (RM-09).

Entre deux taxis de la même ligne, le temps à bord et la marche sont identiques. V2 classe alors comme V1 (l'ETA d'abord), sauf si l'écart de note compense la différence d'attente. V2 change surtout l'ordre entre des taxis de lignes différentes.

### D'où viennent les poids

J'ai trouvé une version en accès libre de la méta-analyse de Wardman (2004), déposée par l'auteur sur White Rose Research Online. Elle porte sur 171 études britanniques, de 1963 à 2000.

| Rapport au temps passé dans le véhicule | Marche | Attente |
|---|---|---|
| Moyenne de l'ensemble des études (tableau 6) | 1,68 | 1,76 |
| Valeur recommandée en conclusion | 2 | 2,5 |
| Poids retenu dans V2 | 1,5 | 1,5 |

Cette source confirme que l'attente et la marche pèsent plus que le temps à bord. Elle ne justifie pas la valeur 1,5, qui est plus basse que les siennes. Les études viennent d'un autre pays, d'une autre époque et d'autres modes de transport, et aucune donnée ne permet de les transposer à Rabat. Le poids de 1,5 reste donc l'hypothèse HR-21, examinée par l'étude de sensibilité (section 7).

Référence : M. Wardman, « Public transport values of time », *Transport Policy*, vol. 11, n° 4, 2004, p. 363-377. Version de l'auteur : <https://eprints.whiterose.ac.uk/3393/2/Public_Transport_Values_of_Time_se>. Sa pagination n'est pas celle de la revue.

## 5. Déviation imposée (RM-16)

Un taxi à plus de `corridor_m` de son tracé pendant `deviation_s` passe en déviation. Le chauffeur n'a rien à faire. L'état est dans Redis, comme la position (diagramme `10_etats_service_taxi`, séquence `11_sequence_deviation`).

| Pendant la déviation | Comportement |
|---|---|
| Recherche | le taxi n'est plus proposé |
| Nouvelle réservation | 409 `TAXI_EN_DEVIATION` |
| Clients qui ont une réservation | bandeau dans l'app et notification push (bandeau seul s'ils sont à bord) |
| Annulation par le client | acceptée, et non comptée dans les annulations répétées (RM-08) |
| Abscisse du taxi | gelée à sa dernière valeur sur le tracé |
| Dépose automatique | suspendue ; le chauffeur utilise le bouton « DÉPOSÉ » |
| Chauffeur | bandeau jaune, sans son |

Un taxi à la station n'est jamais en déviation, ni un taxi arrivé au terminus sans réservation active.

La déviation est dans Redis et la réservation dans PostgreSQL : aucune transaction ne couvre les deux. Une réservation pouvait donc être créée juste au moment de l'entrée en déviation, sans que son client soit averti. Le service vérifie maintenant l'état du taxi après chaque création et prévient le client si besoin. Sans cette vérification, le test de concurrence a échoué 3 fois sur 3. Avec elle, il passe. La règle sur les places (RM-01) n'est pas touchée, puisqu'une déviation ne change aucun compteur.

## 6. Diagrammes

| Fichier | Changement |
|---|---|
| `10_etats_service_taxi.puml` | nouveau : Sur le tracé, Hors tracé, En déviation, avec les gardes `corridor_m` et `deviation_s` |
| `11_sequence_deviation.puml` | nouveau : détection, avertissement, annulation, retour sur la ligne |
| `04_sequence_reservation.puml` | projection sur le tracé, coût V2, refus d'un taxi en déviation |
| `09_modele_donnees.puml` | cinq colonnes de plus sur `Reservation` ; `verifier_09.py` ne trouve aucun écart entre le `.puml` et l'image |

## 7. Mesures du classement

### 7.1 Simulations jumelles à ×20

Les quatre simulations jouent les mêmes 141 demandes planifiées. Seul le classement change d'une simulation à l'autre : RM-09 s'applique partout, V1 compris.

| Réglage | Valeur |
|---|---|
| Accélération et graine | ×20, graine 42 |
| Période simulée | vendredi 18/12/2026, de 07:00 à 11:00, pointe du matin comprise |
| Flotte et clients | 32 taxis (8 par ligne), 30 clients virtuels |
| Destinations hors corridor | 20 % demandées (HR-23), 18 à 19 % obtenues |
| Choix du client | le premier taxi de la liste |
| Demandes mesurées | celles faites au moins 30 min avant la fin |

| Classement | Demandes mesurées | Clients servis | Abandons | Porte-à-porte moyen | p90 | Trajets croisés | Marche moyenne |
|---|---|---|---|---|---|---|---|
| V1 | 135 | 75 | 40 % | 21,6 min | 34,8 min | 22,7 % | 103 m |
| V2 (1 ; 1 ; 1) | 137 | 81 | 37 % | 23,1 min | 43,5 min | 19,8 % | 85 m |
| V2 (1,5 ; 1 ; 1,5) | 135 | 76 | 40 % | 22,8 min | 35,2 min | 21,1 % | 93 m |
| V2 (2 ; 1 ; 2) | 138 | 79 | 39 % | 21,1 min | 34,6 min | 19,0 % | 82 m |

Les poids sont donnés dans l'ordre attente, temps à bord, marche. Le porte-à-porte va de la demande à l'arrivée à destination, marche comprise.

Pour les clients servis dans les deux simulations, voici l'écart de porte-à-porte avec V1 :

| Classement | Paires | Écart moyen avec V1 | Intervalle à 95 % (bootstrap) |
|---|---|---|---|
| V2 (1 ; 1 ; 1) | 68 | +1,4 min | −1,8 à +4,5 min |
| V2 (1,5 ; 1 ; 1,5) | 63 | +2,4 min | −0,7 à +5,4 min |
| V2 (2 ; 1 ; 2) | 64 | +0,8 min | −2,0 à +3,7 min |

Les trois intervalles contiennent zéro : ces simulations ne montrent ni gain ni perte de V2 par rapport à V1. L'explication est dans les listes de taxis. Avec les poids retenus, le premier taxi est toujours celui que V1 aurait choisi (89 recherches). Avec (2 ; 1 ; 2), il change une seule fois sur 98. Dans cette dernière simulation, la seule où je l'ai compté, 10 recherches sur 98 trouvaient au moins deux taxis. Comme les taxis partent pleins de la station (HR-11 rejetée par l'encadrant), un client en milieu de ligne a rarement le choix, et un classement ne change rien à une liste d'un seul taxi. Les écarts du tableau viennent donc surtout du déroulement des simulations, qui divergent dès les premières minutes.

### 7.2 Même liste de taxis, plusieurs classements

Pour comparer les classements sans cet effet, une sonde (`npm run mesure:classement`) lance des recherches pendant une simulation à ×1, en heure creuse. Elle reclasse chaque liste reçue avec V1 et les trois jeux de poids. Elle a fait 720 recherches en 9 tours, un par minute : 10 points de départ par ligne, avec une destination sur le tracé et une à 400 m. 314 recherches ont trouvé au moins deux taxis, dont 169 avec des taxis de plusieurs lignes. Le tableau porte sur ces 314 recherches.

| Classement | Premier taxi différent de V1 | Porte-à-porte estimé, moyenne | p90 | Marche moyenne | Trajets croisés |
|---|---|---|---|---|---|
| V1 | | 11,48 min | 15,23 min | 180 m | 37,9 % |
| V2 (1 ; 1 ; 1) | 9,2 % | 11,41 min | 15,20 min | 163 m | 33,8 % |
| V2 (1,5 ; 1 ; 1,5) | 9,6 % | 11,41 min | 15,20 min | 160 m | 33,1 % |
| V2 (2 ; 1 ; 2) | 9,9 % | 11,41 min | 15,20 min | 160 m | 32,8 % |

Quand il y a un choix, V2 change le premier taxi dans environ une recherche sur dix. Le client marche alors un peu moins (160 m en moyenne contre 180 m) et le porte-à-porte estimé baisse de 0,07 min, soit environ 4 s. Le gain de temps est négligeable ; la différence porte surtout sur la marche.

Passer les poids de 1 à 2 ne change presque rien : 9,2 % à 9,9 % de premiers taxis différents, et le même porte-à-porte. Dans cette plage, la valeur exacte compte donc peu. C'est l'argument retenu pour garder 1,5 (HR-21).

Le porte-à-porte est ici estimé avec les hypothèses du score lui-même (20 km/h à bord, 1,2 m/s à pied). Ce n'est pas un temps observé.

## 8. Mesures de la déviation et du temps de réponse

### Détection d'une déviation

Le seuil `deviation_s` est en secondes réelles. À ×20, un détour dure moins de 30 s réelles et le serveur ne peut pas le détecter. Cette mesure a donc été faite à ×1, pendant 10 min.

| Mesure | Attendu | Obtenu |
|---|---|---|
| Détours détectés | tous | 9 sur 9 |
| Délai entre la première position hors corridor et la détection | 30 à 35 s | 30 à 35 s, médiane 30 s |
| Retour à l'état normal | à la première position sur le tracé | 8 sur 8 (le 9e détour a été coupé par la fin de la simulation) |
| Fausses alertes à ×1 | 0 | 0 (3 240 positions, détours compris) |
| Fausses alertes à ×20, sans détour | 0 | 0 sur 82 126 positions (quatre simulations de 4 h, terminus compris) |

### Temps de réponse d'une réservation (ENF-02)

La création d'une réservation projette maintenant les deux points sur le tracé avec `points_trajet`. Le test de charge de 4C a été rejoué sur la même machine, sur `main` puis sur la branche : 50 clients, 10 taxis, 1 min, k6 v2.4.0.

| p95 | `main` | 6-C | Seuil |
|---|---|---|---|
| `POST /reservations` | 128 ms | 105 ms | 500 ms |
| `POST /reservations/:id/accepter` | 68 ms | 58 ms | 500 ms |

Toutes les réponses étaient correctes dans les deux cas, et ENF-02 reste respectée. L'écart en faveur de 6-C ne prouve pas que le code est plus rapide : il n'y a qu'une exécution de chaque côté.

## 9. Montant dû (RM-23)

L'encadrant a répondu sur HR-19 pendant cette partie : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » Le tarif d'un trajet croisé n'est donc plus une hypothèse ouverte. HR-19 et H3 sont validées dans le cahier des charges, et la règle RM-23 en découle : le prix entier (nombre de places × tarif de la ligne du taxi) est dû dès l'état À bord, quel que soit le point de descente.

`montantDh` était calculé pour tous les états, même pour une réservation annulée ou expirée. Il reste le prix annoncé. Le nouveau champ `montantDuDh` vaut `montantDh` pour `A_BORD` et `TERMINEE`, et 0 pour les autres états. Il est renvoyé dans l'historique du client et dans le détail d'un service du chauffeur. Les apps n'affichent pas encore ces montants.

## 10. Tests

| Suite | `main` (6-B) | 6-C | Résultat |
|---|---|---|---|
| Unitaires de l'API | 287 | 315 | tous passent |
| Intégration | 200 | 225 | tous passent |
| Concurrence ENF-01 (100 essais de 50 clients) | 1 | 1 | 0 surréservation |
| Apps Flutter | non relancé | 90 | tous passent |
| Back-office | non relancé | 40 | tous passent |

Les nouveaux tests d'intégration couvrent les deux défauts de la section 1, les trois distances de RM-09, la règle D4, l'exemple du cahier des charges (de Souissi vers une destination à 400 m du tronçon commun aux deux lignes), le scénario complet d'une déviation, les deux exemptions, la dépose suspendue et la concurrence entre une réservation et une entrée en déviation, rejouée 5 fois. Dix autres portent sur le montant dû (RM-23) : un par état de la réservation, plus un trajet croisé terminé. Quatre fichiers de tests d'intégration existants ont été adaptés : les réponses contiennent de nouveaux champs, deux seuils s'ajoutent, et OSRM est appelé une fois par ligne retenue.

Les tests ont tourné sur PostgreSQL 16 et Node 24. La CI utilise PostgreSQL 18.

## 11. Un défaut trouvé dans le simulateur

Pendant la mesure à ×1, j'ai vu que les taxis arrivaient au terminus en quelques minutes. Ils avançaient de 5 s simulées à chaque position, mais une position partait toutes les 1,1 s réelles : à ×1, ils roulaient environ 4,5 fois trop vite. Le défaut date de 4D-2 et touche les accélérations inférieures à ×4,5. Il est corrigé dans le commit `7da9e82`, et la première mesure à ×1 a été jetée puis refaite. Les simulations publiées en 4D, 5B-bis et 6-0 ont été faites à ×5 ou plus et ne sont pas concernées.

## 12. Limites

- Les simulations V1 contre V2 et l'étude de sensibilité ont été faites à ×20 seulement, avec une seule graine, pour tenir dans le temps. En 6-0, le passage à ×5 avait changé le signe d'un résultat : ces chiffres ne permettent pas de conclure sur le temps gagné par V2.
- La sonde a été lancée une seule fois. Ses tours sont espacés d'une minute, donc ils voient en partie les mêmes taxis : les 314 recherches ne sont pas indépendantes.
- Les simulations ont tourné sans OSRM. L'ETA est calculée le long du tracé à la vitesse de repli, et les détours sont des lignes droites. Avec OSRM, l'ordre entre deux lignes peut être différent.
- Aucun chauffeur simulé n'a de note. L'effet de la pénalité de 30 s par étoile n'est vérifié que par des tests unitaires.
- La marche est à vol d'oiseau (HR-20). Le vrai chemin est plus long, donc une fin à pied de 500 m peut dépasser les 7 min calculées.
- Les positions simulées sont exactement sur le tracé, sans erreur GPS. L'absence de fausse alerte est à confirmer sur la route.
- L'API a été coupée puis relancée pendant la dernière minute de la mesure à ×1. Les 9 détections étaient déjà faites.
- Pendant une déviation, la dépose automatique est suspendue. Même après « Je descends ici » (RM-17), le chauffeur doit appuyer sur « DÉPOSÉ ».

## 13. Reporté

Le journal des déviations (P1) est classé en extension. L'heure d'arrivée dans l'app (D8) et les sons distincts du chauffeur sont hors de la version réduite.
