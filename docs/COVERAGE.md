# Coverage report

Generated on 2026-11-30. To regenerate, run `make coverage` (or the commands in the README). The full HTML reports are written to `backend/coverage.html` and `frontend/coverage/index.html`; both are git-ignored.

## Summary

| Layer    | Tests | Statement coverage |
| -------- | ----- | ------------------ |
| Backend  | Go `testing` + `httptest` | **92.6%** |
| Frontend | Vitest + Testing Library (124 tests) | **98.28%** (99.6% lines) |

## Backend (`go tool cover -func`)

```
cmd/server/main.go:18:			main			0.0%
cmd/server/main.go:41:			run			100.0%
cmd/server/main.go:75:			healthcheck		100.0%
cmd/server/main.go:88:			envOr			100.0%
internal/api/decode.go:29:			decodeOperands		100.0%
internal/api/decode.go:72:			describeDecodeError	88.9%
internal/api/decode.go:98:			describeTypeError	88.9%
internal/api/decode.go:119:			truncate		100.0%
internal/api/handler.go:27:			NewRouter		100.0%
internal/api/handler.go:43:			methodNotAllowed	100.0%
internal/api/handler.go:51:			handleHealth		100.0%
internal/api/handler.go:55:			handleListOperations	100.0%
internal/api/handler.go:59:			handleCalculate		100.0%
internal/api/handler.go:87:			operationNames		100.0%
internal/api/middleware.go:12:		chain			100.0%
internal/api/middleware.go:20:		recoverer		100.0%
internal/api/middleware.go:39:		WriteHeader		100.0%
internal/api/middleware.go:45:		Unwrap			100.0%
internal/api/middleware.go:47:		requestLogger		100.0%
internal/api/middleware.go:66:		cors			100.0%
internal/api/response.go:48:		write			100.0%
internal/api/response.go:52:		badRequest		100.0%
internal/api/response.go:58:		fromDomainError		100.0%
internal/api/response.go:81:		writeJSON		100.0%
internal/calculator/calculator.go:67:	Operations		100.0%
internal/calculator/calculator.go:77:	Lookup			100.0%
internal/calculator/calculator.go:84:	Evaluate		93.8%
internal/calculator/calculator.go:114:	Add			100.0%
internal/calculator/calculator.go:117:	Subtract		100.0%
internal/calculator/calculator.go:120:	Multiply		100.0%
internal/calculator/calculator.go:123:	Divide			100.0%
internal/calculator/calculator.go:133:	Power			100.0%
internal/calculator/calculator.go:145:	Sqrt			100.0%
internal/calculator/calculator.go:153:	Percentage		100.0%
total:												(statements)		92.6%
```

## Frontend (`vitest --coverage`, v8)

```
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   98.28 |    97.45 |   96.77 |    99.6 |                   
 src               |     100 |       50 |     100 |     100 |                   
  App.tsx          |     100 |       50 |     100 |     100 | 10                
 src/api           |    97.5 |    97.29 |      90 |   97.05 |                   
  client.ts        |    97.5 |    97.29 |      90 |   97.05 | 72                
 src/components    |   96.61 |    95.55 |   94.44 |     100 |                   
  Calculator.tsx   |   94.28 |    90.47 |    87.5 |     100 | 35,48             
  Display.tsx      |     100 |      100 |     100 |     100 |                   
  History.tsx      |     100 |      100 |     100 |     100 |                   
  Keypad.tsx       |     100 |      100 |     100 |     100 |                   
 src/hooks         |   97.05 |    91.66 |     100 |     100 |                   
  useCalculator.ts |   97.05 |    91.66 |     100 |     100 | 76,98             
 src/lib           |     100 |      100 |     100 |     100 |                   
  format.ts        |     100 |      100 |     100 |     100 |                   
  keyboard.ts      |     100 |      100 |     100 |     100 |                   
  keypad.ts        |     100 |      100 |     100 |     100 |                   
  operations.ts    |     100 |      100 |     100 |     100 |                   
  validation.ts    |     100 |      100 |     100 |     100 |                   
-------------------|---------|----------|---------|---------|-------------------

=============================== Coverage summary ===============================
Statements   : 98.28% ( 287/292 )
Branches     : 97.45% ( 230/236 )
Functions    : 96.77% ( 60/62 )
Lines        : 99.6% ( 249/250 )
================================================================================
```
