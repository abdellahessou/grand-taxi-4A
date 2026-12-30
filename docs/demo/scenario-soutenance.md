# Scénario de démonstration (soutenance)

Durée : 5 minutes. Un seul émulateur porte les deux apps (D7 a) ; l'autre partie de chaque course
est jouée par le simulateur. Les deux parties sur les apps ont été répétées et chronométrées le
30/12/2026 sur l'émulateur, avec des appuis automatisés (voir « Durées mesurées »). Les créneaux du
déroulé laissent en plus le temps de parler. Le back-office et la diapositive n'ont pas été
chronométrés.

Le scénario du 26/12 commençait par une recherche et une réservation. Celui-ci montre à la place la
carte du client, la carte du chauffeur et la proposition. L'ancien reste disponible (voir « Autres
scénarios »), par exemple si le jury veut voir une notification.

## Préparation (la veille)

| Étape | Commande ou action |
|---|---|
| Fichiers Firebase | `secrets/firebase-admin.json`, `mobile/android/app/src/client/google-services.json`, `mobile/android/app/src/chauffeur/google-services.json` (hors Git) |
| `.env` | `FIREBASE_IDENTIFIANTS=../secrets/firebase-admin.json`, comptes `DEMO_*` et `ADMIN_*` remplis |
| Base propre | README, « Repartir de zéro » : sauvegarde, puis base recréée avec l'historique et la prévision |
| Émulateur | `flutter emulators --launch pixel` |
| Apps | `.\scripts\demo\lancer-demo.ps1 -Installer`, puis connexion dans chaque app avec son compte de démo |
| Contrôle | `.\scripts\demo\mesurer-enf07.ps1` : noter la médiane et le p95 pour le rapport |
| Secours | filmer une répétition complète et garder la vidéo sur le poste |

À la première connexion dans l'app client, la demande d'autorisation des notifications et celle de la
position se gênent : l'écran reste sur « Localisation en cours… ». Accepter les notifications, fermer
l'app, la rouvrir, puis accepter la position. C'est à faire la veille, une seule fois.

## Juste avant de passer

À faire dans les 10 minutes qui précèdent : le taxi simulé attend le client 10 minutes, pas plus.

1. Docker Desktop, émulateur et réseau vérifiés. Les deux apps sont connectées, aucun service n'est
   ouvert dans l'app chauffeur.
2. Une fenêtre de navigateur avec seulement le back-office (`http://localhost:8080`, compte ADMIN),
   sur « Carte en direct ».
3. Terminal 1, dans `backend/` :
   `npm run simulateur -- --taxis-par-ligne 3 --attente-station-s 40 --duree-min 30`. Il remplit les
   cartes. Avec 3 taxis par ligne, celle du téléphone reste lisible.
4. Terminal 2, à la racine : `.\scripts\demo\lancer-demo.ps1 -Scenario propositions -DistanceM 300`,
   puis « Entrée ». Le script place le GPS et le taxi n° 142, à 300 m du client.
5. Fermer et rouvrir l'app client, puis attendre 10 à 12 s que la position s'affiche. L'app lit la
   position à son ouverture : il faut donc la rouvrir après « Entrée ».
6. Diapositive du test de concurrence prête.

## Déroulé

| Temps | Ce qu'on montre | Action | Exigences |
|---|---|---|---|
| 0:00 à 0:20 | Le problème : des places libres et des clients sur la même ligne, sans moyen de se trouver. La carte en direct des taxis | back-office, « Carte en direct » | EF-70 |
| 0:20 à 0:45 | Les taxis qui ont une place libre, à la couleur de leur ligne. La fiche du taxi : places, distance, temps d'arrivée | app client : toucher le taxi n° 142, puis fermer la fiche | EF-84 |
| 0:45 à 1:15 | « Je cherche un taxi » : ce que les chauffeurs verront, puis la proposition avec le prix et le compte à rebours | app client : destination Hay Riad, « Je cherche un taxi », « Devenir visible », « Oui, je prends ce taxi » | EF-86, EF-88, EF-89 |
| 1:15 à 2:25 | Le suivi normal prend la suite : le taxi arrive, numéro et immatriculation, « Prix à payer au chauffeur » | app client : attendre « À bord », puis « Je descends ici » et noter | EF-07, EF-11, RM-17, RM-23 |
| 2:25 à 3:30 | La ligne et sa carte, puis trois clients en attente devant le taxi. Un appui sur un client, un appui sur PROPOSER, 2 places bloquées, et le client dit Oui | `Ctrl+C` dans le terminal 1 ; app chauffeur : Agdal → Hay Riad, Démarrer ; « Entrée » dans le terminal 2 ; toucher le client de 2 places, puis PROPOSER | EF-85, EF-87, EF-88, ENF-09, RM-26 |
| 3:30 à 4:20 | Demande prévue à côté de la demande réelle, semaine du 14/12 au 20/12, erreurs du modèle et des deux références | back-office, « Statistiques » | EF-30, EF-45 |
| 4:20 à 5:00 | Concurrence : 100 essais où 50 clients visent la dernière place, avec et sans propositions au même moment, 0 surréservation | diapositive | ENF-01, RM-01, RM-26 |

Si le temps manque à 2:00, « Annuler la réservation » termine tout de suite la partie client.

### Durées mesurées

Trois répétitions du 30/12/2026 avec `lancer-demo.ps1 -Scenario propositions -DistanceM 300`. Les appuis
sont automatisés, donc plus réguliers qu'à la main, et il n'y a pas de temps de parole. Dans la première,
le service du chauffeur était déjà ouvert : sa durée d'ouverture n'est pas comptée.

| Étape | Durée |
|---|---|
| Fiche du taxi ouverte → destination choisie | 8 à 11 s |
| Destination choisie → visible des chauffeurs | 5 à 9 s |
| Visible → proposition à l'écran | 6 s |
| « Oui » → à bord | 54 s |
| À bord → note reçue | 16 à 26 s |
| App chauffeur ouverte → service démarré | 8 s |
| PROPOSER → « Oui » du client simulé | 1 à 4 s |
| Fiche du taxi ouverte → « Oui » du client du chauffeur | 2 min 02 à 2 min 21 |

L'approche du taxi est l'étape la plus longue. Il roule entre 20 et 30 km/h, puis s'arrête 10 s : à
300 m, elle peut aller de 46 s à 1 min 04. C'est le moment de parler du suivi et de la vie privée.

La flotte simulée doit être arrêtée avant la partie du chauffeur. Ses clients peuvent sinon envoyer une
vraie demande au taxi de démo, et l'écran « Nouvelle demande » passe devant la carte.

Le service du chauffeur s'ouvre seulement après la partie client : les deux apps partagent le GPS de
l'émulateur, et un service ouvert plus tôt mettrait le taxi du chauffeur au même endroit que le client.

Après « Je descends ici », le script attend la note (60 s au plus), puis supprime le taxi simulé et sa
course. Noter avant de passer à la suite.

Après le « Oui » du client simulé, le script fait rouler le GPS jusqu'à lui (environ 1 min pour 600 m).
La démonstration peut s'arrêter là. S'il reste du temps, toucher À BORD à l'arrivée, puis DÉPOSÉ : les
places sont rendues tout de suite. Ne pas lancer `trajet-chauffeur.ps1` en même temps.

Ne pas lancer `npm run simulateur -- --nettoyer` sur la base de démo, même si le script le propose à la
fin : la commande supprime aussi l'historique simulé, donc les statistiques et la prévision.

## Autres scénarios

| Commande | Ce qu'elle montre |
|---|---|
| `.\scripts\demo\lancer-demo.ps1 -Scenario client` | recherche par destination, réservation, notifications avec l'app en arrière-plan, course et note |
| `.\scripts\demo\lancer-demo.ps1 -Scenario chauffeur` | notification « Nouvelle demande » avec le son, ACCEPTER en un appui |
| `.\scripts\demo\lancer-demo.ps1` | les deux à la suite, comme dans le scénario du 26/12 |

Durées du 26/12/2026 pour ces scénarios, taxi à 400 m : demande acceptée en 6 s, à bord 69 s après la
demande, 1 min 44 entre « Entrée » et la note envoyée, 17 s entre l'ouverture de l'app chauffeur et la
demande acceptée. La flotte simulée doit être arrêtée avant la recherche, sinon ses taxis apparaissent
aussi dans la liste.

## Points à dire

- Contenu des notifications : seulement l'état et le numéro du taxi, jamais de téléphone ni de
  position (l'écran verrouillé est visible de tous).
- Une demande chauffeur non lue disparaît d'elle-même : sa durée de vie FCM est le temps qui
  reste avant l'expiration ; les notifications d'une même course se remplacent (tag).
- Avant une réservation, le chauffeur voit le point de montée sur sa ligne, le nombre de places et
  l'arrêt de descente. Il ne voit ni le nom, ni le téléphone, ni la position exacte (ENF-12).
- Les places proposées sont bloquées pendant 30 s, avec le même verrou que les réservations (RM-26).
- App ouverte : pas de notification système, le WebSocket et les alertes sonores suffisent.
- Sans fichiers Firebase, tout fonctionne sauf les notifications (repli sur le journal de l'API).

## Si quelque chose ne marche pas

| Symptôme | Cause probable | Remède |
|---|---|---|
| « Aucun jeton FCM pour le compte DEMO_… » | app pas connectée, ou APK sans google-services.json | se reconnecter ; reconstruire avec `-Installer` |
| Pas de notification, API sans erreur | FIREBASE_IDENTIFIANTS vide (journal seulement) | remplir `.env`, `docker compose up -d backend` |
| Pas de son sur « Nouvelle demande » | canal créé avant la copie du son, ou mode silencieux | désinstaller puis réinstaller l'app chauffeur |
| Le taxi de démo n'est pas trouvé | taxi encore à la station : il n'est proposé qu'aux clients à moins de 150 m de la station (RM-11) | scénario client : `-DistanceM` au plus 2100 ; scénario chauffeur : faire rouler `trajet-chauffeur.ps1` au-delà de 300 m |
| L'app client reste sur « À bord » alors que la course est terminée | défaut n° 17, corrigé après la répétition | si cela arrive quand même, fermer et rouvrir l'app |
| Le client n'apparaît pas sur la carte du chauffeur | taxi à la station, pas assez de places libres, ou client derrière le taxi | vérifier que « Entrée » a été appuyé après l'ouverture du service, et que le taxi a au moins 1 place |
| « Aucune proposition acceptée en 10 min » dans le terminal 2 | le script a été lancé trop tôt | le relancer, puis rouvrir l'app client |
| « Nouvelle demande » pendant la partie du chauffeur | la flotte simulée tourne encore | `Ctrl+C` dans le terminal 1, puis REFUSER |
| « Action impossible, état de la réservation : acceptée » en appuyant sur À BORD | l'approche du taxi n'est pas encore détectée par le serveur | attendre quelques secondes, puis appuyer de nouveau |
