# Résultats de la partie 6-B : profil du back-office, lignes et tarifs

Ce fichier résume ce qui a été construit et vérifié dans la partie 6-B, le 20/12/2026. Le plan a été validé le même jour en version réduite : profil, tarifs avec prix figé, renommages, désactivation avec verrou, suppression, lien vers les statistiques, plus les propositions P1 (garde du réimport), P2 (export GeoJSON) et P5 (mot de passe temporaire dans le back-office). Le remplacement du tracé et l'ajout d'une ville passent après RM-09 et RM-16. Les exigences correspondantes sont EF-72 et EF-78 à EF-83 dans le cahier des charges.

Décisions appliquées :

- D1 : le tarif de nuit s'applique de 20 h à 6 h. C'est une hypothèse (HR-18), puisque l'étude de terrain ne donne que le montant de la majoration (HR-2). L'heure est l'heure UTC de `demandee_le`, comme en 4D et 5D, sans fuseau calculé par une bibliothèque.
- D2 : les réservations créées avant 6-B reçoivent un prix reconstitué (voir section 2).
- D3 : le prix est renvoyé par l'API ; l'affichage dans l'app client viendra plus tard.

## 1. Ce qui change pour chaque acteur

| Acteur | Avant 6-B | Après 6-B |
|---|---|---|
| ADMIN | importe une ligne, l'active ou la désactive à tout moment | modifie les tarifs de jour et de nuit (avec historique), renomme une ligne et ses arrêts, supprime une ligne jamais utilisée, télécharge son GeoJSON, ouvre ses statistiques en un clic ; la désactivation et le réimport sont refusés tant qu'un taxi est en service sur la ligne |
| ADMIN et SUPPORT | aucun écran de profil ; un compte avec un mot de passe temporaire restait bloqué dans le back-office | page « Mon profil » (téléphone, rôle, date de création, mot de passe, déconnexion) ; écran de changement imposé à la connexion avec un mot de passe temporaire |
| Client et chauffeur | le prix affiché était le tarif actuel de la ligne | chaque réservation garde le tarif par place de sa création (`tarifPlaceDh`, `tarifNuit`, `montantDh`), dans l'historique du client et dans le détail d'un service passé du chauffeur ; les apps ne l'affichent pas encore (D3) |

## 2. Base de données : migration 017

`017.do.lignes-tarifs.sql` ajoute :

- `ligne.modifie_par` et `ligne.modifie_le` (dernière modification depuis le back-office) et la contrainte `ligne_tarifs_positifs` ;
- la table `tarif_ligne_historique` : anciennes et nouvelles valeurs, auteur et date, une ligne par changement réel. Elle est supprimée avec la ligne (cascade) ;
- les paramètres `nuit_debut_h` (20) et `nuit_fin_h` (6), et la fonction `est_de_nuit(instant, debut, fin)`, qui gère une plage passant minuit ;
- `reservation.tarif_place_dh` et `reservation.tarif_nuit`, `NOT NULL`, remplis par le trigger `reservation_figer_tarif` ;
- des index uniques sur `lower(ville.nom)` et sur `(ligne.ville_id, lower(ligne.nom))`, les clés utilisées par l'import.

Le prix est copié par un trigger, parce que les réservations sont créées par trois chemins : l'API, le générateur d'historique du simulateur (`simulateur/historique.ts`) et plusieurs tests qui insèrent en SQL. Copier le tarif dans le seul service de l'API aurait laissé les deux autres chemins sans prix, et la colonne n'aurait pas pu être `NOT NULL`. Le trigger `BEFORE INSERT` lit la ligne du taxi dans la même transaction que l'insertion. Il calcule la période (jour ou nuit) à partir de `demandee_le`, ce qui donne le bon tarif aussi pour l'historique simulé, daté dans le passé. Le service de réservation n'a pas changé : il relit les colonnes dans `RETURNING`.

Si un tarif change pendant la création d'une réservation, celle-ci lit soit l'ancien tarif, soit le nouveau, selon l'ordre des deux transactions. Les deux prix étaient valables à cet instant, donc aucun verrou de plus n'a été ajouté.

Pour les prix reconstitués (D2), la migration remplit les réservations existantes avec le tarif de la ligne au moment de la migration et la plage 20 h à 6 h appliquée à `demandee_le`. Ces prix ne sont pas des prix enregistrés à l'époque : ils sont reconstitués. Ils sont exacts tant que le tarif n'a pas changé depuis la réservation. Avant 6-B, seul un réimport GeoJSON pouvait changer un tarif. Vérification sur une base de 3 réservations (migrations 001 à 016, puis 017) : une réservation de 10:00 UTC reçoit 6 DH (jour), une de 21:00 UTC 9 DH (nuit), et une de 22:00 UTC sur une ligne sans tarif de nuit 7 DH (jour).

Écart au plan : le plan proposait `nuit_debut = '20:00'`. Les paramètres sont stockés en heures entières (`nuit_debut_h = 20`), parce que `ParametresService` lit toutes les valeurs comme des nombres.

## 3. API

| Route | Rôle | Réf. |
|---|---|---|
| `PUT /admin/lignes/:id/tarifs` `{ tarifDh, tarifNuitDh \| null }` | ADMIN | EF-72 |
| `GET /admin/lignes/:id/tarifs` : historique, du plus récent au plus ancien (100 au plus) | ADMIN | EF-72 |
| `PATCH /admin/lignes/:id` `{ nom?, active? }` | ADMIN | EF-80, EF-81 |
| `PATCH /admin/arrets/:id` `{ nom }` | ADMIN | EF-80 |
| `DELETE /admin/lignes/:id` | ADMIN | EF-82 |
| `GET /admin/lignes/:id/geojson` | ADMIN | EF-83 |

Les tarifs passent par `PUT` et non `PATCH` (le plan disait `PATCH`) : la requête remplace toujours les deux valeurs, et `tarifNuitDh: null` retire le tarif de nuit. Un tarif doit être strictement positif, avoir deux décimales au plus et ne pas dépasser 999,99 (limite de `numeric(5,2)`) ; sinon 400. Un tarif de nuit plus bas que celui de jour est accepté, puisque la majoration d'environ 50 % reste l'hypothèse HR-2 ; le back-office affiche seulement un avertissement.

Contre une ouverture de service simultanée, la désactivation verrouille la ligne (`SELECT … FOR UPDATE`) avant de compter les services ouverts. L'ouverture d'un service et le changement de ligne lisaient `ligne.active` sans verrou ; ils la lisent maintenant en `FOR SHARE`. Les deux verrous s'excluent. Soit la désactivation passe la première, et l'ouverture voit ensuite `active = false` (409 « Ligne désactivée ») ; soit l'ouverture passe la première, et la désactivation voit le service (409 `SERVICES_OUVERTS`). Plusieurs ouvertures en même temps sur la même ligne ne se bloquent pas entre elles, car `FOR SHARE` est compatible avec `FOR SHARE`.

Le 409 `SERVICES_OUVERTS` renvoie la liste des services (numéro de taxi, téléphone du chauffeur, début du service), pour que l'administrateur sache qui contacter. La même garde protège maintenant le réimport d'une ligne existante (P1). Avant 6-B, un réimport supprimait et recréait les arrêts pendant que des taxis roulaient sur la ligne.

Pour la suppression, une ligne est « jamais utilisée » si aucun `service_taxi` ne la référence ; toute réservation passant par un service, ce critère les couvre aussi. Sinon 409 `LIGNE_UTILISEE` avec le nombre de services. Les arrêts, l'historique des tarifs et les prévisions de demande de la ligne sont supprimés avec elle. Si un service était créé entre le comptage et le `DELETE`, la clé étrangère `service_taxi.ligne_id` refuserait la suppression (23503), traduite elle aussi en 409.

À l'import, seule une nouvelle ligne prend les tarifs du fichier : `tarif_dh`, et la propriété facultative `tarif_nuit_dh`, que l'export écrit. Pour une ligne qui existe déjà, `POST /admin/lignes` et `npm run importer:geojson` remplacent le sens, le tracé et les arrêts sans toucher aux tarifs. Ceux-ci ne changent que dans le back-office, avec leur historique. Avant 6-B, un réimport remettait le tarif de jour du fichier et effaçait le tarif de nuit. Le script passe par le même code, sans auteur : il ne change ni `modifie_par` ni `modifie_le`, et n'a pas la garde des services ouverts.

`GET /lignes/:id` renvoie `modification` (auteur et date) seulement à l'ADMIN : le téléphone d'un administrateur ne sort pas vers les apps.

## 4. Back-office

- « Mon profil » en dernière entrée du menu, pour l'ADMIN et le SUPPORT. Après un changement de mot de passe, le client API remplace ses jetons par ceux de la réponse, puisque l'API révoque tous les refresh tokens du compte.
- P5 : `connexion` renvoie `doitChangerMotDePasse`. Le back-office n'affiche alors que l'écran « Nouveau mot de passe ». Un 403 `MOT_DE_PASSE_A_CHANGER` reçu pendant la session ouvre le même écran.
- Fiche d'une ligne, ouverte depuis le tableau des lignes : nom, tarifs et historique, arrêts renommables avec leur abscisse, activation, suppression (le nom de la ligne est à retaper ; sur un 409 `LIGNE_UTILISEE`, l'écran propose « La désactiver à la place »), export GeoJSON, carte et lien vers les statistiques.
- La page Statistiques lit et écrit le filtre de ligne dans l'URL (`/statistiques?ligneId=…`).

## 5. Tests

| Partie | Commande | Résultat |
|---|---|---|
| API, tests unitaires | `npm test` | 287 réussis, dont 1 pour 6-B (`tarif_nuit_dh` à l'import) |
| API, tests d'intégration | `npm run test:int` | 14 suites, 200 réussis, dont 15 pour 6-B |
| API, concurrence sur les places | `npm run test:concurrence` | 1 réussi (ENF-01, 100 essais de 50 clients) |
| Back-office | `npm test` (vitest), `tsc`, eslint, build | 39 réussis, dont 13 pour 6-B, sans erreur |
| Apps Flutter | | non relancées : aucun fichier de l'app n'a changé ; l'API ajoute seulement trois champs aux réservations |

`lignes-6b.int-spec.ts` travaille sur des copies des lignes (« Test 6-B … »), importées par l'API à partir de l'export d'une vraie ligne puis supprimées. Les 4 lignes de la base de test, dont dépendent les autres suites, ne changent pas. Il vérifie :

- les droits : SUPPORT et CLIENT reçoivent 403 sur les 6 routes ;
- l'export : la copie importée a le même tracé, la même longueur et les mêmes abscisses que la ligne d'origine ;
- les tarifs : historique avec l'auteur, pas d'entrée pour un enregistrement identique, 400 sur 7 corps invalides, 404 sur une ligne inconnue ;
- l'import d'une ligne existante, par l'API puis par le chemin du script, avec d'autres tarifs dans le fichier : le tracé change, les tarifs du back-office (8 DH et 12 DH) restent, l'historique garde une seule entrée ; une nouvelle ligne prend les tarifs du fichier, tarif de nuit compris ;
- le prix figé : 2 places de jour à 6 DH (12 DH), 3 places de nuit à 9 DH (27 DH), 1 place de nuit sans tarif de nuit à 8 DH (tarif de jour) ; les deux premières gardent leur prix après le changement de tarif, dans `GET /reservations` comme dans le détail du service passé (EF-58) ;
- `est_de_nuit` à 10 instants : 19:59:59 et 06:00 hors nuit, 20:00 et 05:59:59 de nuit, une plage de jour (8 h à 17 h) et une plage vide ;
- les renommages, avec 409 sur un nom déjà pris dans une autre casse ;
- la désactivation et le réimport refusés avec la liste des services, puis acceptés une fois le service fermé ;
- la course entre une désactivation et une ouverture de service, rejouée 5 fois : exactement une des deux requêtes réussit, et la base ne contient jamais une ligne inactive avec un service ouvert ;
- la suppression : 409 `LIGNE_UTILISEE` pour une ligne dont le seul service est fermé, 204 pour une ligne neuve, qui part avec ses arrêts, son historique et ses prévisions.

Avec le `FOR SHARE` retiré de l'ouverture de service, le test a échoué 3 fois sur 3. Avec le verrou, il passe : le test détecte bien le défaut qu'il vise.

Les tests ont tourné sur PostgreSQL 16 et PostGIS 3.4, et avec Node 24. La CI utilise PostgreSQL 18 et PostGIS 3.7.

## 6. Diagramme de données

`09_modele_donnees.puml` reçoit la classe `TarifLigneHistorique` (composition depuis `Ligne`), `modifie_par` et `modifie_le` sur `Ligne`, et `tarif_place_dh` et `tarif_nuit` sur `Reservation`. L'image SVG a été modifiée à la main dans le style existant : boîtes `Ligne` et `Reservation` agrandies, `Arret`, `TransitionEtat` et `Evaluation` décalées de 32 px, nouvelle boîte à droite, page agrandie de 32 px. Le PNG est régénéré à partir du SVG (`rsvg-convert -z 2`). Les contraintes ajoutées (tarifs positifs, unicité des noms) ne figurent pas sur l'image, faute de place dans les boîtes `Ligne` et `Ville`.

Le script `docs/uml/verifier_09.py` compare l'image au `.puml`, qui reste la référence : classes et énumérations, attributs et contraintes dans l'ordre, notes, associations (les deux boîtes reliées, les multiplicités à chaque bout, le losange de composition du bon côté, le rôle), bouts de trait sur le bord d'une boîte et absence de chevauchement. Le script utilisé en 6-A n'avait pas été versionné : celui-ci a été réécrit pour 6-B et ajouté au dépôt.

| Comparaison | Résultat |
|---|---|
| `.puml` et image de `main` (6-A) | 17 classes, 5 énumérations, 145 lignes, 2 notes, 21 associations ; aucun écart, comme en 6-A |
| `.puml` et image de 6-B | 18 classes, 5 énumérations, 157 lignes, 2 notes, 22 associations ; aucun écart |
| contrôle : `.puml` de 6-B contre l'image de `main` | 4 écarts trouvés (attributs de `Ligne` et de `Reservation`, classe `TarifLigneHistorique` et sa composition absentes) |

## 7. Limites connues

- Les prix des réservations antérieures à 6-B sont reconstitués (D2), pas enregistrés à l'époque.
- La plage de nuit (HR-18) reste une hypothèse à faire valider. Le tarif d'un trajet croisé (HR-19 : tarif de la ligne du taxi) a été validé par l'encadrant pendant la partie 6-C, et la règle est devenue RM-23.
- `npm run importer:geojson` remplace le tracé et les arrêts sans vérifier qu'aucun service n'est ouvert : il faut le lancer hors service. Ses changements de tracé ne laissent pas de trace dans `modifie_par` ni `modifie_le`.
- Après un renommage, réimporter l'ancien fichier GeoJSON crée une seconde ligne, puisque l'import reconnaît une ligne par son nom. L'écran le dit.
- `modifie_par` et `modifie_le` de la ligne gardent seulement la dernière modification. L'historique complet n'existe que pour les tarifs (P6, journal plus large, non retenu).
- Un mauvais mot de passe actuel renvoie 401 sur `PATCH /moi/mot-de-passe`. Le client du back-office le prend pour un jeton expiré : il rafraîchit sa session et rejoue la requête une fois avant d'afficher l'erreur. Cela compte deux essais sur la limite de 5 par minute.
- À la fin de 6-B, le prix n'apparaissait pas encore dans les apps (D3). Depuis la dernière étape avant le rapport, l'app client affiche « Prix à payer au chauffeur » à bord et sur l'écran de fin, avec le montant dû envoyé par l'API (RM-23, EF-79).

## 8. Reporté

Après RM-09 et RM-16, s'il reste du temps en S12 : remplacement du tracé avec aperçu (décision D4 du plan : arrêts existants gardés et reprojetés) et ajout d'une ville (D5 : emprise rectangulaire).
