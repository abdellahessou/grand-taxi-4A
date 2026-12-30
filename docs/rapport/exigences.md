# État des exigences

État au 30/12/2026, branche `feat/cartes-et-propositions`. Les identifiants sont ceux du cahier des charges. Pour chaque exigence, la preuve a été cherchée dans le code et dans les tests.

| | Total | Faites | Partielles | Reportées | Non mesurées |
|---|---|---|---|---|---|
| Fonctionnelles (EF) | 89 | 70 | 5 | 14 | 0 |
| Non fonctionnelles (ENF) | 15 | 11 | 2 | 0 | 2 |
| Règles métier (RM) | 30 | 29 | 1 | 0 | 0 |

- Faite : le code existe et la preuve citée le vérifie.
- Partielle : une partie manque, elle est écrite dans la ligne.
- Reportée : l'exigence n'est pas dans cette version.
- Non mesurée : aucune valeur n'a été relevée.

Les fichiers `*.int-spec.ts` sont dans `backend/test/integration/`, les `*.spec.ts` dans `backend/test/unit/`, les `*.test.tsx` dans `backoffice/src/pages/` et les `*_test.dart` dans `mobile/test/`. « e2e client » et « e2e chauffeur » désignent les parcours sur émulateur de `mobile/integration_test/`, avec leurs résultats dans `resultats-e2e.md`. Les fichiers `resultats-*.md` sont dans ce dossier.

Une règle « Faite » est codée et testée. Cela ne veut pas dire qu'elle est validée sur le terrain : l'étude de terrain est simulée, et le cahier des charges indique les règles qui restent des hypothèses.

## Exigences fonctionnelles

| ID | Exigence | État | Preuve |
|---|---|---|---|
| EF-01 | Inscription et connexion par téléphone | Faite | `api-4b.int-spec.ts` |
| EF-02 | Géolocalisation du client ; la ville n'est pas déterminée ni affichée | Partielle | `parcours_client_test.dart` |
| EF-03 | Destination et lignes trouvées | Faite | `temps-reel-4d.int-spec.ts`, e2e client |
| EF-04 | Liste des taxis : places, attente, note, numéro | Faite | `parcours_client_test.dart`, `appariement-6c.int-spec.ts` |
| EF-05 | Réserver 1 à 6 places, tout ou rien | Faite | `reservations-4c.int-spec.ts`, e2e client |
| EF-06 | État de la réservation en direct | Faite | `temps-reel-4d.int-spec.ts`, e2e client |
| EF-07 | Taxi suivi sur la carte | Faite | e2e client, `resultats-6f.md` |
| EF-08 | Annulation avant la montée | Faite | `reservations-4c.int-spec.ts`, e2e client |
| EF-09 | Notifications du client | Faite | `notifications-5e.int-spec.ts`, `resultats-5e.md` |
| EF-10 | Historique des trajets | Faite | `parcours_client_test.dart` |
| EF-11 | Note de 1 à 5 | Faite | `app-client-5b.int-spec.ts`, e2e client |
| EF-12 | Signaler un chauffeur | Faite | `app-client-5b.int-spec.ts`, `parcours_client_test.dart` |
| EF-13 | Tarif de jour et de nuit | Faite | `parcours_client_test.dart` |
| EF-14 | Compte chauffeur créé par l'administrateur | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-15 | Début du service : ligne et places | Faite | `api-4b.int-spec.ts`, e2e chauffeur |
| EF-16 | Alerte sonore et deux gros boutons | Faite | `parcours_chauffeur_test.dart` |
| EF-17 | Accepter ou refuser en un appui | Faite | `reservations-4c.int-spec.ts`, e2e chauffeur |
| EF-18 | Places corrigées par +1 / −1 | Faite | `reservations-4c.int-spec.ts`, `parcours_chauffeur_test.dart` |
| EF-19 | Clients sur la carte du chauffeur | Faite | `vue-chauffeur-6e.int-spec.ts`, e2e chauffeur |
| EF-20 | À BORD en un appui | Faite | `parcours_chauffeur_test.dart`, e2e chauffeur |
| EF-21 | DÉPOSÉ en un appui | Faite | `parcours_chauffeur_test.dart`, e2e chauffeur |
| EF-22 | Client absent après 2 min | Faite | `temps-reel-4d.int-spec.ts`, e2e chauffeur |
| EF-23 | Changement de ligne | Faite | `api-4b.int-spec.ts` |
| EF-24 | App de navigation externe | Reportée | extension depuis 5C |
| EF-25 | Demande prévue dans l'app chauffeur | Reportée | la prévision est dans le back-office (EF-45) |
| EF-26 | Fin du service | Faite | `api-4b.int-spec.ts`, e2e chauffeur |
| EF-27 | Validation des véhicules et agréments | Faite | `api-4b.int-spec.ts`, `admin.test.tsx` |
| EF-28 | Lignes gérées et importées ; l'ajout d'une ville à l'écran est reporté | Partielle | `lignes-6b.int-spec.ts`, `admin.test.tsx` |
| EF-29 | Seuils modifiables, avec auteur et date | Faite | `backoffice-5d.int-spec.ts` |
| EF-30 | Statistiques et prévision | Faite | `backoffice-5d.int-spec.ts`, `prevision.test.tsx` |
| EF-31 | Signalements et historique d'une réservation | Faite | `backoffice-5d.int-spec.ts`, `support.test.tsx` |
| EF-32 | Suspendre ou réactiver un compte | Faite | `backoffice-5d.int-spec.ts` |
| EF-33 | Masquer une évaluation | Faite | `backoffice-5d.int-spec.ts` |
| EF-34 | Annulations répétées | Faite | `backoffice-5d.int-spec.ts`, e2e client |
| EF-35 | Occupées + réservées ≤ capacité, en transaction | Faite | `enf01.conc-spec.ts`, `reservations-4c.int-spec.ts` |
| EF-36 | Places bloquées puis libérées | Faite | `reservations-4c.int-spec.ts` |
| EF-37 | Expiration automatique | Faite | `reservations-4c.int-spec.ts`, e2e client |
| EF-38 | Positions dans Redis, diffusées aux clients concernés | Faite | `temps-reel-4d.int-spec.ts` |
| EF-39 | Taxis candidats (PostGIS) et ETA (OSRM) | Faite | `temps-reel-4d.int-spec.ts` |
| EF-40 | Classement par score V2 | Faite | `appariement-6c.int-spec.ts`, `classement.spec.ts` |
| EF-41 | Trajets croisés | Faite | `appariement-6c.int-spec.ts` |
| EF-42 | Approche et dépose détectées | Faite | `temps-reel-4d.int-spec.ts` |
| EF-43 | Position non à jour, acceptation tardive refusée | Faite | `temps-reel-4d.int-spec.ts`, `reservations-4c.int-spec.ts` |
| EF-44 | Trajets archivés dans PostgreSQL | Faite | `reservations-4c.int-spec.ts` |
| EF-45 | Prévision par ligne et par créneau | Faite | `prevision-6e.int-spec.ts`, `resultats-6e.md` |
| EF-46 | Taxis simulés | Faite | `simulateur-modele.spec.ts`, `resultats-4d.md` |
| EF-47 | Demandes simulées avec des pics | Faite | `simulateur-modele.spec.ts` |
| EF-48 | Historique simulé pour la prévision | Faite | `simulateur-modele.spec.ts` |
| EF-49 | Inscription du client avec consentement | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-50 | Création d'un compte chauffeur | Faite | `comptes-6a.int-spec.ts`, `comptes-6a.test.tsx` |
| EF-51 | Mot de passe temporaire à changer | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-52 | SMS par une interface ; en V1, écrits dans le journal | Faite | `comptes-6a.spec.ts` |
| EF-53 | CIN masqué pour le support, absent des apps | Faite | `comptes-6a.int-spec.ts` |
| EF-54 | Échéances à 30 jours | Faite | `comptes-6a.int-spec.ts`, `comptes-6a.test.tsx` |
| EF-55 | Profil du client et suppression du compte | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-56 | Profil du chauffeur en lecture seule | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-57 | Services passés du chauffeur | Faite | `comptes-6a.int-spec.ts` |
| EF-58 | Détail d'un service passé | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-59 | Mot de passe oublié, par le support | Faite | `comptes-6a.int-spec.ts` |
| EF-60 | Consentement et page de confidentialité | Faite | `comptes-6a.int-spec.ts`, `comptes_test.dart` |
| EF-61 | Refus de la position expliqué ; pas d'écran d'explication avant la demande d'autorisation | Partielle | `parcours_client_test.dart` |
| EF-62 | États vides, erreurs réseau et « Réessayer » ; l'écran de début du service de l'app chauffeur n'affiche ni message ni bouton si les lignes ou le véhicule ne se chargent pas | Partielle | `parcours_client_test.dart`, `comptes_test.dart`, `admin.test.tsx` |
| EF-63 | Lieux favoris | Reportée | absent du code |
| EF-64 | Partage du trajet | Reportée | absent du code |
| EF-65 | Numéro et immatriculation du taxi | Faite | `identification-6d.int-spec.ts`, `parcours_client_test.dart` |
| EF-66 | Bouton d'urgence | Reportée | absent du code |
| EF-67 | Résumé de la journée du chauffeur | Reportée | absent du code |
| EF-68 | Pause du service | Reportée | absent du code |
| EF-69 | Signaler un client | Reportée | absent du code |
| EF-70 | Carte en direct du back-office | Faite | `carte-6d.int-spec.ts`, `carte-6d.test.tsx` |
| EF-71 | Tronçon fermé | Reportée | absent du code |
| EF-72 | Tarifs modifiables | Faite | `lignes-6b.int-spec.ts` |
| EF-73 | Comptes du support créés à l'écran | Reportée | script `npm run creer:admin -- SUPPORT` |
| EF-74 | Export CSV | Reportée | absent du code |
| EF-75 | Apps en arabe | Reportée | français seulement |
| EF-76 | Journal d'audit | Reportée | absent du code |
| EF-77 | Sauvegarde chaque jour | Reportée | sauvegarde manuelle dans le README |
| EF-78 | Profil de l'administrateur et du support | Faite | `backoffice-6b.test.tsx` |
| EF-79 | Prix figé et montant dû, affichés à bord et à la fin ; l'API les renvoie dans l'historique, l'app ne les y montre pas | Partielle | `lignes-6b.int-spec.ts`, `prix-du-rm23.int-spec.ts` |
| EF-80 | Renommer une ligne ou un arrêt | Faite | `lignes-6b.int-spec.ts` |
| EF-81 | Désactivation refusée avec un service ouvert | Faite | `lignes-6b.int-spec.ts` |
| EF-82 | Supprimer une ligne jamais utilisée | Faite | `lignes-6b.int-spec.ts` |
| EF-83 | Télécharger une ligne en GeoJSON | Faite | `lignes-6b.int-spec.ts` |
| EF-84 | Carte des taxis et demande depuis la fiche | Faite | `carte-client-7a.int-spec.ts`, `carte_taxis_test.dart` |
| EF-85 | Carte de la ligne du chauffeur | Faite | `parcours_chauffeur_test.dart` |
| EF-86 | « Je cherche un taxi » | Faite | `propositions-7b.int-spec.ts`, `cherche_taxi_test.dart` |
| EF-87 | Clients en attente sur la carte du chauffeur, sans donnée personnelle | Faite | `propositions-7b.int-spec.ts`, `parcours_chauffeur_test.dart` |
| EF-88 | Proposer, retirer | Faite | `propositions-7b.int-spec.ts`, `parcours_chauffeur_test.dart` |
| EF-89 | Réponse Oui ou Non du client | Faite | `propositions-7b.int-spec.ts`, `cherche_taxi_test.dart` |

## Exigences non fonctionnelles

| ID | Exigence | État | Preuve |
|---|---|---|---|
| ENF-01 | 0 surréservation sur 100 essais de 50 clients, puis sur 100 essais de 50 réservations et 5 propositions | Faite | `enf01.conc-spec.ts`, `propositions.conc-spec.ts`, `resultats-4c.md` |
| ENF-02 | p95 de 22,04 ms pour une réservation (limite 500 ms) | Faite | `resultats-4c.md` |
| ENF-03 | p95 de 0,11 s puis 0,09 s en réseau normal (deux fois 50 positions), sur émulateur | Faite | `resultats-6f.md` |
| ENF-04 | 5 s en mouvement, 15 s à l'arrêt | Faite | `emetteur_file_test.dart`, `schema.int-spec.ts` |
| ENF-05 | Non à jour à 20 s, retiré à 60 s | Faite | `temps-reel-4d.int-spec.ts` |
| ENF-06 | 0 dépassement sur 20 coupures après réglage, maximum 7,80 s (4 sur 20 avant), sur émulateur | Faite | `resultats-6f.md` |
| ENF-07 | p95 de 2,18 s sur 20 notifications (limite 10 s) | Faite | `resultats-5e.md` |
| ENF-08 | Données mobiles de l'app client | Non mesurée | limite, `resultats-6f.md` |
| ENF-09 | Boutons de 72 dp, sons distincts, un appui ; le terminus demande un appui long, et aucun chauffeur réel n'a essayé l'app | Partielle | `parcours_chauffeur_test.dart` |
| ENF-10 | Batterie de l'app chauffeur | Non mesurée | limite : un émulateur n'a pas de vraie batterie |
| ENF-11 | JWT par rôle, jeton court, mots de passe hachés ; pas de HTTPS ni de WSS dans Docker Compose | Partielle | `api-4b.int-spec.ts`, `mot-de-passe.spec.ts` |
| ENF-12 | Position du client envoyée seulement pour une recherche, le temps d'arrivée du taxi dont il ouvre la fiche, ou une attente qu'il active | Faite | `parcours_client_test.dart`, `cherche_taxi_test.dart` |
| ENF-13 | `docker compose up -d`, après la carte OSRM et les migrations | Faite | `docker-compose.yml`, README |
| ENF-14 | Au moins un test pour chaque règle RM-01 à RM-09 | Faite | voir le tableau des règles |
| ENF-15 | Interface en français | Faite | `mobile/lib/l10n/app_fr.arb` |

## Règles métier

| ID | Exigence | État | Preuve |
|---|---|---|---|
| RM-01 | Occupées + réservées ≤ capacité | Faite | `enf01.conc-spec.ts`, `reservations-4c.int-spec.ts` |
| RM-02 | +1 / −1 du chauffeur | Faite | `reservations-4c.int-spec.ts` |
| RM-03 | Places bloquées dès la demande | Faite | `reservations-4c.int-spec.ts` |
| RM-04 | Expiration après 30 s | Faite | `reservations-4c.int-spec.ts`, e2e client |
| RM-05 | Demande entière ou refusée | Faite | `reservations-4c.int-spec.ts` |
| RM-06 | Approche, À bord, Terminée | Faite | `temps-reel-4d.int-spec.ts`, e2e chauffeur |
| RM-07 | Client absent après 2 min | Faite | `temps-reel-4d.int-spec.ts`, e2e chauffeur |
| RM-08 | Annulation sans frais, comptée après acceptation | Faite | `reservations-4c.int-spec.ts`, e2e client |
| RM-09 | Aucun détour, 300 m et 500 m | Faite | `appariement-6c.int-spec.ts` |
| RM-10 | Score V2 | Faite | `classement.spec.ts`, `appariement-6c.int-spec.ts` |
| RM-11 | Taxi à la station | Faite | `recherche-6-0.int-spec.ts`, `carte-client-7a.int-spec.ts`, `propositions-7b.int-spec.ts` |
| RM-12 | Tarif affiché, payé en espèces | Faite | `parcours_client_test.dart` |
| RM-13 | Ligne déclarée, puis changée sans réservation en cours | Faite | `api-4b.int-spec.ts` |
| RM-14 | Titulaire, véhicule et chauffeur distincts | Faite | `api-4b.int-spec.ts` |
| RM-15 | Acceptation manuelle | Faite | `reservations-4c.int-spec.ts` |
| RM-16 | Déviation imposée | Faite | `appariement-6c.int-spec.ts`, `deviation-6e.int-spec.ts` |
| RM-17 | Dépose libre | Faite | `app-client-5b.int-spec.ts`, `parcours_client_test.dart` |
| RM-18 | Abandon, avertissement à 60 s et annulation à 3 min ; une fois sur émulateur, le message de 60 s ne s'est pas affiché (défaut n° 16) | Partielle | `temps-reel-4d.int-spec.ts`, `resultats-e2e.md` |
| RM-19 | Compte chauffeur créé par un ADMIN | Faite | `comptes-6a.int-spec.ts` |
| RM-20 | Mot de passe temporaire | Faite | `comptes-6a.int-spec.ts` |
| RM-21 | CIN protégé | Faite | `comptes-6a.int-spec.ts`, `comptes-6a.spec.ts` |
| RM-22 | Alerte à 30 jours | Faite | `comptes-6a.int-spec.ts` |
| RM-23 | Montant dû selon l'état | Faite | `prix-du-rm23.int-spec.ts`, `parcours_client_test.dart` |
| RM-24 | Immatriculation réservée au client de la course | Faite | `identification-6d.int-spec.ts` |
| RM-25 | Carte réservée à l'ADMIN | Faite | `carte-6d.int-spec.ts` |
| RM-26 | Places bloquées par une proposition, puis expiration | Faite | `propositions-7b.int-spec.ts`, `propositions.conc-spec.ts` |
| RM-27 | Une proposition en attente par client et par chauffeur | Faite | `propositions-7b.int-spec.ts` |
| RM-28 | 5 min après un refus | Faite | `propositions-7b.int-spec.ts` |
| RM-29 | Fermeture, places rendues une seule fois | Faite | `propositions-7b.int-spec.ts`, `propositions.conc-spec.ts` |
| RM-30 | Oui : réservation acceptée au tarif annoncé | Faite | `propositions-7b.int-spec.ts` |
