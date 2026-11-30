package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"reflect"
	"strings"
)

// maxBodyBytes caps request bodies; a calculation request is tiny.
const maxBodyBytes = 4 << 10

// maxEchoLen bounds how much of a client-supplied value is reflected back.
const maxEchoLen = 32

// CalculationRequest is the body accepted by POST /api/v1/operations/{operation}.
// Operands are pointers so that explicit JSON nulls can be rejected instead of
// silently decoding to zero.
type CalculationRequest struct {
	Operands []*float64 `json:"operands"`
}

// decodeOperands parses and validates the request body, returning exactly
// arity operands.
func decodeOperands(w http.ResponseWriter, r *http.Request, arity int) ([]float64, *apiError) {
	// Content-Type is optional (so a quick curl works) but must be JSON if set.
	if ct := r.Header.Get("Content-Type"); ct != "" {
		if mt, _, err := mime.ParseMediaType(ct); err != nil || mt != "application/json" {
			return nil, &apiError{http.StatusUnsupportedMediaType, codeUnsupportedMediaType, "Content-Type must be application/json"}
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
		return nil, badRequest(codeInvalidJSON, "request body must contain a single JSON object")
	}

	if req.Operands == nil {
		return nil, badRequest(codeMissingOperands, `"operands" is required`)
	}
	if len(req.Operands) != arity {
		return nil, badRequest(codeInvalidOperandCount,
			fmt.Sprintf("expected %d operand(s), got %d", arity, len(req.Operands)))
	}

	operands := make([]float64, len(req.Operands))
	for i, v := range req.Operands {
		if v == nil {
			return nil, badRequest(codeInvalidOperand, fmt.Sprintf("operand %d must be a number, got null", i))
		}
		operands[i] = *v
	}
	return operands, nil
}

// unknownFieldPrefix is how encoding/json reports DisallowUnknownFields
// violations. It has no typed error for this, so matching the text is the
// standard (if unlovely) approach; a test pins the behaviour.
const unknownFieldPrefix = "json: unknown field "

func describeDecodeError(err error) *apiError {
	var (
		syntaxErr *json.SyntaxError
		typeErr   *json.UnmarshalTypeError
		maxErr    *http.MaxBytesError
	)
	switch {
	case errors.Is(err, io.EOF):
		return badRequest(codeInvalidJSON, "request body is empty")
	case errors.As(err, &maxErr):
		return &apiError{http.StatusRequestEntityTooLarge, codeBodyTooLarge, "request body is too large"}
	case errors.As(err, &syntaxErr), errors.Is(err, io.ErrUnexpectedEOF):
		return badRequest(codeInvalidJSON, "request body is not valid JSON")
	case errors.As(err, &typeErr):
		return describeTypeError(typeErr)
	case strings.HasPrefix(err.Error(), unknownFieldPrefix):
		field := strings.TrimPrefix(err.Error(), unknownFieldPrefix)
		return badRequest(codeInvalidJSON, fmt.Sprintf(`unknown field %s; only "operands" is allowed`, field))
	default:
		return badRequest(codeInvalidJSON, "request body is not valid JSON")
	}
}

// describeTypeError explains a JSON value of the wrong type. The decoder
// reports the target Go type, which tells us where in the body it happened:
// the body itself (struct), the "operands" field (slice) or one operand.
func describeTypeError(e *json.UnmarshalTypeError) *apiError {
	kind := e.Type.Kind()
	if kind == reflect.Pointer {
		kind = e.Type.Elem().Kind()
	}
	switch kind {
	case reflect.Struct:
		return badRequest(codeInvalidJSON,
			fmt.Sprintf(`request body must be a JSON object like {"operands": [1, 2]}, got %s`, e.Value))
	case reflect.Slice:
		return badRequest(codeInvalidOperand, fmt.Sprintf(`"operands" must be an array of numbers, got %s`, e.Value))
	default:
		// A single operand. Numbers only fail here when they overflow float64
		// (e.g. 1e400); the decoder then reports Value as "number <literal>".
		if strings.HasPrefix(e.Value, "number") {
			return badRequest(codeInvalidOperand, "operand is out of range for a 64-bit float")
		}
		return badRequest(codeInvalidOperand, fmt.Sprintf("each operand must be a number, got %s", e.Value))
	}
}

func truncate(s string) string {
	if len(s) <= maxEchoLen {
		return s
	}
	return s[:maxEchoLen] + "…"
}
