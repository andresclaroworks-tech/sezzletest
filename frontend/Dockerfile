# syntax=docker/dockerfile:1

# ---- deps: install node_modules once, shared by dev and build ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- dev: Vite dev server with HMR, used by docker-compose.dev.yml ----
FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---- build: type-check and bundle ----
FROM deps AS build
COPY . .
RUN npm run build

# ---- runtime: nginx serving the bundle and proxying /api (default target) ----
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
