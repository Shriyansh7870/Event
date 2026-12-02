# Website: built with Vite, served by nginx. nginx also forwards /api to the API container.
FROM node:22-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
# Address of the API: a fixed public URL, because the hosting panel renames containers on every redeploy.
# docker-compose.yml overrides it with the private address. LOCAL_RESOLVERS lets nginx find the API again after it restarts with a new IP.
ENV API_URL=https://event-honda-server.apps.blueraiz.com NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
