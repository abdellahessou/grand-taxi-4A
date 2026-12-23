# PFA Grand taxi – Étape 3 : modélisation UML

Dec 8, 2026 ·&#32;

## 0. Notation et fichiers sources

Les neuf diagrammes sont écrits en PlantUML. Mermaid a été écarté parce qu'il ne propose pas de vrai diagramme de cas d'utilisation et qu'il gère mal les gardes et les actions sur les transitions d'états. PlantUML couvre les quatre types demandés avec la notation UML standard, et ses fichiers texte se versionnent dans Git avec le code.

Les sources sont dans le dossier du projet, `etape3/uml/`. Les images des neuf diagrammes (PNG pour le rapport, SVG pour un agrandissement sans perte) sont dans `etape3/uml/images/`, avec le même numéro que la source. Elles ont été dessinées à partir des sources, faute de pouvoir lancer PlantUML ici. Avant la version finale du rapport, il reste utile de compiler les `.puml` avec l'extension PlantUML de VS Code pour comparer les deux rendus.

| Fichier | Diagramme | Section |
| --- | --- | --- |
| `01_cas_utilisation_apps.puml` | Cas d'utilisation, app client et app chauffeur | 1 |
| `02_cas_utilisation_backoffice.puml` | Cas d'utilisation, back-office et système | 1 |
| `03_etats_reservation.puml` | États d'une réservation | 2 |
| `04_sequence_reservation.puml` | Recherche, demande, acceptation | 3 |
| `05_sequence_concurrence.puml` | Deux clients sur la dernière place | 3 |
| `06_sequence_expiration.puml` | Expiration et acceptation tardive | 3 |
| `07_sequence_position.puml` | Position en temps réel, perte de réseau | 3 |
| `08_sequence_prise_en_charge_depose.puml` | Approche, prise en charge ou absence, dépose | 3 |
| `09_modele_donnees.puml` | Modèle de données | 4 |

Les références RM-xx et EF-xx renvoient au cahier des charges de l'étape 2.

## 1. Cas d'utilisation

Il y a deux diagrammes, un pour les apps mobiles et un pour le back-office, parce qu'un seul diagramme de 35 cas deviendrait illisible. Chaque cas porte son niveau du CDC entre parenthèses (N pour noyau, S pour simplifiable).

### Choix de modélisation

| Choix | Raison |
| --- | --- |
| Le Système est un acteur (stéréotype « système ») | Expiration, détection de l'approche et de la dépose, prévision : ces cas sont déclenchés par l'horloge ou les positions, aucun humain ne les lance |
| Le Simulateur hérite de Client et de Chauffeur | Il passe par les mêmes API que les vraies apps ; c'est ce qui permet de faire la démo et les tests de charge sans flotte réelle |
| L'Administrateur hérite du Support | Il a tous les droits de la modération en plus des siens ; cela évite de dupliquer quatre associations |
| « Bloquer les places » est inclus dans « Réserver » | Le blocage a lieu à chaque réservation sans exception (RM-03) |
| « Proposer les lignes croisées » étend « Rechercher un taxi » | Il n'intervient que si une autre ligne partage un tronçon avec le trajet (RM-09), et il est simplifiable |
| « Marquer le client absent » étend « Confirmer la prise en charge » | Condition d'extension : client absent après 2 min (RM-07) ; cas marqué « à valider » tant que l'encadrant n'a pas accepté l'état Non présenté |
| L'authentification n'est pas un cas inclus partout | Une note le précise ; trente flèches « include » vers S'authentifier n'apporteraient rien |
| Pas de cas « S'inscrire » côté chauffeur (mise à jour du 19/12/2026) | Le compte chauffeur est créé dans le back-office par un ADMIN (RM-19). « Créer un compte chauffeur » inclut « Relier ou créer le véhicule et l'agrément » et « Générer un mot de passe temporaire », qui inclut lui-même « Envoyer un SMS », exécuté par le Système |
| « Réinitialiser le mot de passe » est un cas du Support | Le support le déclenche quand un utilisateur a oublié son mot de passe (EF-59) ; l'Administrateur en hérite par généralisation |

### Cas d'utilisation retenus

| Acteur | Cas d'utilisation | Exigences |
| --- | --- | --- |
| Client | Rechercher un taxi sur son trajet ; Réserver 1 à 6 places ; Suivre le taxi ; Annuler ; Consulter l'historique ; Noter le chauffeur ; Signaler un chauffeur ; S'inscrire ; Gérer son profil ; Supprimer son compte ; Lire la page de confidentialité | EF-01 à EF-13, EF-49, EF-55, EF-60 |
| Chauffeur | Démarrer / terminer le service ; Répondre à une demande ; Corriger le compteur ; Confirmer la prise en charge ; Marquer le client absent ; Confirmer la dépose ; Changer de ligne ; Envoyer sa position ; Changer le mot de passe temporaire ; Consulter son profil ; Consulter l'historique des services et le détail d'un service | EF-14 à EF-26, EF-51, EF-56 à EF-58 |
| Administrateur | Créer un compte chauffeur (avec véhicule, agrément et mot de passe temporaire) ; Valider véhicule et agrément ; Voir les échéances à 30 jours ; Gérer villes et lignes (import GeoJSON) ; Paramétrer les seuils ; Consulter statistiques et prévision | EF-27 à EF-30, EF-50, EF-54 |
| Support | Traiter un signalement ; Suspendre un compte ; Masquer une évaluation ; Voir les annulations répétées ; Réinitialiser le mot de passe d'un utilisateur | EF-31 à EF-34, EF-59 |
| Système | Faire expirer une demande ; Détecter l'approche et la dépose ; Prévoir la demande ; Envoyer un SMS | EF-37, EF-42, EF-45, EF-52 |

L'envoi de la position est rattaché au chauffeur, même s'il est automatique : c'est son app qui l'émet, et c'est lui qui l'arrête en terminant son service.

## 2. Diagramme d'états de la réservation

Le cycle suit celui du sujet (Demandée → Acceptée → En approche → À bord → Terminée, avec les sorties Refusée, Annulée, Expirée) et ajoute la sortie Non présenté (RM-07), en jaune parce qu'elle n'est pas encore validée. Chaque transition porte son déclencheur, sa garde entre crochets et son effet sur les compteurs de places après la barre oblique. L'état Annulée porte un motif (CLIENT, CHAUFFEUR ou SYSTEME) qui indique qui a provoqué l'annulation.

```plantuml
@startuml etats_reservation
hide empty description

state "Demandée" as DEMANDEE
state "Acceptée" as ACCEPTEE
state "En approche" as EN_APPROCHE
state "À bord" as A_BORD
state "Terminée" as TERMINEE
state "Refusée" as REFUSEE
state "Annulée" as ANNULEE
state "Expirée" as EXPIREE
state "Non présenté" as NON_PRESENTE #FFF3CD

[*] --> DEMANDEE : client.demander(n)\n[n <= places libres]\n/ places_reservees += n

DEMANDEE --> ACCEPTEE : chauffeur.accepter()\n[maintenant < expire_le]
DEMANDEE --> REFUSEE : chauffeur.refuser()\n/ places_reservees -= n
DEMANDEE --> EXPIREE : after(30 s)\n/ places_reservees -= n
DEMANDEE --> ANNULEE : client.annuler()\n/ places_reservees -= n

ACCEPTEE --> EN_APPROCHE : [distance <= 500 m\nou ETA <= 2 min]
ACCEPTEE --> ANNULEE : client.annuler()\n/ places_reservees -= n

EN_APPROCHE --> A_BORD : chauffeur.confirmerPriseEnCharge()\n/ places_reservees -= n\n  places_occupees += n
EN_APPROCHE --> ANNULEE : client.annuler()\n/ places_reservees -= n
EN_APPROCHE --> NON_PRESENTE : chauffeur.marquerAbsent()\n[attente >= 2 min]\n/ places_reservees -= n

A_BORD --> TERMINEE : [distance destination <= 100 m]\nou chauffeur.confirmerDepose()\n/ places_occupees -= n

REFUSEE --> [*]
EXPIREE --> [*]
ANNULEE --> [*]
NON_PRESENTE --> [*]
TERMINEE --> [*]

note right of NON_PRESENTE
  État ajouté (RM-07),
  à valider par l'encadrant.
end note

note left of DEMANDEE
  Chaque transition qui modifie
  les places s'exécute dans une
  transaction qui verrouille le
  service du taxi.
  Invariant :
  places_occupees + places_reservees <= capacite
end note
@enduml
```

### Choix et justifications

| Choix | Raison |
| --- | --- |
| Les places sont comptées dès Demandée | RM-03 : un client accepté ne doit jamais être refusé ensuite faute de place |
| À bord transfère les places de « réservées » vers « occupées » | Les passagers venus par l'app rejoignent ceux pris hors app dans le même compteur, que le chauffeur corrige avec les boutons MONTÉ et DESCENDU (RM-02) |
| Terminée est détectée par la position, avec un bouton de secours | La place se libère sans geste dans le cas normal (EF-21) ; le bouton couvre un GPS imprécis |
| Plus d'annulation possible à partir de À bord | Règle du sujet : annulation avant la prise en charge seulement |
| Seule la transition vers Acceptée vérifie l'heure | C'est la seule qui peut arriver après l'expiration (acceptation envoyée juste avant une coupure, séquence 3.3) |

L'abandon par le chauffeur et la perte de position sont traités comme des motifs de l'état Annulée, et non comme de nouveaux états. Depuis Acceptée ou En approche, chauffeur.abandonner() mène à Annulée avec le motif CHAUFFEUR ; l'action se fait par un appui long et le serveur la refuse si le taxi roule. Quand le taxi n'envoie plus de position, le client reçoit un avertissement au bout de 60 s et sa réservation reste active ; après 3 min, le système l'annule avec le motif SYSTEME. Un seul état Annulée garde le diagramme lisible, et le motif suffit pour séparer les causes dans les statistiques et repérer un chauffeur qui abandonne souvent.

L'attente de 2 min avant Non présenté commence quand le taxi arrive à moins de 100 m du point de prise en charge. Un chauffeur encore loin ne peut donc pas déclarer absent un client qui l'attend. Les seuils 60 s, 3 min, 100 m et 2 min sont des paramètres.

## 3. Diagrammes de séquence

Cinq séquences couvrent le parcours nominal et les trois cas limites du sujet : concurrence sur les places, expiration, perte de réseau. Les participants sont les mêmes partout : apps, API REST, passerelle WebSocket, services d'appariement et de réservation, PostgreSQL + PostGIS, Redis, OSRM et FCM.

### 3.1 Recherche, demande et acceptation (`04_sequence_reservation.puml`)

La recherche interroge PostGIS pour les lignes (`ST_DWithin` pour le corridor, `ST_LineLocatePoint` pour savoir si le client est devant le taxi) et Redis pour les positions et les places. Les taxis encore à la station sont exclus (RM-11), puis OSRM donne l'ETA. La demande verrouille le service du taxi, crée la réservation avec `expire_le = now + 30 s` et programme l'expiration dans Redis. Le chauffeur est prévenu par WebSocket, et par FCM si son app est en arrière-plan. L'acceptation revérifie l'état et l'heure dans une transaction avant de passer à Acceptée.

La demande porte une clé d'idempotence : si l'app renvoie la même requête après une coupure, le serveur rend la réservation déjà créée au lieu d'en créer une seconde.

### 3.2 Deux clients sur la dernière place (`05_sequence_concurrence.puml`)

```plantuml
@startuml sequence_concurrence
participant "Salma\n(app client)" as S
participant "Karim\n(app client)" as K
participant "Service réservation\n(instance 1)" as R1
participant "Service réservation\n(instance 2)" as R2
database "PostgreSQL" as PG

note over PG
  Service 42 (taxi de Hassan) :
  capacité 6, occupées 5, réservées 0
  => 1 place libre
end note

S -> R1 : POST /reservations {n = 1}
K -> R2 : POST /reservations {n = 1}
R1 -> PG : BEGIN ; SELECT ... FROM service_taxi\nWHERE id = 42 FOR UPDATE
R2 -> PG : BEGIN ; SELECT ... FROM service_taxi\nWHERE id = 42 FOR UPDATE
note right of R2 : en attente : la ligne\nest verrouillée par R1
R1 -> PG : 1 <= 6 - 5 - 0 : INSERT réservation\nplaces_reservees = 1 ; COMMIT
PG --> R2 : verrou libéré : occupées 5, réservées 1
R2 -> PG : 1 > 6 - 5 - 1 : ROLLBACK
R1 --> S : 201 DEMANDEE
R2 --> K : 409 plus de place libre

note over PG
  Dernier filet de sécurité :
  CHECK (places_occupees + places_reservees <= capacite)
end note
@enduml
```

Le verrou porte sur la ligne `service_taxi` du taxi concerné, pas sur toute la table : deux clients qui réservent dans deux taxis différents ne s'attendent jamais.

| Option | Pour | Contre | Décision |
| --- | --- | --- | --- |
| Verrou pessimiste `SELECT ... FOR UPDATE` sur le service | Simple à expliquer et à tester ; la contention est faible (quelques demandes par taxi) | La seconde requête attend quelques millisecondes | Retenue |
| `UPDATE ... SET places_reservees = places_reservees + n WHERE places libres >= n` | Une seule requête atomique | Moins lisible quand il faut aussi insérer la réservation et l'historique | Variante acceptable, à citer dans le rapport |
| Verrouillage optimiste (colonne version) | Pas d'attente | Le perdant doit réessayer ; plus de code côté client | Écartée |
| Verrou dans Redis | Rapide | La vérité sur les places serait dans deux systèmes ; risque d'incohérence après une panne | Écartée |

La contrainte `CHECK` sur la table reste en place même avec le verrou : si une future modification du code oublie la transaction, la base refuse l'écriture au lieu d'accepter une surréservation.

### 3.3 Expiration et acceptation tardive (`06_sequence_expiration.puml`)

Une tâche lit chaque seconde les échéances dans un ensemble trié Redis (`ZRANGEBYSCORE`) et appelle le service de réservation. Celui-ci ne fait expirer que si l'état est toujours Demandée, dans une transaction : une acceptation arrivée une milliseconde plus tôt gagne. Le scénario montre ensuite un chauffeur dont l'acceptation est partie au moment d'une coupure. À la reconnexion, son app renvoie l'action avec la même clé d'idempotence ; le serveur répond 409 « demande expirée » et l'app retire la demande avec un son distinct.

Redis sert ici d'agenda, pas de source de vérité : si Redis redémarre, une requête sur `expire_le` dans PostgreSQL suffit à reconstruire les échéances.

### 3.4 Position en temps réel et perte de réseau (`07_sequence_position.puml`)

L'app chauffeur envoie sa position toutes les 5 s en mouvement et toutes les 15 s à l'arrêt (ENF-04), donc avant le seuil « non à jour » de 20 s (ENF-05). La passerelle l'écrit dans Redis (`GEOADD` par ligne, `HSET` pour `last_seen`) et la publie sur le canal du taxi. Grâce au pub/sub Redis, un client connecté à une autre instance de la passerelle reçoit aussi la position. Seuls les clients abonnés à ce taxi la reçoivent.

Si aucune position n'arrive pendant 20 s, une tâche de surveillance marque le taxi « position non à jour » et l'app client affiche le taxi en gris ; au-delà de 60 s, il sort des résultats (ENF-05). L'app chauffeur se reconnecte seule avec des attentes croissantes (1, 2, 4 s), sans geste du conducteur (ENF-06).

### 3.5 Approche, prise en charge et dépose (`08_sequence_prise_en_charge_depose.puml`)

À chaque position reçue, le service vérifie les réservations actives du taxi. À 500 m du client, la réservation passe En approche. À moins de 100 m du point de prise en charge, le service note l'heure d'arrivée dans Redis (attente\_debut) et l'app chauffeur affiche un compte à rebours de 2 min. À 100 m de la destination d'un passager à bord, la réservation passe Terminée et les places se libèrent.

Le bloc alt montre quatre issues. Le client monte et le chauffeur appuie sur « À bord ». Le client est absent : le bouton ABSENT ne s'active qu'après les 2 min, et le serveur revérifie attente\_debut avant d'accepter. Le chauffeur abandonne par un appui long, refusé si le taxi roule, et la réservation passe Annulée avec le motif CHAUFFEUR. Enfin, le taxi ne donne plus de position : le client est averti à 60 s, puis la réservation est annulée avec le motif SYSTEME à 3 min.

## 4. Modèle de données

Le modèle sépare deux choses : les données durables dans PostgreSQL + PostGIS (diagramme de classes 09\_modele\_donnees.puml, 17 classes et 5 énumérations) et l'état vivant dans Redis (positions, échéances), qui change toutes les quelques secondes et peut être perdu sans dommage. Toutes les géométries sont en SRID 4326, le système des fichiers GeoJSON.

### Tables PostgreSQL

| Table | Contenu | Pourquoi |
| --- | --- | --- |
| `utilisateur` | Téléphone, mot de passe haché, rôle (CLIENT, CHAUFFEUR, ADMIN, SUPPORT), suspendu | Un seul compte par personne, le rôle alimente le JWT |
| `chauffeur` | Numéro du permis de confiance (colonne `numero_permis`, décision D3 du 19/12/2026), statut de validation, note moyenne | Profil propre au chauffeur |
| `titulaire_agrement`, `agrement`, `vehicule` | Qui détient l'agrément, à quel véhicule il est attaché | RM-14 : le titulaire n'est souvent pas le chauffeur (C01, C05, C07) |
| `chauffeur_vehicule` | Lien entre un chauffeur et un véhicule qu'il conduit, avec la date du lien (migration 006) | Association n–n : un véhicule peut être conduit par plusieurs chauffeurs et un chauffeur peut changer de véhicule. Le démarrage d'un service exige ce lien |
| `ville`, `ligne`, `arret` | Tracé `LineString` par sens, tarifs jour et nuit, arrêts avec leur abscisse le long du tracé | M4 : un tracé par sens ; import direct des GeoJSON |
| `service_taxi` | Une période de travail : chauffeur, véhicule, ligne, capacité, `places_occupees`, `places_reservees`, `a_la_station` | C'est la ligne qu'on verrouille ; elle porte CHECK (places\_occupees + places\_reservees <= capacite), CHECK (places\_occupees >= 0 AND places\_reservees >= 0) et deux index uniques partiels WHERE fin IS NULL (un service ouvert par chauffeur, un par véhicule) |
| `reservation` | Client, service, nombre de places (1 à 6), état, motif\_annulation (CLIENT, CHAUFFEUR, SYSTEME), points et abscisses de prise en charge et de dépose, expire\_le, clé d'idempotence, indicateur de trajet croisé ; index unique partiel : une réservation active par client en V1 | Cœur du cycle de vie |
| `transition_etat` | Chaque changement d'état, avec l'acteur et l'heure | Traçabilité pour le support, données pour les statistiques, preuve pour les tests |
| `evaluation`, `signalement` | Note de 1 à 5 par réservation, signalements | EF-11, EF-12, modération |
| `parametre` | Seuils : expiration, corridor, marche maximale, déviation, attente | EF-29 : modifiables sans redéployer |
| `prevision_demande` | Demandes prévues par ligne et créneau d'une heure, version du modèle ; une seule prévision par ligne, créneau et version (migration 019) | Sortie du module IA, lue par le back-office et l'app chauffeur |
| `appareil_notification` | Jeton FCM par appareil | Notifications en arrière-plan |

### Décisions de conception

Les compteurs de places sont stockés dans `service_taxi` au lieu d'être recalculés à partir des réservations. La vérification se fait alors sur une seule ligne verrouillée, la contrainte `CHECK` peut s'exprimer en SQL, et les passagers hors app (qui n'ont pas de réservation) entrent dans le même compteur. Le prix à payer est de toujours modifier compteur et réservation dans la même transaction.

`service_taxi` est distinct de `vehicule`, parce que la ligne, la capacité déclarée et les compteurs changent à chaque service (RM-13), alors que le véhicule reste le même. On garde aussi l'historique des services pour les statistiques.

Les colonnes `abscisse_m` (distance depuis le début du tracé, calculée avec `ST_LineLocatePoint`) rendent les conditions « le client est devant le taxi » et « la destination est après la prise en charge » faciles à vérifier : ce sont deux comparaisons de nombres.

L'état de la réservation est une énumération PostgreSQL, plus `transition_etat` pour l'historique. Le service de réservation refuse toute transition absente du diagramme d'états de la partie 2.

Trois index uniques partiels complètent les contraintes. Sur service\_taxi, UNIQUE (chauffeur\_id) WHERE fin IS NULL et UNIQUE (vehicule\_id) WHERE fin IS NULL empêchent qu'un chauffeur ou un véhicule ait deux services ouverts en même temps, ce qui fausserait les compteurs de places. Sur reservation, UNIQUE (client\_id) WHERE etat IN (DEMANDEE, ACCEPTEE, EN\_APPROCHE, A\_BORD) limite chaque client à une réservation active en V1. Le second CHECK (places\_occupees >= 0 AND places\_reservees >= 0) refuse un compteur négatif, par exemple après un appui en trop sur DESCENDU. La colonne motif\_annulation reste vide tant que la réservation n'est pas ANNULEE.

### État vivant dans Redis

| Clé | Type Redis | Contenu | Durée de vie |
| --- | --- | --- | --- |
| `taxis:ligne:{id}` | GEO | Position de chaque taxi en service sur la ligne | Retrait à la fin du service ou après 60 s sans position |
| `taxi:{serviceId}` | Hash | Latitude, longitude, vitesse, `last_seen`, places libres (copie pour l'affichage) | Expire 5 min après la dernière position, pour que la surveillance puisse encore mesurer les 3 min de l'annulation système ; l'affichage se fonde sur last\_seen |
| `taxi:{serviceId}:position` | Canal pub/sub | Diffusion de chaque position aux passerelles | Aucune donnée stockée |
| `taxis:vus` | Ensemble trié | Identifiants des services de taxi, score = `last_seen` (ms) : la surveillance lit d'un coup les taxis sans position depuis 20 s, sans parcourir tous les taxis | Mis à jour à chaque position ; retrait à la fin du service, au changement de ligne ou après l'annulation système (180 s) |
| `expirations` | Ensemble trié | Identifiants des demandes, score = `expire_le` | Retrait à l'acceptation, au refus, à l'annulation ou à l'expiration |

La copie des places libres dans Redis sert seulement à l'affichage de la liste. La décision de réserver se prend toujours dans PostgreSQL.

La séquence 3.5 ajoute une clé resa:{id} (hash) qui garde attente\_debut, l'heure à laquelle le taxi est arrivé à moins de 100 m du point de prise en charge. Elle disparaît quand la réservation quitte En approche. La durée de 5 min sur taxi:{serviceId} est un choix de ma part, à ajuster avec le simulateur.

## 5. Cas limites couverts et points ouverts

| Cas limite | Où il est traité | Mécanisme |
| --- | --- | --- |
| Deux clients sur la dernière place | Séquence 3.2, modèle service\_taxi | Verrou de ligne + contrainte CHECK |
| Compteur de places négatif | Modèle service\_taxi | CHECK (places\_occupees >= 0 AND places\_reservees >= 0) |
| Demande sans réponse | États, séquence 3.3 | Expiration à 30 s, places libérées |
| Acceptation qui arrive après l'expiration | Séquence 3.3 | Contrôle de l'état et de l'heure dans la transaction, réponse 409 |
| Requête renvoyée deux fois après une coupure | Séquences 3.1 et 3.3 | Clé d'idempotence unique |
| Client qui lance une seconde réservation | Modèle reservation | Index unique partiel : une réservation active par client (V1) |
| Chauffeur ou véhicule avec deux services ouverts | Modèle service\_taxi | Index uniques partiels WHERE fin IS NULL |
| Perte de réseau du chauffeur | Séquence 3.4 | Taxi en gris après 20 s, retiré après 60 s, reconnexion automatique |
| Taxi sans position avec une réservation Acceptée ou En approche | États, séquence 3.5 | Avertissement au client à 60 s, Annulée avec le motif SYSTEME à 3 min |
| Chauffeur qui ne peut plus assurer la course (panne, accident) | États, séquence 3.5 | chauffeur.abandonner() par appui long, refusé si le taxi roule ; Annulée avec le motif CHAUFFEUR |
| Passager monté ou descendu hors app | États, modèle | Compteur places\_occupees corrigé par les boutons MONTÉ et DESCENDU (RM-02) |
| Client absent au point de prise en charge | États, séquence 3.5 | Non présenté après 2 min d'attente, comptées dès que le taxi est à moins de 100 m du point (à valider) |
| Redémarrage de Redis | Partie 4 | Positions reconstruites aux envois suivants, échéances relues depuis expire\_le ; attente\_debut perdue, le compte à rebours repart à la position suivante |
| Sécurité au volant | Cas d'utilisation chauffeur, maquettes | Un appui par action, aucune saisie ; ABSENT grisé pendant l'attente ; abandon par appui long à l'arrêt ; détection automatique de l'approche et de la dépose |

### Points ouverts

- Plusieurs chauffeurs pour un même véhicule (HR-6) : le modèle le permet déjà, puisque `service_taxi` relie un chauffeur et un véhicule pour une période.
- Les seuils 30 s, 500 m, 100 m, 2 min, 60 s et 3 min sont dans la table parametre et seront recalibrés avec le simulateur.
- L'état Non présenté attend toujours l'avis de l'encadrant (V4).

## 6. Maquettes des deux apps

Les maquettes sont sur une toile séparée, PFA Grand taxi – Maquettes des apps client et chauffeur : 6 écrans client et 5 écrans chauffeur au format téléphone (390 × 844), reliés entre eux en mode Prototype. Elles suivent le parcours de Salma (Souissi → Hay Riad, 2 places) et du taxi n° 214 de Hassan, avec des chiffres qui se suivent d'un écran à l'autre. Le taxi quitte Agdal avec 4 passagers, donc 2 places libres. Après la prise en charge de Salma, il est plein (6 à bord, 0 libre). Au terminus de Hay Riad, tout le monde descend et les 6 places se libèrent.

Pour le rapport, les captures des 11 écrans, sans les liens de navigation du prototype, sont dans `etape3/maquettes/captures/`.

| Écran | État ou règle illustré | Exigences |
| --- | --- | --- |
| Client 1 · Recherche | Position GPS, destination | EF-02, EF-03 |
| Client 2 · Taxis candidats | Classement par attente, ligne croisée signalée, taxi « position non à jour » grisé, tarif indicatif | EF-04, EF-13, RM-09, ENF-05 |
| Client 3 · Choix des places | Demande tout ou rien, blocage de 30 s annoncé | EF-05, RM-03, RM-05 |
| Client 4 · Attente | Demandée, compte à rebours, annulation | RM-04, EF-08 |
| Client 5 · Suivi | En approche, frise des états, attente de 2 min annoncée | EF-06, EF-07, RM-07 |
| Client 6 · Fin | Terminée, note de 1 à 5, signalement | EF-11, EF-12 |
| Chauffeur 1 · Démarrer | Choix de la ligne et des places, à l'arrêt | EF-15 |
| Chauffeur 2 · En route | Compteur géant, boutons MONTÉ et DESCENDU pour les passagers hors app | EF-18, RM-02 |
| Chauffeur 3 · Nouvelle demande | Alerte sonore, ACCEPTER et REFUSER en plein écran, délai visible | EF-16, EF-17 |
| Chauffeur 4 · Prise en charge | À BORD en un appui, ABSENT activé 2 min après l'arrivée à moins de 100 m du point | EF-20, EF-22 |
| Chauffeur 5 · Dépose hors ligne | Terminus : les 6 places se libèrent ; bandeau de reconnexion, dépose confirmée à la main quand la détection ne peut pas se faire | EF-21, ENF-06 |

L'app chauffeur est en thème sombre (moins d'éblouissement de nuit) avec des zones tactiles de 80 à 240 px de haut. Aucun écran utilisé en roulant ne demande de lire une liste ou de saisir du texte. ACCEPTER et REFUSER se distinguent par la couleur et aussi par la clarté (vert clair contre gris foncé) et par la taille, pour rester lisibles en vision périphérique et pour les daltoniens.
