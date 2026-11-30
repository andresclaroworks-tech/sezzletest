package api

import (
	"errors"
	"fmt"
	"net/http"
	"testing"

	"github.com/andresclaroworks-tech/sezzletest/backend/internal/calculator"
)

func TestFromDomainError(t *testing.T) {
	tests := []struct {
		err         error
		wantStatus  int
		wantCode    string
		wantMessage string
	}{
		{calculator.ErrDivisionByZero, http.StatusUnprocessableEntity, codeDivisionByZero, "division by zero"},
		{calculator.ErrNegativeSquareRoot, http.StatusUnprocessableEntity, codeNegativeSquareRoot, "square root of a negative number"},
		{calculator.ErrUndefined, http.StatusUnprocessableEntity, codeUndefinedResult, "result is not a real number"},
		{calculator.ErrOutOfRange, http.StatusUnprocessableEntity, codeResultOutOfRange, "result is out of range"},
		{calculator.ErrInvalidOperand, http.StatusBadRequest, codeInvalidOperand, "operand must be a finite number"},
		{fmt.Errorf("wrapped: %w", calculator.ErrInvalidArity), http.StatusBadRequest, codeInvalidOperand, "wrapped: invalid number of operands"},
		{calculator.ErrUnknownOperation, http.StatusNotFound, codeUnknownOperation, "unknown operation"},
		// Unexpected errors must not leak their internals to clients.
		{errors.New("db password is hunter2"), http.StatusInternalServerError, codeInternal, "internal server error"},
	}
	for _, tc := range tests {
		t.Run(tc.wantCode, func(t *testing.T) {
			got := fromDomainError(tc.err)
			if got.status != tc.wantStatus || got.code != tc.wantCode || got.message != tc.wantMessage {
				t.Errorf("fromDomainError(%v) = %+v, want {%d %s %q}", tc.err, *got, tc.wantStatus, tc.wantCode, tc.wantMessage)
			}
		})
	}
}

func TestStatusRecorderUnwraps(t *testing.T) {
	inner := &dummyWriter{}
	rec := &statusRecorder{ResponseWriter: inner}
	if rec.Unwrap() != inner {
		t.Error("Unwrap should return the wrapped writer")
	}
}

type dummyWriter struct{ http.ResponseWriter }
