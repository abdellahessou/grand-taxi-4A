# Résultats de la partie 5B-bis : projection commune sur les tracés

Cette partie corrige un défaut trouvé pendant 5B : sur trois des quatre lignes, l'abscisse du taxi (sa position le long du tracé, en mètres depuis le départ) pouvait sauter de près de 300 m d'une position à la suivante. Toutes les projections d'un point sur une ligne passent maintenant par une seule fonction SQL, `projeter_sur_ligne` (migration 012). Ce fichier décrit le problème, la mesure avant la correction, la correction elle-même, la mesure après, et ce qui reste imparfait.

## 1. Le problème

Jusqu'à 5B, chaque appel calculait l'abscisse avec `ST_LineLocatePoint(trace, point)`, qui renvoie le point du tracé le plus proche. C'est juste tant que le tracé ne repasse jamais près de lui-même. Or, après le recalage sur OSM (partie 3), trois tracés ne sont pas simples au sens de PostGIS :

| Ligne | `ST_IsSimple` | Zone où le tracé repasse près de lui-même |
|---|---|---|
| Agdal → Hay Riad | vrai | aucune |
| Bab Chellah → Hay Riad | faux | boucle de 1 250 à 1 650 m : le point à 1 350 m est à 2 m du point à 1 574 m |
| Hay Riad → Agdal | faux | boucle de 6 000 à 6 450 m : 6 100 m est à 2 m de 6 308 m, 6 400 m à 26 m de 6 216 m |
| Hay Riad → Bab Chellah | faux | petit rond-point de 8 850 à 8 935 m, 26 m de diamètre |

Dans ces zones, un taxi qui roule sur le second passage est ramené sur le premier dès que l'erreur GPS le rapproche de l'autre chaussée. Son abscisse recule alors de 200 à 300 m, puis repart en avant. Les conséquences touchent tout ce qui compare des abscisses : le client « devant le taxi » (EF-39), la recherche (destination après le client), l'ETA le long du tracé, la détection d'arrivée et de dépose, et l'abscisse des arrêts eux-mêmes.

## 2. Mesure avant la correction

Le script `npm run mesure:projection` fait rouler un taxi virtuel à 30 km/h, avec une position tous les 20 m (toutes les 2,4 s) décalée de 15 m pour simuler l'erreur GPS. Deux scénarios sont mesurés :

- **fixe** : le décalage garde la même direction pendant tout le parcours (un GPS qui dérive d'un côté), et on refait le parcours pour les 8 directions (0°, 45°, …, 315°) ;
- **tournant** : la direction tourne de 45° à chaque position (un bruit qui change), avec 8 directions de départ.

L'erreur est l'écart entre l'abscisse calculée et l'abscisse vraie du taxi. Avec l'ancienne projection, elle atteint **295 m** sur les deux boucles (BC→HR et HR→A), dans les deux scénarios. Sur le tracé simple (A→HR), elle ne dépasse pas 43 m : c'est l'effet des virages serrés, où un point décalé de 15 m est vraiment plus près d'une autre partie du virage. Cette erreur de 43 m existe donc quelle que soit la méthode.

## 3. La correction

### 3.1 Une fonction commune

`projeter_sur_ligne(ligne, point, abs_min, abs_max, abs_attendue)` renvoie l'abscisse, la distance au tracé et le point projeté. Elle ne cherche que dans l'intervalle `[abs_min, abs_max]` du tracé et découpe ce morceau en segments (`ST_DumpSegments`). Les segments à moins de (distance minimale + 20 m) du point sont jugés indiscernables par le GPS. La règle qui départage ces candidats dépend de l'appel :

- **point fixe** (arrêt, point de prise en charge, destination) : le premier passage dans l'intervalle (décision D2 a). Les segments consécutifs forment un même passage, représenté par sa projection locale ;
- **taxi** : le candidat dont l'abscisse est la plus proche de l'abscisse attendue, c'est-à-dire la dernière abscisse plus la dernière vitesse multipliée par le temps écoulé (correction 1 demandée à la validation du plan, voir 3.3).

La convention d'abscisse ne change pas : fraction de `ST_LineLocatePoint` multipliée par `longueur_m`. Sur un tracé simple, la fonction donne exactement l'ancien résultat, ce que vérifie un test de non-régression sur Agdal → Hay Riad à 1 m près.

Les six appels passent maintenant par cette fonction :

| Appel | Intervalle | Départage |
|---|---|---|
| Import des arrêts (`geojson.ts`) et recalcul de la migration 012 | après l'arrêt précédent | premier passage |
| Recherche : client | tracé entier | premier passage |
| Recherche : destination | après le client | premier passage |
| Réservation : prise en charge | tracé entier | premier passage |
| Réservation : dépose | après la prise en charge | premier passage |
| Position du taxi (`positions.service.ts`) | fenêtre D1 | abscisse attendue |
| « Je descends ici » (A5, RM-17) | après la prise en charge | abscisse attendue (celle du taxi) |

### 3.2 La fenêtre du taxi (D1 a)

Avec une position précédente sur la même ligne, la fonction cherche dans `[abscisse précédente − 100 m, abscisse précédente + max(300 m, 30 m/s × Δt)]`. Le recul de 100 m couvre l'erreur GPS ; l'avance couvre un taxi à 108 km/h. Sans position précédente, avec une autre ligne, ou si Δt dépasse `position_retrait_s` (60 s), elle cherche sur le tracé entier, comme au début d'un service.

### 3.3 Les deux corrections demandées à la validation du plan

**Correction 1, le taxi.** Le plan prévoyait la règle du premier passage partout. Appliquée au taxi, elle bloquerait son abscisse sur le premier passage pendant qu'il roule sur le second. Le taxi prend donc le candidat le plus proche de l'abscisse attendue. Le test « taxi aller puis retour » sur une ligne synthétique (1 000 m vers l'est, demi-tour, 1 000 m vers l'ouest sur une chaussée parallèle à 40 m) vérifie que l'abscisse reste croissante, à 30 m près, sur tout le trajet.

**Correction 2, la détection.** La détection compare des distances. Sur une avenue empruntée deux fois, un point de dépose sur la seconde chaussée est à moins de 100 m du taxi qui passe sur la première, et `TERMINEE` serait déclenchée avec le client encore à bord. Deux conditions sur l'abscisse ont été ajoutées (`actionsDetection` dans `regles.ts`) :

- dépose (`TERMINEE`) : distance au point de dépose ≤ tolérance **et** abscisse du taxi ≥ abscisse de dépose − tolérance ;
- arrivée au point de prise en charge (début de l'attente de 2 min) : distance ≤ `attente_distance_m` **et** abscisse du taxi ≥ abscisse de prise en charge − `attente_distance_m` ;
- approche (`EN_APPROCHE`) : inchangée, un déclenchement un peu tôt n'a pas de conséquence.

Tests : sur la ligne synthétique, une dépose à 1 700 m (retour) n'est pas déclenchée au passage de l'aller vers 340 m, et l'attente ne commence pas quand le taxi passe sur l'aller devant un point de prise en charge situé sur le retour. Sur Hay Riad → Agdal, une dépose à 6 400 m n'est pas déclenchée au passage vers 6 216 m, qui est à 26 m.

### 3.4 Trois écarts au plan, à valider

1. **Prise en charge projetée sur le tracé entier.** Le plan ne fixait pas l'intervalle. Prendre l'abscisse du taxi comme borne basse aurait rendu toujours vraie la vérification « client devant le taxi » (EF-39), puisque tout point serait projeté devant lui. La prise en charge est donc projetée sur le tracé entier (premier passage), puis comparée au taxi comme avant.
2. **Minimums locaux pour le taxi.** Parmi les segments à moins de (distance minimale + 20 m), seuls ceux qui sont plus proches du point que leurs deux voisins sont gardés pour le taxi. Sinon, sur une ligne droite, le segment suivant (à moins de 20 m) serait choisi dès que l'abscisse attendue est devant, et l'abscisse serait tirée de 20 m vers la prévision. Le test A5 l'a montré : 20 m d'écart au lieu de 0. La règle de la correction 1 reste la même, elle s'applique aux vrais passages.
3. **Sortie de fenêtre.** Si la projection dans la fenêtre est à plus de 100 m de la position (`SORTIE_FENETRE_M`), le serveur refait la projection sur le tracé entier, en gardant l'abscisse attendue pour départager. Ce cas arrive avec le simulateur accéléré, après une coupure courte où le taxi a beaucoup avancé, ou dans les tests qui « téléportent » le taxi. Sans ce repli, le taxi resterait bloqué au bord de la fenêtre.

### 3.5 Abscisses des arrêts

Le recalcul de la migration 012 projette chaque arrêt après le précédent. Deux arrêts changent, les autres bougent de 1 m au plus :

| Ligne | Arrêt | Avant | Après | Raison |
|---|---|---|---|---|
| Bab Chellah → Hay Riad | Avenue Moulay Hassan | 1 600 | 1 322 | le tracé passe deux fois à 1 m de l'arrêt : premier passage |
| Hay Riad → Bab Chellah | Avenue Moulay Hassan | 8 892 | 8 787 | l'arrêt est à 62–67 m des deux passages : premier passage |

C'est la limite de la règle D2 a : pour un point fixe à égale distance de deux passages, rien dans la géométrie ne dit lequel est le bon. Le premier passage est un choix par défaut, pas une observation. Sur le terrain, l'emplacement réel de l'arrêt (côté de l'avenue) trancherait. **Hypothèse à vérifier pendant l'étude de terrain**, inscrite comme HR-12 dans le cahier des charges (étape 2B, section 6.3).

## 4. Mesure après la correction

`npm run mesure:projection`, machine de l'étudiant (Windows, Docker Desktop), base de développement.

### Scénario fixe (8 directions constantes)

| Ligne | Zone (m) | Positions | Erreur max avant | Erreur max après | Positions > 30 m avant | après |
|---|---|---|---|---|---|---|
| Bab Chellah → Hay Riad | 1 200–1 700 | 208 | 295 m | 68 m | 60 | 3 |
| Hay Riad → Agdal | 5 950–6 450 | 208 | 295 m | 39 m | 53 | 1 |
| Hay Riad → Bab Chellah | 8 800–9 000 | 88 | 91 m | 101 m | 15 | 11 |
| Agdal → Hay Riad | tracé entier | 2 528 | 43 m | 73 m | 4 | 6 |
| Bab Chellah → Hay Riad | tracé entier | 3 840 | 295 m | 68 m | 82 | 18 |
| Hay Riad → Agdal | tracé entier | 2 960 | 295 m | 112 m | 60 | 11 |
| Hay Riad → Bab Chellah | tracé entier | 4 080 | 91 m | 101 m | 16 | 13 |

### Scénario tournant

| Ligne | Zone (m) | Positions | Erreur max avant | Erreur max après | Positions > 30 m avant | après |
|---|---|---|---|---|---|---|
| Bab Chellah → Hay Riad | 1 200–1 700 | 208 | 295 m | 38 m | 60 | 2 |
| Hay Riad → Agdal | 5 950–6 450 | 208 | 295 m | 25 m | 53 | 0 |
| Hay Riad → Bab Chellah | 8 800–9 000 | 88 | 91 m | 94 m | 15 | 4 |
| Agdal → Hay Riad | tracé entier | 2 528 | 43 m | 43 m | 4 | 4 |
| Bab Chellah → Hay Riad | tracé entier | 3 840 | 295 m | 60 m | 82 | 15 |
| Hay Riad → Agdal | tracé entier | 2 960 | 295 m | 147 m | 60 | 9 |
| Hay Riad → Bab Chellah | tracé entier | 4 080 | 91 m | 94 m | 16 | 6 |

### Lecture

- Sur les deux boucles, le saut de 295 m disparaît. L'erreur maximale tombe à 25–68 m selon le scénario, et le nombre de positions à plus de 30 m passe de 53–60 à 0–3 par zone. L'objectif du plan (moins de 30 m) est **partiellement atteint** : l'erreur maximale reste de 68 m (boucle de Bab Chellah → Hay Riad, scénario fixe), et le rond-point de 26 m de Hay Riad → Bab Chellah est indécidable avec 15 m d'erreur GPS. L'objectif est tenu sur la boucle de Hay Riad → Agdal en scénario tournant (25 m) ; sur celle de Bab Chellah → Hay Riad, 2 positions sur 208 sont entre 30 et 38 m.
- **Rond-point de Hay Riad → Bab Chellah.** L'erreur reste de l'ordre de 90–100 m, avant comme après. Le rond-point fait 26 m de diamètre pour 85 m de tracé : tous ses points sont à moins de 26 m les uns des autres, donc indiscernables avec 15 m d'erreur GPS. L'abscisse ne peut pas y être plus précise que la longueur du rond-point. Aucun arrêt n'est dans le rond-point : le plus proche, « Avenue Moulay Hassan », est à 63 m de son centre, juste avant (8 787 m). L'abscisse redevient juste dès la sortie, aux positions suivantes.
- **Retard après un virage.** Le scénario fixe est le plus dur : un biais constant de 15 m dans un virage serré donne une abscisse en retard, puis l'abscisse attendue, calculée depuis cette abscisse en retard, garde le taxi sur le mauvais candidat pendant 2 à 4 positions (5 à 10 s). D'où les 73 m sur A→HR (contre 43 m avant) et les 112–147 m sur le tracé entier de HR→A, à l'entrée de sa boucle quand le taxi vient du début de la ligne. Dans chaque cas, l'abscisse se recale toute seule.

### Variantes essayées

Pour réduire ce retard, trois variantes du départage du taxi ont été mesurées avec le même script, puis abandonnées :

| Variante | Effet principal |
|---|---|
| Score `distance + 0,5 × écart à l'abscisse attendue` | A→HR revient à 43 m, mais HR→A passe à 102 m (zone) et 162 m (tracé entier) |
| Candidats plausibles (à moins de 60 m, puis 40 m, de l'attendue) départagés par la distance | BC→HR remonte à 379 m : un mauvais choix se propage |
| Bande de 10 m au lieu de 20 m pour le taxi | HR→A remonte à 178–194 m |

La règle retenue (correction 1, plus proche de l'abscisse attendue parmi les candidats à moins de 20 m) donne le meilleur résultat sur les deux boucles, qui sont le problème de départ. Le retard après un virage est transitoire.

## 5. Non-régression et autres mesures

| Vérification | Résultat |
|---|---|
| Tests unitaires (`npm test`) | 238 / 238 |
| Tests d'intégration (`npm run test:int`) | 124 / 124, dont 15 nouveaux dans `projection-5bbis.int-spec.ts` |
| Concurrence sur la dernière place (`npm run test:concurrence`) | 1 / 1 |
| Démo du simulateur (`--demo --acceleration 10`) | « Démo réussie », tous les états jusqu'à `TERMINEE` |
| ENF-03 (`npm run mesure:temps-reel`) | p95 20 ms (médiane 14 ms, max 97 ms), 200 / 200 reçues, respectée |
| ENF-06 | état retrouvé en 3,5 s au plus après le retour du réseau, respectée |

Le p95 de ENF-03 passe de 13–15 ms à 20 ms sur la machine de l'étudiant. La projection coûte plus cher : environ 1,3 ms par position du taxi avec la fenêtre, et 5,5 ms sur le tracé entier (mesure sur 800 appels). La recherche, qui projette le client et la destination sur chaque ligne, ajoute ainsi une quarantaine de millisecondes. Ces coûts restent très loin des seuils (3 s pour ENF-03).

## 6. Tests ajoutés

`backend/test/integration/projection-5bbis.int-spec.ts` ajoute deux lignes synthétiques le temps des tests : un aller-retour sur deux chaussées à 40 m, et un tracé qui se recoupe à angle droit.

- Point fixe : premier passage quand le point est entre deux chaussées ou au croisement, bon passage quand il est net.
- Intervalle : bornes respectées, et ramené à `abs_min` quand l'intervalle est vide.
- Taxi : abscisse attendue pour départager deux passages, aller-retour croissant à 30 m près, croisement sans saut.
- Tracés réels avec 15 m d'erreur GPS en direction tournante : BC→HR 1 200–1 700, HR→A 5 950–6 450, HR→BC 8 800–9 000, erreur < 30 m. Contrôle que l'ancienne projection sautait de plus de 150 m sur les deux boucles.
- Reprise du tracé entier après plus de 60 s sans position.
- Non-régression sur Agdal → Hay Riad : mêmes abscisses qu'avant à 1 m près, arrêts à 0, 912, 2 056, 5 231 et 6 313 m.
- Détection (correction 2) : les trois cas décrits en 3.3.
