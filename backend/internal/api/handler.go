// Package api exposes the calculator over a JSON REST interface.
package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"

	"github.com/example/calculator/internal/calculator"
)

// maxBodyBytes caps request bodies; a calculation request is tiny.
const maxBodyBytes = 4 << 10

// CalculationRequest is the body accepted by POST /api/v1/operations/{operation}.
// Operands are pointers so that explicit JSON nulls can be rejected instead of
// silently decoding to zero.
type CalculationRequest struct {
	Operands []*float64 `json:"operands"`
}

// CalculationResponse is returned on a successful calculation.
type CalculationResponse struct {
	Operation string    `json:"operation"`
	Operands  []float64 `json:"operands"`
	Result    float64   `json:"result"`
}

// ErrorBody is the envelope for every error response.
type ErrorBody struct {
	Error ErrorDetail `json:"error"`
}

// ErrorDetail carries a stable machine-readable code and a human message.
type ErrorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// NewRouter builds the HTTP handler for the API. If static is non-nil it is
// mounted at "/" to serve the frontend bundle.
func NewRouter(logger *slog.Logger, static http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", handleHealth)
	mux.HandleFunc("GET /api/v1/operations", handleListOperations)
	mux.HandleFunc("POST /api/v1/operations/{operation}", handleCalculate)
	// Method-less patterns are less specific than the ones above, so they only
	// catch requests whose method did not match.
	mux.HandleFunc("/api/v1/operations", methodNotAllowed("GET, HEAD"))
	mux.HandleFunc("/api/v1/operations/{operation}", methodNotAllowed("POST"))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "endpoint not found")
	})
	if static != nil {
		mux.Handle("/", static)
	}
	return chain(mux, recoverer(logger), requestLogger(logger), cors)
}

func methodNotAllowed(allow string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Allow", allow)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed",
			fmt.Sprintf("method %s not allowed; use %s", r.Method, allow))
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
		writeError(w, http.StatusNotFound, "unknown_operation", fmt.Sprintf("unknown operation %q", name))
		return
	}

	operands, apiErr := decodeOperands(w, r, op.Arity)
	if apiErr != nil {
		writeError(w, apiErr.status, apiErr.code, apiErr.message)
		return
	}

	result, err := calculator.Evaluate(op.Name, operands...)
	if err != nil {
		status, code := mapDomainError(err)
		writeError(w, status, code, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, CalculationResponse{
		Operation: op.Name,
		Operands:  operands,
		Result:    result,
	})
}

type requestError struct {
	status  int
	code    string
	message string
}

func badRequest(code, msg string) *requestError {
	return &requestError{status: http.StatusBadRequest, code: code, message: msg}
}

// decodeOperands parses and validates the request body, returning exactly
// arity finite operands.
func decodeOperands(w http.ResponseWriter, r *http.Request, arity int) ([]float64, *requestError) {
	if ct := r.Header.Get("Content-Type"); ct != "" {
		mt, _, err := mime.ParseMediaType(ct)
		if err != nil || mt != "application/json" {
			return nil, &requestError{http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json"}
		}
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	var req CalculationRequest
	if err := dec.Decode(&req); err != nil {
		return nil, describeDecodeError(err)
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, badRequest("invalid_json", "request body must contain a single JSON object")
	}

	if req.Operands == nil {
		return nil, badRequest("missing_operands", `"operands" is required`)
	}
	if len(req.Operands) != arity {
		return nil, badRequest("invalid_operand_count",
			fmt.Sprintf("expected %d operand(s), got %d", arity, len(req.Operands)))
	}

	operands := make([]float64, len(req.Operands))
	for i, v := range req.Operands {
		if v == nil {
			return nil, badRequest("invalid_operand", fmt.Sprintf("operand %d must be a number, got null", i))
		}
		operands[i] = *v
	}
	return operands, nil
}

func describeDecodeError(err error) *requestError {
	var (
		syntaxErr *json.SyntaxError
		typeErr   *json.UnmarshalTypeError
		maxErr    *http.MaxBytesError
	)
	switch {
	case errors.Is(err, io.EOF):
		return badRequest("invalid_json", "request body is empty")
	case errors.As(err, &maxErr):
		return &requestError{http.StatusRequestEntityTooLarge, "body_too_large", "request body is too large"}
	case errors.As(err, &syntaxErr), errors.Is(err, io.ErrUnexpectedEOF):
		return badRequest("invalid_json", "request body is not valid JSON")
	case errors.As(err, &typeErr):
		if typeErr.Value == "number" {
			// e.g. 1e400: syntactically a number but not representable.
			return badRequest("invalid_operand", "operand is out of range")
		}
		return badRequest("invalid_operand", fmt.Sprintf("field %q must be %s", typeErr.Field, expectedType(typeErr.Field)))
	default:
		// Unknown fields and other decoder errors carry a useful message.
		return badRequest("invalid_json", err.Error())
	}
}

func expectedType(field string) string {
	if field == "operands" {
		return "an array of numbers"
	}
	return "a number"
}

func mapDomainError(err error) (int, string) {
	switch {
	case errors.Is(err, calculator.ErrDivisionByZero):
		return http.StatusUnprocessableEntity, "division_by_zero"
	case errors.Is(err, calculator.ErrNegativeSquareRoot):
		return http.StatusUnprocessableEntity, "negative_square_root"
	case errors.Is(err, calculator.ErrUndefined):
		return http.StatusUnprocessableEntity, "undefined_result"
	case errors.Is(err, calculator.ErrOutOfRange):
		return http.StatusUnprocessableEntity, "result_out_of_range"
	case errors.Is(err, calculator.ErrInvalidOperand), errors.Is(err, calculator.ErrInvalidArity):
		return http.StatusBadRequest, "invalid_operand"
	case errors.Is(err, calculator.ErrUnknownOperation):
		return http.StatusNotFound, "unknown_operation"
	default:
		return http.StatusInternalServerError, "internal_error"
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, ErrorBody{Error: ErrorDetail{Code: code, Message: msg}})
}
