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

## Lancer

Préalable : la pile Docker tourne (`docker compose up -d`) et les comptes de démo existent
(`cd backend && npm run creer:comptes-demo`, relançable sans doublon).

Identifiants :

| App | Téléphone | Mot de passe |
| --- | --- | --- |
| Client | `0610000001` | `DEMO_CLIENT_MOT_DE_PASSE` dans `.env` |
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
2. Après connexion : la carte de Rabat, les 4 lignes en couleur avec leurs arrêts (appui long
   sur un arrêt : son nom), la légende, « © OpenStreetMap contributors » en bas à droite.
3. Voyant vert « Temps réel connecté » sous le titre.
4. Un compte CLIENT dans l'app chauffeur (ou l'inverse) est refusé avec un message clair.
5. App fermée puis rouverte : pas de nouvelle connexion demandée.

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
  app/        lancement, routeur (go_router), dépendances Riverpod, accueil
  auth/       session, stockage des jetons, écran de connexion
  reseau/     dio, intercepteur de jetons, gestionnaire (rafraîchissement unique), erreurs
  temps_reel/ client socket.io (reconnexion), voyant
  carte/      dépôt des lignes, carte OSM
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
après trois refus et le parcours connexion → carte → déconnexion. La CI (job `mobile`) lance
les mêmes commandes avec Flutter 3.50.3, plus un build web des deux points d'entrée.

## Tuiles OpenStreetMap

Usage conforme à la politique des tuiles OSM pour un projet de démonstration : attribution
visible, User-Agent identifiant l'app sur Android (`userAgentPackageName`), pas de
préchargement massif. Pour une mise en production il faudrait un serveur de tuiles à soi ou
un fournisseur.
