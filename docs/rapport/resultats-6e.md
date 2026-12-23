# Résultats de la partie 6-E : prévision de la demande

La partie 6-E a été faite les 22 et 23/12/2026 sur la branche `feat/prevision-demande`. Le plan a été validé avec ses quatre décisions (D1 a à D4 a). Ce document couvre le modèle, son évaluation, le script qui écrit les prévisions et leur affichage dans le back-office (EF-45). Aucune dépendance n'a été ajoutée.

## 1. Ce qu'on prévoit

On prévoit le nombre de demandes de réservation par ligne et par heure. Une demande compte quelle que soit son issue, parce qu'un client refusé ou dont la demande a expiré voulait quand même un taxi. Une demande porte sur 1 à 3 places dans l'historique : le résultat est donc un nombre de demandes, pas un nombre de passagers. La migration 019 renomme la colonne `passagers_prevus` en `demandes_prevues` pour cette raison.

Les données viennent du mode historique du simulateur : 91 jours, du 21/09 au 20/12/2026, 4 lignes, environ 28 000 réservations par graine. Seuls les comptes de l'historique sont lus (préfixe `+212699911`).

Trois règles de comptage :

- une heure sans demande compte pour 0, alors qu'un simple regroupement en SQL l'oublierait ;
- de 01 h à 05 h aucun taxi n'est en service. Ces heures sont exclues, sinon des zéros faciles à prévoir feraient baisser l'erreur ;
- 00 h du 21/09 n'a pas été généré, parce que le premier service ouvre à 05 h. Ce créneau n'est pas un vrai zéro et il est exclu.

Il reste 20 créneaux par jour et par ligne.

## 2. Le modèle et les deux références

Le modèle est une régression de Poisson à lien logarithmique, avec 44 coefficients :

- 20 pour les heures des jours ouvrés ;
- 20 pour les heures des samedis, dimanches et jours fériés ;
- 1 pour l'écart entre le samedi et le dimanche ;
- 3 pour les écarts entre lignes, la première servant de référence.

La cible est un petit nombre entier dont la variance augmente avec la moyenne, ce que décrit la loi de Poisson. Une régression linéaire pourrait prévoir un nombre négatif. Un modèle plus lourd (forêt aléatoire, réseau de neurones) aurait demandé une bibliothèque et serait plus difficile à expliquer, pour 6 716 observations.

Les coefficients sont calculés par la méthode de Newton, écrite en TypeScript dans `backend/src/prevision/modele-poisson.ts`. Une régularisation très légère (0,001) garde une prévision finie et proche de 0 pour une heure qui n'a jamais eu de demande.

Le modèle est comparé à deux moyennes simples :

- référence 1 : moyenne par ligne, jour de la semaine et heure. Elle ne connaît pas les jours fériés ;
- référence 2 : moyenne par ligne, type de jour (ouvré, samedi, dimanche ou férié) et heure.

La forme du modèle a été choisie en connaissant les règles du simulateur : un profil par heure, un facteur pour le samedi, un autre pour les dimanches et les jours fériés. Le modèle ne lit pas ces taux, mais il retrouve surtout des règles écrites par nous. Ses résultats ne disent rien de la demande réelle à Rabat.

## 3. Méthode d'évaluation

La mesure est la MAE, l'écart absolu moyen entre la demande prévue et la demande observée, en demandes par heure et par ligne. L'apprentissage s'arrête toujours avant le premier jour du test.

| Test | Apprentissage | Semaine testée | Créneaux appris | Créneaux testés |
|---|---|---|---|---|
| Principal | 21/09 au 13/12 | 14/12 au 20/12 | 6 716 | 560 |
| Second, avec un jour férié | 21/09 au 15/11 | 16/11 au 22/11 (18/11 férié) | 4 476 | 560 |

L'évaluation est refaite sur 10 graines, de 42 à 51, fixées avant de voir les résultats. Aucune n'a été retirée.

Les tableaux ont deux colonnes de plus, « Taux vrai » et « Médiane ». Elles donnent l'erreur minimale possible. Même en connaissant le taux exact du simulateur, on ne peut pas deviner un tirage au hasard : l'erreur ne descend pas à 0. La MAE est minimale quand on prévoit la médiane de la loi de Poisson, et non sa moyenne, d'où les deux colonnes. C'est un minimum en moyenne sur beaucoup de tirages. Ce calcul n'est possible que parce que les données sont simulées ; avec de vraies réservations, le taux exact serait inconnu.

## 4. Test principal (14/12 au 20/12)

| MAE sur 10 graines | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| Moyenne | 1,456 | 1,515 | 1,474 | 1,445 | 1,411 |
| Minimum | 1,372 | 1,416 | 1,396 | 1,358 | 1,343 |
| Maximum | 1,516 | 1,576 | 1,539 | 1,513 | 1,471 |

Le modèle fait mieux que la référence 1 sur les 10 graines (3,9 % d'erreur en moins en moyenne). Contre la référence 2, le gain moyen est de 1,2 % et le modèle perd sur 2 graines, 46 et 47. Il est à 0,011 du taux vrai : il ne reste presque rien à gagner sur ces données.

| Graine | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| 42 | 1,464 | 1,535 | 1,478 | 1,451 | 1,391 |
| 43 | 1,448 | 1,517 | 1,479 | 1,433 | 1,416 |
| 44 | 1,489 | 1,576 | 1,517 | 1,478 | 1,445 |
| 45 | 1,372 | 1,416 | 1,396 | 1,358 | 1,343 |
| 46 | 1,428 | 1,480 | 1,425 | 1,416 | 1,371 |
| 47 | 1,415 | 1,476 | 1,414 | 1,405 | 1,384 |
| 48 | 1,485 | 1,545 | 1,493 | 1,466 | 1,427 |
| 49 | 1,447 | 1,498 | 1,464 | 1,440 | 1,402 |
| 50 | 1,499 | 1,574 | 1,539 | 1,488 | 1,461 |
| 51 | 1,516 | 1,529 | 1,532 | 1,513 | 1,471 |

## 5. Second test (16/11 au 22/11, avec le férié du 18/11)

| MAE sur 10 graines | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| Moyenne | 1,345 | 1,819 | 1,373 | 1,332 | 1,299 |
| Minimum | 1,287 | 1,711 | 1,300 | 1,270 | 1,241 |
| Maximum | 1,426 | 1,918 | 1,474 | 1,413 | 1,375 |

La référence 1 prévoit un mercredi normal pour le 18/11 et son erreur monte à 1,819. Le modèle fait 26 % de moins et gagne sur les 10 graines. Contre la référence 2, qui connaît les jours fériés, il gagne aussi sur les 10 graines, avec 2,0 % d'erreur en moins. L'essentiel du gain vient donc du type de jour, pas de la régression.

| Graine | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| 42 | 1,390 | 1,882 | 1,401 | 1,376 | 1,327 |
| 43 | 1,301 | 1,765 | 1,318 | 1,291 | 1,248 |
| 44 | 1,349 | 1,842 | 1,377 | 1,344 | 1,289 |
| 45 | 1,348 | 1,798 | 1,369 | 1,328 | 1,318 |
| 46 | 1,388 | 1,847 | 1,406 | 1,373 | 1,354 |
| 47 | 1,336 | 1,851 | 1,396 | 1,316 | 1,298 |
| 48 | 1,426 | 1,918 | 1,474 | 1,413 | 1,375 |
| 49 | 1,299 | 1,778 | 1,334 | 1,286 | 1,241 |
| 50 | 1,328 | 1,801 | 1,353 | 1,322 | 1,296 |
| 51 | 1,287 | 1,711 | 1,300 | 1,270 | 1,248 |

## 6. Détail de la graine 42

### Test principal, par ligne

| Ligne | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| Agdal → Hay Riad | 1,585 | 1,665 | 1,607 | 1,569 | 1,507 |
| Bab Chellah → Hay Riad | 1,409 | 1,409 | 1,416 | 1,393 | 1,336 |
| Hay Riad → Agdal | 1,360 | 1,431 | 1,379 | 1,356 | 1,257 |
| Hay Riad → Bab Chellah | 1,501 | 1,635 | 1,509 | 1,486 | 1,464 |

### Test principal, par heure

| Heure | Demandes par créneau | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- | --- |
| 00 h | 0,214 | 0,451 | 0,483 | 0,444 | 0,443 | 0,214 |
| 05 h | 0,321 | 0,520 | 0,512 | 0,522 | 0,500 | 0,321 |
| 06 h | 3,143 | 1,543 | 1,571 | 1,513 | 1,514 | 1,429 |
| 07 h | 6,786 | 2,013 | 2,190 | 2,035 | 2,000 | 2,000 |
| 08 h | 9,250 | 1,740 | 1,866 | 1,768 | 1,707 | 1,750 |
| 09 h | 5,464 | 2,554 | 2,515 | 2,587 | 2,579 | 2,464 |
| 10 h | 3,536 | 1,441 | 1,455 | 1,402 | 1,421 | 1,393 |
| 11 h | 3,179 | 1,704 | 1,750 | 1,752 | 1,679 | 1,679 |
| 12 h | 3,714 | 1,102 | 1,134 | 1,164 | 1,057 | 1,071 |
| 13 h | 3,536 | 1,573 | 1,696 | 1,601 | 1,564 | 1,536 |
| 14 h | 3,786 | 1,563 | 1,568 | 1,596 | 1,543 | 1,571 |
| 15 h | 3,679 | 1,639 | 1,679 | 1,631 | 1,636 | 1,607 |
| 16 h | 3,464 | 1,455 | 1,685 | 1,511 | 1,436 | 1,464 |
| 17 h | 6,286 | 1,357 | 1,652 | 1,380 | 1,329 | 1,357 |
| 18 h | 9,143 | 2,811 | 2,976 | 2,819 | 2,800 | 2,786 |
| 19 h | 5,500 | 1,994 | 2,098 | 2,041 | 1,957 | 1,929 |
| 20 h | 3,607 | 1,476 | 1,574 | 1,551 | 1,493 | 1,393 |
| 21 h | 3,393 | 1,358 | 1,363 | 1,304 | 1,350 | 1,393 |
| 22 h | 0,286 | 0,535 | 0,506 | 0,501 | 0,521 | 0,286 |
| 23 h | 0,179 | 0,443 | 0,423 | 0,436 | 0,486 | 0,179 |

Le modèle fait moins bien que la référence 2 sur 7 heures sur 20 (00 h, 06 h, 10 h, 15 h, 21 h, 22 h et 23 h). Chaque heure ne compte que 28 créneaux, donc ces écarts sont surtout du hasard. L'erreur est plus forte aux heures de pointe parce que la demande y est plus élevée. La nuit, prévoir 0 donnerait une MAE plus basse que la moyenne attendue ; on garde la moyenne, plus utile pour savoir combien de taxis envoyer.

### Second test, par ligne

| Ligne | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- |
| Agdal → Hay Riad | 1,444 | 1,908 | 1,508 | 1,431 | 1,379 |
| Bab Chellah → Hay Riad | 1,333 | 1,913 | 1,305 | 1,331 | 1,236 |
| Hay Riad → Agdal | 1,373 | 1,894 | 1,386 | 1,351 | 1,364 |
| Hay Riad → Bab Chellah | 1,411 | 1,813 | 1,406 | 1,389 | 1,329 |

Ici le modèle perd contre la référence 2 sur deux lignes : Bab Chellah → Hay Riad et Hay Riad → Bab Chellah.

### Second test, par heure

| Heure | Demandes par créneau | Modèle | Réf. 1 (jour de semaine) | Réf. 2 (type de jour) | Taux vrai | Médiane |
| --- | --- | --- | --- | --- | --- | --- |
| 00 h | 0,286 | 0,477 | 0,452 | 0,454 | 0,486 | 0,286 |
| 05 h | 0,679 | 0,648 | 0,696 | 0,612 | 0,643 | 0,679 |
| 06 h | 3,000 | 1,132 | 1,348 | 1,218 | 1,086 | 1,071 |
| 07 h | 5,893 | 2,174 | 3,134 | 2,230 | 2,136 | 2,036 |
| 08 h | 7,714 | 2,211 | 3,580 | 2,162 | 2,186 | 2,143 |
| 09 h | 6,357 | 2,110 | 3,049 | 2,123 | 2,043 | 2,000 |
| 10 h | 3,286 | 1,666 | 1,848 | 1,727 | 1,671 | 1,714 |
| 11 h | 3,000 | 1,380 | 1,781 | 1,420 | 1,329 | 1,286 |
| 12 h | 2,786 | 1,206 | 1,696 | 1,256 | 1,114 | 1,000 |
| 13 h | 3,214 | 1,305 | 1,629 | 1,272 | 1,243 | 1,286 |
| 14 h | 2,643 | 1,281 | 1,379 | 1,283 | 1,286 | 1,214 |
| 15 h | 3,357 | 1,386 | 1,433 | 1,402 | 1,314 | 1,429 |
| 16 h | 2,714 | 1,113 | 1,317 | 1,070 | 1,157 | 1,000 |
| 17 h | 4,821 | 2,097 | 3,188 | 2,072 | 2,164 | 2,036 |
| 18 h | 7,536 | 2,233 | 4,004 | 2,192 | 2,221 | 2,250 |
| 19 h | 5,000 | 1,636 | 2,714 | 1,730 | 1,600 | 1,571 |
| 20 h | 3,214 | 1,624 | 1,929 | 1,660 | 1,643 | 1,571 |
| 21 h | 2,929 | 1,162 | 1,473 | 1,198 | 1,200 | 1,143 |
| 22 h | 0,500 | 0,536 | 0,527 | 0,530 | 0,529 | 0,500 |
| 23 h | 0,321 | 0,432 | 0,460 | 0,416 | 0,464 | 0,321 |

Le modèle perd contre la référence 2 sur 9 heures sur 20 (00 h, 05 h, 08 h, 13 h, 16 h, 17 h, 18 h, 22 h et 23 h).

## 7. Écriture des prévisions

`npm run prevision` lit l'historique, évalue le modèle sur les 7 derniers jours complets, puis écrit dans `prevision_demande` :

- les prévisions de ces 7 jours, faites par le modèle qui ne les a pas vus ;
- celles des 7 jours suivants, faites par le modèle réentraîné sur tout l'historique.

Les deux références sont écrites à côté, chacune avec sa propre valeur de `version_modele`. Cela fait 1 120 lignes par version. Le script supprime les anciennes prévisions et insère les nouvelles dans la même transaction. La migration 019 ajoute une contrainte unique (ligne, créneau, version), qui refuse un doublon même si deux lancements se croisent.

Sans historique, le script affiche la commande à lancer, s'arrête avec le code 1 et n'efface rien.

| Test automatique | Résultat attendu |
|---|---|
| Données exactes, coefficients connus | les 44 coefficients retrouvés à 0,0001 près |
| Tirages de Poisson, coefficients connus | chaque coefficient à moins de 4 écarts-types |
| Heure jamais demandée | prévision finie, entre 0 et 0,001 |
| Créneau sans demande | compté comme 0 |
| Jour férié en semaine | la référence 1 prévoit un mercredi, la référence 2 un dimanche |
| Demandes du test remplacées par 99 | aucune prévision ne change |
| Script lancé deux fois | même nombre de lignes, aucun doublon |
| Compte hors du préfixe | ignoré |
| Base sans historique | message, code 1, rien d'effacé |
| Échec pendant l'écriture | les anciennes prévisions restent |

## 8. Affichage dans le back-office

La page Statistiques a une section « Prévision de la demande », réservée à l'administrateur comme le reste de la page. Elle est séparée des autres statistiques, qui comptent toutes les réservations de la période choisie. La prévision ne porte que sur l'historique simulé : la demande réelle affichée en face vient donc des mêmes comptes, zéros compris.

La section montre :

- la MAE du modèle et des deux références, pour toutes les lignes puis ligne par ligne, avec l'écart en pourcentage ;
- la semaine de test, avec la demande réelle et la demande prévue par heure, pour un jour ou pour la semaine entière ;
- les 7 jours suivants, marqués « prévision », sans demande réelle.

Le serveur recalcule les MAE depuis la base, avec les mêmes fonctions que le script. La mention « données simulées » reste affichée pendant le chargement, en cas d'erreur et quand il n'y a pas de prévision. Dans ce dernier cas, la page donne les commandes à lancer.

| Graine 42, test principal | Modèle | Réf. 1 (jour de semaine) | Écart | Réf. 2 (type de jour) | Écart |
| --- | --- | --- | --- | --- | --- |
| Toutes les lignes | 1,464 | 1,535 | -4,6 % | 1,478 | -1,0 % |
| Agdal → Hay Riad | 1,585 | 1,665 | -4,8 % | 1,607 | -1,4 % |
| Bab Chellah → Hay Riad | 1,409 | 1,409 | 0,0 % (égalité) | 1,416 | -0,5 % |
| Hay Riad → Agdal | 1,360 | 1,431 | -5,0 % | 1,379 | -1,4 % |
| Hay Riad → Bab Chellah | 1,501 | 1,635 | -8,2 % | 1,509 | -0,5 % |

Sur la ligne Bab Chellah → Hay Riad, le modèle fait seulement jeu égal avec la moyenne par jour de semaine.

## 9. Limites

Sur la prévision :

- les données sont simulées. Les pointes et les facteurs du samedi, du dimanche et des jours fériés sont des hypothèses, pas des résultats de terrain ;
- le simulateur donne les mêmes taux aux 4 lignes. Les différences entre lignes dans les tableaux viennent du hasard ;
- les 7 jours après l'historique n'ont pas de demande réelle, donc leur erreur ne peut pas être mesurée ;
- les fêtes religieuses ne sont pas dans la liste des jours fériés du simulateur ;
- pour un samedi férié, le simulateur applique les deux réductions, alors que le modèle le traite comme un dimanche. C'est le cas du 31/10, présent dans l'apprentissage ;
- la météo n'est pas utilisée ;
- la graine n'est pas enregistrée dans la base. La page précise que ses chiffres correspondent à la graine 42 si l'historique a été généré avec la commande du README, mais elle ne peut pas le vérifier ;
- si l'historique est régénéré avec les mêmes dates et une autre graine, la page ne voit pas que les prévisions sont anciennes. Il faut relancer `npm run prevision` après chaque nouvel historique.

Sur la page de confidentialité, revue dans la même partie :

- les comptes existants n'ont pas reçu de nouvelle demande de consentement après les deux changements du texte (versions du 23/12/2026 et du 23/12/2026 (2)). La version acceptée est enregistrée à l'inscription seulement. Les comptes de chauffeur, créés par l'administrateur, n'ont pas de consentement enregistré ;
- les durées de 24 mois (réservations) et 30 jours (journaux) sont un objectif pour une mise en production. Aucun programme ne les applique aujourd'hui, et la page ne les annonce plus : elle dit qu'aucune suppression automatique n'est programmée. Il faudrait écrire une tâche de purge et limiter la durée des journaux ;
- l'envoi de SMS est simulé : pour la démonstration, le message est écrit dans les journaux du serveur, avec le numéro et le mot de passe temporaire. Il faudra le remplacer par un vrai fournisseur avant une mise en production ;
- Redis écrit un journal sur disque (AOF). Une position effacée peut y rester jusqu'à la réécriture du fichier ;
- l'API envoyait au chauffeur, à l'administrateur et au support les points exacts de départ et de destination du client, alors qu'aucun de leurs écrans ne les affiche. C'est corrigé : ils reçoivent seulement les points de montée et de descente sur le tracé, sans les distances de marche. Les points exacts restent enregistrés dans la base de données et ne sont renvoyés qu'au client.

## 10. Conclusion

L'écart entre le modèle et la moyenne par type de jour est faible. Au test principal, le modèle fait 1,2 % d'erreur en moins en moyenne et perd sur 2 graines sur 10. Au second test, il fait 2,0 % d'erreur en moins et ne perd sur aucune graine.

Le progrès vient surtout du calendrier. Au test principal, la MAE passe de 1,515 à 1,474 quand on remplace le jour de la semaine par le type de jour, puis à 1,456 avec le modèle. Pour la semaine du 18/11, elle passe de 1,819 à 1,373, puis à 1,345. Dans les deux cas, la plus grande partie du gain est obtenue avant la régression, avec une simple moyenne qui connaît les samedis, les dimanches et les jours fériés.

L'intérêt du modèle est d'arriver au même niveau avec 44 coefficients au lieu de 240 moyennes (4 lignes × 3 types de jour × 20 heures). La moyenne par jour de semaine en demande 560 (4 × 7 × 20). Cette forme à 44 coefficients a été choisie en connaissant le simulateur, qui donne le même profil horaire aux 4 lignes. Avec de vraies réservations, il faudrait d'abord vérifier que les lignes se ressemblent, puis refaire la comparaison avec les deux moyennes.
