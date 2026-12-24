# Résultats des tests de bout en bout sur émulateur

Ces tests ont été écrits et lancés les 23 et 24/12/2026 sur la branche `test/bout-en-bout`. Ils pilotent les vraies apps Flutter, avec leurs vrais écrans, contre une vraie API. Les tests précédents vérifiaient l'API sans app, ou les écrans avec une API simulée. Ici, un même essai va de l'écran jusqu'à la base de données.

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

Cette protection a ses propres tests, lancés par la CI (`garde-e2e.spec.ts` et `garde_test.dart`). Le nombre de lignes de chaque table de la base de développement est le même avant et après les quatre derniers passages.

## 3. Cas testés

Résultats des trois derniers passages :

| Cas | App | Passage 7, sans Internet | Passage 8, avec Internet | Passage 9, avec Internet |
|---|---|---|---|---|
| Parcours complet, de la recherche à la note | client | réussi, 126 s | réussi, 121 s | réussi, 121 s |
| Annulation avant l'acceptation (RM-08) | client | réussi, 14 s | réussi, 15 s | réussi, 13 s |
| Annulation après l'acceptation (RM-08, EF-34) | client | réussi, 12 s | réussi, 10 s | réussi, 10 s |
| Coupure réseau : la montée est rattrapée au retour | client | réussi, 13 s | réussi, 12 s | réussi, 13 s |
| Expiration après 30 s (RM-04) | client | réussi, 40 s | réussi, 40 s | réussi, 39 s |
| Réponse perdue : l'app retrouve sa demande | client | réussi, 11 s | réussi, 12 s | réussi, 11 s |
| Réponse perdue, puis nouvel appui | client | réussi, 12 s | réussi, 11 s | réussi, 10 s |
| Demande jamais partie, puis nouvel appui | client | réussi, 19 s | réussi, 11 s | réussi, 10 s |
| Taxi retrouvé après 60 s : les avertissements disparaissent | client | réussi, 76 s | réussi, 92 s | réussi, 70 s |
| Taxi perdu : les messages restent après une reconnexion et une réouverture (n° 12) | client | pas encore écrit | pas encore écrit | réussi, 80 s |
| Taxi perdu : messages à 20 s et 60 s, annulation à 180 s (RM-18) | client | réussi, 190 s | réussi, 189 s | réussi, 188 s |
| Parcours complet, du début à la fin du service | chauffeur | réussi, 129 s | réussi, 127 s | réussi, 126 s |
| Demande expirée : elle quitte l'écran | chauffeur | réussi, 43 s | réussi, 41 s | réussi, 40 s |
| Annulation par le client : la place revient | chauffeur | réussi, 13 s | réussi, 11 s | réussi, 11 s |
| Client absent : bouton ABSENT après 2 min (RM-07) | chauffeur | réussi, 140 s | réussi, 137 s | échec, 167 s |
| Coupure réseau : DÉPOSÉ part à la reconnexion | chauffeur | réussi, 54 s | réussi, 34 s | réussi, 34 s |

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

### L'échec du passage 5

Les quatre cas échouaient avec la même erreur, `Failed host lookup: 'tile.openstreetmap.org'`. L'app marchait et aucune vérification du parcours n'avait échoué. Mais le cadre de test compte toute erreur comme un échec, même une image de carte absente.

L'émulateur joignait encore une adresse IP publique, mais ne résolvait plus aucun nom. Il était allumé depuis 14 h 51 et le Wi-Fi du PC s'était reconnecté plusieurs fois depuis. Après un redémarrage de l'émulateur, les noms étaient de nouveau trouvés, sans rien changer sur le PC. L'émulateur gardait donc, selon toute vraisemblance, le DNS de l'ancienne connexion.

Les tests ignorent maintenant les erreurs de chargement des tuiles OpenStreetMap, et seulement celles-là. Pour le vérifier, une autre image en erreur et une exception ajoutées exprès sur l'émulateur font bien échouer leur cas. Trois tests lancés par la CI contrôlent aussi ce filtre (`mobile/test/e2e/tuiles_test.dart`). Sans fond de carte, le tracé, le taxi et les boutons restent visibles, et le test du parcours complet le contrôle.

### L'échec du passage 9

Le cas « client absent » a échoué à sa dernière étape. Le bouton ABSENT était apparu, la réservation était passée à `NON_PRESENTE` et la place était rendue. Le test ferme ensuite le service et ouvre l'historique du chauffeur. À ce moment, l'app est revenue sur l'écran « En service », alors que le service était bien fermé en base.

J'ai relancé ce cas seul trois fois de suite. Il a réussi les trois fois, en 145 s, 141 s et 141 s.

Un essai à part, avec une API simulée, donne le même écran : une relecture du service part juste avant la fermeture, sa réponse arrive juste après, et l'app reprend cet ancien état. C'est l'explication la plus probable, mais je n'ai pas la trace réseau du passage 9 pour la confirmer.

## 5. Défauts trouvés

| N° | Défaut | Suite donnée |
|---|---|---|
| 10 | Le champ destination perdait le focus et ses suggestions quand la position GPS arrivait pendant la saisie. | corrigé, avec un test qui échouait avant |
| 11 | Pour un taxi perdu, l'app affichait un message à 20 s, mais rien de plus à 60 s, contrairement à RM-18. | corrigé : second message à 60 s, avec un test qui échouait avant |
| 12 | Si l'app du client se reconnecte alors que le taxi est toujours perdu, les deux messages disparaissent. À la connexion, le serveur renvoie la dernière position connue, et l'app la prend pour une nouvelle. L'annulation à 180 s ne dépend pas de l'app : c'est le serveur qui la décide. | corrigé : le serveur renvoie l'avertissement en cours après la position, et l'app ne l'efface que pour une position plus récente. Des tests échouaient avant. |
| 13 | Quand une connexion ouverte est coupée pendant l'envoi, l'app peut afficher un texte technique (« Erreur réseau : HttpException… »). La demande n'est pas perdue. | corrigé : « Serveur injoignable. Vérifiez votre connexion et réessayez. » D'autres textes techniques possibles ont été remplacés. Des tests échouaient avant. |
| 14 | Dans l'app chauffeur, si le jeton d'accès expire et que le réseau coupe pendant son renouvellement, un DÉPOSÉ n'est pas gardé en file et n'est donc pas renvoyé. | non corrigé, reproduit par un essai à part |
| 15 | Dans l'app chauffeur, une réponse du serveur arrivée en retard peut rouvrir l'écran « En service » après la fin du service. | non corrigé, reproduit par un essai à part |

## 6. Limites

- Les mesures viennent d'un émulateur, avec un réseau simulé par un relais. Elles ne remplacent pas un essai sur téléphone, en 4G, dans un taxi.
- Le cas « réouverture » recrée l'app entière dans le même processus et garde la session enregistrée. Il ne tue pas le processus Android.
- Une seule app tourne à la fois. L'autre rôle est joué par un script qui passe par l'API.
- Le GPS est simulé et OSRM est coupé : l'ETA suit le tracé de la ligne.
- Firebase est coupé, donc les notifications push ne sont pas testées ici.
- La CI ne lance pas ces parcours, car elle n'a pas d'émulateur. Elle analyse leur code et lance les tests de la protection et du filtre.
