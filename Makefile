# Override if npm is not on PATH, e.g. `make NPM="corepack npm@10" test`
NPM ?= npm

.PHONY: install dev-backend dev-frontend check lint lint-backend lint-frontend fmt \
	    test test-backend test-frontend coverage coverage-backend coverage-frontend build \
	    compose-up compose-down compose-dev compose-dev-down clean

install:
	cd frontend && $(NPM) ci

dev-backend:
	cd backend && go run ./cmd/server

dev-frontend:
	cd frontend && $(NPM) run dev

# Everything CI runs: formatting, linting, type-checking and tests.
check: lint test

lint: lint-backend lint-frontend

lint-backend:
	@cd backend && test -z "$$(gofmt -l .)" || { gofmt -l .; echo "Run: make fmt"; exit 1; }
	cd backend && go vet ./...

lint-frontend:
	cd frontend && $(NPM) run format:check && $(NPM) run lint

fmt:
	cd backend && gofmt -w .
	cd frontend && $(NPM) run format

test: test-backend test-frontend

test-backend:
	cd backend && go vet ./... && go test ./...

test-frontend:
	cd frontend && $(NPM) run typecheck && $(NPM) test

coverage: coverage-backend coverage-frontend

coverage-backend:
	cd backend && go test -coverprofile=coverage.out ./... \
		&& go tool cover -func=coverage.out \
		&& go tool cover -html=coverage.out -o coverage.html
	@echo "HTML report: backend/coverage.html"

coverage-frontend:
	cd frontend && $(NPM) run coverage
	@echo "HTML report: frontend/coverage/index.html"

build:
	cd frontend && $(NPM) run build
	cd backend && CGO_ENABLED=0 go build -o bin/server ./cmd/server

compose-up:
	docker compose up --build -d
	@echo "App running at http://localhost:$${HOST_PORT:-8080}"

compose-down:
	docker compose down

compose-dev:
	docker compose -f docker-compose.dev.yml watch

compose-dev-down:
	docker compose -f docker-compose.dev.yml down

clean:
	rm -rf frontend/dist frontend/coverage backend/bin backend/coverage.out backend/coverage.html
