// Package api exposes the calculator over a JSON REST interface.
//
// Files are split by responsibility:
//   - handler.go:  routes and HTTP handlers
//   - decode.go:   request decoding and input validation
//   - response.go: JSON responses, error codes and error mapping
//   - middleware.go: logging, CORS, panic recovery
package api

import (
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/andresclaroworks-tech/sezzletest/backend/internal/calculator"
)

// CalculationResponse is returned on a successful calculation.
type CalculationResponse struct {
	Operation string    `json:"operation"`
	Operands  []float64 `json:"operands"`
	Result    float64   `json:"result"`
}

// NewRouter builds the HTTP handler for the API.
func NewRouter(logger *slog.Logger) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", handleHealth)
	mux.HandleFunc("GET /api/v1/operations", handleListOperations)
	mux.HandleFunc("POST /api/v1/operations/{operation}", handleCalculate)
	// Method-less patterns are less specific than the ones above, so they only
	// catch requests whose method did not match.
	mux.HandleFunc("/api/v1/operations", methodNotAllowed("GET, HEAD"))
	mux.HandleFunc("/api/v1/operations/{operation}", methodNotAllowed("POST"))
	// Everything else gets a JSON 404 rather than net/http's plain-text one.
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		(&apiError{http.StatusNotFound, codeNotFound, "endpoint not found"}).write(w)
	})
	return chain(mux, recoverer(logger), requestLogger(logger), cors)
}

func methodNotAllowed(allow string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Allow", allow)
		msg := fmt.Sprintf("method %s not allowed; use %s", r.Method, allow)
		(&apiError{http.StatusMethodNotAllowed, codeMethodNotAllowed, msg}).write(w)
	}
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleListOperations(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"operations": calculator.Operations()})
}

func handleCalculate(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("operation")
	op, ok := calculator.Lookup(name)
	if !ok {
		msg := fmt.Sprintf("unknown operation %q; supported: %s", truncate(name), strings.Join(operationNames(), ", "))
		(&apiError{http.StatusNotFound, codeUnknownOperation, msg}).write(w)
		return
	}

	operands, apiErr := decodeOperands(w, r, op.Arity)
	if apiErr != nil {
		apiErr.write(w)
		return
	}

	result, err := calculator.Evaluate(op.Name, operands...)
	if err != nil {
		fromDomainError(err).write(w)
		return
	}

	writeJSON(w, http.StatusOK, CalculationResponse{
		Operation: op.Name,
		Operands:  operands,
		Result:    result,
	})
}

func operationNames() []string {
	ops := calculator.Operations()
	names := make([]string, len(ops))
	for i, op := range ops {
		names[i] = op.Name
	}
	return names
}
