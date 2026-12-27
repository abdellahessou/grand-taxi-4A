# Back-office (partie 5D)

Application React (Vite, TypeScript) pour l'administrateur et le support, en français. Le menu est
groupé par thème ; sous 820 px de large, il s'ouvre avec un bouton. Un tableau de moins de 600 px
de large montre une carte par ligne. Les couleurs sont celles des applications mobiles, en variables dans
`src/styles.css`. La police Inter est servie avec le site, sans appel à Google (licence :
`src/assets/inter/OFL.txt`). Pas de bibliothèque de composants : ceux du projet sont dans
`src/commun/`. Chauffeurs, Signalements et Lignes ont la même mise en page (`ListeDetail.tsx`) : liste à
gauche, détail à droite ; sans la place pour deux colonnes, le détail s'ouvre après un appui, avec un
retour à la liste.

## Lancer

Avec Docker, depuis la racine du dépôt : `docker compose up -d --build`, puis
http://localhost:8080. nginx sert le build et relaie `/api` vers le backend (D2 a).

En développement, avec l'API lancée sur le port 3000 :

```powershell
npm install
npm run dev      # http://localhost:5590, /api relayé vers http://localhost:3000
```

Un compte se crée depuis `backend/` : `npm run creer:admin -- ADMIN` ou `-- SUPPORT` (téléphone et
mot de passe dans `.env`, jamais dans Git). Un compte CLIENT ou CHAUFFEUR est refusé, et son
refresh token est révoqué aussitôt.

## Écrans et rôles

| Écran | ADMIN | SUPPORT | Réf. |
|---|---|---|---|
| Chauffeurs : recherche, filtre par statut, dossier à droite de la liste ; validation du chauffeur, du véhicule et de l'agrément, refus avec confirmation | oui | | EF-27 |
| Carte en direct (6-D) : taxis en service, état, places libres, ancienneté de la position ; filtre par ligne, compteur par état, taxis à surveiller d'abord, pause, fiche du taxi | oui | | EF-70, RM-25 |
| Lignes et villes : carte OpenStreetMap, import GeoJSON, désactivation avec confirmation ; fiche d'une ligne (6-B) : tarifs et historique, renommage de la ligne et des arrêts, suppression, export GeoJSON, lien vers les statistiques | oui | | EF-28, EF-72, EF-80 à EF-83 |
| Échéances (6-A) : permis et agréments expirés ou à moins de 30 jours de leur fin, compteurs, filtre par type, recherche | oui | | EF-54, RM-22 |
| Paramètres : seuils bornés, curseur et champ liés, dernière modification (qui, quand) | oui | | EF-29 |
| Statistiques : chiffres clés, demandes par heure, résultat des demandes par ligne (graphique et tableau) | oui | | EF-30 |
| Prévision de la demande (6-E), dans la page Statistiques : courbe de la semaine de test (demande simulée et prévision) ou des 7 jours suivants, choix du jour, tableau par heure, MAE du modèle et des deux références | oui | | EF-45 |
| Signalements : filtre par statut avec compteurs, client et chauffeur, historique de la course, suspension avec confirmation, traité ou classé | oui | oui | EF-31 |
| Comptes : recherche par nom ou téléphone, filtres par type et par état avec compteurs, suspension avec confirmation, mot de passe temporaire | oui | oui | EF-32 |
| Évaluations : moyenne et répartition des notes visibles, filtres par état, par note et par téléphone, masquer ou réafficher | oui | oui | EF-33 |
| Annulations répétées (seuil réglable, en hypothèse), suspension avec confirmation | oui | oui | EF-34 |
| Mon profil (6-B) : téléphone, rôle, date de création, mot de passe, déconnexion | oui | oui | EF-78 |

Le menu suit le rôle, mais la sécurité reste dans l'API : une route hors du rôle répond 403.
Les heures affichées sont celles de Rabat, c'est-à-dire UTC depuis le 20/09/2026.

## Session (D3 a)

- Le jeton d'accès reste en mémoire ; seul le refresh token va dans `sessionStorage`. Il survit
  à un rechargement et disparaît à la fermeture de l'onglet.
- Un 401 déclenche un seul rafraîchissement, partagé par les requêtes en attente. S'il échoue
  (compte suspendu, session révoquée), l'écran de connexion revient.
- nginx envoie une CSP stricte : scripts et appels réseau de la même origine seulement, images
  des tuiles OpenStreetMap, styles en ligne permis pour Leaflet et recharts.

## Vérifier

```powershell
npm run lint
npm test         # Vitest + Testing Library, API simulée (aucun serveur)
npm run build    # typage puis build Vite dans dist/
```

Les tests injectent un `fetch` simulé (`src/test/api-simulee.ts`, D6 a) : un seul
rafraîchissement pour trois 401 simultanés, compte CLIENT refusé, session perdue, message
d'erreur de l'API, menu selon le rôle, validation d'un dossier chauffeur, bornes et dernière
modification d'un paramètre, créneau 08h, recherche de comptes (filtres envoyés à l'API, réponse en
retard ignorée), carte d'une ligne, signalement traité avec
l'historique de la course, suspension (pas d'ADMIN, pas soi-même), masquage d'une évaluation
et seuil des annulations. La CI (job `backoffice`) lance les mêmes commandes, puis construit
l'image nginx.

## Organisation

```
src/
  api/          client HTTP (jetons, rafraîchissement unique), types des réponses
  auth/         session, écran de connexion et mot de passe imposé
  mise-en-page/ barre latérale et menu par rôle
  pages/        un fichier par écran ; CarteLigne (Leaflet) et Statistiques (recharts)
                sont chargés à la demande
  commun/       formats (dates en heure de Rabat), états de chargement et d'erreur
  test/         API simulée et rendu de l'application
```
