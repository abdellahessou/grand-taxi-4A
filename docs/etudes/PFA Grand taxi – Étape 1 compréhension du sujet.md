# PFA Grand taxi – Étape 1 : compréhension du sujet

Dec 8, 2026 ·&#32;&#32;

## 1. Le sujet reformulé

### Comment fonctionne le grand taxi

Le grand taxi fait des allers-retours sur une ligne que tout le monde connaît, par exemple Agdal → Hay Riad. Le client attend au bord de la route ou à une station, fait signe, et monte s'il reste une place. Il partage le véhicule avec jusqu'à cinq autres passagers qu'il ne connaît pas. Chacun monte et descend à un point différent de la ligne, donc le nombre de places libres change tout au long du trajet.

Avec un VTC, le client commande un véhicule entier qui vient le chercher et l'emmène où il veut, par l'itinéraire qu'il veut. Ici le client réserve une à six places dans un taxi qui roule déjà, et c'est la ligne qui fixe l'itinéraire. La ressource à gérer est la place, plus le véhicule. Un même taxi porte donc plusieurs réservations en même temps, et sa capacité varie à chaque montée et à chaque descente.

| Critère | VTC | Grand taxi |
| --- | --- | --- |
| Ce qu'on réserve | Un véhicule entier | 1 à 6 places |
| Itinéraire | Choisi par le client | Fixé par la ligne |
| Passagers | Un seul groupe | Jusqu'à 6 inconnus |
| Réservations par véhicule | Une à la fois | Plusieurs simultanées |
| Le véhicule | Vient chercher le client | Passe sur sa ligne, le client doit être sur le chemin |
| Paiement | Dans l'app en général | Espèces à bord (paiement mobile en extension) |

### Le problème, des deux côtés

Côté client, il manque une information simple : est-ce qu'un taxi va passer, et est-ce qu'il lui restera de la place ? À 8 h à l'Agdal, un client peut voir passer trois taxis pleins avant d'en trouver un. Il n'a pas non plus d'historique de ses trajets ni de recours en cas de problème avec un chauffeur.

Côté chauffeur, c'est l'inverse. Il roule avec des places vides sur une partie de la ligne alors que des clients attendent un peu plus loin sans qu'il le sache. Il perd du temps à remplir son véhicule et il n'a aucune donnée sur les heures et les lignes où la demande est forte.

Les deux côtés perdent du temps à cause de la même information absente : où se trouvent les places libres et où se trouvent les passagers. La question centrale du sujet, mettre en relation en temps réel des passagers et des places libres sur un même trajet, vient de là.

### Ce que la plateforme fait pour chaque acteur

| Acteur | Ce que la plateforme lui permet |
| --- | --- |
| Client | Se géolocaliser, choisir son trajet, voir les taxis qui passent sur ce trajet (ou sur un trajet croisé), réserver 1 à 6 places, recevoir la confirmation, suivre le taxi en direct, consulter son historique, noter le chauffeur, recevoir des notifications |
| Chauffeur | Déclarer sa ligne et ses places libres, accepter ou refuser les demandes d'un geste, voir les clients sur la carte, recevoir les clients de trajets croisés, naviguer, voir les places se libérer à la dépose |
| Administrateur | Valider les chauffeurs, les véhicules et les agréments, gérer les villes et les lignes, consulter les statistiques |
| Support / modération | Traiter les signalements et les litiges, suspendre un compte, modérer les évaluations |
| Système | Faire expirer les demandes sans réponse, garantir le nombre de places, diffuser les positions, envoyer les notifications, libérer les places à la dépose, produire la prévision de demande |

Le système est un acteur à part entière : plusieurs transitions de la réservation (l'expiration par exemple) ne sont déclenchées par aucun humain.

## 2. Les trois défis techniques

### Défi 1 : le cycle de vie d'une réservation

Une réservation suit le chemin Demandée → Acceptée → En approche → À bord → Terminée. Elle peut en sortir de trois façons : Refusée par le chauffeur, Annulée par le client avant la prise en charge, ou Expirée si le chauffeur ne répond pas à temps. Chaque transition a un déclencheur précis (le client, le chauffeur ou le système), et certaines sont interdites : on ne peut plus annuler une fois à bord, et une demande expirée ne peut plus être acceptée.

Le piège principal est la dernière place. Prenons le taxi de Hassan sur Agdal → Hay Riad avec une seule place libre. Salma et Karim réservent à la même seconde. Si le serveur lit « 1 place libre » pour chacun avant d'écrire, il valide deux réservations pour une place. La règle places réservées ≤ places libres doit donc tenir au niveau de la base de données, avec une transaction et un verrou (ou une mise à jour conditionnelle atomique), et pas seulement par une vérification dans le code de l'application.

Deux pièges secondaires sont moins visibles. Une demande qui attend une réponse peut bloquer des places pendant tout son délai d'expiration, ce qui pose la question du moment où les places sont décomptées. Et les passagers qui montent en faisant signe, sans passer par l'app, consomment des places que le serveur ne voit pas : le compteur n'est juste que si le chauffeur le met à jour.

### Défi 2 : le temps réel et la géolocalisation

L'app chauffeur envoie sa position à intervalle régulier au serveur WebSocket. Le serveur garde cet état vivant dans Redis, en mémoire, parce que ces données changent toutes les quelques secondes et n'ont pas besoin d'être conservées. Il renvoie ensuite chaque position aux seuls clients concernés, ceux qui suivent ce taxi. PostgreSQL + PostGIS garde les données stables (lignes, arrêts) et répond aux questions spatiales du type « quels taxis passent à moins de X m de ce client ». OSRM, sur les données OpenStreetMap, calcule les itinéraires et les ETA sans service payant.

La difficulté est un compromis. Envoyer la position souvent donne un suivi fluide mais vide la batterie et consomme des données mobiles. L'envoyer rarement fait sauter le taxi sur la carte et fausse l'ETA.

Le piège principal est de supposer que la connexion tient. Un chauffeur qui perd le réseau pendant une minute laisse sur la carte une position périmée, et le serveur doit savoir faire la différence entre un taxi arrêté et un taxi déconnecté. À la reconnexion, des actions faites pendant la coupure peuvent arriver en retard, par exemple une acceptation qui arrive après l'expiration de la demande. Le serveur doit alors trancher sans incohérence.

### Défi 3 : l'appariement client–taxi

Un taxi est candidat pour un client s'il remplit quatre conditions : il a assez de places, le client se trouve dans un corridor autour de son itinéraire, il roule dans le bon sens (le client est devant lui), et la destination est sur son trajet ou le détour reste acceptable. On classe ensuite les candidats selon le temps d'attente, le détour imposé aux passagers déjà à bord et la note du chauffeur. Le sujet prévoit une V1 en règles PostGIS et une V2 en score pondéré.

Le piège principal est de raisonner en distance à vol d'oiseau. Un taxi à 200 m de Salma peut l'avoir déjà dépassée, ou rouler en sens inverse sur l'autre voie du boulevard. Il est proche mais il ne la prendra jamais. Il faut raisonner en position le long de la ligne : le point de prise en charge doit se trouver après la position actuelle du taxi, et la destination après le point de prise en charge.

Le deuxième piège est le choix des seuils : largeur du corridor, détour maximal, poids de chaque critère. Ces valeurs changent le résultat de l'appariement, il faudra les justifier par des mesures et pas les fixer au hasard.

## 3. Le parcours complet d'une réservation

Exemple suivi de bout en bout : Salma est à l'Agdal, veut aller à Hay Riad et réserve 2 places. Hassan conduit un grand taxi sur la ligne Agdal → Hay Riad avec 3 places libres. Les cases marquées (H) reposent sur une hypothèse de la partie 4.

| Moment | Côté client (Salma) | Côté chauffeur (Hassan) | Côté serveur |
| --- | --- | --- | --- |
| 0. Avant tout | – | Ouvre l'app, déclare sa ligne et 3 places libres | Marque le taxi actif sur la ligne, reçoit ses positions et les garde dans Redis |
| 1. Ouverture de l'app | Se connecte, l'app la géolocalise à l'Agdal | – | Vérifie le jeton JWT et le rôle client |
| 2. Choix du trajet | Choisit Hay Riad comme destination | – | Cherche avec PostGIS les lignes qui relient sa position à Hay Riad |
| 3. Liste des taxis | Voit 2 taxis avec leur ETA et leurs places libres | – | Filtre les candidats avec les quatre règles, les classe, calcule l'ETA avec OSRM |
| 4. Demande | Choisit le taxi de Hassan et 2 places. État : Demandée | Alerte sonore et gros boutons Accepter / Refuser | Crée la réservation, bloque ou non les 2 places (H), lance le délai d'expiration, prévient Hassan par WebSocket (FCM si l'app est en arrière-plan) |
| 5. Réponse | Reçoit une notification : Acceptée | Appuie sur Accepter | Dans une transaction, vérifie et décompte les places (3 → 1), puis notifie Salma |
| 5 bis. Sorties | Refusée ou Expirée : retour à la liste des taxis. Annulée : elle peut annuler tant qu'elle n'est pas à bord | Refuse ou ne répond pas | Remet les places si elles étaient bloquées, enregistre l'état final |
| 6. Approche | Voit le taxi avancer sur la carte et l'ETA baisser. État : En approche (H) | Voit Salma et le point de prise en charge sur sa carte | Relaie les positions de Hassan à Salma seulement, recalcule l'ETA |
| 7. Prise en charge | Monte dans le taxi. État : À bord | Confirme d'un geste, ou détection automatique (H) | Bloque l'annulation, enregistre l'heure de prise en charge |
| 8. Dépose | Descend à Hay Riad, paie en espèces | Voit ses places revenir à 3 sans rien saisir | Détecte l'arrivée (position ou geste) (H), libère les 2 places (1 → 3). État : Terminée |
| 9. Après le trajet | Le trajet apparaît dans l'historique, elle note Hassan | Redevient visible pour de nouveaux clients sur la ligne | Archive le trajet dans PostgreSQL, met à jour la note du chauffeur, garde les données pour la prévision de demande |

Trois points restent ouverts dans ce parcours : le moment où les places sont décomptées (étape 4 ou 5), ce qui déclenche En approche, et qui confirme À bord et Terminée.

## 4. Ce qui n'est pas tranché : hypothèses à vérifier

Aucune de ces règles n'est validée. Chacune est une hypothèse à confirmer par les entretiens avec des chauffeurs et des usagers, à une station de grands taxis.

### Règles métier

| N° | Hypothèse | Pourquoi elle compte |
| --- | --- | --- |
| H1 | Le taxi part sans attendre d'être plein à la station de départ | S'il attend toujours d'être plein, il reste peu de places à réserver en cours de route |
| H2 | Les clients peuvent monter en cours de route, n'importe où sur la ligne | Si la montée se fait seulement à des arrêts habituels, l'appariement se fait sur des arrêts et non sur un corridor |
| H3 | Le tarif est fixé par place et par ligne, quelle que soit la distance parcourue | Change ce qu'on affiche au client et la façon de compter un détour |
| H4 | L'agrément appartient au chauffeur | Si un propriétaire détient l'agrément et loue le véhicule, il faut un acteur de plus et plusieurs chauffeurs par véhicule dans le back-office |
| H5 | Un chauffeur reste sur une seule ligne pendant sa journée | S'il change de ligne, la déclaration de ligne devient une action fréquente à rendre très simple |
| H6 | Le chauffeur continuera de prendre des passagers qui font signe, hors app | Le compteur de places n'est juste que s'il le met à jour en un geste |
| H7 | Le chauffeur attend quelques minutes un client absent au point de prise en charge | Il faut un délai et un état pour le client absent, qui n'existe pas dans le cycle de vie du sujet |
| H8 | Le chauffeur accepte de répondre à des demandes en conduisant | C'est une question d'usage et de sécurité routière ; si la réponse est non, il faut une acceptation automatique ou vocale |

### Choix de modélisation

| N° | Point ouvert | Options |
| --- | --- | --- |
| M1 | Moment où les places sont décomptées | À la demande (places bloquées pendant le délai) ou à l'acceptation |
| M2 | Durée avant expiration d'une demande | Valeur à calibrer après observation, par exemple entre 30 s et 2 min |
| M3 | Déclencheur de En approche, À bord et Terminée | Geste du chauffeur, confirmation du client, ou détection par position |
| M4 | Représentation d'une ligne | Un tracé par sens (aller et retour séparés) ou un tracé avec des variantes |
| M5 | Réservation de plusieurs places | Une réservation avec une quantité, ou une par passager ; acceptation partielle (1 place sur 2) possible ou non |
| M6 | Annulation après acceptation | Libre, limitée dans le temps, ou pénalisée |
| M7 | Définition d'un trajet croisé | Un taxi d'une autre ligne dont le tracé passe par le départ et la destination du client, ou une correspondance entre deux taxis |

### Limites du périmètre

| N° | Hypothèse de périmètre |
| --- | --- |
| P1 | Une seule ville (Rabat) peuplée en V1, le modèle de données acceptant déjà plusieurs villes |
| P2 | Réservation immédiate seulement, pas de réservation à l'avance (« demain à 8 h ») |
| P3 | Paiement en espèces uniquement, le paiement mobile reste une extension |
| P4 | Navigation chauffeur par ouverture d'une app externe plutôt qu'une navigation intégrée |
| P5 | Le rôle support / modération utilise le même back-office que l'administrateur, avec des droits réduits |

## 5. Découpage pour un PFA en solo

Le principe de tri est le suivant : ce qui répond directement à la question centrale (relier en temps réel passagers et places libres sans jamais dépasser la capacité) passe en premier. Tout le reste se simplifie ou se reporte. Le sujet est prévu pour un trinôme, donc chaque élément gardé doit fonctionner de bout en bout plutôt que d'être commencé partout.

### Noyau indispensable

| Élément | Pourquoi il est indispensable |
| --- | --- |
| Cycle de vie complet de la réservation, avec les trois sorties (Refusée, Annulée, Expirée) | C'est le modèle central du sujet ; sans lui aucune autre fonction n'a de sens |
| Garantie places réservées ≤ places libres, avec un test de concurrence sur la dernière place | C'est ce qui sépare une démo fragile d'un système fiable, et c'est vérifiable par un test automatisé |
| Position du chauffeur diffusée en temps réel (WebSocket + Redis) avec reconnexion simple | Sans temps réel, la plateforme ne fait rien de plus qu'un annuaire de lignes |
| Appariement V1 en règles PostGIS sur la même ligne : places, corridor, sens, destination après la prise en charge | C'est la réponse directe à « quel taxi pour ce client » |
| App client : géolocalisation, choix du trajet, liste des taxis, réservation, suivi en direct | Le parcours de la partie 3 doit être démontrable du début à la fin |
| App chauffeur : déclaration de la ligne et des places, Accepter / Refuser en un geste avec alerte sonore, clients sur la carte, places libérées à la dépose | Le côté chauffeur est l'autre moitié de la mise en relation, et la contrainte de conduite en fait une partie à part |
| Authentification JWT par rôle | Trois types d'utilisateurs avec des droits différents, à poser dès le départ |
| Simulateur de flotte (une dizaine de taxis sur 2 ou 3 lignes réelles de Rabat) | Seul, sans flotte réelle, c'est le seul moyen de faire une démo crédible ; il produit aussi les données du module IA et la charge pour les tests |

### Important mais simplifiable

| Élément | Version simplifiée proposée | Justification |
| --- | --- | --- |
| Back-office | Validation des chauffeurs et des véhicules, gestion des lignes, quelques statistiques ; un template d'administration existant | Il est utile mais n'est pas sur le chemin temps réel |
| Notifications push (FCM) | Trois événements : acceptée, refusée ou expirée, taxi arrivé | Ce sont les seuls moments où le client a besoin d'être prévenu app fermée |
| Appariement V2 | Score sur les trois critères du sujet avec des poids fixes, justifiés par quelques mesures sur le simulateur | Le classement est demandé, une calibration fine ne l'est pas |
| Trajets croisés | Version simple : un taxi d'une autre ligne dont le tracé passe par le départ et la destination du client | C'est la même logique que l'appariement de base appliquée à d'autres lignes |
| Historique et évaluation | Liste des trajets et note de 1 à 5 | Fonction attendue, sans difficulté technique particulière |
| Perte de réseau | Taxi marqué « position non à jour » après un délai, reconnexion automatique, rejet des actions arrivées après expiration | Couvre le cas limite sans file d'attente hors ligne complexe |
| Navigation chauffeur | Ouverture d'une app de navigation externe sur le point de prise en charge | Refaire une navigation complète n'apporte rien au sujet |
| Module IA | Un modèle simple de régression ou de séries temporelles, une métrique, un affichage des créneaux les plus demandés | Le sujet le présente comme complémentaire |
| Docker et CI/CD | Un docker-compose pour tout lancer, une CI qui lance les tests et le build | Suffit à rendre le projet reproductible |
| Modération | Signalement, suspension d'un compte, masquage d'une évaluation | Le minimum pour que le rôle existe |

### Extensions

| Élément | Pourquoi le reporter |
| --- | --- |
| Paiement mobile | Hors périmètre de base dans le sujet lui-même |
| Trajets croisés avancés (correspondances, détours calculés sur d'autres lignes) | Combinatoire lourde, à faire seulement si le noyau est solide |
| Météo dans le modèle IA | Ajoute une source de données externe pour un gain incertain sur des données simulées |
| Réservation à l'avance | Change le modèle (créneaux, garanties) et s'éloigne du temps réel |
| Plusieurs villes peuplées | Le modèle le permet déjà ; peupler d'autres villes n'apporte rien de nouveau techniquement |
| Acceptation vocale ou automatique côté chauffeur | Dépend de la réponse à l'hypothèse H8 |
| Mode hors ligne complet côté chauffeur | Coûteux ; la version simplifiée couvre le cas limite |

## 6. Questions pour vérifier notre compréhension commune

1. Pour toi, un client peut-il réserver dans un taxi encore à la station en train de se remplir, ou seulement dans un taxi déjà en route sur la ligne ?
2. Les places d'une demande qui n'a pas encore de réponse doivent-elles être bloquées pour les autres clients, ou décomptées seulement à l'acceptation ?
3. Si Salma demande 2 places et qu'il n'en reste qu'une, le chauffeur peut-il en accepter une seule, ou la demande est-elle tout ou rien ?
4. Qu'entends-tu par trajet croisé : un taxi d'une autre ligne qui passe par le départ et la destination du client, ou une correspondance entre deux taxis ?
5. Es-tu d'accord pour dire que les passagers qui montent sans l'app sont le principal risque d'incohérence sur le nombre de places ?
6. As-tu déjà un accès à une station ou à des chauffeurs pour l'étude de terrain, et sur quelles lignes de Rabat ?
7. Le découpage te convient-il, en particulier le simulateur dans le noyau et le back-office dans le simplifiable ?
8. On part bien sur Rabat seule et sur la réservation immédiate pour la V1 ?
