// Package calculator implements the arithmetic domain logic, independent of
// any transport (HTTP, CLI, ...). Every operation is a pure function and all
// failure modes are reported through sentinel errors so callers can map them
// to their own error representation.
package calculator

import (
	"errors"
	"fmt"
	"math"
	"sort"
)

// Sentinel errors returned by Evaluate. Use errors.Is to test for them.
var (
	ErrUnknownOperation   = errors.New("unknown operation")
	ErrInvalidArity       = errors.New("invalid number of operands")
	ErrInvalidOperand     = errors.New("operand must be a finite number")
	ErrDivisionByZero     = errors.New("division by zero")
	ErrNegativeSquareRoot = errors.New("square root of a negative number")
	ErrUndefined          = errors.New("result is not a real number")
	ErrOutOfRange         = errors.New("result is out of range")
)

// Operation describes a single calculator operation.
type Operation struct {
	Name        string `json:"name"`
	Symbol      string `json:"symbol"`
	Arity       int    `json:"arity"`
	Description string `json:"description"`

	fn func(args []float64) (float64, error)
}

var registry = map[string]Operation{
	"add": {
		Name: "add", Symbol: "+", Arity: 2, Description: "a + b",
		fn: func(x []float64) (float64, error) { return Add(x[0], x[1]), nil },
	},
	"subtract": {
		Name: "subtract", Symbol: "−", Arity: 2, Description: "a − b",
		fn: func(x []float64) (float64, error) { return Subtract(x[0], x[1]), nil },
	},
	"multiply": {
		Name: "multiply", Symbol: "×", Arity: 2, Description: "a × b",
		fn: func(x []float64) (float64, error) { return Multiply(x[0], x[1]), nil },
	},
	"divide": {
		Name: "divide", Symbol: "÷", Arity: 2, Description: "a ÷ b",
		fn: func(x []float64) (float64, error) { return Divide(x[0], x[1]) },
	},
	"power": {
		Name: "power", Symbol: "^", Arity: 2, Description: "a raised to the power of b",
		fn: func(x []float64) (float64, error) { return Power(x[0], x[1]) },
	},
	"sqrt": {
		Name: "sqrt", Symbol: "√", Arity: 1, Description: "square root of a",
		fn: func(x []float64) (float64, error) { return Sqrt(x[0]) },
	},
	"percentage": {
		Name: "percentage", Symbol: "%", Arity: 2, Description: "a percent of b (a / 100 × b)",
		fn: func(x []float64) (float64, error) { return Percentage(x[0], x[1]), nil },
	},
}

// Operations returns all supported operations sorted by name.
func Operations() []Operation {
	ops := make([]Operation, 0, len(registry))
	for _, op := range registry {
		ops = append(ops, op)
	}
	sort.Slice(ops, func(i, j int) bool { return ops[i].Name < ops[j].Name })
	return ops
}

// Lookup returns the operation registered under name.
func Lookup(name string) (Operation, bool) {
	op, ok := registry[name]
	return op, ok
}

// Evaluate runs the named operation against operands. It validates arity and
// operand finiteness, and guarantees that a nil error implies a finite result.
func Evaluate(name string, operands ...float64) (float64, error) {
	op, ok := registry[name]
	if !ok {
		return 0, fmt.Errorf("%w: %q", ErrUnknownOperation, name)
	}
	if len(operands) != op.Arity {
		return 0, fmt.Errorf("%w: %s expects %d, got %d", ErrInvalidArity, name, op.Arity, len(operands))
	}
	for _, v := range operands {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return 0, ErrInvalidOperand
		}
	}

	result, err := op.fn(operands)
	if err != nil {
		return 0, err
	}
	switch {
	case math.IsNaN(result):
		return 0, ErrUndefined
	case math.IsInf(result, 0):
		return 0, ErrOutOfRange
	case result == 0:
		return 0, nil // normalise -0 to 0
	}
	return result, nil
}

// Add returns a + b.
func Add(a, b float64) float64 { return a + b }

// Subtract returns a - b.
func Subtract(a, b float64) float64 { return a - b }

// Multiply returns a * b.
func Multiply(a, b float64) float64 { return a * b }

// Divide returns a / b, or ErrDivisionByZero when b is zero.
func Divide(a, b float64) (float64, error) {
	if b == 0 {
		return 0, ErrDivisionByZero
	}
	return a / b, nil
}

// Power returns a raised to b. Raising zero to a negative power is reported as
// a division by zero; a negative base with a fractional exponent yields
// ErrUndefined (no real result).
func Power(a, b float64) (float64, error) {
	if a == 0 && b < 0 {
		return 0, ErrDivisionByZero
	}
	r := math.Pow(a, b)
	if math.IsNaN(r) {
		return 0, ErrUndefined
	}
	return r, nil
}

// Sqrt returns the square root of a, or ErrNegativeSquareRoot when a < 0.
func Sqrt(a float64) (float64, error) {
	if a < 0 {
		return 0, ErrNegativeSquareRoot
	}
	return math.Sqrt(a), nil
}

// Percentage returns a percent of b, i.e. a / 100 * b.
func Percentage(a, b float64) float64 { return a / 100 * b }
