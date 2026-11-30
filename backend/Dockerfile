# syntax=docker/dockerfile:1

# ---- dev: source + toolchain, used by docker-compose.dev.yml ----
FROM golang:1.26-alpine AS dev
WORKDIR /src
COPY . .
EXPOSE 8080
CMD ["go", "run", "./cmd/server"]

# ---- build: static binary ----
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# ---- runtime: minimal, non-root API image (default target) ----
FROM gcr.io/distroless/static-debian12:nonroot AS runtime
COPY --from=build /out/server /app/server
ENV PORT=8080
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/app/server"]
