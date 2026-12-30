# Résultats des tests de bout en bout sur émulateur

Ces tests ont été écrits et lancés du 23 au 26/12/2026 sur la branche `test/bout-en-bout`, puis relancés le 30/12/2026 avec les cartes et les propositions. Ils pilotent les vraies apps Flutter, avec leurs vrais écrans, contre une vraie API. Les tests précédents vérifiaient l'API sans app, ou les écrans avec une API simulée. Ici, un même essai va de l'écran jusqu'à la base de données.

## 1. Montage

Une seule commande, `npm run test:e2e` dans `backend/`, prépare tout puis lance les tests. Le mode d'emploi est dans [`mobile/README.md`](../../mobile/README.md).

| Élément | Rôle |
|---|---|
| App client ou app chauffeur, sur l'émulateur Android | l'app testée, pilotée par `integration_test` |
| API NestJS, port 3100 | la même API que la démo, avec une base et un Redis à part |
| Pilote (`backend/test/e2e/pilote.ts`) | joue l'autre rôle de la course par l'API, place le GPS, relit la base |
| Relais (`backend/test/e2e/relais.ts`) | placé entre l'app et l'API, il coupe et rétablit le réseau |

Chaque cas repart d'une base vide. Il attend des conditions (un texte à l'écran, un état en base) et non des durées fixes. Les seuils sont ceux de l'app : 30 s pour l'expiration, 2 min pour le client absent, 20 s, 60 s et 180 s pour le taxi perdu.

## 2. Protection de la base de développement

Les tests vident leur base, donc ils ne doivent jamais viser celle de développement. Le lancement est refusé si l'adresse vise la base ou le Redis de développement, le port 3000 ou un port déjà pris. L'app refuse aussi une adresse absente ou sur le port 3000. Les apps de test ont un identifiant différent (`.e2e`), ce qui laisse les apps de démo en place.

Cette protection a ses propres tests, lancés par la CI (`garde-e2e.spec.ts` et `garde_test.dart`). Le nombre de lignes de chaque table de la base de développement est le même avant et après les six derniers passages. Pour le passage 11, le contenu a aussi été comparé : l'empreinte md5 de chacune des 20 tables n'a pas changé.

## 3. Cas testés

Résultats des cinq derniers passages :

| Cas | App | Passage 7, sans Internet | Passage 8, avec Internet | Passage 9, avec Internet | Passage 10, avec Internet | Passage 11, avec Internet |
|---|---|---|---|---|---|---|
| Parcours complet, de la recherche à la note | client | réussi, 126 s | réussi, 121 s | réussi, 121 s | réussi, 125 s | réussi, 125 s |
| « Je descends ici » dès la montée : l'écran de fin s'affiche (n° 17) | client | pas encore écrit | pas encore écrit | pas encore écrit | pas encore écrit | réussi, 49 s |
| Annulation avant l'acceptation (RM-08) | client | réussi, 14 s | réussi, 15 s | réussi, 13 s | réussi, 13 s | réussi, 13 s |
| Annulation après l'acceptation (RM-08, EF-34) | client | réussi, 12 s | réussi, 10 s | réussi, 10 s | réussi, 12 s | réussi, 12 s |
| Coupure réseau : la montée est rattrapée au retour | client | réussi, 13 s | réussi, 12 s | réussi, 13 s | réussi, 12 s | réussi, 13 s |
| Expiration après 30 s (RM-04) | client | réussi, 40 s | réussi, 40 s | réussi, 39 s | réussi, 40 s | réussi, 40 s |
| Réponse perdue : l'app retrouve sa demande | client | réussi, 11 s | réussi, 12 s | réussi, 11 s | réussi, 12 s | réussi, 12 s |
| Réponse perdue, puis nouvel appui | client | réussi, 12 s | réussi, 11 s | réussi, 10 s | réussi, 10 s | réussi, 12 s |
| Demande jamais partie, puis nouvel appui | client | réussi, 19 s | réussi, 11 s | réussi, 10 s | réussi, 11 s | réussi, 12 s |
| Taxi retrouvé après 60 s : les avertissements disparaissent | client | réussi, 76 s | réussi, 92 s | réussi, 70 s | réussi, 70 s | réussi, 67 s |
| Taxi perdu : les messages restent après une reconnexion et une réouverture (n° 12) | client | pas encore écrit | pas encore écrit | réussi, 80 s | réussi, 75 s | réussi, 78 s |
| Taxi perdu : messages à 20 s et 60 s, annulation à 180 s (RM-18) | client | réussi, 190 s | réussi, 189 s | réussi, 188 s | échec, 96 s | réussi, 188 s |
| Parcours complet, du début à la fin du service | chauffeur | réussi, 129 s | réussi, 127 s | réussi, 126 s | réussi, 125 s | réussi, 128 s |
| Demande expirée : elle quitte l'écran | chauffeur | réussi, 43 s | réussi, 41 s | réussi, 40 s | réussi, 47 s | réussi, 42 s |
| Annulation par le client : la place revient | chauffeur | réussi, 13 s | réussi, 11 s | réussi, 11 s | réussi, 12 s | réussi, 12 s |
| Client absent : bouton ABSENT après 2 min (RM-07) | chauffeur | réussi, 140 s | réussi, 137 s | échec, 167 s | réussi, 138 s | réussi, 139 s |
| Coupure réseau : DÉPOSÉ part à la reconnexion | chauffeur | réussi, 54 s | réussi, 34 s | réussi, 34 s | réussi, 38 s | réussi, 35 s |

« Sans Internet » veut dire que l'émulateur ne résolvait aucun nom de domaine. L'API restait joignable, car l'app l'appelle par son adresse IP.

La base est contrôlée à la fin de chaque cas : état de la réservation, acteur de chaque transition, places réservées et occupées.

### Demande envoyée pendant une coupure

Le cas délicat est celui où le serveur crée la réservation, mais où sa réponse se perd. L'app affiche une erreur alors que la place est déjà prise. Le relais reproduit ce cas : il laisse partir la requête, puis coupe tout avant la réponse.

| Situation | Envois reçus par l'API | Réservations créées | Places décomptées |
|---|---|---|---|
| Réponse perdue, puis retour du réseau | 1 | 1 | 1 |
| Réponse perdue, puis nouvel appui sur « Demander » | 2 | 1 | 1 |
| Demande jamais partie, puis nouvel appui | 1 | 1 | 1 |

Dans la deuxième ligne, l'app renvoie la même clé d'idempotence et l'API rend la réservation existante. Dans les trois cas, le client arrive sur l'écran d'attente.

### Annulations comptées (RM-08, EF-34)

Une annulation faite avant l'acceptation ne compte pas dans les annulations répétées. Après l'acceptation, elle compte une fois. Les deux cas sont vérifiés avec la requête du back-office (`GET /admin/annulations`). Le seuil de 3 annulations en 30 jours reste une hypothèse, non validée par l'étude de terrain.

## 4. Historique des passages

| Passage | Cas | Résultat | Explication |
|---|---|---|---|
| 1 | 10 | 8 sur 10 | deux erreurs dans les tests ; l'une a révélé l'écart n° 11 |
| 2 | 10 | 9 sur 10 | encore une erreur dans le test d'annulation côté chauffeur |
| 3 | 10 | 10 sur 10 | |
| 4 | 10 | 10 sur 10 | |
| 5 | 10 | interrompu, les 4 cas terminés en échec | l'émulateur ne trouvait plus le serveur du fond de carte |
| 6, sans Internet | 15 | 14 sur 15 | mon test attendait le mauvais état : à 350 m du client, le taxi est déjà « en approche » |
| 7, sans Internet | 15 | 15 sur 15 | passage complet, après correction du test |
| 8, avec Internet | 15 | 15 sur 15 | passage complet, émulateur redémarré |
| 9, avec Internet | 16 | 15 sur 16 | après la correction des défauts n° 12 et 13 ; l'échec vient sans doute du défaut n° 15 |
| 10, avec Internet | 16 | 15 sur 16 | après la correction des défauts n° 14 et 15 ; l'échec concerne un autre cas, sa cause n'est pas trouvée |
| 11, avec Internet | 17 | 17 sur 17 | code gelé, après la correction du défaut n° 17 |
| 12, avec Internet | 17 | 16 sur 17 | avec les cartes et les propositions ; l'échec vient du défaut n° 18 |
| 13, avec Internet | 17 | 17 sur 17 | après la correction du défaut n° 18 |

### L'échec du passage 5

Les quatre cas échouaient avec la même erreur, `Failed host lookup: 'tile.openstreetmap.org'`. L'app marchait et aucune vérification du parcours n'avait échoué. Mais le cadre de test compte toute erreur comme un échec, même une image de carte absente.

L'émulateur joignait encore une adresse IP publique, mais ne résolvait plus aucun nom. Il était allumé depuis 14 h 51 et le Wi-Fi du PC s'était reconnecté plusieurs fois depuis. Après un redémarrage de l'émulateur, les noms étaient de nouveau trouvés, sans rien changer sur le PC. L'émulateur gardait donc, selon toute vraisemblance, le DNS de l'ancienne connexion.

Les tests ignorent maintenant les erreurs de chargement des tuiles OpenStreetMap, et seulement celles-là. Pour le vérifier, une autre image en erreur et une exception ajoutées exprès sur l'émulateur font bien échouer leur cas. Trois tests lancés par la CI contrôlent aussi ce filtre (`mobile/test/e2e/tuiles_test.dart`). Sans fond de carte, le tracé, le taxi et les boutons restent visibles, et le test du parcours complet le contrôle.

### L'échec du passage 9

Le cas « client absent » a échoué à sa dernière étape. Le bouton ABSENT était apparu, la réservation était passée à `NON_PRESENTE` et la place était rendue. Le test ferme ensuite le service et ouvre l'historique du chauffeur. À ce moment, l'app est revenue sur l'écran « En service », alors que le service était bien fermé en base.

J'ai relancé ce cas seul trois fois de suite. Il a réussi les trois fois, en 145 s, 141 s et 141 s.

Un essai à part, avec une API simulée, donne le même écran : une relecture du service part juste avant la fermeture, sa réponse arrive juste après, et l'app reprend cet ancien état. C'est l'explication la plus probable, mais je n'ai pas la trace réseau du passage 9 pour la confirmer.

Après la correction du défaut n° 15, j'ai relancé ce cas cinq fois. Il a réussi 5 fois sur 5, en 153 s, 142 s, 141 s, 143 s et 140 s. Il a aussi réussi au passage 10.

### L'échec du passage 10

Le cas « taxi perdu, annulation à 180 s » a échoué à l'étape de 60 s. Le premier message (20 s) était bien affiché. Le journal de l'API montre que le serveur a traité l'avertissement de 60 s à 17:33:43, mais l'app ne l'a pas affiché. Le test a abandonné environ 27 s plus tard, donc il n'a pas vérifié l'annulation à 180 s.

L'app se croyait toujours connectée. L'événement s'est peut-être perdu entre le serveur et l'app, mais je n'ai pas de trace réseau de ce passage pour le prouver. La cause reste donc inconnue.

J'ai ensuite relancé cinq fois, dans le même ordre, ce cas et celui qui le précède, avec la trace WebSocket du serveur. Les deux ont réussi 5 fois sur 5 et l'échec ne s'est pas reproduit. Ces relances ont servi au diagnostic : le résultat du passage 10 reste 15 sur 16.

### Les autres suites au passage 10

| Suite | Résultat |
|---|---|
| Tests Flutter | 178 sur 178, analyse et format sans erreur |
| API, tests unitaires | 383 sur 383 |
| API, tests d'intégration | 283 sur 283 |
| Concurrence sur la dernière place (ENF-01) | 100 essais de 50 clients, 0 surréservation |
| Back-office | 68 sur 68 |
| ESLint, Prettier, TypeScript | sans erreur |

### Après le passage 10

Pendant une répétition de la démo, le 26/12, l'app client est restée sur « À bord » alors que la course était terminée en base (défaut n° 17). Un test avec une API simulée reproduit cet écran : l'événement de fin de course arrive avant la réponse à « Je descends ici », et l'app reprend l'état de cette réponse, plus ancien.

L'app ignore maintenant une version de la réservation moins avancée que celle qu'elle connaît. La règle vaut aussi pour la relecture après une reconnexion et pour une réservation annulée. Les trois tests échouaient avant la correction.

| Vérification après la correction | Résultat |
|---|---|
| Tests Flutter | 187 sur 187, analyse et format sans erreur |
| Parcours complet du client sur l'émulateur | réussi |
| « Je descends ici » dès la montée, sur l'émulateur | 5 essais réussis sur 5 |

Le dernier cas a été ajouté à la suite, qui passe de 16 à 17 cas. Les cinq essais montrent que l'écran de fin s'affiche, mais ils ne forcent pas l'ordre d'arrivée des messages : c'est le test avec l'API simulée qui le fait.

### Le passage 11, sur le code gelé

Toutes les suites ont été lancées une seule fois, le 26/12/2026 de 20 h 09 à 20 h 35, sur le commit `68328cd`. Aucun fichier n'a été modifié pendant ce passage et aucun cas n'a dû être relancé.

| Suite | Résultat |
|---|---|
| API, tests unitaires | 383 sur 383 |
| API, tests d'intégration | 283 sur 283 |
| Concurrence sur la dernière place (ENF-01) | 100 essais de 50 clients, 0 surréservation |
| Back-office | 68 sur 68 |
| Tests Flutter | 187 sur 187, analyse et format sans erreur |
| ESLint, Prettier, TypeScript | sans erreur |
| Bout en bout, app client | 12 sur 12 |
| Bout en bout, app chauffeur | 5 sur 5 |

Le cas « taxi perdu », en échec au passage 10, a réussi cette fois. Un seul passage ne suffit pas à dire que le défaut n° 16 a disparu : sa cause n'est toujours pas connue.

### Les passages 12 et 13, avec les cartes et les propositions

Ils datent du 30/12/2026, sur la branche `feat/cartes-et-propositions`. Les 17 cas n'ont pas changé : ils vérifient que les parcours d'avant marchent encore.

Au passage 12, le cas « coupure réseau du chauffeur » a échoué à sa dernière étape. La dépose était bien partie à la reconnexion, mais le message « Dépose confirmée » cachait le bouton « Fin de service », et l'appui long est tombé sur le message. La carte ajoutée à l'écran « En route » avait poussé ce bouton vers le bas. Les messages de cet écran s'affichent maintenant en haut. J'ai ensuite relancé les 17 cas au complet.

Les propositions ne font pas partie de ces 17 cas. Elles sont couvertes par les tests de l'API et des apps, et par les répétitions sur l'émulateur (`resultats-7.md`).

## 5. Défauts trouvés

| N° | Défaut | Suite donnée |
|---|---|---|
| 10 | Le champ destination perdait le focus et ses suggestions quand la position GPS arrivait pendant la saisie. | corrigé, avec un test qui échouait avant |
| 11 | Pour un taxi perdu, l'app affichait un message à 20 s, mais rien de plus à 60 s, contrairement à RM-18. | corrigé : second message à 60 s, avec un test qui échouait avant |
| 12 | Si l'app du client se reconnecte alors que le taxi est toujours perdu, les deux messages disparaissent. À la connexion, le serveur renvoie la dernière position connue, et l'app la prend pour une nouvelle. L'annulation à 180 s ne dépend pas de l'app : c'est le serveur qui la décide. | corrigé : le serveur renvoie l'avertissement en cours après la position, et l'app ne l'efface que pour une position plus récente. Des tests échouaient avant. |
| 13 | Quand une connexion ouverte est coupée pendant l'envoi, l'app peut afficher un texte technique (« Erreur réseau : HttpException… »). La demande n'est pas perdue. | corrigé : « Serveur injoignable. Vérifiez votre connexion et réessayez. » D'autres textes techniques possibles ont été remplacés. Des tests échouaient avant. |
| 14 | Dans l'app chauffeur, si le jeton d'accès expire et que le réseau coupe pendant son renouvellement, un DÉPOSÉ n'est pas gardé en file et n'est donc pas renvoyé. | corrigé : il ne sort de la file que si le serveur l'accepte ou le refuse définitivement (400, 404 ou 409). Un second blocage a été trouvé au même endroit : après un renouvellement réussi, un refus du serveur bloquait les erreurs suivantes. Des tests échouaient avant. |
| 15 | Dans l'app chauffeur, une réponse du serveur arrivée en retard peut rouvrir l'écran « En service » après la fin du service. | corrigé : une réponse demandée avant l'ouverture ou la fin d'un service est ignorée. Des tests échouaient avant. |
| 16 | Dans l'app client, le message de 60 s ne s'est pas affiché une fois (passage 10), alors que le serveur l'avait traité. | non corrigé, cause inconnue, non reproduit en cinq relances ni au passage 11. L'annulation à 180 s est décidée par le serveur et ne dépend pas de ce message. |
| 17 | Dans l'app client, l'écran peut rester sur « À bord » après la fin de la course, si la réponse à « Je descends ici » arrive après l'événement de fin. | corrigé : une version moins avancée que l'état connu est ignorée. Des tests échouaient avant. |
| 18 | Dans l'app chauffeur, le message « Dépose confirmée » cachait le bouton « Fin de service » pendant 4 s, depuis l'ajout de la carte. | corrigé : les messages de l'écran « En route » s'affichent en haut, avec un test. |

## 6. Limites

- Les mesures viennent d'un émulateur, avec un réseau simulé par un relais. Elles ne remplacent pas un essai sur téléphone, en 4G, dans un taxi.
- Le cas « réouverture » recrée l'app entière dans le même processus et garde la session enregistrée. Il ne tue pas le processus Android.
- Une seule app tourne à la fois. L'autre rôle est joué par un script qui passe par l'API.
- Le GPS est simulé et OSRM est coupé : l'ETA suit le tracé de la ligne.
- L'app n'accuse pas réception des avertissements de taxi perdu. Si l'un d'eux se perd, le serveur ne le renvoie qu'à la reconnexion suivante.
- Seul DÉPOSÉ est gardé en file. Si À BORD ou ABSENT échoue, l'app affiche l'erreur et le chauffeur doit appuyer de nouveau. Le serveur ne compte pas l'action deux fois.
- Si le jeton est renouvelé mais que la réponse se perd, l'ancien jeton n'est plus valable et le chauffeur doit se reconnecter. Ses déposes en attente restent sur le téléphone et repartent quand il se reconnecte.
- Firebase est coupé, donc les notifications push ne sont pas testées ici.
- La CI ne lance pas ces parcours, car elle n'a pas d'émulateur. Elle analyse leur code et lance les tests de la protection et du filtre.
