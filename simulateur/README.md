# Simulateur de flotte

Le simulateur (partie 4D-2) est dans [`backend/simulateur/`](../backend/simulateur/README.md) : il
réutilise les dépendances de l'API (tsx, socket.io-client, pg, ioredis, @nestjs/jwt) au lieu
d'avoir son propre `package.json`.
