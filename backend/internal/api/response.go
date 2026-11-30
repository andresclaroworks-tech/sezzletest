package api

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/andresclaroworks-tech/sezzletest/backend/internal/calculator"
)

// Stable, machine-readable error codes. Clients branch on these, so they are
// part of the API contract (documented in the README).
const (
	codeInvalidJSON          = "invalid_json"
	codeMissingOperands      = "missing_operands"
	codeInvalidOperandCount  = "invalid_operand_count"
	codeInvalidOperand       = "invalid_operand"
	codeUnknownOperation     = "unknown_operation"
	codeNotFound             = "not_found"
	codeMethodNotAllowed     = "method_not_allowed"
	codeBodyTooLarge         = "body_too_large"
	codeUnsupportedMediaType = "unsupported_media_type"
	codeDivisionByZero       = "division_by_zero"
	codeNegativeSquareRoot   = "negative_square_root"
	codeUndefinedResult      = "undefined_result"
	codeResultOutOfRange     = "result_out_of_range"
	codeInternal             = "internal_error"
)

// ErrorBody is the envelope for every error response.
type ErrorBody struct {
	Error ErrorDetail `json:"error"`
}

// ErrorDetail carries a stable machine-readable code and a human message.
type ErrorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// apiError is an error ready to be sent to the client.
type apiError struct {
	status  int
	code    string
	message string
}

func (e *apiError) write(w http.ResponseWriter) {
	writeJSON(w, e.status, ErrorBody{Error: ErrorDetail{Code: e.code, Message: e.message}})
}

func badRequest(code, message string) *apiError {
	return &apiError{http.StatusBadRequest, code, message}
}

// fromDomainError maps calculator errors to HTTP. A well-formed request whose
// maths has no answer is 422; anything unexpected is a 500.
func fromDomainError(err error) *apiError {
	status, code := http.StatusInternalServerError, codeInternal
	switch {
	case errors.Is(err, calculator.ErrDivisionByZero):
		status, code = http.StatusUnprocessableEntity, codeDivisionByZero
	case errors.Is(err, calculator.ErrNegativeSquareRoot):
		status, code = http.StatusUnprocessableEntity, codeNegativeSquareRoot
	case errors.Is(err, calculator.ErrUndefined):
		status, code = http.StatusUnprocessableEntity, codeUndefinedResult
	case errors.Is(err, calculator.ErrOutOfRange):
		status, code = http.StatusUnprocessableEntity, codeResultOutOfRange
	case errors.Is(err, calculator.ErrInvalidOperand), errors.Is(err, calculator.ErrInvalidArity):
		status, code = http.StatusBadRequest, codeInvalidOperand
	case errors.Is(err, calculator.ErrUnknownOperation):
		status, code = http.StatusNotFound, codeUnknownOperation
	}
	message := err.Error()
	if status == http.StatusInternalServerError {
		message = "internal server error" // don't leak unexpected internals
	}
	return &apiError{status, code, message}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("X-Content-Type-Options", "nosniff") // never sniff a response as HTML
	h.Set("Cache-Control", "no-store")         // results are computed per request
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v) // the status is already sent; nothing useful to do on error
}
