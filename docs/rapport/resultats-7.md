# Cartes et propositions : résultats

Travail fait le 30/12/2026, à la demande de l'encadrant. Il ajoute la carte des taxis chez le client (EF-84), la carte du chauffeur (EF-85), l'attente visible du client (EF-86, EF-87) et la proposition du chauffeur (EF-88, EF-89). Les règles RM-26 à RM-30 et les hypothèses HR-24 à HR-26 sont dans le cahier des charges.

## 1. Tests

Dernier passage le 30/12/2026, sur le code final de la branche `feat/cartes-et-propositions`.

| Suite | Résultat |
|---|---|
| API, tests unitaires | 387 sur 387 |
| API, tests d'intégration | 342 sur 342 |
| API, concurrence | 3 sur 3 (détail au paragraphe 2) |
| Back-office | 104 sur 104, construction sans erreur |
| Tests Flutter | 245 sur 245, analyse et format sans erreur |
| ESLint, Prettier, TypeScript | sans erreur |
| Bout en bout sur l'émulateur | 17 sur 17 au second passage (`resultats-e2e.md`, passages 12 et 13) |

Le 31/12/2026, l'écran de proposition affiche aussi le temps d'arrivée du taxi. C'est l'estimation du serveur au moment de la proposition, avec le même calcul que la recherche. Les suites concernées ont été relancées : 387 tests unitaires et 344 tests d'intégration de l'API, 246 tests Flutter, tous réussis, et 0 surréservation dans les tests de concurrence. Les parcours de bout en bout ne passent pas par cet écran et n'ont pas été relancés.

## 2. Concurrence avec les propositions (RM-26)

Une proposition prend le même verrou sur `service_taxi` qu'une réservation. Le test met les deux en concurrence sur la même place.

| Essai | Résultat |
|---|---|
| Dernière place : 100 essais de 50 réservations et 5 propositions en même temps | 0 surréservation, 0 essai incorrect ; la place va 40 fois sur 100 à une proposition |
| Réponses simultanées à la même proposition (Oui, Non, retrait, délai dépassé) : 100 essais | 0 essai incorrect ; 27 acceptées, 37 refusées, 31 annulées, 5 expirées |
| Dernière place sans proposition (ENF-01) : 100 essais de 50 clients | 0 surréservation |

Un essai est incorrect si la proposition finit dans deux états, si une place est comptée deux fois ou si une place n'est pas rendue.

## 3. Statistiques et prévision

La table `proposition` est séparée de `reservation`. Une réservation née d'un « Oui » compte dans le total des demandes, mais pas dans les taux de refus et d'expiration, ni dans l'historique du modèle : elle dépend du chauffeur qui a proposé, pas seulement du client.

La migration 020 a été appliquée à la base de démonstration après une sauvegarde, restaurée d'abord dans une base temporaire pour la vérifier. Les statistiques n'ont pas changé : 2 197 demandes du 14/12 au 20/12 et une MAE de 1,464.

## 4. Essais sur l'émulateur

Les deux scénarios de démonstration ont été joués à la suite avec les vraies apps et des appuis automatisés. Les durées sont dans `docs/demo/scenario-soutenance.md`.

Ces essais ont montré un défaut que les tests automatiques ne voyaient pas : avec deux taxis portant le même numéro, la carte du client ne s'affichait plus. Les marqueurs sont maintenant identifiés par le service, et un test couvre ce cas. Un autre défaut d'affichage a été trouvé par les tests de bout en bout (n° 18 dans `resultats-e2e.md`).

## 5. Limites

- Aucun vrai chauffeur n'a essayé la carte ni le bouton PROPOSER en conduisant (HR-26).
- Les durées de l'attente et des propositions (HR-24, HR-25) sont des choix de départ, pas des mesures de terrain.
- Tout est simulé sur un seul PC : le GPS, les taxis et les clients.
- La carte du client relit tous les taxis toutes les 5 s. Ce choix est simple et suffit pour une ville. Avec beaucoup plus de taxis, il faudrait limiter la réponse à la zone affichée.
