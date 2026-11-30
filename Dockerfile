# syntax=docker/dockerfile:1

# ---- Frontend: type-check and bundle the React app ----
FROM node:24-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- Backend: build a static Go binary ----
FROM golang:1.26-alpine AS backend
WORKDIR /src
COPY backend/go.mod ./
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# ---- Runtime: one minimal, non-root image serving API + UI ----
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=backend /out/server /app/server
COPY --from=frontend /app/dist /app/web
ENV PORT=8080 \
    STATIC_DIR=/app/web
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/app/server"]
