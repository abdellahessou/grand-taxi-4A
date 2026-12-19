# Résultats de la partie 6-A : comptes et profils

Ce fichier résume ce qui a été construit et vérifié dans la partie 6-A, le 19/12/2026. Les décisions de conception sont celles validées le même jour : option B pour le client (prénom seul, obligatoire) et D1 à D13 en option a. Elles sont décrites dans le cahier des charges (EF-49 à EF-60, RM-19 à RM-22). Ce sont des choix de conception, pas des résultats de l'étude de terrain.

## 1. Ce qui change pour chaque acteur

| Acteur | Avant 6-A | Après 6-A |
|---|---|---|
| Chauffeur | crée son compte dans l'app, ses pièces attendent la validation | son compte est créé par l'ADMIN dans le back-office, déjà validé (D1) ; il se connecte avec un mot de passe temporaire qu'il doit changer (RM-20) ; il consulte son profil et l'historique de ses services, hors service seulement (D8) |
| Client | s'inscrit avec son téléphone et un mot de passe | donne aussi son prénom et un consentement explicite (EF-49, EF-60) ; consulte son profil, change son mot de passe, supprime son compte (EF-55, D7) |
| ADMIN | valide les dossiers déposés par les chauffeurs | crée les comptes chauffeurs, voit le CIN en entier, suit les pièces qui arrivent à échéance (EF-50, EF-53, EF-54) |
| SUPPORT | suspend les comptes | voit le CIN masqué, génère un mot de passe temporaire pour un utilisateur qui l'a oublié (EF-59) |

## 2. Base de données

La migration `016.do.comptes-profils.sql` ajoute à `utilisateur` le prénom, le nom, l'indicateur et l'échéance du mot de passe temporaire, la date et la version du consentement, et la date de suppression. Elle ajoute à `chauffeur` le CIN (index unique partiel) et la fin du permis de confiance. Les nouvelles colonnes sont nullables en base et exigées par l'API (D12) : les comptes créés avant 6-A restent valides, et le script de démo leur donne des valeurs fictives. Deux contraintes CHECK s'ajoutent : un mot de passe temporaire a toujours une échéance, et un téléphone ne peut manquer que sur un compte supprimé.

Le diagramme `09_modele_donnees.puml` a été mis à jour avec ces colonnes. Il a aussi reçu les colonnes ajoutées par les migrations 011 et 014 qui n'y figuraient pas encore (`tolerance_depose_m`, le traitement des signalements, `parametre.modifie_par`).

## 3. Tests

| Partie | Commande | Résultat |
|---|---|---|
| API, tests unitaires | `npm test` | 286 réussis |
| API, tests d'intégration | `npm run test:int` | 13 suites, 185 réussis, dont 28 pour 6-A et 1 sur les adaptateurs des tests |
| API, concurrence sur les places | `npm run test:concurrence` | 1 réussi |
| Back-office | `npm test` (vitest), `tsc`, eslint, build | 26 réussis, sans erreur |
| Apps Flutter | `flutter analyze`, `flutter test` | aucune remarque, 87 réussis, dont 8 pour 6-A |

Les tests d'intégration de 6-A tournent sur une vraie base PostgreSQL et un vrai Redis. Ils vérifient notamment :

- qu'avec un mot de passe temporaire, seules `GET /moi` et `PATCH /moi/mot-de-passe` répondent ; les autres routes renvoient 403 avec le code `MOT_DE_PASSE_A_CHANGER` ;
- qu'un mot de passe temporaire expiré (72 h) bloque la connexion, et aussi le changement dans une session ouverte avant l'échéance ;
- que le CIN est renvoyé en entier à l'ADMIN, masqué au SUPPORT (`AB12****`) et absent des réponses aux apps ;
- qu'un téléphone ou un CIN déjà pris donne 409 sans créer de véhicule ni d'agrément ;
- que deux créations lancées en même temps sur le même agrément donnent un seul agrément, un seul véhicule et deux liens chauffeur–véhicule si l'immatriculation est la même, et une création plus un 409 (sans compte créé pour le second) si elle diffère. Chaque cas est rejoué 5 fois ;
- que la suppression d'un compte client efface l'identité, garde les réservations et libère le numéro ;
- que l'historique d'un chauffeur ne montre jamais les services d'un autre chauffeur.

Côté app, les tests de widgets couvrent l'écran de changement imposé (y compris au redémarrage de l'app), l'inscription avec prénom et consentement, la suppression du compte, le profil et l'historique paginé du chauffeur, et l'affichage du prénom du client seulement après l'acceptation.

## 4. Diagrammes

Les images de `01_cas_utilisation_apps`, `02_cas_utilisation_backoffice` et `09_modele_donnees` ont été dessinées en SVG sans PlantUML, dans le style des images de l'étape 3, puis converties en PNG. Un script compare chaque image à son fichier `.puml`, qui reste la référence. Pour le diagramme 09 : 17 classes, 5 énumérations, 145 lignes d'attributs, de valeurs et de contraintes, 2 notes et 21 associations (multiplicités, rôles, compositions), sans écart. Le script vérifie aussi que chaque trait part du bord de la bonne classe et qu'aucune boîte n'en chevauche une autre.

## 5. Limites connues

- Suspension et suppression de compte ont la même limite : un jeton d'accès déjà émis reste valable 15 min au plus après l'action, car l'API vérifie la signature du jeton sans relire la base. Les refresh tokens sont révoqués tout de suite, donc la session ne peut pas être prolongée. C'est la limite déjà acceptée en 4B pour la suspension ; la suppression (D7) en hérite. Un compte supprimé ne peut plus se reconnecter : son téléphone et son mot de passe sont effacés.
- Les SMS ne partent pas vraiment : l'adaptateur `journal` écrit le message dans le journal de l'API. Un fournisseur réel est une extension. Le code de confirmation du téléphone est reporté (D10).
- La règle « profil et historique hors service » (D8) est appliquée par l'app chauffeur, pas par l'API.
- Les durées de conservation affichées dans l'app sont l'hypothèse HR-15, à faire confirmer par l'encadrant avant la soutenance.
- La création simultanée de deux chauffeurs avec le même CIN ou le même téléphone n'a pas de test de concurrence dédié : ce cas repose sur les index uniques. Le test simultané porte sur l'agrément partagé, protégé par les verrous consultatifs.
- Les tests d'intégration ne passent jamais par FCM : `test/support/env-test.ts` vide `FIREBASE_IDENTIFIANTS`, même si le `.env` du poste la remplit, et un test le vérifie. Le chemin FCM réel n'est donc mesuré que par la démo de 5E (ENF-07).
- Les écrans n'ont pas été vérifiés à la main sur l'émulateur dans cette partie : seuls les tests de widgets les couvrent.
