# Résultats de la partie 6-D : identification du taxi et carte en direct

La partie 6-D a été faite le 22/12/2026 sur la branche `feat/carte-identification`. Le plan a été validé avec ses trois décisions : D1 a (interrogation régulière de l'API), D2 a (carte réservée à l'ADMIN) et D3 a (rien sur le chauffeur dans la fiche). Il n'y a ni migration ni nouvelle dépendance.

Exigences couvertes : EF-65 (identification du taxi) et EF-70 (carte en direct). Deux règles s'ajoutent au cahier des charges, RM-24 et RM-25.

## 1. Un défaut confirmé avant la correction

Quand le taxi arrive au point de prise en charge, le serveur envoie `taxi:au-point` au client et `attente` au chauffeur. Ces deux événements ne partaient qu'une fois. Un client qui perdait le réseau à ce moment ne voyait jamais « Le taxi est arrivé », et le chauffeur perdait son compte à rebours de 2 min avant « client absent ».

Les tests ont été écrits et lancés sur le code de `main`, avant toute correction.

| Étape | Commit | Résultat |
|---|---|---|
| Tests seuls, code de `main` | `3209a30` | 5 tests échouent (3 d'intégration, 2 Flutter) |
| Correction | `9b93674` | les 5 tests passent |

Sorties avant la correction :

```
« taxi:au-point » non reçu en 3000 ms
« attente » non reçu en 3000 ms          (deux tests)
[clientAuPoint, clientAuPoint]           (le son du chauffeur joué deux fois)
« Le taxi n° 142 est arrivé »            (texte absent de l'écran du client)
```

À la reconnexion, le serveur renvoie maintenant les deux événements si l'attente a commencé. Le temps restant est calculé à partir de `attente_debut` : dans le test, un chauffeur qui attend depuis 40 s retrouve 80 s, et après 2 min « client absent » est possible tout de suite. L'app client garde l'événement s'il arrive avant la réservation. L'app chauffeur corrige l'heure sans rejouer le son.

## 2. Identification du taxi (EF-65)

L'écran de suivi affiche le numéro du taxi et l'immatriculation en grand, de l'acceptation à la dépose. Quand le taxi est au point, le bloc change de couleur et affiche « Vérifiez l'immatriculation avant de monter ».

L'immatriculation n'a pas été ajoutée à l'objet `reservation` commun, parce qu'il part aussi au chauffeur et au back-office. Une seule fonction de l'API l'ajoute, au moment de répondre au client (`pourClient`).

| Cas testé | Résultat |
|---|---|
| Client de la réservation, avant l'acceptation | `null` |
| Client de la réservation : ACCEPTEE, EN_APPROCHE, A_BORD | immatriculation |
| Après la dépose, un refus ou une annulation ; historique | absente |
| Autre client | 404 |
| Sans jeton | 401 |
| Chauffeur, ADMIN, SUPPORT | champ absent de la réservation |
| Événements WebSocket du chauffeur et d'un autre client | absente |
| Notifications, liste des taxis de la recherche | absente |

## 3. Carte en direct (EF-70)

`GET /admin/taxis` lit les services ouverts et les places dans PostgreSQL, puis toutes les positions dans Redis en une seule requête groupée. Un test vérifie qu'il n'y en a qu'une. L'âge de chaque position est calculé par le serveur, donc une horloge fausse sur le poste de l'administrateur ne change rien.

| Priorité | État | Marqueur | Condition |
|---|---|---|---|
| 1 | Position non à jour | octogone, « ? » | aucune position depuis `position_non_a_jour_s` (20 s) |
| 2 | En déviation | triangle, « D » | RM-16, `deviation_s` (30 s) |
| 3 | À la station | carré, « S » | service encore à la station |
| 4 | Plein | losange, « P » | aucune place libre |
| 5 | En route | rond, « R » | aucun des autres cas |

Le marqueur montre l'état le plus prioritaire et la fiche les montre tous. Un taxi plein qui quitte sa ligne a donc un marqueur « D », et sa fiche indique « En déviation · Plein ». Ce cas est testé dans l'API et dans l'écran.

Les seuils viennent de la table `parametre`. L'API les envoie avec les taxis et l'écran les affiche dans la légende. Un test passe `position_non_a_jour_s` à 40 et vérifie que l'état du taxi change.

Les taxis d'une même station sont au même endroit, donc leurs marqueurs sont rangés en grille à côté du point réel. Un taxi en service sans aucune position est compté et listé à côté de la carte.

L'écran interroge l'API toutes les 5 s. Il s'arrête quand l'onglet est caché et refait un relevé dès le retour. Il n'envoie pas de nouvelle requête tant que la précédente n'a pas répondu ; au bout de 15 s sans réponse, elle est abandonnée. En cas de coupure, les dernières positions restent en gris avec leur heure, et l'essai suivant part tout seul.

## 4. Choix de minimisation (loi 09-08)

- RM-24 : l'immatriculation n'est envoyée qu'au client de la réservation, pendant la course.
- RM-25 : la carte est réservée à l'ADMIN (D2). La fiche ne montre ni nom, ni téléphone, ni immatriculation (D3). Un lien mène à la page des dossiers, où l'ADMIN trouve ces informations quand il en a besoin.

La position d'un taxi est aussi celle de son chauffeur. Le SUPPORT traite des signalements et n'a pas besoin de la suivre.

## 5. Mesure avec les 32 taxis du simulateur

L'API, PostgreSQL, Redis, le simulateur (×1, 30 clients, `--deviation 60`) et Chromium tournaient sur la même machine. La carte est restée ouverte environ 66 s.

| Mesure | Valeur |
|---|---|
| Marqueurs affichés | 32 |
| Requêtes | 14, espacées de 5,01 s en moyenne |
| Temps de réponse, médiane | 9 ms |
| Temps de réponse, maximum | 22 ms |
| Taille d'une réponse | 10,7 ko |
| Tâches de plus de 50 ms dans le navigateur | 0 |
| Durée d'une image, médiane et p99 | 16,7 ms et 16,8 ms |
| Image la plus longue | 49,9 ms |

Le navigateur est resté à 60 images par seconde. Les marqueurs sont déplacés sans être recréés, sauf quand l'état du taxi change.

Pendant cette exécution, le taxi n° 101 est passé en déviation alors qu'il était plein. La carte a montré le triangle « D » et la fiche « En déviation · Plein ». Une coupure du réseau a ensuite été simulée dans le navigateur : le bandeau « Connexion perdue » est apparu, puis a disparu au retour du réseau.

## 6. Tests

| Suite | `main` (6-C) | 6-D | Résultat |
|---|---|---|---|
| Unitaires de l'API | 315 | 331 | tous passent |
| Intégration | 225 | 244 | tous passent |
| Concurrence ENF-01 (100 essais de 50 clients) | 1 | 1 | 0 surréservation |
| Apps Flutter | 90 | 93 | tous passent |
| Back-office | 40 | 55 | tous passent |

Les tests ont tourné sur PostgreSQL 18, Redis 7.0 et Node 24. Le projet utilise Redis 8 dans Docker.

## 7. Limites

- La mesure a été faite une seule fois, sur une machine locale et sans fond de carte : les tuiles OpenStreetMap n'étaient pas accessibles. Leur chargement n'est donc pas compté.
- La carte a jusqu'à 5 s de retard sur l'API, en plus des 5 s entre deux positions d'un taxi en mouvement.
- Quand plusieurs taxis se suivent de près, leurs marqueurs se recouvrent. Il faut zoomer pour les séparer.
- À la fin de 6-D, l'app client perdait encore le bandeau de déviation (RM-16) après une reconnexion pendant la déviation. Ce défaut ressemble à celui de la section 1, mais il n'était pas dans le plan de 6-D. Il a été corrigé en 6-E (commit d1454a2).
- L'affichage de l'immatriculation a été vérifié par des tests de l'app, pas sur un téléphone.
- À la fin de 6-D, la page de confidentialité ne disait pas que l'ADMIN voit la position des taxis en service. Le texte a été complété en 6-E, dans l'app client (commit bb5aaa6) et dans l'app chauffeur (commit 5b82690).
