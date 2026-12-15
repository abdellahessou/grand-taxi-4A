# Étape 1 : build Vite (fichiers statiques dans dist/).
FROM node:24.23.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

# Étape 2 (D2 a) : nginx sert le build et relaie /api vers le backend. Une seule origine pour
# le navigateur : aucun CORS à ouvrir sur l'API.
FROM nginx:1.30.9-alpine
# Le modèle est rendu au démarrage par l'image officielle (envsubst sur API_HOTE et API_PORT).
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV API_HOTE=backend API_PORT=3000
EXPOSE 80
