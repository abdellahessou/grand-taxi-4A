# PFA Grand taxi – Étape 2B : synthèse du terrain simulé et cahier des charges

Dec 8, 2026 ·&#32;

L'étude de terrain de ce document est simulée : les entretiens (C01 à C10, U01 à U14) et les relevés de ligne sont des scénarios construits à partir d'une analyse documentaire et de proto-personas. Les conclusions sont des tendances à confirmer par de vrais entretiens, pas des résultats.

## 0. Contrôle des données avant analyse

Le projet utilise la version 2 du tableur et des GeoJSON (08/12/2026, 17:43 UTC). Le premier contrôle avait porté sur la version 1 (17:23 UTC), et la version 2 a corrigé tous les écarts qu'il avait trouvés. Ces écarts sont gardés ci-dessous comme historique : aucun ne s'applique à la version 2.

Contrôle de la version 2 (22/12/2026) :

- Les comptages de l'onglet Synthèse sont justes : 160 réponses, et les totaux par hypothèse correspondent à un recomptage ligne par ligne.
- L'onglet Hypothèses reprend les formulations de l'étape 1. Les tendances de H1, H4 et H7 sont « Plutôt infirmée », comme dans la partie 2.
- Les questions ouvertes (Q1 à Q4, Q8, M1, M2, M5, M7) et P2 n'ont plus de verdict : l'onglet Synthèse indique « Choix à trancher ».
- Les points de montée et de descente des GeoJSON sont aussi nombreux que dans l'onglet Relevés lignes, et le compte des places libres est cohérent.

Les quatre tracés sont marqués « SIMULÉ » et `date_releve` est vide : ils servent pour le simulateur, pas comme preuve dans le rapport. Dans la suite, tous les statuts sont donnés par rapport aux formulations de l'étape 1.

### Écarts de formulation (version 1, historique)

Six formulations de l'onglet Hypothèses ne disaient pas la même chose qu'à l'étape 1, et M4 posait une autre question. Pour H1 et H4, le sens était même inversé : un « Confirme » du tableur voulait dire « infirmée » par rapport à l'étape 1.

| Code | Étape 1 | Onglet Hypothèses, version 1 | Écart | Effet sur les verdicts |
| --- | --- | --- | --- | --- |
| H1 | Le taxi part sans attendre d'être plein à la station de départ | Le taxi attend d'être plein à la station avant de partir | Sens inversé | « Confirme » du tableur = H1 infirmée |
| H3 | Le tarif est fixé par place et par ligne, quelle que soit la distance parcourue | Le tarif est unique par place, quel que soit le point de descente | « par ligne » a disparu | Mineur, verdicts utilisables |
| H4 | L'agrément appartient au chauffeur | Le chauffeur n'est pas le propriétaire de l'agrément | Sens inversé | « Confirme » du tableur = H4 infirmée |
| H6 | Le chauffeur continuera de prendre des passagers qui font signe, hors app | Le chauffeur compte ses places de tête, sans outil | Autre hypothèse | Les 28 « Confirme » portent sur le comptage de tête ; H6 de l'étape 1 se juge sur C2, U2, U3 |
| H7 | Le chauffeur attend quelques minutes un client absent | Le chauffeur n'attend qu'un temps très court | Nuance inverse | « Confirme » du tableur = H7 infirmée (attente de 0 à 2 min) |
| H8 | Le chauffeur accepte de répondre à des demandes en conduisant | Il peut répondre d'un seul geste en roulant ; il a un smartphone connecté | Deux hypothèses fusionnées | À séparer : acceptation du geste d'un côté, équipement de l'autre |
| M4 | Représentation d'une ligne : un tracé par sens ou avec des variantes | La ligne est déclarée par le chauffeur à chaque trajet | Autre question | M4 de l'étape 1 reste ouverte ; la formulation du tableur rejoint H5 |

H2, H5, M1, M2, M5, M7 et P2 correspondaient. M3, M6, P1, P3, P4 et P5 n'apparaissaient pas dans la version 1. La version 2 les cite, sans verdict.

### Verdicts sur des questions ouvertes (version 1, historique)

M1, M2, M5, M7, Q2, Q3 et Q4 sont des choix à faire, pas des affirmations. Un « Confirme » sur ces codes ne confirme rien : par exemple, les 10 « Confirme » de M1 viennent des réponses à C3, qui parlent du comptage de tête. La colonne Tendance de l'onglet Synthèse affichait pourtant « M1 plutôt confirmée » et « Q4 plutôt confirmée ». La partie 2 traite ces questions une par une.

### Relevés lignes et GeoJSON

| Trajet | Montées / descentes en route (tableur) | Points montée / descente, GeoJSON version 2 | Version 1 (historique) |
| --- | --- | --- | --- |
| Agdal → Hay Riad | 3 / 4 | 3 / 4 | 2 / 1 |
| Hay Riad → Agdal | 2 / 3 | 2 / 3 | 1 / 1 |
| Bab Chellah → Hay Riad | 2 / 4 | 2 / 4 | 1 / 2 |
| Hay Riad → Bab Chellah | 1 / 3 | 1 / 3 | 0 / 1 |

Dans la version 1, il manquait des points dans les quatre fichiers. Sur Agdal → Hay Riad, la première montée (08:38, Souissi) laissait 0 place libre sans aucune descente avant. Cette anomalie n'existe plus : dans la version 2, le taxi part plein, comme le dit C10, une descente à 08:33 libère une place et la première montée a lieu à 08:37.

## 1. Synthèse de l'étude simulée

Le corpus compte 10 scénarios chauffeurs (C01 à C10), 14 scénarios usagers (U01 à U14), 160 réponses et 4 trajets sur deux lignes : Agdal ↔ Hay Riad et Bab Chellah ↔ Hay Riad. Les minimums fixés à la partie A (8 chauffeurs, 12 usagers, 4 trajets) sont atteints, pas les objectifs visés. Avec ces volumes, et des données simulées, les chiffres ci-dessous sont des ordres de grandeur.

### Côté chauffeurs

Les scénarios indiquent que les dix chauffeurs prennent des passagers partout sur la ligne : aux feux et aux ronds-points (C02), aux arrêts de bus (C06), sauf aux endroits interdits ou devant un agent (C01, C04). Tous comptent leurs places de tête (C01 à C10, question C3) et deux reconnaissent des erreurs quand les montées et descentes s'enchaînent (C05, C08).

La plupart partent pleins de la station (C03, C06, C07, C09, C10). Le matin, certains partent avec une ou deux places vides et comptent les remplir en route (C02, C05, et C01 « s'il est sûr de remplir »). En heure creuse, l'attente à la station peut atteindre 20 à 30 minutes (C07).

Face à deux personnes pour une place, il n'y a pas de règle commune. Certains prennent le premier, le plus proche ou celui qui va le plus loin (C01, C03, C05, C07, C09), d'autres prennent la personne seule (C04, C08), d'autres demandent au groupe s'il accepte de se séparer (C02, C06, C10).

Le détour reste rare. Trois chauffeurs ne sortent jamais de la ligne (C03, C07, C09) et C07 précise que les passagers protestent. Les sept autres acceptent 3 à 5 minutes, le plus souvent en fin de ligne ou avec l'accord des passagers (C01, C02, C04, C05, C06, C08, C10).

> Note (décembre 2026) : ces réponses à C8, des détours acceptés par 7 chauffeurs sur 10, sont contredites par l'encadrant, qui connaît le terrain : le chauffeur respecte son trajet, même avec un dernier client à bord. C'est sa réponse qui est retenue (voir « Informations de l'encadrant » ci-dessous et RM-09).

Sur l'app, un appui unique avec un son est accepté (C01, C02, C06, C08). C06, ancien chauffeur VTC, cite un délai de 15 secondes pour accepter. D'autres préfèrent accepter à l'arrêt (C07), craignent un contrôle de police (C04), voudraient une acceptation automatique (C05) ou refusent qu'une app choisisse à leur place (C10). Les craintes citées sont les fausses réservations (C02) et le coût de l'app (C08).

### Côté usagers

L'attente est le problème qui revient partout (19 réponses sur 19 vont dans ce sens). Elle est plus longue au bord de la route qu'à la station : 15 à 22 minutes à Souissi le matin (U06, U07, U08) contre 8 à 18 minutes à la station de l'Agdal (U01 à U04). Le soir, elle monte à 15 à 25 minutes (U09, U10, U11, U14). Les usagers voient passer 3 à 6 taxis pleins avant de trouver une place (U04, U06, U07, U08, U10, U14).

Personne ne sait à l'avance s'il reste une place : on regarde à travers la vitre (U01, U07, U09), on attend le signe du chauffeur (U03, U13) ou on fait signe à tous les taxis (U02, U06). U02 le résume ainsi : « On fait signe et on espère ».

Pour un détour qui donne une place plus vite, la tolérance va de 3 à 10 minutes, avec 5 minutes le plus souvent (U01, U04, U08, U09, U13). U02 et U10 ne veulent pas dépasser 3 minutes, U06 irait jusqu'à 10. Pour les groupes, U02 et U05 (avec son petit-fils) attendent le taxi suivant pour rester ensemble, U10 et U14 se séparent si besoin.

> Note (décembre 2026) : ces réponses à U7 sur le détour sont gardées comme historique. Elles sont contredites par l'encadrant et ne sont pas retenues : le taxi ne fait aucun détour (RM-09).

Dix usagers sur douze utiliseraient l'app (U9), surtout pour réserver tout de suite. Trois aimeraient aussi réserver à l'avance (U02, U10, U14). U03 hésite et U12 n'a pas de smartphone. Les freins cités sont le coût et la consommation d'internet (U02, U11), la batterie (U08), la localisation permanente et les données personnelles (U10), un prix plus élevé qu'au bord de la route (U03), une réservation non respectée par le chauffeur (U07) et le fait de ne pas savoir utiliser les applications (U05, U12). La confiance viendrait de la note et du numéro du taxi (U01, U09), du partage du trajet avec un proche (U02, U14), de la position du taxi sur la carte (U06) et de la possibilité de signaler un chauffeur (U11).

### Chiffres retenus

| Indicateur | Valeur dans les scénarios | Sources |
| --- | --- | --- |
| Attente usager, matin, station Agdal | 8 à 18 min | U01, U02, U03, U04 |
| Attente usager, matin, bord de route Souissi | 15 à 22 min | U06, U07, U08 |
| Attente usager, soir | 15 à 25 min | U09, U10, U11, U14 |
| Taxis pleins vus avant une place | 3 à 6 | U04, U06, U07, U08, U10, U14 |
| Détour accepté par l'usager (historique, non retenu : aucun détour, RM-09) | 3 à 10 min, médiane 5 min dans les scénarios | U01, U02, U04, U06, U08, U09, U10, U13 |
| Détour accepté par le chauffeur (historique) | 0 (3 cas) ou 3 à 5 min (7 cas) dans les scénarios ; 0 selon l'encadrant, valeur retenue | C01 à C10, question C8 ; encadrant |
| Attente d'un client absent | 0 à 2 min | C04, C06, C08 |
| Délai d'acceptation cité | 15 s (référence VTC) | C06 |
| Tarif par place | 6 DH (Agdal ↔ Hay Riad), 7 DH (Bab Chellah ↔ Hay Riad), environ 50 % de plus la nuit | C01, C02, C07, C10, U03, U11 |
| Attente du taxi à la station | 3 à 5 min en pointe, 20 à 30 min en heure creuse | Remarques terrain, C07 |
| Durée du trajet | 22 à 30 min | Onglet Relevés lignes |

### Informations de l'encadrant (source réelle)

Deux réponses de l'encadrant, données pendant la partie 5B. Elles priment sur l'étude simulée :

1. « Le chauffeur respecte son trajet même s'il n'a plus qu'un dernier client, sauf si le trajet est coupé par des travaux ou un incendie. »
2. « Le chauffeur dépose le client à n'importe quel point du trajet : c'est le client qui lui demande de s'arrêter quand un point lui convient. »

La première tranche Q4 et M7 (RM-09 sans détour) et fonde RM-16 ; la seconde confirme H2 pour la descente et fonde RM-17.

En décembre 2026, après l'étape 5, l'encadrant a répondu aux points de la partie 7. Ces réponses priment elles aussi sur l'étude simulée :

3. V5 validé : l'étude de terrain simulée est acceptable dans le rapport.
4. Q7 validé : le découpage du projet pour un étudiant seul (partie 4.4).
5. Q8 validé : Rabat seule et réservation immédiate en V1.
6. V4 validé : l'état de sortie Non présenté, avec une attente de 2 min jugée raisonnable (RM-07).
7. Annulation par le système validée : abandon par le chauffeur, et annulation après 3 min sans position du taxi (RM-18).
8. Q4 validé : prendre un taxi d'une ligne croisée, « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office », avec `marche_max_m` = 500 m (RM-09).
9. Seuil de 3 annulations en 30 jours validé, « raisonnable pour limiter les abus » (RM-08).
10. HR-11 rejetée : « Non, la priorité est toujours pour les clients de la station. Si le taxi est plein, le client qui n'est pas à la station doit attendre qu'un taxi soit libre sur le trajet pour le commander. »
11. RM-11 modifiée : « Réservation possible si le client est à côté du chauffeur, dans la station, pour que le chauffeur puisse l'accepter immédiatement. »
12. HR-19 et H3 validées, pendant la partie 6-C : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » Cette réponse fonde RM-23.
13. Deux fonctions manquantes, demandées fin décembre 2026 : une carte où le client voit les taxis et peut les demander, une carte où le chauffeur voit sa ligne et les clients qui attendent, avec la possibilité de leur proposer une place. Deux précisions passent avant ENF-09 : les clients en attente sont des marqueurs que le chauffeur touche, et un taxi à la station voit quand même tous les clients de sa ligne. Ces demandes fondent EF-84 à EF-89 et RM-26 à RM-30.

### Ce qui surprend dans les scénarios

Le vrai problème se trouve en milieu de ligne et non à la station. Les taxis quittent l'Agdal déjà pleins et les usagers de Souissi attendent le plus longtemps. Ce sont aussi les plus intéressés par l'app (U06 : « Si je sais qu'il vient, j'attends tranquille »).

Le comptage de tête se trompe parfois (C05, C08). Le compteur de places de l'app ne sera donc juste que si le chauffeur peut le corriger en un geste.

Une partie du public ne sera jamais dans l'app (U05, U12). L'app devra cohabiter avec le geste de la main, elle ne le remplace pas.

Le paiement n'est presque jamais évoqué : les espèces conviennent dans les scénarios, ce qui confirme que le paiement mobile peut rester une extension.

## 2. Statut des questions et des hypothèses

Les statuts sont donnés par rapport aux formulations de l'étape 1. « Confirmée » ou « infirmée » veut dire ici « confirmée ou infirmée par les scénarios simulés » : aucune ne l'est par des entretiens réels. « Validé par l'encadrant » renvoie à ses réponses de décembre 2026 (partie 1, points 3 à 12).

### Les 8 questions de l'étape 1

| Question | Statut | Réponse proposée | Sources |
| --- | --- | --- | --- |
| Q1. Réserver dans un taxi encore à la station ? | Modifiée par l'encadrant (RM-11) | Oui, mais seulement pour un client situé à moins de `station_rayon_m` de la station, que le chauffeur peut accepter tout de suite. Ailleurs sur la ligne, seuls les taxis partis de la station sont proposés | Encadrant : « Réservation possible si le client est à côté du chauffeur, dans la station, pour que le chauffeur puisse l'accepter immédiatement. » ; C03, C06, C07, C09, C10 ; U06, U07, U08 |
| Q2. Places bloquées à la demande ou à l'acceptation ? | Tranchée (choix de conception) | Bloquées dès la demande pendant un délai court, puis définitives à l'acceptation (règle RM-03) | C01, C06, C07 ; remarques du jeudi |
| Q3. Acceptation partielle ? | Tranchée (choix de conception) | Non en V1 : demande tout ou rien | U02, U05 contre U10, U14 ; C02, C06, C10 |
| Q4. Définition du trajet croisé | Validé par l'encadrant | Aucun détour du taxi ; destination hors corridor servie par une dépose sur le tracé et une fin à pied d'au plus `marche_max_m` (500 m). Prendre ce taxi est le choix du client (RM-09) | Encadrant : « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office » ; C01 à C10 (C8) et U7 : contredites par l'encadrant, non retenues |
| Q5. Les passagers hors app, principal risque sur les places ? | Confirmée | Oui : montée partout sur signe, comptage de tête avec erreurs, usagers sans smartphone | C01 à C10 (C2, C3) ; C05, C08 ; U05, U12 |
| Q6. Accès au terrain et choix des lignes | Réglée | Deux lignes : Agdal ↔ Hay Riad et Bab Chellah ↔ Hay Riad, qui partagent un tronçon | Onglet Relevés lignes |
| Q7. Découpage noyau / simplifiable / extensions | Validé par l'encadrant | Découpage de l'étape 1, repris en partie 4.4 | Encadrant (partie 1, point 4) ; onglet Encadrant |
| Q8. Rabat seule et réservation immédiate en V1 | Validé par l'encadrant | Oui ; la réservation à l'avance, demandée par 3 usagers sur 12, passe en extension | Encadrant (partie 1, point 5) ; U02, U10, U14 |

### Règles métier (H)

| Code | Formulation étape 1 | Statut | Ce que disent les scénarios | Sources |
| --- | --- | --- | --- | --- |
| H1 | Le taxi part sans attendre d'être plein | Plutôt infirmée | La règle est d'attendre le plein ; quelques départs incomplets le matin | C03, C06, C07, C09, C10 ; C01, C02, C05 |
| H2 | Montée en cours de route, n'importe où | Confirmée par l'encadrant (source réelle) | Montée et descente n'importe où sur la ligne, sauf endroits interdits ; c'est le client qui demande l'arrêt | Encadrant ; C01 à C10 (C2) ; U06, U07, U08 |
| H3 | Tarif fixe par place et par ligne | Validé par l'encadrant (source réelle) | Encadrant : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » Scénarios : fixé par les autorités, même prix quel que soit le point de descente ; majoré la nuit (montant et horaires encore ouverts, HR-2 et HR-18). La réduction pour un trajet très court (C04, U08) n'est pas retenue (RM-23) | Encadrant ; C01, C07 ; C02, U11 ; C04, U08 |
| H4 | L'agrément appartient au chauffeur | Plutôt infirmée | 3 chauffeurs sur 4 louent l'agrément | C01, C05, C07 contre C10 |
| H5 | Une seule ligne par jour | Plutôt confirmée | Un chauffeur change selon l'affluence | C02, C07, C10 contre C05 |
| H6 | Le chauffeur continuera de prendre des passagers hors app | Confirmée | Signe de la main généralisé, public sans smartphone | C01 à C10 (C2) ; U03, U06 ; U05, U12 |
| H7 | Attente de quelques minutes pour un client absent | Infirmée | Attente de 0 à 2 minutes | C04, C06, C08 |
| H8 | Le chauffeur accepte de répondre en conduisant | Ouverte | D'accord pour un appui avec son ; réserves sur la sécurité et la police | C01, C02, C06, C08 ; C04, C05, C07, C10 |

### Choix de modélisation (M)

| Code | Point ouvert | Statut | Décision | Sources |
| --- | --- | --- | --- | --- |
| M1 | Moment du décompte | Tranché | Blocage à la demande, confirmation à l'acceptation (RM-03) | C06, C07 |
| M2 | Délai d'expiration | Tranché, valeur à calibrer | 30 s en V1 (RM-04) | C06, C07, C04 |
| M3 | Déclencheur de En approche, À bord, Terminée | Tranché (choix de conception, sans données) | RM-06 | Aucune |
| M4 | Représentation d'une ligne | Tranché | Un tracé par sens, sans variantes en V1 | Fichiers GeoJSON |
| M5 | Tout ou rien ou partiel | Tranché | Tout ou rien (RM-05) | U02, U05, U10, U14 |
| M6 | Annulation après acceptation | Validé par l'encadrant | Libre avant À bord ; au-delà de 3 annulations en 30 jours, le client est signalé à la modération (RM-08) | Encadrant : « raisonnable pour limiter les abus » ; U07 (crainte inverse côté chauffeur : C02) |
| M7 | Trajet croisé | Validé par l'encadrant | RM-09 : sans détour, dépose sur le tracé et fin à pied d'au plus 500 m, au choix du client | Encadrant : « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office » ; C8 et U7 : contredites par l'encadrant, non retenues |

### Périmètre (P)

| Code | Hypothèse | Statut | Sources |
| --- | --- | --- | --- |
| P1 | Une seule ville en V1 | Validé par l'encadrant (Q8) | Encadrant ; onglet Encadrant |
| P2 | Réservation immédiate seulement | Validé par l'encadrant (Q8) | Encadrant ; U01, U04, U08, U13 ; U02, U10, U14 |
| P3 | Espèces seulement | Confirmée | Remarques terrain (synthèse) |
| P4 | Navigation par app externe | Plutôt confirmée | C02, C06 utilisent déjà Waze ou un GPS |
| P5 | Support dans le même back-office | Ouverte, sans données | Aucune |

## 3. Règles métier retenues

Les règles ci-dessous s'appuient sur les scénarios simulés ou, quand ils ne disent rien, sur un choix de conception assumé. Les seuils chiffrés (30 s, 2 min, 3 min, 300 m, 500 m) sont des valeurs de départ, paramétrables, à recalibrer avec le simulateur.

### Décompte des places

Un taxi a une capacité C (6 places). À tout moment, places occupées (passagers à bord, avec ou sans l'app) + places réservées (demandes en cours et réservations acceptées pas encore à bord) ≤ C. Les places libres affichées valent C − occupées − réservées. Cette égalité est garantie par la base de données, dans une transaction, pour que deux demandes simultanées sur la dernière place ne passent jamais toutes les deux.

Exemple : le taxi de Hassan quitte l'Agdal avec 5 passagers. Il reste 1 place. Salma demande 1 place depuis Souissi : la place est bloquée, le taxi affiche 0 place libre aux autres clients. Si Hassan ne répond pas dans les 30 secondes, la demande expire et la place redevient libre.

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-01 | Occupées + réservées ≤ capacité, vérifié dans une transaction à chaque changement | Règle absolue du sujet | Retenue |
| RM-02 | Le chauffeur corrige les places occupées par +1 / −1 en un appui. Un +1 est refusé quand toutes les places restantes sont réservées, et l'app l'affiche en grand | Montées hors app partout et comptage de tête avec erreurs (C01 à C10, C05, C08) ; une place promise dans l'app doit être tenue (U07) | Retenue |
| RM-03 | Une demande bloque ses places dès sa création. L'acceptation les rend définitives. Refus, expiration ou annulation les libèrent tout de suite | Évite qu'un client soit accepté puis refusé faute de place ; le blocage dure au plus le délai d'expiration | Retenue (choix de conception) |
| RM-04 | Une demande sans réponse expire après 30 s | 15 s cité pour une app VTC (C06) laisse peu de temps à un chauffeur qui veut répondre à l'arrêt (C07, C04) ; 30 s reste court devant un remplissage de 3 à 5 min en pointe | Provisoire, à calibrer |
| RM-05 | Une demande de n places est acceptée entière ou refusée, jamais en partie. Un groupe prêt à se séparer fait deux demandes | U02 et U05 veulent rester ensemble ; U10 et U14 peuvent se séparer ; plus simple à garantir en concurrence | Retenue |

### Cycle de vie

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-06 | Acceptée → En approche : automatique quand le taxi est à moins de 500 m ou 2 min du client. En approche → À bord : un appui du chauffeur. À bord → Terminée : automatique quand le taxi passe à moins de 100 m de la destination (ou du point où le client a demandé à descendre, RM-17), ou un appui du chauffeur ; les places sont libérées à ce moment | Un geste au plus par étape pour le chauffeur ; pas de données dans les scénarios | Choix de conception |
| RM-07 | Arrivé au point de prise en charge, le chauffeur peut marquer le client absent après 2 min. La réservation passe dans un nouvel état de sortie, Non présenté, et les places sont libérées | Les chauffeurs n'attendent que 0 à 2 min (C04, C06, C08) ; ce cas n'existe pas dans le cycle du sujet. Encadrant : le nouvel état et les 2 min sont raisonnables | Validé par l'encadrant |
| RM-08 | Le client peut annuler sans frais jusqu'à À bord. Les annulations après acceptation sont comptées ; un client qui en cumule 3 en 30 jours apparaît dans la liste de la modération (EF-34), sans sanction automatique | Crainte des fausses réservations (C02) ; pas de paiement dans l'app, donc pas de pénalité financière possible. Encadrant sur le seuil : « raisonnable pour limiter les abus » | Validé par l'encadrant |
| RM-18 | Annulation par le système. Depuis Acceptée ou En approche, l'abandon du chauffeur mène à Annulée (motif CHAUFFEUR). Un taxi sans position pendant 3 min mène à Annulée (motif SYSTEME), après un avertissement au client à 60 s. Dans les deux cas, les places sont libérées | Étape 3 (diagramme d'états, séquence de perte de position) ; ENF-05 | Validé par l'encadrant |
| RM-15 | L'acceptation reste manuelle en V1 | C10 refuse qu'une app décide pour lui ; C05 voudrait l'inverse : option d'acceptation automatique en extension | Retenue |
| RM-17 | Dépose libre : après sa prise en charge, le client peut descendre à n'importe quel point du tracé, y compris avant le point prévu. Il demande l'arrêt au chauffeur puis appuie sur « Je descends ici » ; le nouveau point de dépose est la dernière position du taxi, projetée sur le tracé après la prise en charge. La dépose automatique de RM-06 termine ensuite la course, et le bouton du chauffeur reste un repli | Encadrant : c'est le client qui demande l'arrêt quand un point lui convient | Retenue (mise en œuvre en 5B) |

### Appariement et trajet croisé

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-09 | Aucun détour du taxi, jamais. Un taxi est proposé si le client est à moins de `corridor_m` (300 m) de son tracé et devant lui. Une destination hors corridor est servie par une dépose sur le tracé, au point le plus proche de la destination (`ST_ClosestPoint`), à au plus `marche_max_m` (500 m, nouveau paramètre) de celle-ci, avec une fin à pied : c'est le trajet croisé. Au classement, la marche entre dans le coût V2 (RM-10) ; la réservation porte `trajet_croise = true` ; l'app affiche « Ligne croisée · descente à N m de votre destination ». Mise en œuvre en 6-C : montée et descente projetées sur le tracé de chaque ligne côté serveur (fonction `points_trajet`), points d'origine gardés dans `position_client` et `destination_client`, ligne écartée si la marche ne fait rien gagner (distance directe ≤ marche au départ + marche à l'arrivée). Le trajet est « croisé » quand la descente est à plus de `corridor_m` de la destination | Encadrant : le chauffeur respecte son trajet, même avec un dernier client, sauf travaux ou incendie. Sur le trajet croisé : « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office », avec `marche_max_m` = 500 m. Les réponses C8 (détours acceptés par 7 chauffeurs sur 10) sont contredites et ne sont pas retenues ; passagers qui protestent (C07) | Validé par l'encadrant ; mis en œuvre en 6-C |
| RM-10 | Les candidats de la même ligne et des lignes croisées sont classés ensemble par un coût en secondes, le plus petit d'abord (appariement V2, EF-40) : 1,5 × attente + 1 × temps à bord + 1,5 × marche + 30 s × (5 − note). Un chauffeur sans note compte pour 4. À coût égal, la plus petite ETA passe d'abord. Le détour imposé aux passagers vaut zéro, puisque le taxi n'en fait jamais (RM-09). Jusqu'à 6-C : ETA, puis note (V1) | Le besoin principal est l'attente (U1, U4). Les poids et la vitesse sont des hypothèses (HR-20 à HR-22), évaluées par simulation (resultats-6c.md) | Remplacée par le score V2 en 6-C |
| RM-11 | Un taxi encore à la station n'est proposé qu'aux clients situés à moins de `station_rayon_m` (150 m) de cette station : le chauffeur voit le client à côté de lui et peut accepter tout de suite. Ailleurs, la règle ne change pas : le taxi devient visible quand il quitte la station. Les clients de la station restent prioritaires ; un client hors station attend qu'un taxi ait une place libre sur le trajet | Encadrant : « Réservation possible si le client est à côté du chauffeur, dans la station, pour que le chauffeur puisse l'accepter immédiatement. » Sur HR-11 : « Non, la priorité est toujours pour les clients de la station. Si le taxi est plein, le client qui n'est pas à la station doit attendre qu'un taxi soit libre sur le trajet pour le commander. » La plupart attendent le plein (C03, C06, C07, C09, C10) | Modifiée par l'encadrant ; mise en œuvre prévue en 6-0 |
| RM-16 | Déviation imposée : un taxi à plus de `corridor_m` de son tracé pendant plus de 30 s est « en déviation ». La détection est automatique, sans geste du chauffeur. Le taxi est exclu de la recherche, ses clients qui ont une réservation active reçoivent un avertissement, et il redevient normal quand il revient sur le tracé. Les seuils sont dans la table `parametre` (`corridor_m`, `deviation_s` = 30 s). Pas de déviation pour un taxi à la station, ni après le terminus sans réservation active. Pendant la déviation, l'abscisse du taxi est gelée, une nouvelle réservation est refusée (409) et une annulation du client n'est pas comptée pour RM-08 | Encadrant : seuls des travaux ou un incendie font quitter le trajet | Retenue ; mise en œuvre en 6-C |

Un client à Souissi qui va à Hay Riad peut se voir proposer un taxi Agdal → Hay Riad ou un taxi Bab Chellah → Hay Riad, puisque les deux lignes partagent le tronçon Ibn Sina → Souissi → Hay Riad dans les fichiers GeoJSON. C'est un trajet direct sur les deux lignes. Le trajet devient croisé quand la destination est à plus de `corridor_m` (300 m) du tracé et à au plus `marche_max_m` (500 m). Exemple : le même client a une destination à 400 m du tracé. Le taxi ne fait pas de détour : il le dépose au point du tracé le plus proche et le client finit à pied. La première version de RM-09 prévoyait un détour de 3 min en fin de ligne ; il est supprimé depuis la réponse de l'encadrant. Le seuil de 300 m n'est appuyé par aucune réponse : il faudra le justifier.

RM-09 et RM-16 ont été mis en œuvre ensemble dans la partie 6-C, parce qu'ils touchent le même code d'appariement (requête de recherche et classement). Le seuil de 300 m reste sans appui du terrain ; il vaut environ 4 min à pied à 1,2 m/s.

### Ligne, tarif, agrément

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-12 | Le tarif par place est affiché à titre indicatif par ligne, avec la mention de la majoration de nuit ; il est payé en espèces à bord | Tarif fixé par les autorités (C01, C07), majoré la nuit (C02, U11) ; montants à vérifier | Retenue |
| RM-13 | Le chauffeur déclare sa ligne au début du service et peut la changer en un geste, sauf si une réservation est en cours | C05 change de ligne selon l'affluence | Retenue |
| RM-14 | Le back-office distingue le titulaire de l'agrément, le véhicule et le chauffeur | 3 chauffeurs sur 4 louent l'agrément (C01, C05, C07) | Retenue ; plusieurs chauffeurs par véhicule reste ouvert |
| RM-23 | Le prix d'une réservation est le nombre de places × le tarif par place de la ligne du taxi, figé à la réservation (EF-79). Il est dû en entier dès l'état À bord, quel que soit le point de descente, y compris pour un trajet croisé (RM-09) et après « Je descends ici » (RM-17). Rien n'est dû si le client n'est jamais monté : Refusée, Annulée, Expirée ou Non présenté. L'API renvoie le prix annoncé (`montantDh`) et le montant dû (`montantDuDh`) | Encadrant : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » Le système ne connaît pas le moment où le taxi redémarre : l'appui du chauffeur à la montée (À bord, RM-06) en tient lieu. L'absence de montant dû sans montée est déduite de cette réponse et de l'annulation sans frais (RM-08) | Validé par l'encadrant |

### Comptes et données personnelles

Ces règles viennent d'une décision du 19/12/2026, prise après l'étape 6-0. Elles ne s'appuient pas sur l'étude de terrain : ce sont des choix de conception, à présenter comme tels.

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-19 | Un compte chauffeur n'est créé que dans le back-office, par un ADMIN, après vérification des pièces. Il n'existe pas d'inscription dans l'app chauffeur. Le formulaire porte le nom, le prénom, le numéro de CIN, le numéro et la date de fin du permis de confiance, le numéro de taxi, le véhicule (immatriculation, agrément ; relié au véhicule existant s'il est déjà connu) et le téléphone, qui sert d'identifiant de connexion. Le compte est validé dès sa création. Le numéro du permis de confiance est stocké dans la colonne existante `chauffeur.numero_permis` (décision D3 du plan 6-A) : cette colonne ne contient pas le numéro du permis de conduire. Le profil est en lecture seule dans l'app, sauf le mot de passe : toute correction passe par le support | Un chauffeur non vérifié ne doit jamais recevoir de demande ; la vérification des pièces se fait hors de l'app, au bureau. Supprime aussi une route publique d'inscription qui créait des comptes en attente | Décision du 19/12/2026 |
| RM-20 | Un mot de passe temporaire est généré dans le back-office, à la création d'un compte chauffeur (ADMIN) ou quand un utilisateur a oublié son mot de passe (SUPPORT). Il est envoyé par SMS et doit être changé à la connexion suivante. En V1, l'envoi passe par une interface d'envoi de SMS avec un adaptateur « journal », comme les notifications ; un vrai fournisseur de SMS est une extension | Pas de récupération du mot de passe par courriel : le compte n'a qu'un téléphone. Le support peut vérifier l'identité par téléphone | Décision du 19/12/2026 |
| RM-21 | Le numéro de CIN est une donnée sensible au sens de la loi 09-08. Il est visible en entier pour l'ADMIN seulement, masqué pour le SUPPORT (ex. AB12****), et n'est jamais envoyé aux apps mobiles. La page de confidentialité le cite | Minimisation (loi 09-08) : le support n'a pas besoin du numéro complet pour traiter un signalement | Décision du 19/12/2026 |
| RM-22 | Le back-office affiche une alerte 30 jours avant la date de fin d'un permis de confiance ou d'un agrément, et tant que la pièce reste expirée. Ce qui se passe à l'expiration (simple alerte ou blocage du démarrage du service) n'est pas tranché (HR-14) | Un taxi dont l'agrément a expiré ne devrait pas être proposé aux clients | Décision du 19/12/2026 pour l'alerte ; effet de l'expiration ouvert |
| RM-24 | L'immatriculation du taxi n'est envoyée qu'au client de la réservation, de l'acceptation à la dépose. Elle n'est ni dans les notifications, ni dans l'historique, ni dans la recherche, ni dans les réservations vues par le chauffeur, l'ADMIN ou le SUPPORT | Minimisation (loi 09-08) : le client en a besoin pour reconnaître son taxi, et seulement pendant la course | Décision du 22/12/2026 |
| RM-25 | La carte en direct est réservée à l'ADMIN (D2 de la partie 6-D). La fiche d'un taxi ne montre ni le nom, ni le téléphone du chauffeur, ni l'immatriculation (D3) ; elle renvoie à la page des dossiers. La page de confidentialité le dit | Minimisation (loi 09-08) : la position d'un taxi est aussi celle de son chauffeur. Le SUPPORT n'en a pas besoin pour traiter un signalement, et la carte sert à surveiller le service, pas une personne | Décision du 22/12/2026 |

### Attente et proposition (ajoutées le 30/12/2026)

L'encadrant a demandé la fonction ; les règles ci-dessous disent comment elle marche. L'étude de terrain simulée ne parle pas d'un chauffeur qui propose une place à un client. Les durées sont donc des hypothèses (HR-24 et HR-25).

Exemple : Hassan roule sur Agdal → Hay Riad avec 1 place libre. Salma attend à Souissi et a touché « Je cherche un taxi ». Hassan la voit sur sa carte et touche PROPOSER : la place est bloquée et son taxi affiche 0 place libre. Salma a 30 secondes pour répondre. Si elle dit Oui, sa réservation est déjà acceptée. Si elle dit Non ou ne répond pas, la place redevient libre.

| ID | Règle | Justification et sources | Statut |
| --- | --- | --- | --- |
| RM-26 | Une proposition bloque ses places dès sa création, pendant `expiration_demande_s` (30 s), sous le même verrou du service que les réservations. Sans réponse, elle expire et les places sont rendues. Elle est entière : le nombre de places demandé par le client tient dans le taxi, ou la proposition est refusée | Même principe que RM-03, RM-04 et RM-05, dans l'autre sens : une place promise au client doit être tenue | Choix de conception |
| RM-27 | Une seule proposition en attente par client, et une seule par chauffeur. Deux index uniques de la base le garantissent | Le client n'a qu'une question à l'écran ; un chauffeur ne peut pas bloquer ses places pour plusieurs clients à la fois | Choix de conception |
| RM-28 | Après un Non, le même chauffeur ne peut plus proposer à ce client pendant `proposition_delai_refus_s` (300 s). Un autre chauffeur le peut. Une proposition expirée ou retirée ne déclenche pas ce délai | Éviter l'insistance ; un client qui n'a pas vu la question n'a pas refusé | Provisoire (HR-25) |
| RM-29 | Une proposition se ferme sur un Non, à l'expiration, quand le chauffeur la retire, termine son service ou change de ligne, quand le client arrête de chercher ou réserve un autre taxi, et quand le compte de l'un des deux est suspendu ou supprimé. Les places sont rendues une seule fois, dans la transaction qui ferme la proposition | RM-01. Une réponse et une expiration peuvent arriver au même moment : seule la première change l'état | Choix de conception |
| RM-30 | Un Oui crée la réservation directement à l'état Acceptée, dans la transaction qui ferme la proposition. Les places déjà bloquées passent à la réservation sans être comptées deux fois. Le tarif est celui annoncé dans la proposition, même s'il a changé entre-temps. Le Oui est refusé si le taxi a dépassé le client ou s'il est en déviation : le client reçoit la raison et redevient visible s'il attend toujours | Le chauffeur a déjà donné son accord en proposant (RM-15) ; prix figé à l'annonce (RM-23) | Choix de conception |

RM-11 s'applique aussi aux propositions. Un taxi à la station voit tous les clients de sa ligne, mais il ne peut proposer qu'à ceux qui sont à moins de `station_rayon_m` (150 m) de la station. Pour les autres, le bouton est bloqué avec la raison et l'API répond 409. Depuis cet ajout, l'API vérifie aussi RM-11 à la réservation, puisque le client peut toucher n'importe quel taxi de sa carte.

## 4. Cahier des charges : contexte, objectifs, acteurs, périmètre

### 4.1 Contexte

Le grand taxi intra-ville de Rabat est un transport collectif : jusqu'à 6 passagers qui ne se connaissent pas partagent un véhicule qui suit une ligne connue, par exemple Agdal → Hay Riad. Aujourd'hui, la rencontre entre passagers et places libres se fait au bord de la route, à vue, sans aucun outil. Les scénarios simulés indiquent que l'attente est la plus longue en milieu de ligne (15 à 22 min à Souissi le matin, U06 à U08), que l'usager voit passer 3 à 6 taxis pleins avant de trouver une place, et que le chauffeur compte ses places de tête. Le projet est un PFA de 5IIR (option DDSI, EMSI Rabat, 2026–2027), réalisé par un seul étudiant.

### 4.2 Objectifs

| ID | Objectif | Indicateur de réussite |
| --- | --- | --- |
| O1 | Montrer au client, avant que le taxi arrive, s'il aura une place | Places libres et ETA affichés pour chaque taxi candidat |
| O2 | Ne jamais promettre plus de places qu'il n'en existe | Zéro surréservation au test de concurrence (ENF-01) |
| O3 | Remplir les places qui se libèrent en cours de ligne | Taux de remplissage mesuré sur le simulateur, avec et sans appariement |
| O4 | Permettre au chauffeur de tout faire en conduisant, sans lire ni saisir | Chaque action chauffeur en un appui (ENF-09) |
| O5 | Rendre le système démontrable sans flotte réelle | Simulateur d'une dizaine de taxis sur les 2 lignes relevées |

### 4.3 Acteurs

| Acteur | Type | Rôle |
| --- | --- | --- |
| Client | Humain, app Flutter | Cherche un taxi sur son trajet, réserve 1 à 6 places, suit le taxi, note le chauffeur |
| Chauffeur | Humain, app Flutter (flavor chauffeur) | Déclare sa ligne et ses places, accepte ou refuse, corrige son compteur, dépose les clients |
| Administrateur | Humain, back-office web | Crée les comptes chauffeurs après vérification des pièces (RM-19), valide véhicules et agréments, gère les villes et les lignes, consulte les statistiques |
| Support / modération | Humain, back-office web (droits réduits) | Traite les signalements, suspend un compte, masque une évaluation, génère un mot de passe temporaire pour un utilisateur qui a oublié le sien (RM-20) ; voit le CIN masqué (RM-21) |
| Système | Non humain | Fait expirer les demandes, garantit les places, diffuse les positions, envoie les notifications, détecte approche et dépose |
| Simulateur | Non humain, outil de test | Fait rouler des taxis et crée des demandes virtuelles sur les lignes réelles |

### 4.4 Périmètre

Le découpage est celui de l'étape 1, mis à jour avec les règles de la partie 3. Il est validé par l'encadrant (Q7).

| Niveau | Contenu |
| --- | --- |
| Noyau | Cycle de vie complet de la réservation (avec Non présenté, validé par l'encadrant) ; garantie des places et test de concurrence ; compteur corrigeable par le chauffeur ; position en temps réel (WebSocket + Redis) avec reconnexion simple ; appariement V1 en règles PostGIS sur la même ligne ; app client (géolocalisation, trajet, liste, réservation, suivi) ; app chauffeur (ligne, places, Accepter / Refuser, carte, dépose) ; JWT par rôle ; simulateur sur les 2 lignes |
| Important mais simplifiable | Back-office minimal ; notifications push sur 3 événements ; appariement V2 à poids fixes ; trajet croisé simple (RM-09) ; historique et note de 1 à 5 ; gestion simple de la perte de réseau ; navigation par app externe ; module IA simple ; docker-compose et CI minimale ; modération minimale |
| Extensions | Paiement mobile ; trajets croisés avancés (correspondances) ; réservation à l'avance ; acceptation automatique ou vocale côté chauffeur ; navigation externe vers le point de prise en charge (EF-24) ; météo dans le modèle IA ; plusieurs villes peuplées ; mode hors ligne complet ; envoi de SMS par un vrai fournisseur (RM-20) ; code de confirmation du téléphone par SMS à l'inscription ; journal des déviations en base avec une liste dans le back-office (P1 du plan 6-C, 20/12/2026) |

Le partage du trajet avec un proche est demandé dans les scénarios (U02, U14) mais n'est pas dans le sujet. D'abord classé en extension, il passe en priorité 2 le 19/12/2026 (EF-64) : l'étape 6-0 a montré que l'app n'apporte pas de gain de temps d'attente, mais une place garantie, des taxis pleins évités et une ETA fiable, et le partage du trajet rend cet apport visible. Les exigences ajoutées le 19/12/2026 ont leur propre priorité (partie 5, fin) ; le tableau ci-dessus reste celui validé par l'encadrant (Q7).

## 5. Cahier des charges : exigences fonctionnelles

Niveau : N = noyau, S = important mais simplifiable, E = extension. La dernière colonne renvoie à la règle métier ou aux scénarios qui justifient l'exigence.

### Client

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-01 | Le client crée un compte et se connecte avec son numéro de téléphone | N | Sujet |
| EF-02 | L'app géolocalise le client et détermine sa ville | N | Sujet |
| EF-03 | Le client choisit sa destination ; l'app trouve les lignes qui relient sa position à cette destination | N | Sujet |
| EF-04 | Le client voit la liste des taxis candidats avec, pour chacun, les places libres, l'ETA, la note et le numéro du taxi ; pour un trajet croisé, la distance de la descente à sa destination et le temps de marche (6-C) | N | RM-09, RM-10 ; U01, U09 |
| EF-05 | Le client réserve de 1 à 6 places dans un taxi ; la demande est tout ou rien | N | RM-05 |
| EF-06 | Le client voit l'état de sa réservation changer en direct | N | Sujet |
| EF-07 | Le client suit la position du taxi sur la carte jusqu'à la prise en charge | N | U06 |
| EF-08 | Le client annule sa réservation tant qu'il n'est pas à bord | N | RM-08 |
| EF-09 | Le client reçoit une notification quand sa réservation est acceptée, refusée ou expirée, et quand le taxi arrive | S | Sujet |
| EF-10 | Le client consulte l'historique de ses trajets | S | Sujet |
| EF-11 | Le client note le chauffeur de 1 à 5 après le trajet | S | Sujet ; U01 |
| EF-12 | Le client signale un chauffeur | S | U11 |
| EF-13 | Le client voit le tarif indicatif de la ligne et la mention de la majoration de nuit | S | RM-12 |

### Chauffeur

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-14 | Le chauffeur ne s'inscrit pas dans l'app. Son compte est créé dans le back-office par un administrateur, après vérification des pièces (EF-50). Il se connecte avec son téléphone et le mot de passe temporaire reçu, qu'il doit changer à la première connexion (EF-51) | S | RM-14, RM-19, RM-20. Modifiée le 19/12/2026 : l'ancienne version (le chauffeur crée son compte et dépose ses pièces) et la route publique POST /auth/inscription/chauffeur sont abandonnées |
| EF-15 | Le chauffeur démarre son service en choisissant sa ligne et son nombre de places libres | N | RM-13 |
| EF-16 | Le chauffeur reçoit chaque demande avec une alerte sonore et deux gros boutons Accepter / Refuser | N | C01, C02 |
| EF-17 | Le chauffeur accepte ou refuse une demande en un appui | N | RM-15 |
| EF-18 | Le chauffeur corrige ses places occupées par +1 / −1 en un appui | N | RM-02 |
| EF-19 | Le chauffeur voit sur la carte les clients acceptés et leur point de prise en charge | N | Sujet |
| EF-20 | Le chauffeur confirme la prise en charge (À bord) en un appui | N | RM-06 |
| EF-21 | Le chauffeur confirme la dépose en un appui si elle n'a pas été détectée ; les places se libèrent | N | RM-06 |
| EF-22 | Le chauffeur marque un client absent après 2 min d'attente | N | RM-07 |
| EF-23 | Le chauffeur change de ligne en un geste quand il n'a aucune réservation en cours | S | RM-13 ; C05 |
| EF-24 | Le chauffeur ouvre une app de navigation externe vers le point de prise en charge | E | P4 ; C02, C06. Passée en extension en 5C : la ligne est fixe, la carte de l'app suffit, et changer d'app en conduisant va contre ENF-09 |
| EF-25 | Le chauffeur voit les lignes et créneaux où la demande prévue est forte | S | Module IA |
| EF-26 | Le chauffeur termine son service ; son taxi disparaît des résultats | N | Sujet |

### Administrateur

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-27 | L'administrateur valide ou refuse un véhicule et un agrément, en distinguant le titulaire de l'agrément du chauffeur. Le compte chauffeur, lui, est validé dès sa création (RM-19) ; l'administrateur peut ensuite le suspendre | S | RM-14, RM-19 |
| EF-28 | L'administrateur gère les villes et les lignes, avec import d'un fichier GeoJSON par ligne et par sens | S | M4 |
| EF-29 | L'administrateur modifie les seuils : délai d'expiration, corridor, marche maximale, déviation, attente du client absent. Chaque changement garde qui l'a fait et quand. En 5D : délai d'expiration, corridor et attente du client absent, dans des bornes (HR-13) ; marche maximale (100 à 1000 m, jamais sous le corridor) et déviation (15 à 120 s) en 6-C. Aucun seuil de détour : l'encadrant a répondu que le taxi ne fait aucun détour pour un client (RM-09) ; la clé detour_max_s est retirée (migration 015) | S | RM-04, RM-07, RM-09, RM-16 |
| EF-30 | L'administrateur consulte les statistiques : réservations par ligne et par créneau, taux d'expiration et de refus, prévision de demande | S | Sujet |

### Support / modération

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-31 | Le support consulte les signalements et l'historique d'une réservation | S | U11 |
| EF-32 | Le support suspend ou réactive un compte | S | Sujet |
| EF-33 | Le support masque une évaluation abusive | S | Sujet |
| EF-34 | Le support voit les clients qui ont annulé au moins 3 fois après acceptation en 30 jours | S | RM-08 ; C02 |

### Système

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-35 | Le système garantit occupées + réservées ≤ capacité à chaque opération, dans une transaction | N | RM-01 |
| EF-36 | Le système bloque les places dès la demande et les libère au refus, à l'expiration ou à l'annulation | N | RM-03 |
| EF-37 | Le système fait expirer une demande sans réponse après le délai paramétré | N | RM-04 |
| EF-38 | Le système reçoit les positions des chauffeurs, garde l'état vivant dans Redis et le diffuse aux seuls clients concernés | N | Sujet |
| EF-39 | Le système calcule les taxis candidats (places, corridor, sens, destination après la prise en charge) avec PostGIS, et l'ETA avec OSRM | N | Sujet ; RM-11 |
| EF-40 | Le système classe les candidats par un score à poids fixes (attente, temps à bord, marche, note ; RM-10). Le détour vaut zéro (RM-09) | S | Sujet (V2) ; HR-21 |
| EF-41 | Le système propose les taxis des lignes croisées selon RM-09 | S | RM-09 |
| EF-42 | Le système détecte l'approche et la dépose à partir des positions | N | RM-06 |
| EF-43 | Le système marque un taxi « position non à jour » quand il ne reçoit plus de position, et rejette une acceptation arrivée après l'expiration | N | Cas limite du sujet |
| EF-44 | Le système archive chaque trajet dans PostgreSQL pour les statistiques et le module IA | N | Sujet |
| EF-45 | Le système prévoit la demande par ligne et par créneau horaire | S | Module IA |

### Simulateur

| ID | Exigence | Niveau | Origine |
| --- | --- | --- | --- |
| EF-46 | Le simulateur fait rouler une dizaine de taxis sur les lignes GeoJSON en envoyant leurs positions comme une vraie app chauffeur | N | Sujet |
| EF-47 | Le simulateur crée des demandes de clients avec des pics le matin et à la sortie des bureaux, et des passagers hors app | N | Sujet ; Q5 |
| EF-48 | Le simulateur produit un historique de réservations utilisable par le module IA | S | Sujet |

### Exigences ajoutées le 19/12/2026

Ces exigences s'ajoutent après l'étape 6-0. Leur priorité dit quand elles sont traitées : P1 = partie 6-A (comptes et profils), P2 = étape 6, P3 = seulement s'il reste du temps avant S13. La répartition réelle sur S11–S12, et ce qui est reporté, est donnée dans le plan de l'étape 6.

#### Priorité 1 (partie 6-A)

| ID | Exigence | Priorité | Origine |
| --- | --- | --- | --- |
| EF-49 | Le client s'inscrit dans l'app : téléphone au format marocain (06 ou 07, avec ou sans +212), mot de passe saisi deux fois avec les règles affichées pendant la saisie, case de consentement à cocher (EF-60), puis connexion automatique. Précise EF-01 | P1 | EF-01 ; loi 09-08 |
| EF-50 | L'administrateur crée un compte chauffeur dans le back-office, avec le formulaire de RM-19, et relie le chauffeur au véhicule existant s'il est déjà connu. POST /admin/chauffeurs (ADMIN seulement) remplace la route publique POST /auth/inscription/chauffeur, qui est retirée | P1 | RM-14, RM-19 |
| EF-51 | Un utilisateur qui se connecte avec un mot de passe temporaire doit le changer avant toute autre action | P1 | RM-20 |
| EF-52 | Le système envoie les SMS (mot de passe temporaire ; code de confirmation du téléphone, voir partie 4.4) par une interface d'envoi. En V1, l'adaptateur « journal » écrit le message dans les logs au lieu de l'envoyer | P1 | RM-20 |
| EF-53 | Le numéro de CIN est affiché en entier à l'ADMIN, masqué au SUPPORT (ex. AB12****), et jamais renvoyé aux apps mobiles | P1 | RM-21 ; loi 09-08 |
| EF-54 | Le back-office signale les permis de confiance et les agréments qui expirent dans les 30 jours ou ont déjà expiré | P1 | RM-22 |
| EF-55 | Le client consulte son profil (téléphone, date d'inscription, nombre de courses), change son mot de passe, se déconnecte et supprime son compte | P1 | Loi 09-08 (droit de suppression) ; décision du 19/12/2026 |
| EF-56 | Le chauffeur consulte son profil en lecture seule : nom, téléphone, note moyenne, nombre de courses, véhicule (numéro de taxi, immatriculation), dates de fin du permis de confiance et de l'agrément. Il peut changer son mot de passe et se déconnecter. Toute correction passe par le support. Le profil n'est accessible qu'à l'arrêt | P1 | RM-19 ; ENF-09 |
| EF-57 | Le chauffeur consulte la liste de ses services passés : date, ligne, durée, nombre de courses faites via l'app, places | P1 | EF-44 ; décision du 19/12/2026 |
| EF-58 | Le chauffeur ouvre le détail d'un service passé : ses réservations et leur état final | P1 | EF-44 ; décision du 19/12/2026 |
| EF-59 | Un utilisateur qui a oublié son mot de passe contacte le support, qui génère un mot de passe temporaire dans le back-office ; il le change à la connexion suivante (EF-51) | P1 | RM-20 |
| EF-60 | L'inscription demande un consentement explicite. Une page de confidentialité, lisible sans compte, dit quelles données sont gardées, ce qui est effacé et ce qui ne l'est pas, et quels sont les droits de l'utilisateur (accès, rectification, opposition, suppression), en citant la loi 09-08 et la CNDP | P1 | Loi 09-08 ; RM-21 |
| EF-61 | Avant chaque demande d'autorisation du système (localisation, notifications), l'app affiche un écran qui explique à quoi elle sert. Si l'autorisation est refusée, l'app explique ce qui ne marchera pas et comment l'activer | P1 | ENF-12 ; décision du 19/12/2026 |
| EF-62 | Chaque écran des deux apps et du back-office prévoit un état vide (aucune donnée) et un état d'erreur réseau, avec un bouton pour réessayer | P1 | ENF-06 ; décision du 19/12/2026 |

#### Priorité 2 (étape 6)

| ID | Exigence | Priorité | Origine |
| --- | --- | --- | --- |
| EF-63 | Le client enregistre des lieux favoris (Maison, Travail) et les choisit comme destination en un appui | P2 | Décision du 19/12/2026 |
| EF-64 | Le client partage son trajet en direct par un lien, valable jusqu'à la fin de la course | P2 | U02, U14 ; résultat de 6-0 |
| EF-65 | De l'acceptation à la dépose, l'app client affiche en grand le numéro et l'immatriculation du taxi. Quand le taxi est au point de prise en charge, elle rappelle de vérifier l'immatriculation avant de monter. L'immatriculation suit RM-24 | P2 | Résultat de 6-0 ; précisé le 22/12/2026 |
| EF-66 | Le client dispose d'un bouton d'urgence qui appelle le 19 ou le 15 | P2 | Décision du 19/12/2026 ; sécurité du client |
| EF-67 | Le chauffeur voit le résumé de sa journée : courses, places, recettes estimées. Les recettes sont une estimation, à partir du tarif indicatif (HR-2, HR-16) | P2 | Décision du 19/12/2026 |
| EF-68 | Le chauffeur met son service en pause ; son taxi est retiré de la recherche jusqu'à la reprise | P2 | Décision du 19/12/2026 |
| EF-69 | Le chauffeur signale un client | P2 | Décision du 19/12/2026 ; symétrique de EF-12 |
| EF-70 | Le back-office affiche à l'ADMIN une carte en direct des taxis en service sur les tracés des lignes : numéro de taxi, ligne, places libres, ancienneté de la position. L'état du taxi se lit sans la couleur, par priorité : position non à jour, en déviation (RM-16), à la station, plein, en route. Filtre par ligne, compteur par état et fiche du taxi, limitée par RM-25 | P2 | Résultat de 6-0 ; précisé le 22/12/2026 |
| EF-71 | L'administrateur déclare un tronçon fermé (travaux, incendie) ; la déclaration est prise en compte par la détection de la déviation imposée | P2 | RM-16 |
| EF-72 | L'administrateur modifie les tarifs de jour et de nuit de chaque ligne | P2 | RM-12 |
| EF-73 | L'administrateur crée les comptes du support dans le back-office | P2 | Décision du 19/12/2026 ; remplace le script creer:admin pour le rôle SUPPORT |
| EF-74 | L'administrateur exporte les statistiques en CSV | P2 | EF-30 |

#### Partie 6-B (ajoutées le 20/12/2026, back-office des lignes)

| ID | Exigence | Priorité | Origine |
| --- | --- | --- | --- |
| EF-78 | L'ADMIN et le SUPPORT consultent leur profil (téléphone, rôle, date de création), changent leur mot de passe et se déconnectent ; un compte avec un mot de passe temporaire ne voit que l'écran de changement | P2 | EF-51, EF-55 ; plan 6-B |
| EF-79 | Chaque réservation garde le tarif par place en vigueur à sa création (jour ou nuit, HR-18) ; l'historique montre le prix annoncé à l'époque, même après un changement de tarif, et le montant dû | P2 | EF-72 ; RM-23 ; décision D2 du plan 6-B |
| EF-80 | L'administrateur renomme une ligne et un arrêt | P2 | EF-28 ; plan 6-B |
| EF-81 | La désactivation d'une ligne, et le réimport de son GeoJSON, sont refusés tant qu'un service est ouvert dessus ; la réponse liste les taxis concernés | P2 | EF-28 ; plan 6-B (P1) |
| EF-82 | L'administrateur supprime une ligne qui n'a jamais servi ; une ligne déjà utilisée peut seulement être désactivée | P2 | EF-28 ; plan 6-B |
| EF-83 | L'administrateur télécharge une ligne au format GeoJSON de l'import | P2 | EF-28 ; plan 6-B (P2) |

Reportés après RM-09 et RM-16 (décision du 20/12/2026) : remplacement du tracé d'une ligne avec aperçu, et ajout d'une ville.

#### Cartes et propositions (ajoutées le 30/12/2026)

| ID | Exigence | Priorité | Origine |
| --- | --- | --- | --- |
| EF-84 | Le client voit sur sa carte tous les taxis en service avec au moins une place libre, à la couleur de leur ligne, avec le nombre de places, mis à jour toutes les 5 s tant que l'écran est visible. Toucher un taxi ouvre sa fiche (ligne, numéro, note, places, distance et temps d'arrivée estimé) et permet de le demander, avec un nombre de places et un arrêt de descente. Le bouton est bloqué avec la raison si la demande n'est pas possible ; la fiche reste ouverte si le taxi devient complet ou disparaît. La recherche par destination reste | P2 | Demande de l'encadrant ; RM-11 |
| EF-85 | Le chauffeur voit une carte avec le tracé de sa ligne, les arrêts et sa position, dès le choix de la ligne puis pendant le service | P2 | Demande de l'encadrant ; EF-19 |
| EF-86 | Le client touche « Je cherche un taxi », choisit sa destination et ses places, et devient visible des chauffeurs qui arrivent vers lui. Un texte dit avant l'activation ce que les chauffeurs verront. Il peut arrêter à tout moment ; l'attente disparaît aussi si l'app se ferme ou s'il a une réservation active | P2 | Demande de l'encadrant ; ENF-12 |
| EF-87 | Le chauffeur voit sur sa carte les clients en attente situés dans le corridor, devant lui, dans son sens, et dont le nombre de places tient dans son taxi : point de montée sur le tracé, distance, nombre de places et arrêt de descente. Il ne voit jamais le nom, le téléphone ni la position exacte. Il touche un marqueur ou le bouton « Suivant » pour choisir ; sans choix, la fiche montre le client le plus proche | P2 | Demande de l'encadrant ; RM-09, RM-11 |
| EF-88 | Le chauffeur propose ses places à un client en attente en un appui, et peut retirer sa proposition | P2 | Demande de l'encadrant ; RM-26 à RM-29 |
| EF-89 | Le client répond Oui ou Non avant la fin du compte à rebours, avec le prix, le temps d'arrivée estimé, le point de montée et l'arrêt de descente sous les yeux. Il reçoit aussi une notification | P2 | Demande de l'encadrant ; RM-26, RM-30 |

#### Priorité 3 (seulement s'il reste du temps avant S13)

| ID | Exigence | Priorité | Origine |
| --- | --- | --- | --- |
| EF-75 | Les apps existent en arabe, avec une mise en page de droite à gauche | P3 | ENF-15 ; U03, U05 |
| EF-76 | Le back-office tient un journal d'audit des actions des administrateurs et du support | P3 | Décision du 19/12/2026 ; RM-21 |
| EF-77 | La base de données est sauvegardée chaque jour | P3 | Décision du 19/12/2026 |

## 6. Cahier des charges : exigences non fonctionnelles, contraintes, hypothèses restantes

### 6.1 Exigences non fonctionnelles

Les valeurs cibles sont des objectifs de départ, à mesurer avec le simulateur et les tests de charge. Celles qui touchent la batterie et les données mobiles n'ont pas de référence dans les scénarios : il faudra d'abord mesurer, puis ajuster la cible.

| ID | Catégorie | Exigence | Valeur cible | Justification |
| --- | --- | --- | --- | --- |
| ENF-01 | Cohérence | Aucune surréservation en concurrence | 0 surréservation sur 100 essais où 50 clients visent en même temps la dernière place, avec et sans propositions de chauffeurs au même moment | RM-01, RM-26 |
| ENF-02 | Performance | Temps de réponse d'une demande de réservation | p95 < 500 ms avec 10 taxis et 50 clients simulés | Le chauffeur n'a que 30 s pour répondre (RM-04) |
| ENF-03 | Temps réel | Retard entre l'envoi d'une position et son affichage chez le client | p95 < 3 s en réseau normal | Suivi en direct (U06) |
| ENF-04 | Temps réel / batterie | Fréquence d'envoi de la position chauffeur | Toutes les 5 s en mouvement, toutes les 15 s à l'arrêt (sous le seuil « non à jour » de 20 s, ENF-05) ; valeurs lues dans la table `parametre` | Compromis fluidité / batterie |
| ENF-05 | Fiabilité | Détection d'un taxi déconnecté | Marqué « non à jour » après 20 s sans position, retiré des résultats après 60 s | Ne pas proposer un taxi fantôme |
| ENF-06 | Fiabilité | Reconnexion après une coupure | Automatique, moins de 10 s après le retour du réseau | Aucun geste du chauffeur en conduisant |
| ENF-07 | Notifications | Délai de réception d'une notification push | Moins de 10 s dans 95 % des cas (dépend de FCM) | Le client n'a pas l'app ouverte |
| ENF-08 | Données mobiles | Consommation de l'app client pendant le suivi | Cible à fixer après mesure, en Mo par trajet de 30 min | Coût d'internet (U02, U11) |
| ENF-09 | Ergonomie chauffeur | Toute action pendant le service tient en un appui, sans lecture ni saisie de texte ; alerte sonore distincte par événement ; boutons d'au moins 72 dp | 100 % des actions de EF-15 à EF-26. EF-87 et EF-88 : proposer au client le plus proche tient en un appui ; choisir un autre client en demande un de plus, sur un marqueur d'au moins 56 dp (demande de l'encadrant) | Contrainte du sujet ; C01 (« Un bouton, d'accord. Lire, non. ») |
| ENF-10 | Batterie | Consommation de l'app chauffeur sur un service | Cible à fixer après mesure, en % par heure | C02 a un chargeur, C08 pas toujours internet |
| ENF-11 | Sécurité | Authentification et transport | JWT par rôle avec jeton court et jeton de rafraîchissement ; HTTPS et WSS ; mots de passe hachés | Sujet |
| ENF-12 | Vie privée | Position du client | Envoyée seulement pendant une recherche, à l'ouverture de la fiche d'un taxi (EF-84, pour son temps d'arrivée), pendant une attente activée par le client (EF-86) ou pendant une réservation active ; pendant l'attente, elle est gardée dans Redis 60 s au plus après le dernier envoi ; pas de suivi en arrière-plan hors réservation | U10 (localisation permanente) |
| ENF-13 | Déploiement | Lancement de l'ensemble | Une seule commande docker compose | Sujet |
| ENF-14 | Qualité | Tests automatisés | Chaque règle de RM-01 à RM-09 a au moins un test | Partie 3 |
| ENF-15 | Langue | Langue de l'interface | Français en V1 ; arabe en priorité 3 (EF-75) | U03, U05 parlent darija ; à confirmer |

### 6.2 Contraintes

- Stack suggérée par le sujet : Flutter (deux flavors), NestJS ou Spring Boot, PostgreSQL + PostGIS, Redis, OSRM, Firebase Cloud Messaging, React ou Vue.js, Docker. Le choix du backend reste à justifier à l'étape suivante.
- Aucun service payant : cartes OpenStreetMap et OSRM hébergé localement.
- Une seule personne pendant 14 semaines, ce qui impose le découpage de la partie 4.4.
- Pas de flotte réelle : toute démonstration passe par le simulateur.
- Paiement en espèces à bord, hors de l'app.
- Sécurité au volant : l'usage du téléphone en conduisant est encadré par le code de la route. La règle exacte et ses conséquences pour l'app chauffeur sont à vérifier (C04 craint un contrôle).
- Données personnelles : le traitement des positions, des numéros de téléphone et, depuis RM-19, du numéro de CIN relève de la loi marocaine 09-08. Le projet applique la minimisation (ENF-12, RM-21, RM-24, RM-25), recueille un consentement à l'inscription et publie une page de confidentialité (EF-60). La déclaration à la CNDP n'est pas faite pour un PFA sans mise en production ; elle serait nécessaire avant toute mise en service.

### 6.3 Hypothèses restantes

| N° | Hypothèse | Comment la lever |
| --- | --- | --- |
| HR-1 | Toutes les tendances de la partie 1 viennent de scénarios simulés | L'encadrant accepte l'étude simulée dans le rapport (V5). Quelques vrais entretiens à la station de l'Agdal restent un plus |
| HR-2 | Tarifs de 6 DH et 7 DH, majoration de nuit d'environ 50 % | Vérification sur place ou auprès des autorités |
| HR-3 | Tracés GeoJSON approximatifs ; points de montée et de descente simulés, jamais recalés sur le tracé final | Recalage sur OpenStreetMap ou vrai relevé GPS |
| HR-4 | H8 : le chauffeur répondra à une demande en roulant | Test de l'app chauffeur avec un vrai chauffeur, à l'arrêt puis en situation |
| HR-5 | Seuils de RM-04, RM-06, RM-07 et RM-09 | Calibrage avec le simulateur |
| HR-6 | Un véhicule a un seul chauffeur à la fois | Question à ajouter au guide chauffeur |
| HR-7 | Heures de pointe 07:30–09:30 et 17:30–19:30 (fichiers GeoJSON) | Aucune réponse ne les donne directement ; à confirmer |
| HR-8 | M6 : annulation libre, sans pénalité | Levée : validé par l'encadrant avec le seuil de 3 annulations en 30 jours, « raisonnable pour limiter les abus » (RM-08) |
| HR-9 | P5 : support dans le même back-office que l'administrateur | Choix de conception à l'étape suivante |
| HR-10 | La position retenue pour la station Hay Riad reste approximative. La longueur du tracé au départ de Hay Riad (1,52 km par la route pour 0,62 km à vol d'oiseau jusqu'à Avenue Annakhil) est imposée par le réseau routier OpenStreetMap utilisé par OSRM, pour cette position | Relevé GPS de la station sur place, puis nouveau recalage des tracés avec OSRM |
| HR-11 | En heure de pointe (HR-7), le taxi quitte la station avec 2 places gardées pour l'app au lieu de partir plein | Rejetée par l'encadrant : « Non, la priorité est toujours pour les clients de la station. Si le taxi est plein, le client qui n'est pas à la station doit attendre qu'un taxi soit libre sur le trajet pour le commander. » Le simulateur doit partir plein par défaut et son calibrage est à refaire (resultats-4d.md, plan 6-0) |
| HR-12 | Emplacement des deux arrêts « Avenue Moulay Hassan » : 1 322 m sur Bab Chellah → Hay Riad (avant 1 600 m) et 8 787 m sur Hay Riad → Bab Chellah (avant 8 892 m). Le tracé passe deux fois près de chacun, et la règle du premier passage (partie 5B-bis) a choisi le premier | Sur place, noter de quel côté de l'avenue les taxis s'arrêtent, puis corriger l'abscisse si besoin |
| HR-13 | Bornes des seuils modifiables dans le back-office (EF-29) : délai d'expiration de la demande entre 15 et 120 s, corridor entre 100 et 800 m, attente avant « client absent » entre 60 et 600 s, marche maximale entre 100 et 1000 m (jamais sous le corridor), durée avant déviation entre 15 et 120 s (6-C). Le détour du taxi n'est pas paramétrable : l'encadrant a tranché, aucun détour (RM-09) | Demander aux chauffeurs combien de temps ils mettent à répondre et combien de temps ils attendent un client ; mesurer avec le simulateur l'effet du corridor sur le nombre de taxis proposés |
| HR-14 | Effet de l'expiration d'un permis de confiance ou d'un agrément (RM-22) : simple alerte, ou refus du démarrage du service | À trancher avec l'encadrant ; la réglementation des grands taxis peut l'imposer |
| HR-15 | Durées de conservation (D13 du plan 6-A). Appliqué aujourd'hui : compte gardé tant qu'il existe ; après suppression, données d'identité effacées tout de suite ; positions des taxis jamais écrites dans la base de données (Redis seulement) ; CIN gardé tant que le compte chauffeur existe. Objectif pour une mise en production, non appliqué : réservations anonymisées gardées 24 mois et logs gardés 30 jours, avec une suppression automatique qui reste à écrire. Ce sont des hypothèses, sans appui du terrain ni d'un texte | À faire confirmer par l'encadrant avant la soutenance ; depuis 6-E, la page de confidentialité ne promet plus ces deux durées et dit qu'aucune suppression automatique n'est programmée |
| HR-16 | Les recettes estimées du résumé de la journée (EF-67) se calculent avec le tarif par place indicatif (HR-2) | Vérifier le tarif ; dire dans l'app que c'est une estimation |
| HR-17 | Procédure du support pour vérifier l'identité de quelqu'un qui a oublié son mot de passe (EF-59) | Hors du système ; à décrire dans le rapport (par exemple rappel sur le numéro du compte) |
| HR-18 | Le tarif de nuit s'applique de 20 h à 6 h, heure de Rabat (= UTC, décision de 4D). Paramètres `nuit_debut_h` et `nuit_fin_h` (partie 6-B, D1) | Demander aux chauffeurs ou aux autorités à quelle heure commence la majoration ; changer les deux paramètres si besoin |
| HR-19 | Sur un trajet croisé (RM-09), le client paie le tarif de la ligne du taxi dans lequel il monte (cohérent avec H3 : un tarif par place quel que soit le point de descente) | Levée : validé par l'encadrant, « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » (RM-23) |
| HR-20 | Les distances de marche de RM-09 sont à vol d'oiseau, parcourues à 1,2 m/s. Le vrai chemin à pied est plus long (rues, traversées), et l'OSRM du projet n'a que le profil voiture | Mesurer quelques trajets à pied sur place, ou ajouter un profil piéton à OSRM |
| HR-21 | Poids du coût V2 : 1,5 pour l'attente et la marche, 1 pour le temps à bord ; une étoile de moins coûte 30 s ; un chauffeur sans note compte pour 4. La méta-analyse de Wardman (2004), sur 171 études britanniques de 1963 à 2000, trouve en moyenne 1,68 fois le temps à bord pour la marche et 1,76 pour l'attente, et recommande 2 et 2,5. Ces valeurs viennent d'un autre pays et d'autres modes ; 1,5 reste donc une hypothèse, testée par l'étude de sensibilité de 6-C (jeux 1, 1,5 et 2), où passer de 1 à 2 change très peu le classement (resultats-6c.md) | Demander aux usagers ce qui les gêne le plus entre attendre, marcher et rouler ; refaire l'étude de sensibilité avec des données réelles |
| HR-22 | Le temps à bord du score V2 est calculé à 20 km/h (vitesse commerciale, la même que le repli de l'ETA) | Mesurer les temps de parcours réels par ligne et par créneau |
| HR-23 | Dans le simulateur, 20 % des destinations sont tirées entre 300 et 500 m du tracé de la ligne du client, pour exercer RM-09 | Hypothèse de simulation seulement ; l'étude de terrain ne donne pas cette part |
| HR-24 | Un client en attente reste visible 60 s après le dernier envoi de l'app (`attente_client_s`), et l'app renvoie sa demande toutes les 20 s | Mesurer les coupures de réseau réelles : deux envois peuvent se perdre sans que le client disparaisse |
| HR-25 | Un chauffeur attend 5 min avant de proposer de nouveau à un client qui a dit Non (RM-28) | Demander aux usagers et aux chauffeurs |
| HR-26 | Un chauffeur peut regarder sa carte et toucher PROPOSER sans danger pendant le service | Même question que HR-4 et V6 : test avec un vrai chauffeur, à l'arrêt puis en situation |

## 7. Points soumis à l'encadrant

L'encadrant a répondu en décembre 2026 (partie 1, points 3 à 13). Il reste un point ouvert, V6.

| N° | Point | Proposition | Statut et réponse |
| --- | --- | --- | --- |
| V1 | Q4. Définition du trajet croisé | Aucun détour ; dépose sur le tracé au plus près de la destination, à au plus `marche_max_m` (500 m), et fin à pied (RM-09) ; déviation imposée gérée par RM-16 | Validé par l'encadrant : « c'est le choix du client, parce que le taxi respecte toujours son trajet de ligne posé par le back-office ». Le seuil de 300 m du corridor n'a toujours pas de justification |
| V2 | Q7. Périmètre pour un PFA en solo | Découpage de la partie 4.4, repris de l'étape 1 | Validé par l'encadrant |
| V3 | Q8. Rabat seule, 2 lignes, réservation immédiate | Oui ; réservation à l'avance en extension | Validé par l'encadrant |
| V4 | Nouvel état de sortie Non présenté | RM-07, après 2 min d'attente | Validé par l'encadrant : 2 min sont raisonnables |
| V5 | Étude de terrain simulée | La présenter comme « étude préliminaire par scénarios simulés », complétée si possible par quelques vrais entretiens | Validé par l'encadrant : l'étude simulée est acceptable dans le rapport |
| V6 | Acceptation en conduisant (H8) | Acceptation manuelle en un appui, avec alerte sonore ; acceptation automatique ou vocale en extension | Ouvert : question de sécurité routière et de règlement, qui dépasse le choix technique |
| V7 | Annulation par le système | Abandon par le chauffeur ; annulation après 3 min sans position (RM-18) | Validé par l'encadrant |
| V8 | Seuil des annulations répétées | 3 annulations après acceptation en 30 jours (RM-08, EF-34) | Validé par l'encadrant : « raisonnable pour limiter les abus » |
| V9 | HR-11 : 2 places gardées au départ en pointe | Hypothèse du calibrage du simulateur à l'étape 4 | Rejetée par l'encadrant : « Non, la priorité est toujours pour les clients de la station. Si le taxi est plein, le client qui n'est pas à la station doit attendre qu'un taxi soit libre sur le trajet pour le commander. » |
| V10 | RM-11 : taxi encore à la station | Jamais proposé tant qu'il n'a pas quitté la station | Modifiée par l'encadrant : « Réservation possible si le client est à côté du chauffeur, dans la station, pour que le chauffeur puisse l'accepter immédiatement. » |
| V11 | HR-19 : tarif d'un trajet croisé | Tarif de la ligne du taxi, par place, quel que soit le point de descente | Validé par l'encadrant : « Le tarif est fixe. Quand le client entre dans le taxi, que le chauffeur démarre et commence son trajet, le tarif doit être payé. » (RM-23) |
