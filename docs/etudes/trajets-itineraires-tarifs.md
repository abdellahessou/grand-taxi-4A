# Trajets, itinéraires et tarifs : inventaire des données du projet

PFA Grand taxi intra-ville, Rabat. Fichier compilé le 10/12/2026, mis à jour le 22/12/2026 : règle de tarif (RM-23), détours et trajet croisé (RM-09), boucles des tracés et abscisses en base (partie 5B-bis).

## 0. À lire avant tout

**Aucune recherche web n'a été faite sur les trajets, les itinéraires ou les tarifs.** Ce fichier ne contient donc aucune donnée issue d'internet, d'un site officiel, d'un arrêté préfectoral ou d'un relevé réel. Toutes les valeurs viennent de cinq provenances, détaillées en section 1 :

1. le tableur de l'étude de terrain que tu as envoyé (marqué « ÉTUDE DE TERRAIN SIMULÉE ») ;
2. les huit fichiers GeoJSON que tu as envoyés (marqués « SIMULÉ ») ;
3. les calculs d'itinéraire faits par OSRM sur les données OpenStreetMap, lancés sur ta machine ;
4. mes propres analyses et calculs sur ces fichiers (CDC, recalage, détection de boucles, distances) ;
5. des réponses de l'encadrant (source réelle), pour les règles de tarif et de détour : aucune ne donne de montant en dirhams.

Le tableur le dit lui-même : « Les tarifs (6–7 DH) et les tracés GPS sont des estimations à vérifier. » Aucune valeur de ce fichier n'est vérifiée sur le terrain. Les montants en dirhams, les durées, les heures de pointe et les positions des stations restent des **hypothèses** (HR-1, HR-2, HR-3, HR-7, HR-10 du CDC), tout comme les heures de nuit (HR-18).

Convention : les coordonnées sont en `[longitude, latitude]` (WGS 84, ordre GeoJSON). Les dates sont au format JJ/MM/AAAA. Les heures d'envoi des fichiers sont en UTC.

## 1. Sources et provenance

| ID | Source | Nature | Provenance | Date d'obtention |
|---|---|---|---|---|
| S1 | Tableur de terrain, version 2 (`uploads/hearth/37f65769-…`, 48 935 octets) | Simulé : entretiens et relevés fictifs construits « à partir d'une analyse documentaire » et de proto-personas | Envoyé par toi dans le projet | 08/12/2026, 17:43 UTC |
| S1' | Tableur de terrain, version 1 (`uploads/hearth/c6e4ac16-…`, 48 590 octets) | Idem, version antérieure | Envoyé par toi | 08/12/2026, 17:23 UTC |
| S2 | GeoJSON, version 2 : `923c1f89` (Agdal → Hay Riad), `c9685acf` (Hay Riad → Agdal), `374f4a49` (Bab Chellah → Hay Riad), `c5d31317` (Hay Riad → Bab Chellah) | Simulé : « tracé approximatif, non relevé sur le terrain » | Envoyés par toi | 08/12/2026, 17:43 UTC |
| S2' | GeoJSON, version 1 : `6072d5c8`, `21ba3f55`, `963e9eb2`, `8a5a4c7b` (mêmes lignes, même ordre) | Idem, version antérieure | Envoyés par toi | 08/12/2026, 17:23 UTC |
| S3 | OSRM v26.11.0 (`ghcr.io/project-osrm/osrm-backend:v26.11.0-debian`), profil voiture (`/opt/car.lua`), algorithme MLD, service `route/v1/driving` avec `overview=full&geometries=geojson` | Calcul d'itinéraire sur la carte | Lancé sur ta machine par `osrm/preparer.ps1` puis `npm run recaler:traces` | 09/12/2026 |
| S4 | Extrait OpenStreetMap du Maroc, `https://download.geofabrik.de/africa/morocco-latest.osm.pbf`, découpé sur `RABAT_BBOX` | Données cartographiques communautaires | Téléchargé par `preparer.ps1` sur ta machine | **Date de l'extrait non connue** (fichier « latest » ; la date du téléchargement n'a pas été notée) |
| S5 | Cahier des charges, étape 2B (document en ligne, rév. 11) | Analyse de S1 et S2 | Rédigé par moi | 08/12/2026, HR-10 ajouté le 09/12/2026 |
| S6 | Protocole de relevé, étape 2A (document en ligne) | Méthode prévue, pas de données | Rédigé par moi | Avant le 08/12/2026 |
| S7 | GeoJSON actuels du dépôt (`backend/data/geojson/*.geojson`) | S2 avec arrêts déplacés par moi et tracé recalculé par OSRM | Fichiers modifiés le 09/12/2026 | 09/12/2026 |
| S8 | Mes calculs du 10/12/2026 (longueur des tracés et abscisse des arrêts par la formule de haversine, rayon 6 371 008,8 m) | Calcul géométrique | Script Python sur S7 | 10/12/2026 |
| S9 | Réponse de l'encadrant sur HR-19 : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » | Réelle | Transmise par toi | 22/12/2026 |
| S10 | Réponses de l'encadrant sur le trajet du taxi : « Le chauffeur respecte son trajet même s'il n'a plus qu'un dernier client, sauf si le trajet est coupé par des travaux ou un incendie. » ; prendre un taxi d'une ligne croisée, « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office » | Réelle | Transmises par toi, CDC partie 1 (points 1 et 8) | Partie 5B, puis décembre 2026 |

## 2. Vue d'ensemble des lignes

Deux lignes, chacune dans les deux sens, soit quatre trajets. Toutes sont dans la ville de Rabat.

| Trajet | Sens (propriété `sens`) | Fichier du dépôt | Nom de fichier cité dans le tableur | Tarif (DH/place) | Durée (min) | Longueur déclarée (km) | Longueur après recalage OSRM (km) |
|---|---|---|---|---|---|---|---|
| Agdal → Hay Riad | aller | `agdal-hay-riad.geojson` | `agdal_hayriad_aller.geojson` | 6 | 22 | 6,1 | 6,32 |
| Hay Riad → Agdal | retour | `hay-riad-agdal.geojson` | `hayriad_agdal_retour.geojson` | 6 | 26 | 6,1 | 7,39 |
| Bab Chellah → Hay Riad | aller | `bab-chellah-hay-riad.geojson` | `babchellah_hayriad_aller.geojson` | 7 | 30 | 9,4 | 9,60 |
| Hay Riad → Bab Chellah | retour | `hay-riad-bab-chellah.geojson` | `hayriad_babchellah_retour.geojson` | 7 | 28 | 9,4 | 10,20 |

Propriétés communes aux quatre fichiers (S2 et S7) :

| Propriété | Valeur |
|---|---|
| `ville` | Rabat |
| `heures_pointe` | `07:30-09:30, 17:30-19:30` |
| `date_releve` | vide (`null`) |
| `places_libres_depart` | 0 (absent de la version S2') |
| `nature` | « SIMULÉ : tracé approximatif, non relevé sur le terrain, à recaler sur OpenStreetMap. Départ plein de la station ; montées et descentes en route conformes à l'onglet Relevés lignes. » |

## 3. Détail par trajet

Pour chaque trajet : le relevé du tableur (S1), les arrêts (S2 puis S7), les montées et descentes (S2), les longueurs à chaque étape (S3, S8) et les remarques.

### 3.1 Agdal → Hay Riad

**Relevé du tableur (S1, onglet Relevés lignes)**

| Champ | Valeur |
|---|---|
| Date | « simulé » (pas de date) |
| Heure départ / arrivée | 08:30 / 08:52 |
| Durée | 22 min |
| Longueur | 6,1 km |
| Tarif par place | 6 DH |
| Attente à la station | 12 min |
| Montées / descentes en route | 3 / 4 |
| Remarques | « Trajet simulé ; embouteillage au rond-point de Souissi » |

Le tableur contient aussi une ligne EXEMPLE sur ce trajet (10/12/2026, 08:30–08:52, 22 min, 6,5 km, 6 DH, attente 12 min, 2 montées, 3 descentes), marquée « Exemple de format, valeurs non relevées ». Elle n'est pas une donnée.

**Arrêts**

| Ordre | Type | Nom | Coordonnées S2 | Coordonnées actuelles S7 | Abscisse sur le tracé S7 (m) | Écart au tracé (m) |
|---|---|---|---|---|---|---|
| 1 | départ | Station Agdal | -6.8505, 33.999 | inchangé | 0 | 0 |
| 2 | arrêt | Avenue Ibn Sina | -6.856, 33.9925 | -6.85516, 33.99243 | 938 | 0 |
| 3 | arrêt | Rond-point Souissi | -6.8605, 33.983 | -6.86264, 33.98444 | 2 089 | 0 |
| 4 | arrêt | Avenue Annakhil | -6.869, 33.964 | inchangé | 5 254 | 20 |
| 5 | arrivée | Hay Riad, Mahaj Riad | -6.872, 33.959 | -6.8721, 33.95944 | 6 317 | 0 |

**Montées et descentes (S2 version 2, identiques dans S7)**

Le taxi part plein (`places_libres_depart` = 0).

| Heure | Type | Passagers | Places libres après | Coordonnées |
|---|---|---|---|---|
| 08:33 | descente | 1 | 1 | -6.85507, 33.9936 |
| 08:37 | montée | 1 | 0 | -6.85832, 33.9876 |
| 08:40 | descente | 2 | 2 | -6.86114, 33.98143 |
| 08:42 | montée | 1 | 1 | -6.86285, 33.97726 |
| 08:45 | descente | 1 | 2 | -6.86548, 33.97104 |
| 08:48 | montée | 2 | 0 | -6.86751, 33.96697 |
| 08:50 | descente | 1 | 1 | -6.86964, 33.96294 |

Bilan : 3 montées (4 passagers), 4 descentes (5 passagers). Le compteur de places est cohérent d'un point à l'autre (vérifié le 10/12/2026). La descente finale à Hay Riad n'est pas un point du fichier.

Version S2' (17:23), remplacée : 3 points seulement, montée 08:38 au rond-point Souissi (1 passager, 0 place après), descente 08:47 et montée 08:48 à l'avenue Annakhil (1 passager chacune). La montée de 08:38 laissait 0 place sans descente préalable, ce que le CDC (section 0) avait signalé comme anomalie.

**Longueurs (S2, S3, S8)**

| Étape | Longueur (km) | Points du tracé |
|---|---|---|
| Tracé simplifié d'origine (S2) | 4,89 | 6 |
| Premier passage OSRM (S3) | 8,17 | non noté |
| Après déplacement des arrêts et nouveau passage OSRM (S3, S7) | 6,32 | 281 |
| Longueur déclarée dans le tableur | 6,1 | |
| Itinéraire OSRM direct Agdal → Hay Riad, sans arrêts intermédiaires (contrôle fait par toi) | 5,4625 (425,4 s) | |

### 3.2 Hay Riad → Agdal

**Relevé du tableur (S1)**

| Champ | Valeur |
|---|---|
| Date | « simulé » |
| Heure départ / arrivée | 18:20 / 18:46 |
| Durée | 26 min |
| Longueur | 6,1 km |
| Tarif par place | 6 DH |
| Attente à la station | 15 min |
| Montées / descentes en route | 2 / 3 |
| Remarques | « Trajet simulé ; pointe du soir » |

**Arrêts**

| Ordre | Type | Nom | Coordonnées S2 | Coordonnées actuelles S7 | Abscisse S7 (m) | Écart au tracé (m) |
|---|---|---|---|---|---|---|
| 1 | départ | Station Hay Riad | -6.872, 33.959 | inchangé | 0 | 0 |
| 2 | arrêt | Avenue Annakhil | -6.869, 33.964 | inchangé | 1 521 | 20 |
| 3 | arrêt | Rond-point Souissi | -6.8605, 33.983 | -6.86262, 33.98425 | 4 644 | 0 |
| 4 | arrêt | Avenue Ibn Sina | -6.856, 33.9925 | inchangé | 6 208 | 6 |
| 5 | arrivée | Agdal | -6.8505, 33.999 | inchangé | 7 394 | 0 |

L'arrivée s'appelle « Agdal » dans ce fichier et le départ de l'aller s'appelle « Station Agdal ». Les coordonnées sont les mêmes. Je n'ai pas tranché s'il s'agit du même lieu.

**Montées et descentes (S2 version 2, identiques dans S7)**

| Heure | Type | Passagers | Places libres après | Coordonnées |
|---|---|---|---|---|
| 18:26 | descente | 1 | 1 | -6.8665, 33.969 |
| 18:29 | montée | 1 | 0 | -6.86455, 33.9731 |
| 18:33 | descente | 2 | 2 | -6.86199, 33.97935 |
| 18:36 | montée | 1 | 1 | -6.86026, 33.98351 |
| 18:41 | descente | 1 | 2 | -6.85638, 33.9917 |

Bilan : 2 montées (2 passagers), 3 descentes (4 passagers). Compteur cohérent.

Version S2' : 2 points au rond-point Souissi, descente 18:34 (2 passagers, 2 places après) et montée 18:35 (2 passagers, 0 place après).

**Longueurs**

| Étape | Longueur (km) | Points du tracé |
|---|---|---|
| Tracé simplifié d'origine (S2) | 4,89 | 6 |
| Premier passage OSRM | 7,98 | non noté |
| Final (S7) | 7,39 | 386 |
| Longueur déclarée | 6,1 | |

L'écart de 1,29 km avec la longueur déclarée vient en grande partie du début du trajet : de la station Hay Riad à l'avenue Annakhil, OSRM fait 1,52 km par la route alors que la distance à vol d'oiseau est de 0,62 km. Ce détour est imposé par le réseau routier OpenStreetMap pour la position retenue de la station, elle-même approximative (HR-10).

### 3.3 Bab Chellah → Hay Riad

**Relevé du tableur (S1)**

| Champ | Valeur |
|---|---|
| Date | « simulé » |
| Heure départ / arrivée | 10:05 / 10:35 |
| Durée | 30 min |
| Longueur | 9,4 km |
| Tarif par place | 7 DH |
| Attente à la station | 22 min |
| Montées / descentes en route | 2 / 4 |
| Remarques | « Trajet simulé ; partage le tronçon Agdal → Hay Riad avec la ligne 1 » |

**Arrêts**

| Ordre | Type | Nom | Coordonnées S2 | Coordonnées actuelles S7 | Abscisse S7 (m) | Abscisse en base (m) | Écart au tracé (m) |
|---|---|---|---|---|---|---|---|
| 1 | départ | Station Bab Chellah | -6.833, 34.018 | inchangé | 0 | 0 | 0 |
| 2 | arrêt | Avenue Moulay Hassan | -6.84, 34.01 | -6.84074, 34.01202 | 1 608 | 1 322 | 0 |
| 3 | arrêt | Agdal, avenue de France | -6.847, 34.002 | inchangé | 3 043 | 3 019 | 15 |
| 4 | arrêt | Rond-point Souissi | -6.8605, 33.983 | -6.86264, 33.98444 | 5 758 | 5 746 | 0 |
| 5 | arrivée | Hay Riad, Mahaj Riad | -6.872, 33.959 | inchangé | 9 601 | 9 596 | 0 |

L'arrêt « Avenue Moulay Hassan » est à 1 322 m en base depuis la partie 5B-bis (1 600 m avant). Le tracé passe deux fois à 1 m de cet arrêt et la base retient le premier passage, alors que mon calcul de haversine avait pris le second. Le bon côté de l'avenue reste à vérifier sur place (HR-12).

**Montées et descentes (S2 version 2, identiques dans S7)**

| Heure | Type | Passagers | Places libres après | Coordonnées |
|---|---|---|---|---|
| 10:11 | descente | 1 | 1 | -6.84262, 34.007 |
| 10:14 | montée | 1 | 0 | -6.84745, 34.00152 |
| 10:20 | descente | 2 | 2 | -6.85693, 33.99054 |
| 10:23 | descente | 1 | 3 | -6.85993, 33.98421 |
| 10:26 | montée | 2 | 1 | -6.86263, 33.9778 |
| 10:30 | descente | 1 | 2 | -6.86687, 33.96825 |

Bilan : 2 montées (3 passagers), 4 descentes (5 passagers). Compteur cohérent.

Version S2' : descente 10:18 et montée 10:19 à l'avenue de France (1 passager chacune), descente 10:27 au rond-point Souissi (1 passager, 1 place après).

**Longueurs**

| Étape | Longueur (km) | Points du tracé |
|---|---|---|
| Tracé simplifié d'origine (S2) | 7,55 | 8 |
| Premier passage OSRM | 12,34 | non noté |
| Final (S7) | 9,60 | 438 |
| Longueur déclarée | 9,4 | |

### 3.4 Hay Riad → Bab Chellah

**Relevé du tableur (S1)**

| Champ | Valeur |
|---|---|
| Date | « simulé » |
| Heure départ / arrivée | 12:10 / 12:38 |
| Durée | 28 min |
| Longueur | 9,4 km |
| Tarif par place | 7 DH |
| Attente à la station | 8 min |
| Montées / descentes en route | 1 / 3 |
| Remarques | « Trajet simulé ; hors pointe » |

**Arrêts**

| Ordre | Type | Nom | Coordonnées S2 | Coordonnées actuelles S7 | Abscisse S7 (m) | Abscisse en base (m) | Écart au tracé (m) |
|---|---|---|---|---|---|---|---|
| 1 | départ | Station Hay Riad | -6.872, 33.959 | -6.87046, 33.95861 | 0 | 0 | 0 |
| 2 | arrêt | Rond-point Souissi | -6.8605, 33.983 | -6.86262, 33.98425 | 3 887 | 3 919 | 0 |
| 3 | arrêt | Agdal, avenue de France | -6.847, 34.002 | -6.8456, 34.00198 | 7 354 | 7 346 | 0 |
| 4 | arrêt | Avenue Moulay Hassan | -6.84, 34.01 | inchangé | 8 908 | 8 787 | 62 |
| 5 | arrivée | Station Bab Chellah | -6.833, 34.018 | inchangé | 10 199 | 10 192 | 0 |

L'arrêt « Avenue Moulay Hassan » est à 8 787 m en base depuis la partie 5B-bis (8 892 m avant). Il est à 62–67 m des deux passages du tracé, et la base retient le premier (HR-12).

La station Hay Riad n'a plus la même position dans ce fichier (-6.87046, 33.95861) que dans `hay-riad-agdal.geojson` (-6.872, 33.959). L'écart vient du déplacement fait le 09/12/2026 pour supprimer une boucle. Les deux positions restent approximatives (HR-10). L'avenue Moulay Hassan reste à 62 m du tracé : c'est l'écart le plus grand des quatre fichiers.

**Montées et descentes (S2 version 2, identiques dans S7)**

| Heure | Type | Passagers | Places libres après | Coordonnées |
|---|---|---|---|---|
| 12:18 | descente | 1 | 1 | -6.86263, 33.9778 |
| 12:24 | descente | 1 | 2 | -6.85693, 33.99054 |
| 12:27 | montée | 1 | 1 | -6.85251, 33.99618 |
| 12:32 | descente | 1 | 2 | -6.84262, 34.007 |

Bilan : 1 montée (1 passager), 3 descentes (3 passagers). Compteur cohérent.

Version S2' : un seul point, descente 12:25 à l'avenue de France (1 passager, 1 place après).

**Longueurs**

| Étape | Longueur (km) | Points du tracé |
|---|---|---|
| Tracé simplifié d'origine (S2) | 7,55 | 8 |
| Premier passage OSRM | 11,52 | non noté |
| Final (S7) | 10,20 | 448 |
| Longueur déclarée | 9,4 | |

## 4. Tarifs

### 4.1 Valeurs et sources

Toutes les réponses ci-dessous sont des réponses **simulées** (S1, onglet Réponses, colonne « Nature de la donnée » = « Réponse simulée »).

| Entretien | Profil, lieu | Question | Réponse résumée | Chiffre extrait | Verdict H3 dans le tableur |
|---|---|---|---|---|---|
| C01 | Chauffeur, station Agdal, Agdal → Hay Riad | C5 | « Tarif fixé par les autorités, affiché à la station ; donne 6 DH le jour » | 6 DH | Confirme |
| C01 | idem | C6 | « Même prix quel que soit le point de descente » | | Confirme |
| C02 | Chauffeur, station Agdal | C5 | « 6 DH le jour, environ 50 % de plus la nuit » | 6 DH | Confirme |
| C04 | Chauffeur, station Hay Riad, Hay Riad → Agdal | C6 | « Même prix, mais réduit parfois pour un trajet très court » | | Flou |
| C07 | Chauffeur, station Bab Chellah, Bab Chellah → Hay Riad | C5 | « Tarif fixé par la préfecture, 7 DH sur cette ligne » | 7 DH | Confirme |
| C07 | idem | C6 | « Même prix pour tous » | | Confirme |
| C10 | Chauffeur propriétaire de son agrément, station Agdal | C5 | « 6 DH la journée » | 6 DH | Confirme |
| U03 | Usager, station Agdal | U8 | « 6 DH, prix clair » | 6 DH | Confirme |
| U03 | idem | U10 | « Ne veut pas payer plus cher qu'au bord de la route » | | (Adoption) |
| U08 | Usager, bord de route Souissi | U8 | « 6 ou 7 DH selon le chauffeur » | 6 DH | Flou |
| U11 | Usager, station Hay Riad | U8 | « 6 DH, plus cher la nuit sans affichage clair » | 6 DH | Flou |

Questions posées (S1, onglet Questions) :

- C5 : « Le prix d'une place sur cette ligne, c'est combien, et qui le fixe ? » (H3)
- C6 : « Quelqu'un qui descend à mi-chemin paie le même prix que celui qui va jusqu'au bout ? » (H3)
- U8 : « Vous payez combien sur ce trajet, et le prix vous paraît clair ? » (H3)

Hypothèse H3 (S1, onglet Hypothèses) : « Le tarif est fixé par place et par ligne, quelle que soit la distance parcourue ».

### 4.2 Ce qui a été retenu et son statut

| Élément | Valeur retenue | Où | Statut |
|---|---|---|---|
| Tarif Agdal ↔ Hay Riad | 6 DH par place | Tableur (Relevés lignes), GeoJSON `tarif_dh`, CDC « Chiffres retenus » | Hypothèse HR-2, non vérifiée |
| Tarif Bab Chellah ↔ Hay Riad | 7 DH par place | idem | Hypothèse HR-2, non vérifiée |
| Majoration de nuit | environ +50 % | C02, U11 ; CDC | Hypothèse HR-2 pour le taux, HR-18 pour les heures (20 h à 6 h, non vérifiées) |
| Qui fixe le tarif | « les autorités » (C01), « la préfecture » (C07) | Réponses simulées | Non vérifié, aucun texte officiel consulté |
| Prix identique quel que soit le point de descente | oui, sans réduction pour un trajet très court (celle citée par C04 n'est pas retenue) | S9 ; réponses simulées C01, C07 ; RM-23 | Validé par l'encadrant |
| Prix d'un trajet croisé | tarif par place de la ligne du taxi | S9 ; RM-23 | Validé par l'encadrant |
| Moment où le prix est dû | dès l'état À bord ; rien n'est dû si le client n'est jamais monté | S9 ; RM-23 | Validé par l'encadrant ; le cas du client jamais monté est déduit (RM-08) |
| Paiement | espèces à bord | Remarques terrain (synthèse) ; RM-12 | Choix de périmètre |
| Règle RM-12 du CDC | « Le tarif par place est affiché à titre indicatif par ligne, avec la mention de la majoration de nuit ; il est payé en espèces à bord » | CDC | Règle de conception, dépend de HR-2 |

Le tarif est le même dans les deux sens d'une ligne dans toutes les sources. Un trajet partiel ou croisé coûte le tarif normal de la ligne du taxi, par place, et il est dû dès À bord. Cette règle vient de l'encadrant (S9, RM-23). Les montants de 6 et 7 DH auxquels elle s'applique restent une hypothèse (HR-2).

## 5. Temps, attentes et heures de pointe

| Indicateur | Valeur | Sources | Statut |
|---|---|---|---|
| Durée du trajet | 22 à 30 min | Relevés lignes | Simulé |
| Attente du taxi à la station | 3 à 5 min en pointe, 20 à 30 min en heure creuse | Remarques terrain (jeudi, samedi), C07 (25 min) | Simulé |
| Attente du taxi à la station, par relevé | 12 / 15 / 22 / 8 min (dans l'ordre 3.1 à 3.4) | Relevés lignes | Simulé |
| Attente usager, matin, station Agdal | 8 à 18 min | U01 (15), U02 (18), U03 (10), U04 (8) | Simulé |
| Attente usager, matin, bord de route Souissi | 15 à 22 min | U06 (22), U07 (15), U08 (20) | Simulé |
| Attente usager, soir | 15 à 25 min | U09 (18), U10 (25), U11 (15), U14 (25) | Simulé |
| Attente usager, heure creuse, Bab Chellah | 10 min | U12 | Simulé |
| Attente usager, matin, Bab Chellah | 20 min | U13 | Simulé |
| Taxis pleins vus avant une place | 3 à 6 | U04 (3), U06 (6), U07 (4), U08 (6), U10 (4), U14 (5) | Simulé |
| Heures de pointe | 07:30–09:30 et 17:30–19:30 | Propriété `heures_pointe` des GeoJSON | Hypothèse HR-7 : aucune réponse ne les donne directement |
| Attente d'un client absent | 0 à 2 min | C04 (1), C06 (2), C08 (0) | Simulé |
| Durée OSRM Agdal → Hay Riad direct | 425,4 s | S3, ton contrôle | Calcul, pas une mesure |

Les durées OSRM des quatre tracés finaux n'ont pas été notées.

## 6. Détours

Le taxi ne fait aucun détour. C'est la réponse de l'encadrant (S10), et RM-09 la reprend : le chauffeur respecte son trajet, même avec un dernier client à bord. S'il est forcé de quitter son tracé par des travaux ou un incendie, c'est une déviation imposée, traitée par RM-16.

Les réponses simulées sur le détour restent dans ce tableau comme historique.

| Indicateur | Valeur | Sources | Statut |
|---|---|---|---|
| Règle retenue | aucun détour ; dépose sur le tracé et fin à pied d'au plus `marche_max_m` (500 m) | S10 ; RM-09 | Validé par l'encadrant |
| Détour accepté par le chauffeur | 0 min (C03, C07, C09) ; 3 à 5 min pour les autres (C01 : 3, C02 : 5, C04 : 4 et 1 km max le soir, C05 : 3, C06 : 3, C08 : 4, C10 : 3) | Question C8 | Réponses simulées, contredites par l'encadrant, non retenues |
| Détour accepté par l'usager | 3 à 10 min, 5 min le plus souvent (U01 : 5, U02 : 3, U04 : 5, U06 : 10, U08 : 5, U09 : 5, U10 : 3, U13 : 5) | Question U7 | Réponses simulées, contredites par l'encadrant, non retenues |
| Proposition de l'onglet Encadrant (Q4) | corridor de 300 m, aucun détour en milieu de ligne, 3 min au plus en fin de ligne | Proposition de l'étude, pas une réponse de l'encadrant | Remplacée par S10 : aucun détour, en fin de ligne non plus |
| Remarques terrain (synthèse) | trajet croisé en V1 entre lignes qui partagent un tronçon, détour de 5 min au plus | Remarques terrain | Simulé, contredit par l'encadrant, non retenu |
| Première version de RM-09 | 3 min en fin de ligne | Ma proposition dans le CDC | Supprimée depuis la réponse de l'encadrant |

## 7. Relations entre les données

### 7.1 Tronçon commun et trajet croisé

Les deux lignes passent par le rond-point Souissi et finissent (ou commencent) à Hay Riad. Les noms et l'ordre des arrêts le montrent :

- Agdal → Hay Riad : Station Agdal, Ibn Sina, **Souissi**, Annakhil, **Hay Riad**.
- Bab Chellah → Hay Riad : Bab Chellah, Moulay Hassan, avenue de France, **Souissi**, **Hay Riad**.

Le tableur dit que la ligne Bab Chellah « partage le tronçon Agdal → Hay Riad avec la ligne 1 ». Souissi → Hay Riad est donc un trajet direct sur les deux lignes : les deux arrêts sont à moins de 40 m des deux tracés aller (calcul PostGIS du 22/12/2026). Un client qui fait ce trajet peut prendre un taxi de l'une ou de l'autre ligne.

Un trajet est croisé, au sens de RM-09, quand la destination du client est à plus de `corridor_m` (300 m) et à au plus `marche_max_m` (500 m) du tracé. Le taxi dépose alors le client au point du tracé le plus proche, et le client finit à pied. Exemple : le même client part de Souissi, mais sa destination est à 400 m du tracé. Au-delà de 500 m, la ligne n'est pas proposée.

Deux limites à noter sur le tronçon commun :

- la ligne Bab Chellah n'a pas d'arrêt « Avenue Annakhil » ni « Avenue Ibn Sina » dans son fichier, et son arrêt Agdal est « avenue de France », pas « Station Agdal » ;
- après recalage, le rond-point Souissi a exactement les mêmes coordonnées dans les deux trajets aller (-6.86264, 33.98444) et dans les deux trajets retour (-6.86262, 33.98425). En revanche, je n'ai pas mesuré sur quelle longueur les deux tracés OSRM se superposent vraiment entre Souissi et Hay Riad.

### 7.2 Arrêts partagés entre fichiers

| Nom | Fichiers | Coordonnées actuelles |
|---|---|---|
| Rond-point Souissi (aller) | agdal-hay-riad, bab-chellah-hay-riad | -6.86264, 33.98444 |
| Rond-point Souissi (retour) | hay-riad-agdal, hay-riad-bab-chellah | -6.86262, 33.98425 |
| Hay Riad, Mahaj Riad (arrivée) | agdal-hay-riad : -6.8721, 33.95944 ; bab-chellah-hay-riad : -6.872, 33.959 | deux positions |
| Station Hay Riad (départ) | hay-riad-agdal : -6.872, 33.959 ; hay-riad-bab-chellah : -6.87046, 33.95861 | deux positions |
| Avenue Annakhil | agdal-hay-riad, hay-riad-agdal | -6.869, 33.964 (les deux) |
| Avenue Ibn Sina | agdal-hay-riad : -6.85516, 33.99243 ; hay-riad-agdal : -6.856, 33.9925 | deux positions |
| Agdal, avenue de France | bab-chellah-hay-riad : -6.847, 34.002 ; hay-riad-bab-chellah : -6.8456, 34.00198 | deux positions |
| Avenue Moulay Hassan | bab-chellah-hay-riad : -6.84074, 34.01202 ; hay-riad-bab-chellah : -6.84, 34.01 | deux positions |
| Station Agdal / Agdal | agdal-hay-riad (départ), hay-riad-agdal (arrivée) | -6.8505, 33.999 |
| Station Bab Chellah | les deux fichiers Bab Chellah | -6.833, 34.018 |

Un même lieu peut avoir deux positions selon le sens. Pour les arrêts déplacés le 09/12/2026 (Souissi, Ibn Sina à l'aller, avenue de France et Moulay Hassan), c'est voulu : l'avenue a deux chaussées séparées et chaque position est mise sur la chaussée du sens concerné. Je n'ai pas vérifié la chaussée des arrêts non déplacés. Pour les stations Hay Riad, la double position n'a pas d'autre justification que la suppression d'une boucle.

### 7.3 Lien entre tableur, GeoJSON et CDC

- `tarif_dh`, `duree_min` et `longueur_km` des GeoJSON reprennent exactement les colonnes Tarif, Durée et Longueur du tableur.
- La version 2 des GeoJSON (17:43) a été refaite pour coller au tableur : le nombre de points montée et descente est égal aux colonnes « Nb montées / descentes en route ».
- Le tableau d'écarts de la section 0 du CDC (3/4 contre 2/1, 2/3 contre 1/1, 2/4 contre 1/2, 1/3 contre 0/1) et l'anomalie de 08:38 portaient sur la version 1 (17:23). Ils ne s'appliquent plus à la version 2. Le CDC est à jour depuis le 22/12/2026 : sa section 0 compare les deux versions et garde la première comme historique.
- Les noms de fichiers cités dans le tableur (`agdal_hayriad_aller.geojson`, etc.) ne sont pas ceux du dépôt (`agdal-hay-riad.geojson`, etc.).
- En base (migration et `npm run importer:geojson`), les 4 lignes et les 20 arrêts sont importés depuis S7. `longueur_m` est calculé par `ST_Length` sur le type geography et chaque arrêt reçoit une abscisse `abscisse_m` le long du tracé. Les abscisses « S7 » de la section 3 sont mes calculs de haversine. Elles diffèrent de celles de la base de 33 m au plus, parce que la base multiplie `longueur_m` par la fraction de `ST_LineLocatePoint`, calculée en degrés. Les deux arrêts « Avenue Moulay Hassan » font exception (286 m et 121 m d'écart) : leur abscisse en base suit la règle du premier passage (HR-12).

## 8. Historique du recalage des itinéraires (09/12/2026)

1. Les tracés d'origine (S2) avaient 6 ou 8 points, en ligne droite entre les arrêts.
2. Premier passage OSRM à travers les 5 arrêts, départ et arrivée exacts remis en tête et en fin de tracé (règles R1a à R4a de la partie 4A). Résultat : 8,17 / 12,34 / 7,98 / 11,52 km, avec des boucles.
3. Détection des boucles : deux points du tracé à moins de 20 m l'un de l'autre avec plus de 300 m de tracé entre eux. Cause trouvée : des arrêts placés sur la mauvaise chaussée d'une avenue à chaussées séparées, ce qui force OSRM à faire demi-tour.
4. Déplacement des points suivants, validé par toi :

| Fichier | Point | Avant | Après |
|---|---|---|---|
| agdal-hay-riad | Avenue Ibn Sina | -6.856, 33.9925 | -6.85516, 33.99243 |
| agdal-hay-riad | Rond-point Souissi | -6.8605, 33.983 | -6.86264, 33.98444 |
| agdal-hay-riad | Arrivée Hay Riad | -6.872, 33.959 | -6.8721, 33.95944 |
| hay-riad-agdal | Rond-point Souissi | -6.8605, 33.983 | -6.86262, 33.98425 |
| bab-chellah-hay-riad | Avenue Moulay Hassan | -6.84, 34.01 | -6.84074, 34.01202 |
| bab-chellah-hay-riad | Rond-point Souissi | -6.8605, 33.983 | -6.86264, 33.98444 |
| hay-riad-bab-chellah | Rond-point Souissi | -6.8605, 33.983 | -6.86262, 33.98425 |
| hay-riad-bab-chellah | Agdal, avenue de France | -6.847, 34.002 | -6.8456, 34.00198 |
| hay-riad-bab-chellah | Départ Station Hay Riad | -6.872, 33.959 | -6.87046, 33.95861 |

5. Nouveau passage OSRM, lancé par toi : 6,32 / 9,60 / 7,39 / 10,20 km. Les grandes boucles ont disparu, mais trois tracés sur quatre repassent encore près d'eux-mêmes (`ST_IsSimple` faux) : Bab Chellah → Hay Riad (de 1 250 à 1 650 m), Hay Riad → Agdal (de 6 000 à 6 450 m) et Hay Riad → Bab Chellah (petit rond-point de 8 850 à 8 935 m). Seul Agdal → Hay Riad est simple. Le critère du point 3 (plus de 300 m de tracé entre deux points proches) laisse passer ces cas : l'écart y est d'environ 300 m ou moins. Les effets sur les abscisses et la correction sont décrits dans [resultats-5bbis.md](../rapport/resultats-5bbis.md). Import en base : 4 lignes, 20 arrêts. Tests d'intégration : 14 réussis.
6. Décision (ta réponse du 09/12/2026) : les tracés restent tels quels. Le détour au départ de Hay Riad est présenté dans le rapport comme imposé par le réseau OpenStreetMap utilisé par OSRM, pour une position de station approximative. Ajouté au CDC comme HR-10.

Les positions des montées et descentes n'ont pas été déplacées. Elles n'ont pas été recalées sur le nouveau tracé et je n'ai pas mesuré leur distance au tracé final.

## 9. Informations manquantes ou non vérifiées

| # | Information | État |
|---|---|---|
| M1 | Tarifs réels par ligne (6 et 7 DH) | Non vérifiés. Aucune source officielle consultée (HR-2) |
| M2 | Majoration de nuit (taux exact, heure de début et de fin) | Non vérifiée ; « environ 50 % » vient de deux réponses simulées (HR-2), 20 h à 6 h est une hypothèse (HR-18) |
| M3 | Autorité qui fixe le tarif, texte de référence, date de la dernière révision | Inconnus |
| M4 | Tarif d'un trajet partiel, d'un trajet très court (C04), d'un trajet croisé | Levé par l'encadrant (S9) : tarif normal de la ligne du taxi, dû dès À bord (RM-23) |
| M5 | Tarif dans le sens retour | Supposé identique ; aucune source ne le distingue |
| M6 | Position exacte des stations Agdal, Bab Chellah et Hay Riad | Approximative (HR-3, HR-10). Pas de relevé GPS |
| M7 | Tracé réellement suivi par les taxis | Inconnu. Les tracés actuels sont des itinéraires voiture OSRM entre des arrêts supposés |
| M8 | Date de l'extrait OpenStreetMap utilisé par OSRM | Non notée (fichier `morocco-latest`) |
| M9 | Durées OSRM des quatre tracés finaux | Non notées |
| M10 | Date des relevés | Champ vide partout (`date_releve` = null, Date = « simulé ») |
| M11 | Heures de pointe | Valeur des GeoJSON, non confirmée par les réponses (HR-7) |
| M12 | Liste complète des lignes de grand taxi intra-ville de Rabat | Non recherchée. Le projet n'en couvre que deux |
| M13 | Arrêts intermédiaires réels (montée « n'importe où » selon C01 à C10) | Les 5 arrêts par ligne sont des repères choisis, pas des arrêts officiels |
| M14 | Recouvrement exact des tracés Agdal → Hay Riad et Bab Chellah → Hay Riad | Non mesuré |
| M15 | Distance au tracé final des points de montée et de descente | Non mesurée |
| M16 | Écarts de longueur avec le tableur (+0,22 / +1,29 / +0,20 / +0,80 km) | Expliqués pour Hay Riad → Agdal (HR-10), pas analysés en détail pour les trois autres |
| M18 | Lien entre « Station Agdal » et « Agdal » (arrivée du retour) | Même coordonnées, même lieu non confirmé |

Pour lever M1 à M3, il faudra une vérification sur place ou auprès des autorités, comme prévu dans le CDC. Pour M6, M7 et M13, le protocole de l'étape 2A (OsmAnd ou GPS Logger, export GPX, conversion dans geojson.io) reste la méthode prévue.
