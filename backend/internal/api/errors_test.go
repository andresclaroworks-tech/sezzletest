package api

import (
	"errors"
	"fmt"
	"net/http"
	"testing"

	"github.com/example/calculator/internal/calculator"
)

func TestMapDomainError(t *testing.T) {
	tests := []struct {
		err        error
		wantStatus int
		wantCode   string
	}{
		{calculator.ErrDivisionByZero, http.StatusUnprocessableEntity, "division_by_zero"},
		{calculator.ErrNegativeSquareRoot, http.StatusUnprocessableEntity, "negative_square_root"},
		{calculator.ErrUndefined, http.StatusUnprocessableEntity, "undefined_result"},
		{calculator.ErrOutOfRange, http.StatusUnprocessableEntity, "result_out_of_range"},
		{calculator.ErrInvalidOperand, http.StatusBadRequest, "invalid_operand"},
		{fmt.Errorf("wrapped: %w", calculator.ErrInvalidArity), http.StatusBadRequest, "invalid_operand"},
		{calculator.ErrUnknownOperation, http.StatusNotFound, "unknown_operation"},
		{errors.New("something else"), http.StatusInternalServerError, "internal_error"},
	}
	for _, tc := range tests {
		t.Run(tc.wantCode, func(t *testing.T) {
			status, code := mapDomainError(tc.err)
			if status != tc.wantStatus || code != tc.wantCode {
				t.Errorf("mapDomainError(%v) = %d %q, want %d %q", tc.err, status, code, tc.wantStatus, tc.wantCode)
			}
		})
	}
}

func TestExpectedType(t *testing.T) {
	if got := expectedType("operands"); got != "an array of numbers" {
		t.Errorf("got %q", got)
	}
	if got := expectedType("operands.0"); got != "a number" {
		t.Errorf("got %q", got)
	}
}
