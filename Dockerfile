# syntax=docker/dockerfile:1
FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /app
RUN npm install -g npm@11.21.3 --ignore-scripts && npm cache clean --force
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts
ARG VITE_DEV_ADMIN_ENABLED=false
ENV VITE_DEV_ADMIN_ENABLED=$VITE_DEV_ADMIN_ENABLED
COPY . .
RUN npm run build && npm run build:api

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN npm install -g npm@11.21.3 --ignore-scripts && npm cache clean --force
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts --omit=dev && npm cache clean --force
USER node

FROM runtime AS api
COPY --from=build /app/dist-api ./dist-api
EXPOSE 3000
CMD ["node", "dist-api/server.js"]

FROM runtime AS web
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-ssr ./dist-ssr
COPY scripts/serve-web.mjs scripts/proxy-target.mjs scripts/seo.mjs scripts/viewer-path.mjs ./scripts/
EXPOSE 4173
CMD ["node", "scripts/serve-web.mjs"]
