# Scénario de démonstration (soutenance)

Partie 5E. Un seul émulateur porte les deux apps (D7 a) ; l'autre partie de chaque course est
jouée par le simulateur. Durée visée : 10 à 12 minutes.

## Préparation (la veille)

| Étape | Commande ou action |
|---|---|
| Fichiers Firebase | `secrets/firebase-admin.json`, `mobile/android/app/src/client/google-services.json`, `mobile/android/app/src/chauffeur/google-services.json` (hors Git) |
| `.env` | `FIREBASE_IDENTIFIANTS=../secrets/firebase-admin.json`, comptes `DEMO_*` et `ADMIN_*` remplis |
| Comptes | `cd backend` puis `npm run creer:admin -- ADMIN` et `npm run creer:comptes-demo` |
| Émulateur | `flutter emulators --launch pixel` |
| Apps | `.\scripts\demo\lancer-demo.ps1 -Installer`, puis connexion dans chaque app avec son compte de démo |
| Contrôle | `.\scripts\demo\mesurer-enf07.ps1` : noter la médiane et le p95 pour le rapport |

Le jour même : Docker Desktop lancé, émulateur démarré, réseau vérifié. En secours, garder la
vidéo de la répétition.

## Déroulé

| # | Ce qu'on montre | Action | Exigences |
|---|---|---|---|
| 1 | Back-office : chauffeur et véhicule validés, ligne Agdal → Hay Riad sur la carte | `http://localhost:8080`, compte ADMIN | EF-27, EF-28 |
| 2 | Recherche et réservation côté client, places libres en direct | `.\scripts\demo\lancer-demo.ps1 -Scenario client`, puis réserver le taxi simulé | EF-05 à EF-10 |
| 3 | Notification « Demande acceptée » app en arrière-plan, appui qui rouvre le suivi | automatique (le script appuie sur Accueil) | EF-13, ENF-07 |
| 4 | Suivi du taxi, « Taxi en approche », prise en charge, fin de course, note | laisser rouler le simulateur | EF-11, EF-12, EF-14 |
| 5 | App chauffeur : service ouvert sur la ligne, gros boutons | ouvrir l'app chauffeur, déclarer la ligne ; `.\scripts\emulateur\trajet-chauffeur.ps1 -Ligne 'Agdal → Hay Riad'` dans un autre terminal | EF-15 à EF-18 |
| 6 | « Nouvelle demande » avec son, app en arrière-plan, appui puis Accepter | `.\scripts\demo\lancer-demo.ps1 -Scenario chauffeur` | EF-19, D4 a |
| 7 | Statistiques et paramètre d'expiration dans le back-office | onglets Statistiques et Paramètres | EF-29, EF-30 |
| 8 | Mesure ENF-07 (résultats de la veille) et test de concurrence ENF-01 | diapositive | ENF-01, ENF-07 |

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
| Le taxi de démo n'est pas trouvé | taxi encore à la station : il n'est proposé qu'aux clients à moins de 150 m de la station (RM-11) | placer le client à la station, ou laisser rouler `trajet-chauffeur.ps1` au-delà de 300 m |
