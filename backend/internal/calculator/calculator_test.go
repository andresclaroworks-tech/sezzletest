package calculator

import (
	"errors"
	"math"
	"testing"
)

func TestEvaluate(t *testing.T) {
	tests := []struct {
		name     string
		op       string
		operands []float64
		want     float64
		wantErr  error
	}{
		{"add integers", "add", []float64{2, 3}, 5, nil},
		{"add negatives", "add", []float64{-2.5, -0.5}, -3, nil},
		{"subtract", "subtract", []float64{10, 4}, 6, nil},
		{"subtract to negative", "subtract", []float64{4, 10}, -6, nil},
		{"multiply", "multiply", []float64{6, 7}, 42, nil},
		{"multiply by zero normalises -0", "multiply", []float64{-5, 0}, 0, nil},
		{"divide", "divide", []float64{10, 4}, 2.5, nil},
		{"divide by zero", "divide", []float64{1, 0}, 0, ErrDivisionByZero},
		{"divide zero by zero", "divide", []float64{0, 0}, 0, ErrDivisionByZero},
		{"power", "power", []float64{2, 10}, 1024, nil},
		{"power negative exponent", "power", []float64{2, -2}, 0.25, nil},
		{"power fractional exponent", "power", []float64{9, 0.5}, 3, nil},
		{"power zero to negative", "power", []float64{0, -1}, 0, ErrDivisionByZero},
		{"power negative base fractional exp", "power", []float64{-8, 1.0 / 3}, 0, ErrUndefined},
		{"power overflow", "power", []float64{10, 400}, 0, ErrOutOfRange},
		{"sqrt", "sqrt", []float64{16}, 4, nil},
		{"sqrt zero", "sqrt", []float64{0}, 0, nil},
		{"sqrt negative", "sqrt", []float64{-1}, 0, ErrNegativeSquareRoot},
		{"percentage", "percentage", []float64{15, 200}, 30, nil},
		{"percentage over 100", "percentage", []float64{150, 40}, 60, nil},
		{"multiply overflow", "multiply", []float64{math.MaxFloat64, 2}, 0, ErrOutOfRange},
		{"unknown op", "modulo", []float64{1, 2}, 0, ErrUnknownOperation},
		{"too few operands", "add", []float64{1}, 0, ErrInvalidArity},
		{"too many operands", "sqrt", []float64{1, 2}, 0, ErrInvalidArity},
		{"NaN operand", "add", []float64{math.NaN(), 1}, 0, ErrInvalidOperand},
		{"Inf operand", "add", []float64{math.Inf(1), 1}, 0, ErrInvalidOperand},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := Evaluate(tc.op, tc.operands...)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("Evaluate(%q, %v) error = %v, want %v", tc.op, tc.operands, err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("Evaluate(%q, %v) unexpected error: %v", tc.op, tc.operands, err)
			}
			if math.Abs(got-tc.want) > 1e-12 {
				t.Errorf("Evaluate(%q, %v) = %v, want %v", tc.op, tc.operands, got, tc.want)
			}
			if got == 0 && math.Signbit(got) {
				t.Errorf("Evaluate(%q, %v) returned negative zero", tc.op, tc.operands)
			}
		})
	}
}

func TestOperationsSortedAndComplete(t *testing.T) {
	ops := Operations()
	want := []string{"add", "divide", "multiply", "percentage", "power", "sqrt", "subtract"}
	if len(ops) != len(want) {
		t.Fatalf("got %d operations, want %d", len(ops), len(want))
	}
	for i, name := range want {
		if ops[i].Name != name {
			t.Errorf("ops[%d] = %q, want %q", i, ops[i].Name, name)
		}
		if ops[i].Arity < 1 || ops[i].Arity > 2 {
			t.Errorf("%s has unexpected arity %d", ops[i].Name, ops[i].Arity)
		}
	}
}

func TestLookup(t *testing.T) {
	if op, ok := Lookup("sqrt"); !ok || op.Arity != 1 {
		t.Errorf("Lookup(sqrt) = %+v, %v", op, ok)
	}
	if _, ok := Lookup("nope"); ok {
		t.Error("Lookup(nope) should not be found")
	}
}
