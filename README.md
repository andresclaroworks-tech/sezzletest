# Calculator — React + Go

A full-stack calculator. The **React + TypeScript** frontend is a keypad calculator that works by mouse, touch or keyboard. Every result comes from a **Go** REST microservice that does the arithmetic and returns JSON.

Supported operations: **add, subtract, multiply, divide**, plus **power, square root and percentage**.

```
┌────────────────────────┐   POST /api/v1/operations/{op}   ┌──────────────────────────┐
│  React SPA (Vite, TS)  │ ───────────────────────────────▶ │  Go HTTP service (stdlib) │
│  keypad, history       │ ◀─────────── JSON ────────────── │  validation, arithmetic   │
└────────────────────────┘                                  └──────────────────────────┘
```

---

## Repository layout

```
.
├── backend/                      Go module (no third-party dependencies)
│   ├── cmd/server/               entrypoint: config, HTTP server, graceful shutdown
│   └── internal/
│       ├── calculator/           pure domain logic + sentinel errors (no HTTP)
│       └── api/                  routing, JSON decoding/validation, error mapping,
│                                 middleware (logging, CORS, panic recovery), SPA handler
├── frontend/                     React 19 + TypeScript + Vite
│   └── src/
│       ├── api/client.ts         typed API client (fetch injected for testing)
│       ├── lib/keypad.ts         pure keypad state machine (input editing, operator chaining)
│       ├── lib/                  keyboard map, paste validation, result formatting
│       ├── hooks/useCalculator   runs the state machine's API requests, history, paste
│       └── components/           Display, Keypad, History (presentational)
├── backend/Dockerfile            API image (targets: dev, runtime)
├── frontend/Dockerfile           UI image (targets: dev, runtime = nginx)
├── frontend/nginx.conf           serves the SPA and proxies /api → api service
├── docker-compose.yml            production: api + web (nginx), two services
├── docker-compose.dev.yml        development: Go + Vite dev server, live sync
├── Dockerfile                    alternative: single image, Go serves UI + API
├── Makefile                      shortcuts for the commands below
└── docs/COVERAGE.md              latest coverage numbers
```

## Prerequisites

| Tool    | Version | Needed for            |
| ------- | ------- | --------------------- |
| Go      | 1.24+   | backend               |
| Node.js | 20+     | frontend (npm)        |
| Docker  | any     | optional, all-in-one  |

> If `npm` isn't on your PATH but Node's `corepack` is, use `corepack npm@10` wherever this README says `npm` (for the Makefile: `make NPM="corepack npm@10" …`).

---

## Quick start with Docker Compose (recommended)

### Production stack: two services

```bash
docker compose up --build -d       # open http://localhost:8080
docker compose ps                  # both services show "(healthy)"
docker compose logs -f             # follow logs
docker compose down
```

```
 browser ──▶ web (nginx :8080) ──/api/*──▶ api (Go :8080, internal only)
                    └── everything else: static React bundle
```

| Service | Image                             | Role                                                                                    |
| ------- | --------------------------------- | --------------------------------------------------------------------------------------- |
| `web`   | `nginx-unprivileged` (alpine)     | Serves the built SPA (cached hashed assets, `index.html` fallback) and proxies `/api` to `api` |
| `api`   | `distroless/static`, non-root     | The Go calculator service. Only reachable on the compose network, not published to the host |

- `web` waits for `api` to pass its healthcheck before starting. The API image has no shell or `curl`, so its healthcheck runs `/app/server healthcheck`, which probes `GET /healthz`.
- Both services run with `restart: unless-stopped`, a read-only filesystem, all capabilities dropped, and `no-new-privileges`.
- To use another host port, run `HOST_PORT=3000 docker compose up --build -d`.

### Development stack: hot reload, no local Go or Node needed

```bash
docker compose -f docker-compose.dev.yml watch
# UI (Vite, hot module reload): http://localhost:5173
# API directly:                 http://localhost:8080
docker compose -f docker-compose.dev.yml down     # after Ctrl+C
```

`watch` keeps the containers in sync with your working tree:

| You edit                       | What happens                                       |
| ------------------------------ | -------------------------------------------------- |
| `frontend/src/**`, `index.html`, `vite.config.ts` | Files are synced and Vite hot-reloads the browser |
| `frontend/package*.json`       | The `web` image is rebuilt (new dependencies)      |
| `backend/**`                   | Files are synced and `api` restarts (`go run`)     |

The ports can be changed with `WEB_PORT` and `API_PORT`. The `web` container's Vite proxy points at `http://api:8080` through `API_PROXY_TARGET`.

The dev services use `pull_policy: build` and `initial_sync: true`. Each `watch` rebuilds the images and copies your current working tree into the containers, so changes made while watch wasn't running (a `git pull`, a branch switch) are never missed. If the containers still look out of date, run `docker compose -f docker-compose.dev.yml down` and start `watch` again.

Makefile shortcuts: `make compose-up`, `make compose-down`, `make compose-dev`, `make compose-dev-down`.

### Single container (alternative)

The root `Dockerfile` bundles everything into one image, where the Go binary serves both the API and the built UI. It's handy for hosts that run a single container:

```bash
docker build -t calculator .
docker run --rm -p 8080:8080 calculator      # http://localhost:8080
```

## Running locally without Docker

Use two terminals.

**1. Backend** (listens on `:8080`)

```bash
cd backend
go run ./cmd/server
```

**2. Frontend** (Vite dev server on `:5173` with hot reload)

```bash
cd frontend
npm ci
npm run dev
```

Then open <http://localhost:5173>. The Vite dev server proxies `/api` to `http://localhost:8080`, so the browser only ever talks to one origin.

### Configuration

| Variable              | Where    | Default                 | Purpose                                                            |
| --------------------- | -------- | ----------------------- | ------------------------------------------------------------------ |
| `PORT`                | backend  | `8080`                  | HTTP listen port                                                   |
| `STATIC_DIR`          | backend  | _(unset)_               | If set, serves the built SPA from this directory at `/`            |
| `HOST_PORT`           | compose  | `8080`                  | Host port for `web` (production compose)                           |
| `WEB_PORT`/`API_PORT` | compose  | `5173` / `8080`         | Host ports for the dev compose services                            |
| `API_PROXY_TARGET`    | frontend | `http://localhost:8080` | Where the Vite dev server proxies `/api`                           |
| `VITE_API_BASE_URL`   | frontend | _(same origin)_         | Build-time absolute API origin, if the UI is hosted separately     |

### Production build without Docker

```bash
cd frontend && npm ci && npm run build           # → frontend/dist
cd ../backend && go build -o bin/server ./cmd/server
STATIC_DIR=../frontend/dist ./bin/server          # http://localhost:8080
```

---

## Tests and coverage

```bash
# Backend
cd backend
go vet ./...
go test ./...
go test -coverprofile=coverage.out ./... && go tool cover -html=coverage.out -o coverage.html

# Frontend
cd frontend
npm run typecheck
npm test
npm run coverage            # text summary + HTML in frontend/coverage/index.html
```

Or with Make: `make test` and `make coverage`.

Latest results are in [docs/COVERAGE.md](docs/COVERAGE.md). In short: **backend 93.3%** of statements (`internal/api` 100%, `internal/calculator` 97.9%), **frontend 99.6%** of lines.

What is tested:

- **Backend.** Table-driven tests for every operation and edge case: division by zero, `0^-1`, negative square roots, a negative base with a fractional exponent, overflow, `-0` normalisation, NaN/Inf operands, and wrong arity. HTTP tests go through the real router with `httptest`. They cover success responses, every error code and status, malformed/empty/trailing JSON, unknown fields, `null` and string operands, out-of-range numbers, an oversized body, a wrong `Content-Type`, wrong methods (405), CORS preflight, SPA fallback, panic recovery, and server start/shutdown.
- **Frontend.** Most of the logic is in the keypad state machine, which is tested without React. The tests cover:
  - typing: leading zeros, a single decimal point, the digit cap, ±, backspace
  - operator chaining and swapping two operators pressed in a row
  - `=` with and without an operand, and starting fresh after a result
  - √ and % in every context
  - error recovery, and loading a value from history or the clipboard
  - every keyboard mapping

  Other unit tests cover result formatting, paste validation and the API client, using a stubbed `fetch` for errors, non-JSON responses, network failures and aborts. Integration tests render the whole `App` against an in-memory fake backend and drive it with clicks and real key presses. They check:
  - results and the expression line, and the highlighted pending operator
  - keyboard input, including Enter while a button has focus and Ctrl shortcuts being left alone
  - backend and network errors, and recovering from them
  - keys being ignored while a request is in flight, and AC aborting it
  - history (the length cap, reusing a result, clearing), pasting, and the display shrinking for long numbers

---

## API reference

Base path: `/api/v1`. All responses are JSON.

### `GET /api/v1/operations`

Lists the supported operations.

```bash
curl -s http://localhost:8080/api/v1/operations
```

```json
{
  "operations": [
    { "name": "add", "symbol": "+", "arity": 2, "description": "a + b" },
    { "name": "divide", "symbol": "÷", "arity": 2, "description": "a ÷ b" },
    { "name": "multiply", "symbol": "×", "arity": 2, "description": "a × b" },
    { "name": "percentage", "symbol": "%", "arity": 2, "description": "a percent of b (a / 100 × b)" },
    { "name": "power", "symbol": "^", "arity": 2, "description": "a raised to the power of b" },
    { "name": "sqrt", "symbol": "√", "arity": 1, "description": "square root of a" },
    { "name": "subtract", "symbol": "−", "arity": 2, "description": "a − b" }
  ]
}
```

### `POST /api/v1/operations/{operation}`

Request body: `{"operands": [number, ...]}`, with exactly as many operands as the operation's arity.

| Operation    | Operands      | Result         |
| ------------ | ------------- | -------------- |
| `add`        | `[a, b]`      | a + b          |
| `subtract`   | `[a, b]`      | a − b          |
| `multiply`   | `[a, b]`      | a × b          |
| `divide`     | `[a, b]`      | a ÷ b          |
| `power`      | `[a, b]`      | aᵇ             |
| `sqrt`       | `[a]`         | √a             |
| `percentage` | `[a, b]`      | a % of b       |

**Examples**

```bash
curl -s -X POST http://localhost:8080/api/v1/operations/add \
  -H 'Content-Type: application/json' -d '{"operands":[2,3]}'
# 200 {"operation":"add","operands":[2,3],"result":5}

curl -s -X POST http://localhost:8080/api/v1/operations/divide \
  -H 'Content-Type: application/json' -d '{"operands":[7,2]}'
# 200 {"operation":"divide","operands":[7,2],"result":3.5}

curl -s -X POST http://localhost:8080/api/v1/operations/sqrt \
  -H 'Content-Type: application/json' -d '{"operands":[81]}'
# 200 {"operation":"sqrt","operands":[81],"result":9}

curl -s -X POST http://localhost:8080/api/v1/operations/percentage \
  -H 'Content-Type: application/json' -d '{"operands":[15,200]}'
# 200 {"operation":"percentage","operands":[15,200],"result":30}

curl -s -X POST http://localhost:8080/api/v1/operations/divide \
  -H 'Content-Type: application/json' -d '{"operands":[1,0]}'
# 422 {"error":{"code":"division_by_zero","message":"division by zero"}}

curl -s -X POST http://localhost:8080/api/v1/operations/add \
  -H 'Content-Type: application/json' -d '{"operands":["1",2]}'
# 400 {"error":{"code":"invalid_operand","message":"field \"operands\" must be an array of numbers"}}
```

### Errors

Every error uses the same envelope, with a stable machine-readable `code`:

```json
{ "error": { "code": "division_by_zero", "message": "division by zero" } }
```

| HTTP | `code`                    | When                                                             |
| ---- | ------------------------- | ---------------------------------------------------------------- |
| 400  | `invalid_json`            | Empty body, malformed JSON, unknown fields, trailing data        |
| 400  | `missing_operands`        | `operands` absent                                                |
| 400  | `invalid_operand_count`   | Wrong number of operands for the operation                       |
| 400  | `invalid_operand`         | Operand is not a number (string, `null`, …) or not representable (`1e400`) |
| 404  | `unknown_operation`       | `{operation}` is not supported                                   |
| 404  | `not_found`               | Unknown `/api/...` path                                          |
| 405  | `method_not_allowed`      | Wrong HTTP method (an `Allow` header is set)                     |
| 413  | `body_too_large`          | Body over 4 KiB                                                  |
| 415  | `unsupported_media_type`  | `Content-Type` present and not `application/json`               |
| 422  | `division_by_zero`        | `divide` by 0, or `power` with base 0 and a negative exponent     |
| 422  | `negative_square_root`    | `sqrt` of a negative number                                      |
| 422  | `undefined_result`        | No real result, e.g. `power` of −8 to 0.5                         |
| 422  | `result_out_of_range`     | Result overflows float64, e.g. `power` 10 to 400                  |

`GET /healthz` returns `{"status":"ok"}`, for liveness probes.

---

## Design decisions

**Backend**

- **Standard library only.** Go 1.22+ `net/http` routing (`POST /api/v1/operations/{operation}`) covers everything a service this size needs. No framework means no dependencies to audit and a very small binary.
- **The domain is separate from transport.** `internal/calculator` is pure functions plus a registry, with failures reported as sentinel errors (`ErrDivisionByZero`, …). It knows nothing about HTTP. `internal/api` turns those errors into status codes and JSON. Each layer is tested in isolation, and the logic could be reused from a CLI or gRPC service unchanged.
- **One parametrised endpoint, not one hard-coded route per operation.** Each operation is still its own resource (`/operations/add`, `/operations/sqrt`), but adding a new one means one registry entry. `GET /operations` makes the API discoverable.
- **An `operands` array instead of `a`/`b` fields.** This handles unary and binary operations uniformly, with arity enforced per operation. Operands are decoded as `*float64`, so an explicit `null` is rejected rather than silently becoming `0`.
- **Strict input handling.** Unknown fields, trailing JSON, oversized bodies and non-JSON content types are all rejected with specific error codes. `Content-Type` is optional, so a quick `curl` still works, but it must be JSON when present.
- **400 vs 422.** A 400 means the request is malformed. A 422 means the request is well-formed but the maths has no answer (division by zero, a negative square root, overflow). Clients can tell "fix your request" apart from "this calculation is impossible".
- **Results are always finite.** JSON can't represent `NaN` or `±Inf`, so `Evaluate` guarantees a finite result or an error. `-0` is normalised to `0`.
- **Production basics.** Server timeouts, graceful shutdown on SIGINT/SIGTERM, structured JSON logs (`log/slog`), panic recovery and permissive CORS. The API is stateless and unauthenticated, so a wildcard origin is safe and lets a separately hosted UI call it.

**Frontend**

- **A keypad instead of a form.** Everyone already knows how to use a calculator keypad, and it works the same with a mouse, a touchscreen or a keyboard. The display shows the expression being built (`12 ×`) above the current number, and the armed operator stays highlighted.
- **A pure state machine for input, with no maths in the browser.** `lib/keypad.ts` is a set of pure functions: `press(state, key)` returns the next state plus, when a result is needed, a *request* (`{operation, operands}`). The hook sends that request to the API and passes the answer back through `resolve` or `fail`. The browser only edits input; every number it shows came from the Go service. The tricky input rules (chaining, operator swaps, `%` semantics, error recovery) are tested without React or the network.
- **Valid input by construction.** With a keypad it's impossible to type `1.2.3` or `abc`. Leading zeros are collapsed, there is only ever one decimal point, and input is capped at 15 digits (the most float64 represents exactly). Validation still applies where free text can come in: **pasting** (Ctrl/⌘+V) runs `parseOperand`, and invalid text gets an inline explanation. Domain rules like division by zero stay on the server, which is their single source of truth, and its error codes are mapped to friendly messages in one place.
- **Pocket-calculator semantics.** Operations chain left to right (immediate execution): `2 + 3 × 4 =` gives `20`, and pressing a second operator shows the intermediate result. Pressing two operators in a row swaps them. `=` straight after an operator reuses the displayed value (`5 × =` gives 25). `%` follows the usual convention: `200 + 10%` becomes `200 + 20`, while `50 × 10%` becomes `50 × 0.1`. √ and % apply to the current operand without finishing the pending operation, so `9 + √16 =` gives 13.
- **Keyboard first.** Digits, `+ - * / ^`, Enter/`=`, Backspace, Esc, `%`, `r` (√) and `n` (±) all work anywhere on the page. The matching on-screen key flashes so you can see what happened. Handled keys call `preventDefault`, so Enter always means `=` even when a button has focus. Shortcuts with Ctrl, ⌘ or Alt are left to the browser.
- **Display formatting.** Results are rounded to 12 significant digits for display, so `0.1 + 0.2` shows `0.3`, and very large or small magnitudes switch to scientific notation. The text shrinks as a number grows, so it always fits. A result reused as an operand keeps its full precision; only its display is rounded.
- **Robustness.** Keys pressed while a request is in flight are ignored, so the operand order can't get scrambled. The exception is AC, which aborts the request, and a late answer is discarded. Network failures and non-JSON responses are shown as readable errors, and the next digit starts over.
- **Accessibility and responsiveness.** Every key is a real `<button>` with an accessible name ("Multiply", "Square root"). Operators expose `aria-pressed`, the result is an `aria-live` region, errors use `role="alert"`, and focus rings are visible. On mobile, keys are large touch targets with no double-tap zoom, and the history moves below the keypad. Dark mode follows the system setting.
- **One origin in every environment.** The browser always calls relative `/api/...` URLs. In development the Vite proxy forwards them, and in production nginx does (or the Go server itself, in the single-container image). So CORS never comes into play and the same build works everywhere.

**Deployment**

- **Two services in production.** nginx is very good at static files (compression, long-lived caching of hashed assets, an SPA fallback), while the Go service stays focused on the API. They can be scaled and redeployed independently, and the API isn't exposed outside the compose network. nginx resolves `api` at request time through Docker's DNS, so it starts even while the API is down and follows the API if it is recreated with a new IP.
- **One Dockerfile per service, with `dev` and `runtime` stages.** Dev and prod compose build from the same files, so the toolchain versions can't drift. Runtime images are minimal and non-root: `distroless/static` for Go and `nginx-unprivileged` for the UI.
- **Dev uses `docker compose watch`** rather than bind mounts. It avoids `node_modules` and file-ownership clashes between host and container, and it can tell which changes need a sync, a restart or a rebuild.
- **The single-image `Dockerfile` is kept** for platforms that run a single container.

## Assumptions

- Numbers are IEEE-754 float64 on both sides. That's fine for a general calculator, but not for exact decimal or financial maths; a decimal library would be the next step there.
- `percentage(a, b)` means **"a percent of b"** (`a / 100 × b`), e.g. 15% of 200 = 30.
- `power` with a negative base and a non-integer exponent has no real result and returns `undefined_result`, rather than a complex number.
- Each API request is one operation. Longer calculations are chained in the UI and evaluated left to right, like a basic calculator; operator precedence and expression parsing are out of scope. The UI keeps the last 10 results in memory, and clicking one uses that result as the current number.
- No authentication, persistence or rate limiting. These would be added at the gateway or in middleware for a public deployment.
