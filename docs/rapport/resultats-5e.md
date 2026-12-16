# Résultats de la partie 5E : notifications push FCM

Ce fichier donne la mesure d'ENF-07 faite à la fin de la partie 5E, sur la machine de l'étudiant, et les conditions dans lesquelles elle a été faite. Il complète `resultats-4d.md`, qui couvrait le temps réel par WebSocket (ENF-03, ENF-05, ENF-06).

## 1. ENF-07 : délai de livraison d'une notification

### Exigence

ENF-07 demande que 95 % des notifications push arrivent en moins de 10 s. On mesure ici le cas le plus utile au client : la notification « Demande acceptée », reçue alors que l'app client est en arrière-plan.

### Protocole

Le script `scripts/demo/mesurer-enf07.ps1` lance `npm run mesure:enf07` (fichier `backend/simulateur/demo-notifications.ts`). Il procède ainsi :

1. Il mesure l'écart entre l'horloge de l'émulateur et celle du PC avec cinq appels `adb shell date +%s%N`. Il garde l'appel le plus court et considère que la lecture a eu lieu au milieu de l'aller-retour. L'incertitude vaut la moitié de cet aller-retour.
2. Il vide `adb logcat` et met l'app client en arrière-plan (bouton Accueil).
3. Un taxi simulé ouvre un service sur la ligne Agdal → Hay Riad et accepte toutes les demandes, avec un délai de réaction de 3 à 8 s.
4. Il fait 20 fois la même chose : une réservation au nom du compte client de démo, puis l'acceptation par le taxi, puis l'annulation par le client 3 s plus tard. L'annulation ne notifie que le chauffeur simulé, qui n'a pas d'appareil.
5. Il mesure à nouveau l'écart d'horloge et retient la moyenne de la mesure du début et de celle de la fin.
6. Il lit dans logcat l'heure de réception que l'app écrit pour chaque notification. Il la corrige de l'écart d'horloge, puis calcule la médiane, le p95 et le maximum. Une notification jamais reçue compte comme un échec.

Le chronomètre part quand le WebSocket du script reçoit l'événement ACCEPTEE, sur l'horloge du PC. Cet événement arrive juste après l'écriture en base, au moment où l'API appelle FCM. Il s'arrête quand l'app reçoit le message, sur l'horloge de l'émulateur. Le délai mesuré comprend donc l'appel de l'API à FCM, le passage par les serveurs de Google et la livraison à l'émulateur. Il ne comprend pas la durée de l'acceptation côté serveur, qui est de quelques millisecondes selon `resultats-4d.md`. À la fin, les réservations de mesure et le taxi simulé sont supprimés.

### Conditions

| Élément | Valeur |
|---|---|
| Date | 16/12/2026 |
| Machine | PC de l'étudiant, Windows 11, Docker Desktop (API, PostGIS, Redis, OSRM) |
| Téléphone | émulateur Android « pixel » sur le même PC, APK debug de l'app client |
| État de l'app | en arrière-plan, Android affiche la notification |
| Réseau | connexion Internet domestique de l'étudiant, sans réseau mobile entre l'émulateur et FCM |
| Clé et projet Firebase | projet de développement de l'étudiant, API FCM HTTP v1 |
| Nombre de notifications | 20 |

### Résultats

| Envoyées | Reçues | Médiane | p95 | Max | Écart d'horloge corrigé | ENF-07 |
|---|---|---|---|---|---|---|
| 20 | 20 | 0,36 s | 2,18 s | 2,33 s | −393 ms ± 32,5 ms | respectée (p95 < 10 s) |

### Lecture et limites

Les 20 notifications sont arrivées. Le p95 de 2,18 s reste loin des 10 s fixées par ENF-07. La correction d'horloge compte : sans elle, chaque délai serait faussé d'environ 0,4 s, soit plus que la médiane mesurée. L'incertitude de ± 32,5 ms est faible devant les valeurs mesurées.

Cette mesure ne garantit pas le délai que verra un vrai téléphone :

- L'émulateur passe par la connexion du PC. Un téléphone en 3G ou en 4G, ou en veille profonde (mode Doze d'Android), peut recevoir plus tard. Les messages sont envoyés en priorité haute, qui est faite pour réveiller le téléphone, mais cela n'a pas été mesuré sur un appareil réel.
- FCM n'offre aucune garantie de délai. Le résultat peut donc changer d'un jour à l'autre.
- Avec 20 mesures, on a l'ordre de grandeur, mais un p95 sur 20 valeurs est presque le maximum. Avec `-N 100`, le centile serait plus solide.
- Seule la notification « Demande acceptée » est mesurée. « Nouvelle demande » côté chauffeur passe par le même chemin, avec une durée de vie limitée au temps restant avant l'expiration de la demande.

## 2. Vérifications fonctionnelles faites sur l'émulateur

| Vérification | Résultat |
|---|---|
| App client en arrière-plan : « Demande acceptée », puis les étapes de la course | reçues |
| App chauffeur en arrière-plan : « Nouvelle demande » avec le son du canal « Demandes » | reçue, son joué |
| Appui sur une notification | l'app s'ouvre sur la réservation ou la demande, après avoir relu l'état sur le serveur |
| Clone sans fichiers Firebase | les deux APK se construisent, sans notifications |

Les tests automatiques couvrent le reste : contenu des messages sans téléphone ni position, durée de vie égale au temps restant, tag par réservation, suppression des jetons refusés par FCM, `DELETE /appareils/:jeton` réservé au propriétaire (tests unitaires et d'intégration de l'API), enregistrement et retrait du jeton par l'app (tests Flutter).
