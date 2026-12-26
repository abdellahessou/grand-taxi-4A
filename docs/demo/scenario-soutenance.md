# Scénario de démonstration (soutenance)

Durée : 5 minutes. Un seul émulateur porte les deux apps (D7 a) ; l'autre partie de chaque course
est jouée par le simulateur. Les deux parties sur les apps ont été répétées et chronométrées le
26/12/2026 sur l'émulateur, avec des appuis automatisés (voir « Durées mesurées »). Les créneaux du
déroulé laissent en plus le temps de parler. Le back-office et la diapositive n'ont pas été
chronométrés.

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

1. Docker Desktop, émulateur et réseau vérifiés. Les deux apps sont connectées, aucun service n'est
   ouvert dans l'app chauffeur.
2. Une fenêtre de navigateur avec seulement le back-office (`http://localhost:8080`, compte ADMIN),
   sur « Carte en direct ».
3. Terminal 1, dans `backend/` : `npm run simulateur -- --attente-station-s 40 --duree-min 30`. Il remplit la carte.
4. Terminal 2, à la racine : `.\scripts\demo\lancer-demo.ps1`. Le script attend « Entrée ».
5. Diapositive du test de concurrence prête.

## Déroulé

| Temps | Ce qu'on montre | Action | Exigences |
|---|---|---|---|
| 0:00 à 0:30 | Le problème : des places libres et des clients sur la même ligne, sans moyen de se trouver. La carte en direct des taxis | back-office, « Carte en direct » ; vers 0:15, `Ctrl+C` dans le terminal 1, « Entrée » dans le terminal 2, puis fermer et rouvrir l'app client | EF-70 |
| 0:30 à 1:15 | Recherche vers Hay Riad, liste avec places libres, attente et tarif, réservation de 2 places | app client : choisir le taxi simulé, réserver | EF-03, EF-04, EF-05, EF-13 |
| 1:15 à 2:30 | « Demande acceptée », vite remplacée par « Votre taxi arrive », avec l'app en arrière-plan, appui qui rouvre le suivi, numéro et immatriculation du taxi | le script appuie sur Accueil ; toucher la notification | EF-06, EF-07, EF-09, EF-65, ENF-07 |
| 2:30 à 3:00 | À bord : « Prix à payer au chauffeur », puis « Je descends ici », écran de fin et note | app client | EF-11, EF-79, RM-17, RM-23 |
| 3:00 à 3:45 | Service ouvert sur Agdal → Hay Riad, « Nouvelle demande » avec le son, ACCEPTER en un appui | app chauffeur, puis « Entrée » dans le terminal 2 ; toucher la notification | EF-15, EF-16, EF-17, ENF-09 |
| 3:45 à 4:25 | Demande prévue à côté de la demande réelle, semaine du 14/12 au 20/12, erreurs du modèle et des deux références | back-office, « Statistiques » | EF-30, EF-45 |
| 4:25 à 5:00 | Concurrence : 100 essais où 50 clients visent la dernière place, 0 surréservation | diapositive | ENF-01, RM-01 |

L'app client lit la position du téléphone à son ouverture. Le script place le GPS de l'émulateur après
« Entrée » : il faut donc rouvrir l'app à ce moment-là, et compter 10 à 12 s avant que la position
s'affiche.

### Durées mesurées

Répétitions du 26/12/2026, taxi à 400 m, 2 places pour la partie client.

| Étape | Durée |
|---|---|
| « Entrée » → demande envoyée (app déjà ouverte et localisée) | 16 s |
| Demande → acceptée | 6 s |
| Demande → notification affichée | 8 s |
| Demande → à bord | 69 s |
| « Je descends ici » → course terminée | 2 s |
| « Entrée » → note envoyée | 1 min 44 |
| App chauffeur ouverte → service démarré | moins de 6 s |
| Demande envoyée au chauffeur → notification affichée | 3 à 6 s |
| App chauffeur ouverte → demande acceptée | 17 s |

Le créneau de 1:15 à 2:30 suffit donc, mais de peu. Il dépend du taxi simulé, qui accepte en 3 à 8 s
puis roule entre 20 et 30 km/h : 48 s à 1 min 12 pour 400 m, et 10 s d'arrêt avant la montée. Le pire
cas fait 1 min 30 : pour gagner du temps, `-DistanceM 300` rapproche le taxi.

La flotte simulée doit être arrêtée avant la recherche, sinon ses taxis apparaissent aussi dans la
liste. Le service du chauffeur s'ouvre seulement à 3:00 : les deux apps partagent le GPS de
l'émulateur, et un service ouvert plus tôt mettrait le taxi du chauffeur au même endroit que le client.

Après la dépose, le script attend la note (60 s au plus), puis supprime le taxi simulé et sa course.
Noter avant de passer à la suite.

Ne pas lancer `npm run simulateur -- --nettoyer` sur la base de démo, même si le script le propose à la
fin : la commande supprime aussi l'historique simulé, donc les statistiques et la prévision.

## Points à dire

- Contenu des notifications : seulement l'état et le numéro du taxi, jamais de téléphone ni de
  position (l'écran verrouillé est visible de tous).
- Une demande chauffeur non lue disparaît d'elle-même : sa durée de vie FCM est le temps qui
  reste avant l'expiration ; les notifications d'une même course se remplacent (tag).
- App ouverte : pas de notification système, le WebSocket et les alertes sonores suffisent.
- Sans fichiers Firebase, tout fonctionne sauf les notifications (repli sur le journal de l'API).

## Si quelque chose ne marche pas

| Symptôme | Cause probable | Remède |
|---|---|---|
| « Aucun jeton FCM pour le compte DEMO_… » | app pas connectée, ou APK sans google-services.json | se reconnecter ; reconstruire avec `-Installer` |
| Pas de notification, API sans erreur | FIREBASE_IDENTIFIANTS vide (journal seulement) | remplir `.env`, `docker compose up -d backend` |
| Pas de son sur « Nouvelle demande » | canal créé avant la copie du son, ou mode silencieux | désinstaller puis réinstaller l'app chauffeur |
| Le taxi de démo n'est pas trouvé | taxi encore à la station : il n'est proposé qu'aux clients à moins de 150 m de la station (RM-11) | scénario client : `-DistanceM` au plus 2100 ; scénario chauffeur : faire rouler `trajet-chauffeur.ps1` au-delà de 300 m |
| L'app client reste sur « À bord » alors que la course est terminée | vu une fois sur trois répétitions, quand la course se termine juste après « Je descends ici » | attendre une dizaine de secondes après la montée avant d'appuyer ; sinon, fermer et rouvrir l'app |
| « Action impossible, état de la réservation : acceptée » en appuyant sur À BORD | l'approche du taxi n'est pas encore détectée par le serveur | attendre quelques secondes, puis appuyer de nouveau |
