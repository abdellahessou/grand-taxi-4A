# Choix du framework backend : NestJS ou Spring Boot

Les deux frameworks auraient permis de réaliser l'API. Le tableau compare leurs points forts sur les
critères qui comptent pour ce projet.

| Critère | NestJS (TypeScript, Node.js) | Spring Boot (Java) |
|---|---|---|
| Temps réel | Passerelles WebSocket intégrées (`@nestjs/websockets`). La boucle d'événements de Node.js tient beaucoup de connexions peu actives avec peu de mémoire, ce qui correspond à des taxis qui envoient une position toutes les 5 s. | WebSocket et STOMP via Spring, ou WebFlux en réactif. Solide, mais plus de configuration, et le modèle à un thread par requête coûte plus cher pour des milliers de connexions ouvertes. |
| PostGIS | Requêtes SQL brutes avec `pg` : les fonctions `ST_DWithin` et `ST_LineLocatePoint` s'écrivent telles quelles, et le GeoJSON est du JSON natif en JavaScript. | Hibernate Spatial et JTS, ou JdbcTemplate. Les types géométriques demandent une couche de conversion supplémentaire. |
| Transactions et verrous | `BEGIN`, `SELECT ... FOR UPDATE` et `COMMIT` sont écrits dans le code. C'est plus long à écrire, mais on voit exactement où le verrou est pris. | `@Transactional` et `@Lock(PESSIMISTIC_WRITE)` : très mature, mais le comportement passe par des proxys qu'il faut savoir expliquer. |
| Tests | Jest, `@nestjs/testing` et Supertest pour les tests d'API, base réelle en conteneur. | JUnit 5, Spring Boot Test et Testcontainers : l'écosystème de test le plus complet des deux. |
| Travail en solo | Un seul langage (TypeScript) pour l'API, le simulateur et le back-office React. Démarrage rapide, peu de code d'infrastructure. | Un langage de plus à côté de Dart (Flutter) et de TypeScript (React). Plus de configuration au départ. |
| Limite principale | Un seul thread JavaScript : un calcul lourd bloquerait l'API. Ici, les calculs spatiaux sont faits par PostGIS et les itinéraires par OSRM. | Image plus lourde et démarrage plus lent, sans gêne réelle à cette échelle. |

NestJS a été retenu. Le projet repose surtout sur des connexions temps réel nombreuses et légères,
des requêtes spatiales écrites en SQL et un développement mené seul, trois points où NestJS demande
le moins d'effort. Sa faiblesse sur les transactions, qui doivent être écrites à la main, est
compensée par un utilitaire unique de transaction et par des tests d'intégration qui vérifient
directement l'absence de surréservation.
