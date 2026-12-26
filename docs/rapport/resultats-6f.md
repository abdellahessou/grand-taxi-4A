# Mesures dans les apps : ENF-03 et ENF-06

Ces mesures ont été faites le 25/12/2026 avec les vraies apps Flutter, sur un émulateur Android. Les mesures précédentes (`resultats-4d.md`) s'arrêtaient au client WebSocket. Ici, le chronomètre va jusqu'à l'affichage dans l'app.

| Exigence | Cible du CDC | Résultat |
|---|---|---|
| ENF-03 | p95 inférieur à 3 s en réseau normal, entre l'envoi d'une position et son affichage | respectée : p95 de 0,11 s puis 0,09 s |
| ENF-06 | reconnexion automatique, moins de 10 s après le retour du réseau | dépassée 4 fois sur 20 à la première mesure ; 0 fois sur 20 après un réglage, maximum 7,80 s |
| ENF-08 | consommation de données mobiles | non mesurée, c'est une limite |

## 1. Conditions

- Les essais sont peu nombreux : 50 positions par réseau, et 5 coupures par cas. Ils montrent un ordre de grandeur, pas une garantie statistique.
- Tout tourne sur un seul PC : l'API, la base, Redis et l'émulateur. Il n'y a ni vrai téléphone, ni vraie 4G, ni GPS réel.
- Le réseau est simulé par un relais placé entre l'app et l'API (`backend/test/e2e/relais.ts`).
- La CI n'a pas d'émulateur et ne lance pas ces mesures. Elles se relancent à la main, depuis `backend/`, avec `npm run test:e2e -- --mesures oui` (environ 30 minutes).
- La base utilisée est `grandtaxi_e2e_test`, recréée à chaque lancement. La base de développement n'est pas touchée.

Tous les temps sont pris sur l'horloge du PC. Quand la position est affichée, l'app prévient le PC par un message, et le trajet de ce message est compté dans le délai. Un aller-retour prend 15 ms en médiane dans la première campagne et 12 ms dans la seconde (maximum 662 ms et 553 ms). Les délais sont donc un peu surestimés.

Le p95 est calculé par la méthode du rang le plus proche. Avec 5 essais, il est égal au maximum.

## 2. ENF-03 : délai d'une position

Un taxi simulé roule à 9 km/h vers le client et envoie une position toutes les 5 s. Le délai va de l'envoi jusqu'au dessin du marqueur sur la carte de l'app client.

- Réseau normal : le relais n'ajoute aucun délai.
- Réseau lent : chaque paquet est retardé de 500 ms ± 300 ms, dans les deux sens, du côté du taxi et du côté du client. Le débit n'est pas limité et aucun paquet n'est perdu.

| Campagne | Série | Positions | Médiane (s) | p95 (s) | Maximum (s) | Plus de 3 s | dont jamais affichées |
|---|---|---|---|---|---|---|---|
| 1 | Réseau normal | 50 | 0,07 | 0,11 | 0,14 | 0 | 0 |
| 1 | Réseau lent | 50 | 1,17 | 5,43 | 6,18 | 7 | 4 |
| 2 | Réseau normal | 50 | 0,06 | 0,09 | 0,11 | 0 | 0 |
| 2 | Réseau lent | 50 | 1,12 | 5,36 | 5,84 | 6 | 2 |

La campagne 1 a été faite avec l'ancien réglage de reconnexion et la campagne 2 avec le nouveau (partie 3).

En réseau normal, la cible est respectée dans les deux campagnes. Aucune position ne dépasse 3 s.

En réseau lent, le CDC ne fixe pas de cible. La médiane reste proche de 1,1 s, mais 7 positions sur 50 puis 6 sur 50 dépassent 3 s ou ne sont jamais affichées. La médiane, le p95 et le maximum sont calculés sur les positions affichées. Si on compte les positions manquantes comme des dépassements, le p95 de la seconde campagne monte à 5,84 s et celui de la première ne peut pas être calculé, puisque 4 positions sur 50 manquent.

Pour comprendre ces retards, 50 autres positions ont été envoyées en réseau lent en notant l'heure de chaque paquet. Le serveur n'a rejeté aucune position et le relais les a toutes transmises à l'heure prévue. Mais 6 d'entre elles sont arrivées dans l'app seulement avec la position suivante, environ 5 s plus tard. L'app reçoit alors deux positions au même moment et n'affiche en général que la plus récente : l'ancienne compte comme « jamais affichée ». Le relais testé seul, sans émulateur, n'a retenu aucun paquet sur 960. Le blocage se situe donc entre le relais et l'app, mais sa cause exacte n'a pas été trouvée. Pour le client, le taxi reste à sa position précédente pendant une période d'envoi de plus.

## 3. ENF-06 : reconnexion après une coupure

Pendant la coupure, le relais ferme les connexions et refuse les nouvelles. Une coupure courte dure 5 s et une longue 60 s. Le chronomètre part au retour du réseau. Il s'arrête quand le client voit une position émise après ce retour. L'attente de la prochaine position, envoyée toutes les 5 s, est donc comprise.

- App client : seule l'app est coupée, le taxi continue d'émettre.
- App chauffeur : c'est l'app du chauffeur qui est coupée. Le client est joué par un programme connecté au WebSocket, donc son temps d'affichage n'est pas compté.

| Réglage | Série | Essais | Médiane (s) | p95 (s) | Maximum (s) | Plus de 10 s |
|---|---|---|---|---|---|---|
| Avant | App client, coupures courtes | 5 | 5,62 | 24,06 | 24,06 | 2 |
| Avant | App client, coupures longues | 5 | 5,19 | 21,86 | 21,86 | 1 |
| Avant | App chauffeur, coupures courtes | 5 | 3,83 | 5,77 | 5,77 | 0 |
| Avant | App chauffeur, coupures longues | 5 | 5,82 | 15,63 | 15,63 | 1 |
| Après | App client, coupures courtes | 5 | 3,26 | 7,55 | 7,55 | 0 |
| Après | App client, coupures longues | 5 | 2,47 | 3,07 | 3,07 | 0 |
| Après | App chauffeur, coupures courtes | 5 | 3,71 | 3,84 | 3,84 | 0 |
| Après | App chauffeur, coupures longues | 5 | 2,05 | 7,80 | 7,80 | 0 |

### Première mesure

L'app s'est reconnectée seule à chaque fois, mais 4 essais sur 20 dépassent 10 s, avec un maximum de 24,06 s. Pour en trouver la cause, 12 coupures courtes de plus ont été faites avec l'app client, en gardant le journal de socket.io. Deux ont dépassé 10 s (19,61 s et 22,43 s). Dans les deux cas, un essai de connexion lancé pendant la coupure est resté sans réponse et sans erreur. La bibliothèque attend 20 s avant d'abandonner un essai, et elle n'en lance pas d'autre pendant ce temps, même si le réseau est revenu. Le dépassement de l'app chauffeur (15,63 s) n'a pas été tracé, mais elle utilise le même code de connexion.

### Réglage et seconde mesure

Deux valeurs ont changé dans `mobile/lib/temps_reel/client_temps_reel.dart` :

| Réglage de socket.io | Avant | Après |
|---|---|---|
| Abandon d'un essai sans réponse | 20 s (valeur par défaut) | 5 s |
| Délai maximal entre deux essais | 5 s | 3 s |

Dans le pire cas, l'app attend donc 5 s puis 3 s avant un nouvel essai, ce qui laisse environ 2 s pour se connecter et recevoir la position. La valeur n'est pas descendue sous 5 s, parce qu'une connexion lente mais valable serait abandonnée trop tôt. En contrepartie, l'app fait un peu plus d'essais pendant une longue coupure.

Après ce réglage, aucun essai sur 20 ne dépasse 10 s et le maximum est de 7,80 s. Un test automatique vérifie ce comportement avec un serveur qui ne répond jamais (`mobile/test/temps_reel/tentative_bloquee_test.dart`). Il échouait avec l'ancien réglage.

## 4. Limites

- Avec 20 coupures par campagne, un cas rare peut ne pas être apparu.
- Le relais ferme les connexions, donc l'app voit la coupure tout de suite. Sur une vraie 4G, le signal peut disparaître sans fermeture et l'app s'en rend compte plus tard. Ce cas n'est pas mesuré.
- Si une connexion met plus de 5 s à s'établir, l'app abandonne et recommence. Un réseau aussi lent n'a pas été testé.
- La cause exacte des positions retenues en réseau lent n'est pas connue.
- ENF-08 (données mobiles) n'est pas mesurée. Un chiffre pris sur un émulateur, sans vrai réseau mobile, ne suffirait pas à fixer la cible demandée par le CDC.

## 5. Valeurs brutes

Toutes les valeurs sont en secondes. Le tiret « — » indique une position jamais affichée. L'heure de reconnexion est donnée par un message de l'app, qui met un peu de temps à arriver : dans trois essais de l'app chauffeur, elle est donc notée juste après la position vue.

### ENF-03, campagne 1

Réseau normal : 0,08 ; 0,09 ; 0,06 ; 0,10 ; 0,07 ; 0,07 ; 0,09 ; 0,12 ; 0,07 ; 0,11 ; 0,09 ; 0,10 ; 0,09 ; 0,07 ; 0,08 ; 0,08 ; 0,08 ; 0,08 ; 0,09 ; 0,14 ; 0,06 ; 0,08 ; 0,08 ; 0,07 ; 0,07 ; 0,10 ; 0,06 ; 0,07 ; 0,05 ; 0,06 ; 0,05 ; 0,08 ; 0,05 ; 0,06 ; 0,06 ; 0,10 ; 0,06 ; 0,04 ; 0,04 ; 0,05 ; 0,07 ; 0,06 ; 0,06 ; 0,06 ; 0,05 ; 0,07 ; 0,09 ; 0,05 ; 0,08 ; 0,07.

Réseau lent : 2,92 ; 0,79 ; — ; 1,29 ; 0,92 ; 0,90 ; 1,29 ; 0,78 ; 1,24 ; 1,07 ; 1,56 ; 1,20 ; 0,70 ; 1,07 ; 1,27 ; 0,70 ; — ; 1,31 ; 0,56 ; 0,83 ; 1,50 ; 1,16 ; 1,43 ; 1,09 ; 0,91 ; 0,62 ; 6,18 ; 1,62 ; 1,25 ; 0,93 ; 0,96 ; 0,92 ; — ; 1,54 ; 1,32 ; 1,40 ; 0,79 ; 1,27 ; 0,82 ; 0,82 ; — ; 1,28 ; 1,28 ; 1,23 ; 1,18 ; 0,59 ; 5,43 ; 0,98 ; 5,89 ; 1,08.

### ENF-03, campagne 2

Réseau normal : 0,07 ; 0,09 ; 0,11 ; 0,06 ; 0,06 ; 0,07 ; 0,06 ; 0,06 ; 0,08 ; 0,09 ; 0,06 ; 0,05 ; 0,07 ; 0,07 ; 0,08 ; 0,10 ; 0,06 ; 0,05 ; 0,05 ; 0,08 ; 0,05 ; 0,06 ; 0,06 ; 0,07 ; 0,07 ; 0,06 ; 0,07 ; 0,07 ; 0,07 ; 0,06 ; 0,06 ; 0,07 ; 0,08 ; 0,07 ; 0,06 ; 0,06 ; 0,06 ; 0,06 ; 0,08 ; 0,07 ; 0,05 ; 0,05 ; 0,07 ; 0,07 ; 0,05 ; 0,05 ; 0,05 ; 0,07 ; 0,06 ; 0,06.

Réseau lent : 1,01 ; 0,93 ; 0,78 ; 0,92 ; 0,75 ; 1,28 ; 1,21 ; 1,18 ; 1,02 ; 1,34 ; 1,10 ; 1,20 ; 0,66 ; 4,83 ; 1,06 ; 2,94 ; 1,07 ; 5,78 ; 1,57 ; 1,37 ; 1,09 ; 0,59 ; 0,79 ; — ; 1,23 ; 1,05 ; 1,24 ; 1,33 ; 1,33 ; 1,38 ; 1,41 ; 1,14 ; 0,93 ; 0,78 ; 0,95 ; 0,88 ; 1,18 ; 1,03 ; 0,98 ; 1,55 ; 1,06 ; 0,79 ; 0,53 ; 5,84 ; 1,27 ; 5,36 ; 1,04 ; — ; 1,94 ; 1,50.

### ENF-06, avant le réglage

| Série | Reconnexion | Position vue par le client |
|---|---|---|
| App client, coupures courtes | 2,16 ; 24,04 ; 4,41 ; 19,35 ; 5,56 | 2,29 ; 24,06 ; 4,91 ; 19,38 ; 5,62 |
| App client, coupures longues | 5,17 ; 5,62 ; 4,22 ; 21,82 ; 3,33 | 5,19 ; 5,74 ; 4,27 ; 21,86 ; 3,35 |
| App chauffeur, coupures courtes | 2,82 ; 5,26 ; 1,67 ; 3,06 ; 5,57 | 3,15 ; 5,21 ; 2,37 ; 3,83 ; 5,77 |
| App chauffeur, coupures longues | 2,54 ; 5,61 ; 9,49 ; 14,78 ; 3,68 | 2,91 ; 5,82 ; 9,76 ; 15,63 ; 3,62 |

### ENF-06, après le réglage

| Série | Reconnexion | Position vue par le client |
|---|---|---|
| App client, coupures courtes | 3,51 ; 1,35 ; 3,23 ; 2,13 ; 7,53 | 4,12 ; 1,38 ; 3,26 ; 2,16 ; 7,55 |
| App client, coupures longues | 2,33 ; 2,44 ; 3,03 ; 3,04 ; 0,64 | 2,36 ; 2,47 ; 3,07 ; 3,07 ; 1,96 |
| App chauffeur, coupures courtes | 3,19 ; 2,08 ; 3,22 ; 1,22 ; 3,60 | 3,83 ; 2,97 ; 3,71 ; 1,69 ; 3,84 |
| App chauffeur, coupures longues | 1,12 ; 7,27 ; 3,39 ; 1,92 ; 1,16 | 1,52 ; 7,80 ; 3,32 ; 2,05 ; 1,74 |
