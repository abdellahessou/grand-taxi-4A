# Apps mobiles Flutter (étape 5)

Une base de code, deux apps : **client** (thème clair) et **chauffeur** (thème sombre, gros
boutons). Sur Android, ce sont deux flavors avec deux identifiants (`ma.emsi.grandtaxi.client`,
`ma.emsi.grandtaxi.chauffeur`) : les deux apps s'installent côte à côte sur l'émulateur.
Installation du poste : section « Environnement mobile » du README racine.

| Élément | Choix (partie 5A) |
| --- | --- |
| État | Riverpod 3, sans générateur de code |
| HTTP | dio 5 ; `QueuedInterceptor` : un seul rafraîchissement du jeton pour N requêtes en 401 |
| Temps réel | socket_io_client 3.1.6 (compatible serveur socket.io 4.x), transport WebSocket |
| Carte | flutter_map 8 + tuiles OpenStreetMap publiques, attribution affichée |
| Jetons | flutter_secure_storage (Keystore Android) |
| Textes | français, `lib/l10n/app_fr.arb` (`flutter gen-l10n`) |
| Position (5B) | geolocator 14.2.0, permission « pendant l'utilisation » seulement |
| Idempotence (5B) | uuid 4.7.0 : une clé par demande de réservation |
| Sons (5C) | audioplayers 6.8.1, quatre WAV générés par `tool/generer_sons.dart` |
| File hors ligne (5C) | shared_preferences 2.5.6 : DÉPOSÉ confirmés sans réseau |

## Lancer

Préalable : la pile Docker tourne (`docker compose up -d`) et les comptes de démo existent
(`cd backend && npm run creer:comptes-demo`, relançable sans doublon).

Identifiants :

| App | Téléphone | Mot de passe |
| --- | --- | --- |
| Client | `0610000001` | `DEMO_CLIENT_MOT_DE_PASSE` dans `.env` |
| Client 2 (test de la dernière place) | `0610000003` | `DEMO_CLIENT2_MOT_DE_PASSE` dans `.env` |
| Chauffeur (validé, véhicule `DEMO-0001-A`, agrément `AG-DEMO-0001`) | `0610000002` | `DEMO_CHAUFFEUR_MOT_DE_PASSE` dans `.env` |

Émulateur (`flutter emulators --launch pixel`, puis attendre `flutter devices`) :

```powershell
cd mobile
flutter run --flavor client -t lib/main_client.dart -d emulator-5554 --dart-define=API_URL=http://10.0.2.2:3000
flutter run --flavor chauffeur -t lib/main_chauffeur.dart -d emulator-5554 --dart-define=API_URL=http://10.0.2.2:3000
```

`10.0.2.2` est l'hôte Windows vu depuis l'émulateur. Le HTTP en clair n'est autorisé que dans
les builds debug, et seulement vers `10.0.2.2` et `localhost`
(`android/app/src/debug/res/xml/network_security_config.xml`).

Chrome (écrans, maquettes) :

```powershell
flutter run -t lib/main_client.dart -d chrome --web-port 5580 --dart-define=API_URL=http://localhost:3000
```

Le port est fixé parce que l'API n'accepte que les origines listées dans `CORS_ORIGINES`
(`.env` : `CORS_ORIGINES=http://localhost:5580`, puis `docker compose up -d backend`).
Ne pas prendre 5554 ou 5555 : l'émulateur Android les occupe.

> **Chrome : usage réservé au développement.** Sur le web, flutter_secure_storage n'a pas de
> coffre matériel : les jetons sont chiffrés avec une clé gardée dans le même navigateur
> (IndexedDB / localStorage), donc lisibles par un script de la page ou une extension.
> Sur Android, ils sont protégés par le Keystore. On ne livre pas l'app client en web.

## Ce qu'on doit voir

1. Écran « Connexion » en français ; mauvais mot de passe : « Téléphone ou mot de passe incorrect ».
2. Après connexion (chauffeur) : la carte de Rabat, les 4 lignes en couleur avec leurs arrêts,
   la légende, « © OpenStreetMap contributors » en bas à droite. Côté client : l'écran de
   recherche (ci-dessous), avec la même carte.
3. Voyant vert « Temps réel connecté » dans la barre du haut.
4. Un compte CLIENT dans l'app chauffeur (ou l'inverse) est refusé avec un message clair.
5. App fermée puis rouverte : pas de nouvelle connexion demandée.

## App client (partie 5B)

Six écrans, d'après les maquettes `docs/maquettes/Client_1` à `Client_6`, et « Je cherche un taxi »,
ajouté le 30/12/2026 :

| Écran | Contenu |
| --- | --- |
| Recherche | Carte des taxis qui ont une place libre, mise à jour toutes les 5 s ; toucher un taxi ouvre sa fiche (EF-84). Départ = position GPS, nommée d'après l'arrêt le plus proche (« Près de Rond-point Souissi »). Destination : un arrêt (suggestions à la frappe) ou n'importe quel point de la carte par appui long. |
| Je cherche un taxi | Destination et places, puis le client devient visible des chauffeurs. À la réception d'une proposition : taxi, prix, temps d'arrivée, point de montée, compte à rebours, Oui ou Non (EF-86, EF-89). |
| Taxis | Candidats classés par l'API : attente en minutes, note, places libres. Un taxi dont la position date de plus de 20 s est grisé (« Position non à jour depuis N s ») et ne peut pas être choisi. Tarif de la ligne, et de nuit s'il existe (EF-13). |
| Places | 1 à 6, dans la limite des places libres du taxi. Une demande refusée par l'API (409, place prise entre-temps) affiche le message et relit la liste. |
| Attente | Compte à rebours jusqu'à l'expiration. À zéro, l'app attend l'événement EXPIREE du serveur, qui fait foi. « Annuler la demande ». |
| Suivi | Taxi en direct sur la ligne, frise des 5 états, « arrive dans ~N min ». À bord : « Je descends ici ». |
| Fin | Note de 1 à 5 étoiles, « Signaler un problème » (liste fermée de motifs). |

L'historique (icône en haut à droite de la recherche) liste les 50 dernières réservations ;
le détail montre les étapes et permet de noter une course qui ne l'a pas été.

**Choix de la destination.** L'appui long est ramené sur un tracé : parmi les lignes qui
passent à moins de `corridor_m` (300 m) du départ et où le point se trouve après le départ,
la plus proche de l'appui ; sinon le tracé le plus proche, toutes lignes confondues ; au-delà
de `corridor_m` de tout tracé, l'appui est refusé (« Aucune ligne ne passe près de ce
point »). `corridor_m` vient de `GET /parametres/publics`. La destination n'est donc pas
limitée aux arrêts : le chauffeur dépose où le client le demande (encadrant).

**Taxis sur la carte (EF-84).** L'icône a la couleur de la ligne et porte le nombre de places libres.
La liste n'est demandée que si l'écran est visible. La fiche propose les arrêts situés après le client
(terminus par défaut) ; « Demander ce taxi » est bloqué, avec la raison, si le taxi a dépassé le
client, si le client est hors du corridor, s'il manque des places ou si le taxi est à la station et le
client ailleurs (RM-11). Le bouton « + » s'arrête au nombre de places libres du taxi. Si le taxi devient
complet, disparaît ou si le réseau coupe, la fiche reste ouverte avec la raison. Le temps d'arrivée est
celui de l'API (`POST /recherches`, relu toutes les 15 s) ; sans réponse, l'app le calcule à 20 km/h le
long du tracé, comme l'API sans OSRM. Des taxis au même endroit sont écartés les uns des autres :
chacun reste visible et peut être touché.

**« Je cherche un taxi » (EF-86).** Un texte dit ce que les chauffeurs verront avant l'activation :
le point de montée sur la ligne, le nombre de places et l'arrêt de descente. L'app renouvelle
l'attente toutes les 20 s et relit la proposition en cours après une coupure ou un redémarrage.

**« Je descends ici » (A5, RM-17).** À bord, le client demande au chauffeur de s'arrêter puis
appuie sur le bouton : l'API prend la dernière position du taxi, la projette sur le tracé
après le point de prise en charge et en fait le nouveau point de dépose. La course passe à
Terminée quand le taxi est à moins de la **tolérance** de ce point : `depose_distance_m`
(100 m) plus la distance parcourue en 10 s à la dernière vitesse connue, gardée par
réservation (`tolerance_depose_m`). Si la position du taxi date de plus de 20 s, l'API répond
409 : l'app propose « Réessayer » et rappelle que le chauffeur peut confirmer la dépose avec
son bouton DÉPOSÉ (EF-21, partie 5C), qui reste le repli.

**Vie privée (ENF-12).** Le GPS est lu une fois à l'ouverture de la recherche, puis en
continu seulement sur l'écran de suivi (réservation active) ; le flux s'arrête quand l'écran
se ferme. Pas de localisation en arrière-plan (`ACCESS_FINE_LOCATION` et
`ACCESS_COARSE_LOCATION`, pas `ACCESS_BACKGROUND_LOCATION`). L'API ne reçoit la position du
client que pour une recherche, le temps d'arrivée du taxi dont il ouvre la fiche, « Je cherche un
taxi » et la réservation.

**Coupures.** L'app relit `GET /reservations/courante` au démarrage et à chaque reconnexion
du temps réel : une transition émise pendant une coupure n'est pas perdue, et l'app rouvre
le bon écran. Une demande rejouée après une coupure réseau garde sa clé d'idempotence :
l'API renvoie la même réservation au lieu d'en créer une deuxième.

### Démo sur l'émulateur

1. Pile Docker et simulateur de flotte démarrés (README racine), comptes de démo créés.
2. Placer le GPS de l'émulateur près d'un arrêt (depuis la racine du dépôt) :

   ```powershell
   .\scripts\emulateur\position-client.ps1 souissi
   ```

   Autres points : `ibn-sina`, `avenue-de-france`, `station-agdal`, ou
   `-Latitude 33.99 -Longitude -6.853`.
3. Lancer l'app client (commande « Émulateur » plus haut), se connecter en `0610000001`.
   Accepter la permission de localisation « Pendant l'utilisation de l'appli ».
4. Destination « Hay Riad », puis « Voir les taxis sur mon trajet ».
5. Proposition d'un taxi simulé (depuis la racine) :
   `.\scripts\demo\lancer-demo.ps1 -Scenario proposition-client`, Entrée, puis ouvrir l'app et toucher
   « Je cherche un taxi ».

## App chauffeur (partie 5C)

Quatre écrans, toujours imposés par l'état du service (comme chez le client) : démarrage du
service (ligne, places libres au départ), en route (places libres en grand, MONTÉ / DESCENDU),
demande (son, compte à rebours, ACCEPTER / REFUSER) et prise en charge (client à N m, carte,
À BORD, ABSENT). La dépose (maquette 5) n'est pas un écran à part : c'est une carte de
l'écran en route, avec DÉPOSÉ, pour le prochain client à bord.

**Conduite (ENF-09).** Boutons d'au moins 72 dp, un appui par action, aucune saisie. Fin de
service, terminus et abandon d'une course demandent un appui long ; le terminus n'apparaît qu'à
moins de `terminus_distance_m` de la fin du tracé, l'abandon seulement à l'arrêt (vitesse sous
`arret_vitesse_kmh`, garde de l'API en plus). Un son distinct par événement : nouvelle
demande, demande annulée ou expirée, client au point, ABSENT possible. Écran gardé allumé
pendant le service seulement (D4 a) : `FLAG_KEEP_SCREEN_ON` posé au démarrage du service,
retiré à la fin du service et à la déconnexion. Géré seulement sur Android (canal
`grandtaxi/appareil` de `MainActivity.kt`) ; ailleurs, l'écran suit le réglage du téléphone.

**Position (ENF-04).** Envoyée par le WebSocket (`position`, avec accusé) toutes les
`position_mouvement_s` secondes en mouvement et `position_arret_s` à l'arrêt, valeurs lues
dans `GET /parametres/publics`. Pendant le service, geolocator tourne dans un service de
premier plan (`foregroundServiceType="location"`) avec la notification « En service » : la
position part encore si le chauffeur passe sur une autre app. Permissions du flavor chauffeur
(`android/app/src/chauffeur/AndroidManifest.xml`) : `FOREGROUND_SERVICE`,
`FOREGROUND_SERVICE_LOCATION` (Android 14+), `POST_NOTIFICATIONS` (demandée au démarrage du
service sur Android 13+), `WAKE_LOCK`. Toujours pas d'`ACCESS_BACKGROUND_LOCATION`.

**Carte de la ligne et clients en attente (EF-85, EF-87, EF-88).** Dès le choix de la ligne, puis en
route, la carte montre le tracé, les arrêts et le taxi ; MONTÉ, DESCENDU et les places libres restent
en grand dessous. Chaque client en attente est un marqueur à toucher (64 dp) avec son nombre de places.
Un appui ouvre sa fiche et le bouton PROPOSER ; sans choix, la fiche montre le client le plus proche et
« Suivant » passe au client d'après. À la station, PROPOSER est bloqué pour les clients qui n'y sont
pas : « Quittez la station pour proposer à ce client ». Un son annonce le Oui.

**Coupures.** MONTÉ et DESCENDU sont grisés hors ligne (un ±1 rejoué deux fois fausserait le
compteur). DÉPOSÉ est gardé dans une file (`shared_preferences`) et rejoué à la reconnexion ;
une réponse 200 (y compris « déjà TERMINEE ») ou un refus 4xx la retire, une panne réseau ou
un 5xx la garde. Le service et les réservations sont relus à chaque reconnexion.

### Démo chauffeur sur l'émulateur

1. Pile Docker démarrée, comptes de démo créés (`DEMO_CHAUFFEUR_*` dans `.env`).
2. Lancer l'app chauffeur (commande « Émulateur » plus haut), se connecter avec le compte
   chauffeur. Accepter la localisation « Pendant l'utilisation de l'appli » et les
   notifications.
3. Choisir « Agdal → Hay Riad », régler les places, Démarrer.
4. Faire rouler le taxi le long de la ligne (depuis la racine du dépôt) :

   ```powershell
   .\scripts\emulateur\trajet-chauffeur.ps1 -Ligne 'Agdal → Hay Riad'
   ```

   `-DepuisM 6000` part près du terminus ; `-ArretA 2000 -PauseS 40` marque un arrêt.
5. Depuis l'app client (deuxième émulateur ou Chrome), réserver dans ce taxi : la demande
   sonne côté chauffeur.
6. Avec Firebase (5E), l'app chauffeur peut rester en arrière-plan :
   `.\scripts\demo\lancer-demo.ps1 -Scenario chauffeur` envoie une demande d'un client
   simulé, et la notification sonne.
7. Proposition : `.\scripts\demo\lancer-demo.ps1 -Scenario proposition-chauffeur`. Le script fait
   rouler le GPS lui-même : ne pas lancer `trajet-chauffeur.ps1` en même temps.

## Notifications push (partie 5E)

Le plugin Gradle `com.google.gms.google-services` n'est appliqué que si une saveur a son
`google-services.json` (`android/app/src/client/`, `android/app/src/chauffeur/`, hors Git).
Un clone sans ces fichiers construit les deux APK, sans notifications : `Firebase.initializeApp`
échoue, l'app le note dans la console et continue. Si une seule saveur a son fichier, l'autre se
construit quand même (stratégie `WARN`). Sur le web, rien n'est activé.

- Canaux créés par `MainActivity.kt` : « Demandes » (importance haute, son
  `res/raw/demande.wav`, copie de `assets/sons/demande.wav`) et « Réservations ». Sur
  Android 8+, le son appartient au canal et ne change plus après sa création : désinstaller
  l'app pour le recréer.
- App ouverte : pas de notification système, le WebSocket et les alertes sonores s'en
  chargent. App en arrière-plan ou fermée : Android affiche la notification ; un appui ouvre
  l'app, qui relit l'état sur le serveur et affiche la réservation ou la demande.
- Le jeton FCM est envoyé à l'API après chaque connexion et à chaque renouvellement, et retiré
  à la déconnexion (`lib/notifications/`).
- firebase_messaging 17 marque `getToken` comme déprécié au profit de `register()` (identifiant
  d'installation). Sur Android, ce mode est désactivé par défaut et l'activer coupe `getToken` :
  l'app garde le jeton FCM, que l'API connaît déjà.

## Test d'expiration du jeton (reconnexion du temps réel)

Le jeton d'accès dure 15 min. Pour tester sans attendre, relancer l'API avec un jeton d'une
minute (PowerShell, depuis la racine) :

```powershell
$env:JWT_ACCES_DUREE_S=60; docker compose up -d backend; Remove-Item Env:JWT_ACCES_DUREE_S
```

Se connecter, attendre une minute : l'API envoie `jeton:expire` puis ferme le socket ; l'app
renouvelle le jeton et se reconnecte. Le voyant passe à l'orange (« Reconnexion… ») puis
revient au vert en moins de 3 s. La console de `flutter run` horodate chaque état :

```
[temps réel] …T19:15:49.111 reconnexion
[temps réel] …T19:15:50.204 connecte
```

Remettre la durée normale : `docker compose up -d backend`.

## Organisation du code

```
lib/
  main_client.dart, main_chauffeur.dart   points d'entrée (un par flavor)
  app/        lancement, routeur (go_router, écrans imposés), dépendances Riverpod
  auth/       session, stockage des jetons, écran de connexion
  reseau/     dio, intercepteur de jetons, gestionnaire (rafraîchissement unique), erreurs
  temps_reel/ client socket.io (reconnexion), voyant
  carte/      dépôt des lignes, carte OSM
  client/     app client (5B) : écrans, réservation courante, géométrie locale, dépôt REST
  chauffeur/  app chauffeur (5C) : écrans, état du service, émetteur de position, file DÉPOSÉ,
              sons, canal Android (notifications, écran allumé)
  position/   GPS du client (geolocator, ENF-12)
  modeles/    modèles JSON écrits à la main
  config/     saveur (client/chauffeur), thèmes, API_URL
```

## Vérifier

```powershell
flutter analyze --fatal-infos
flutter test
```

Les tests n'ont besoin ni de réseau ni d'émulateur : l'API et le socket sont simulés
(`test/support/doublures.dart`). Ils couvrent le rafraîchissement unique pour trois 401
simultanés, la session perdue, la panne réseau, la reconnexion après `jeton:expire`, l'abandon
après trois refus et le parcours connexion → carte → déconnexion. Pour l'app client (5B) :
projection sur un tracé et choix de la destination, estimation de l'arrivée, compte à
rebours sur l'heure du serveur, liste des taxis (grisé, « Ligne croisée »), 409 sur les
places, clé d'idempotence rejouée, parcours complet jusqu'à la note, refus, expiration,
annulation, relecture après reconnexion et historique (`test/client/`). Pour l'app chauffeur
(5C, `test/chauffeur/`) : cadences de l'émetteur (en mouvement, à l'arrêt, hors ligne), file
DÉPOSÉ (hors ligne, redémarrage, 5xx, 409, double rejeu), démarrage et fin de service,
demande jusqu'à la dépose, annulation par le client, bouton d'abandon à l'arrêt seulement,
terminus puis ligne du sens inverse. Cartes et propositions (`test/client/cherche_taxi_test.dart`,
`carte_taxis_test.dart`, `test/chauffeur/`) : fiche d'un taxi et raisons de blocage, attente, Oui, Non, expiration, coupure,
marqueurs au même endroit, PROPOSER et station. La CI (job `mobile`) lance
les mêmes commandes avec Flutter 3.50.3, plus un build web des deux points d'entrée.

### Tests de bout en bout sur l'émulateur

Les vraies apps, avec leurs vrais écrans et le GPS de l'émulateur, parlent à une vraie API. Il faut
Docker et l'émulateur allumés. Depuis `backend/` :

```powershell
npm run test:e2e                                  # les deux apps, environ 17 minutes
npm run test:e2e -- --app client                  # une seule app
npm run test:e2e -- --app client --cas "parcours" # les cas dont le nom contient ce texte
npm run test:e2e -- --mesures oui                 # mesures ENF-03 et ENF-06, environ 30 minutes
```

La commande recrée la base `grandtaxi_e2e_test`, lance un Redis et une API à part (ports 6390 et
3100 à 3102), puis exécute `integration_test/client_test.dart` et `chauffeur_test.dart`. L'autre rôle
de la course est joué par `backend/test/e2e/pilote.ts`, qui coupe aussi le réseau et relit la base.
À la fin, un tableau donne le résultat et la durée de chaque cas.

- **Base de développement protégée.** Le lancement est refusé si l'adresse vise la base ou le Redis
  de développement, le port 3000 ou un port déjà pris (`backend/test/e2e/garde.ts`). L'app refuse
  aussi une adresse absente ou sur le port 3000 : un `flutter test integration_test` tapé à la main
  s'arrête avant d'ouvrir l'écran de connexion.
- **Apps de démo conservées.** Les apps de test ont un autre identifiant (`….client.e2e`,
  `….chauffeur.e2e`) et sont désinstallées à la fin.
- **Aucun seuil modifié.** Expiration (30 s), client absent (2 min), taxi perdu (20 s, 60 s puis
  180 s) : les tests attendent les vrais délais. Firebase et OSRM sont coupés.
- **Sans Internet, les tests passent quand même.** Seules les erreurs de chargement des tuiles
  OpenStreetMap sont ignorées (`integration_test/support/tuiles.dart`) ; la carte garde un fond gris.
  Si l'émulateur n'affiche plus le fond de carte alors que le PC a Internet, l'éteindre puis le
  rallumer : il garde le DNS du réseau sur lequel il a démarré.
- **Pas dans la CI**, qui n'a pas d'émulateur : elle analyse ces fichiers et teste la protection
  (`test/e2e/`, `backend/test/unit/garde-e2e.spec.ts`), sans lancer les parcours.

Résultats : [`docs/rapport/resultats-e2e.md`](../docs/rapport/resultats-e2e.md) pour les parcours,
[`docs/rapport/resultats-6f.md`](../docs/rapport/resultats-6f.md) pour les mesures.

### Contrôle intelligent des applications (Windows 11)

Le 15/12/2026, le contrôle intelligent des applications a bloqué
`flutter\bin\cache\dart-sdk\bin\dartaotruntime.exe` (frontend_server_aot). `flutter test`,
`flutter run` et `flutter build` échouaient donc, alors que `flutter analyze`, Docker, adb et
l'émulateur marchaient encore. Un redémarrage du PC a levé le blocage. On ne désactive pas ce
contrôle : une fois coupé, Windows ne permet de le réactiver qu'en réinstallant le système.

Le 22/12/2026, il a bloqué `flutter_tester.exe`, le programme qui exécute les tests : chaque fichier
de test échoue alors au chargement (« Une stratégie de contrôle d'application a bloqué ce
fichier »), sans qu'aucun test ait tourné. Si un redémarrage ne suffit pas, les tests passent dans
Docker, sans rien changer à Windows. Depuis `mobile/`, dans PowerShell :

```powershell
docker run --rm -v "${PWD}:/src:ro" -v flutter-sdk:/opt -e PUB_CACHE=/opt/pub buildpack-deps:bookworm bash -c 'set -e; [ -d /opt/flutter ] || git clone -q -b 3.50.3 --depth 1 https://github.com/flutter/flutter /opt/flutter; mkdir /t; cd /src; tar --exclude=./build --exclude=./.dart_tool -cf - . | tar -xf - -C /t; cd /t; export PATH=/opt/flutter/bin:$PATH; flutter pub get; flutter test'
```

Le dossier `mobile/` est monté en lecture seule et copié dans le conteneur. Flutter 3.50.3 est
téléchargé la première fois, puis gardé dans le volume `flutter-sdk`
(`docker volume rm flutter-sdk` pour le supprimer).

## Tuiles OpenStreetMap

Usage conforme à la politique des tuiles OSM pour un projet de démonstration : attribution
visible, User-Agent identifiant l'app sur Android (`userAgentPackageName`), pas de
préchargement massif. Pour une mise en production il faudrait un serveur de tuiles à soi ou
un fournisseur.
