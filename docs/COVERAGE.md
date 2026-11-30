# Coverage report

Generated on 2026-11-30. To regenerate, run `make coverage` (or the commands in the README). The full HTML reports are written to `backend/coverage.html` and `frontend/coverage/index.html`; both are git-ignored.

## Summary

| Layer    | Tests | Statement coverage |
| -------- | ----- | ------------------ |
| Backend  | Go `testing` + `httptest` | **93.3%** |
| Frontend | Vitest + Testing Library (107 tests) | **98.14%** (99.56% lines) |

## Backend (`go tool cover -func`)

```
cmd/server/main.go:19:			main			0.0%
cmd/server/main.go:42:			run			100.0%
cmd/server/main.go:82:			healthcheck		100.0%
cmd/server/main.go:95:			envOr			100.0%
internal/api/handler.go:46:		NewRouter		100.0%
internal/api/handler.go:64:		methodNotAllowed	100.0%
internal/api/handler.go:72:		handleHealth		100.0%
internal/api/handler.go:76:		handleListOperations	100.0%
internal/api/handler.go:80:		handleCalculate		100.0%
internal/api/handler.go:114:		badRequest		100.0%
internal/api/handler.go:120:		decodeOperands		100.0%
internal/api/handler.go:158:		describeDecodeError	100.0%
internal/api/handler.go:183:		expectedType		100.0%
internal/api/handler.go:190:		mapDomainError		100.0%
internal/api/handler.go:209:		writeJSON		100.0%
internal/api/handler.go:215:		writeError		100.0%
internal/api/middleware.go:12:		chain			100.0%
internal/api/middleware.go:20:		recoverer		100.0%
internal/api/middleware.go:39:		WriteHeader		100.0%
internal/api/middleware.go:44:		requestLogger		100.0%
internal/api/middleware.go:63:		cors			100.0%
internal/api/static.go:14:		SPAHandler		100.0%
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
total:									(statements)		93.3%
```

## Frontend (`vitest --coverage`, v8)

```
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   98.14 |    95.89 |   96.61 |   99.56 |                   
 src               |     100 |       50 |     100 |     100 |                   
  App.tsx          |     100 |       50 |     100 |     100 | 10                
 src/api           |   96.66 |    96.77 |    87.5 |   96.15 |                   
  client.ts        |   96.66 |    96.77 |    87.5 |   96.15 | 46                
 src/components    |   96.42 |    94.73 |   94.11 |     100 |                   
  Calculator.tsx   |   93.75 |    84.61 |   85.71 |     100 | 26-35             
  Display.tsx      |     100 |      100 |     100 |     100 |                   
  History.tsx      |     100 |      100 |     100 |     100 |                   
  Keypad.tsx       |     100 |      100 |     100 |     100 |                   
 src/hooks         |   96.42 |    77.77 |     100 |     100 |                   
  useCalculator.ts |   96.42 |    77.77 |     100 |     100 | 71-86,116         
 src/lib           |     100 |    99.23 |     100 |     100 |                   
  format.ts        |     100 |      100 |     100 |     100 |                   
  keyboard.ts      |     100 |      100 |     100 |     100 |                   
  keypad.ts        |     100 |     98.9 |     100 |     100 | 136               
  operations.ts    |     100 |      100 |     100 |     100 |                   
  validation.ts    |     100 |      100 |     100 |     100 |                   
-------------------|---------|----------|---------|---------|-------------------

=============================== Coverage summary ===============================
Statements   : 98.14% ( 264/269 )
Branches     : 95.89% ( 210/219 )
Functions    : 96.61% ( 57/59 )
Lines        : 99.56% ( 229/230 )
================================================================================
```
