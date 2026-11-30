package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(NewRouter(slog.New(slog.NewTextHandler(io.Discard, nil))))
	t.Cleanup(srv.Close)
	return srv
}

func do(t *testing.T, srv *httptest.Server, method, path, contentType, body string) (*http.Response, []byte) {
	t.Helper()
	req, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp, b
}

func TestCalculateSuccess(t *testing.T) {
	srv := newTestServer(t)
	tests := []struct {
		op   string
		body string
		want float64
	}{
		{"add", `{"operands":[2,3]}`, 5},
		{"subtract", `{"operands":[2,3]}`, -1},
		{"multiply", `{"operands":[2.5,4]}`, 10},
		{"divide", `{"operands":[7,2]}`, 3.5},
		{"power", `{"operands":[2,8]}`, 256},
		{"sqrt", `{"operands":[81]}`, 9},
		{"percentage", `{"operands":[20,50]}`, 10},
	}
	for _, tc := range tests {
		t.Run(tc.op, func(t *testing.T) {
			resp, body := do(t, srv, http.MethodPost, "/api/v1/operations/"+tc.op, "application/json", tc.body)
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, body = %s", resp.StatusCode, body)
			}
			if ct := resp.Header.Get("Content-Type"); ct != "application/json" {
				t.Errorf("Content-Type = %q", ct)
			}
			var got CalculationResponse
			if err := json.Unmarshal(body, &got); err != nil {
				t.Fatal(err)
			}
			if got.Result != tc.want || got.Operation != tc.op {
				t.Errorf("got %+v, want result %v for %s", got, tc.want, tc.op)
			}
		})
	}
}

func TestCalculateErrors(t *testing.T) {
	srv := newTestServer(t)
	tests := []struct {
		name        string
		method      string
		path        string
		contentType string
		body        string
		wantStatus  int
		wantCode    string
	}{
		{"division by zero", "POST", "/api/v1/operations/divide", "application/json", `{"operands":[1,0]}`, 422, "division_by_zero"},
		{"negative sqrt", "POST", "/api/v1/operations/sqrt", "application/json", `{"operands":[-4]}`, 422, "negative_square_root"},
		{"undefined power", "POST", "/api/v1/operations/power", "application/json", `{"operands":[-8,0.5]}`, 422, "undefined_result"},
		{"overflow", "POST", "/api/v1/operations/power", "application/json", `{"operands":[10,309]}`, 422, "result_out_of_range"},
		{"unknown operation", "POST", "/api/v1/operations/modulo", "application/json", `{"operands":[1,2]}`, 404, "unknown_operation"},
		{"empty body", "POST", "/api/v1/operations/add", "application/json", ``, 400, "invalid_json"},
		{"malformed json", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1,`, 400, "invalid_json"},
		{"syntax error", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1,}`, 400, "invalid_json"},
		{"trailing data", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1,2]} {}`, 400, "invalid_json"},
		{"unknown field", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1,2],"x":1}`, 400, "invalid_json"},
		{"missing operands", "POST", "/api/v1/operations/add", "application/json", `{}`, 400, "missing_operands"},
		{"too few operands", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1]}`, 400, "invalid_operand_count"},
		{"too many for sqrt", "POST", "/api/v1/operations/sqrt", "application/json", `{"operands":[1,2]}`, 400, "invalid_operand_count"},
		{"string operand", "POST", "/api/v1/operations/add", "application/json", `{"operands":["1",2]}`, 400, "invalid_operand"},
		{"operands not array", "POST", "/api/v1/operations/add", "application/json", `{"operands":5}`, 400, "invalid_operand"},
		{"null operand", "POST", "/api/v1/operations/add", "application/json", `{"operands":[null,2]}`, 400, "invalid_operand"},
		{"unrepresentable number", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1e400,2]}`, 400, "invalid_operand"},
		{"wrong content type", "POST", "/api/v1/operations/add", "text/plain", `{"operands":[1,2]}`, 415, "unsupported_media_type"},
		{"body too large", "POST", "/api/v1/operations/add", "application/json", `{"operands":[1,2],"pad":"` + strings.Repeat("x", 5000) + `"}`, 413, "body_too_large"},
		{"wrong method on op", "GET", "/api/v1/operations/add", "", ``, 405, "method_not_allowed"},
		{"wrong method on list", "DELETE", "/api/v1/operations", "", ``, 405, "method_not_allowed"},
		{"unknown api path", "GET", "/api/v2/nothing", "", ``, 404, "not_found"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			resp, body := do(t, srv, tc.method, tc.path, tc.contentType, tc.body)
			if resp.StatusCode != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %s)", resp.StatusCode, tc.wantStatus, body)
			}
			var got ErrorBody
			if err := json.Unmarshal(body, &got); err != nil {
				t.Fatalf("error body is not JSON: %s", body)
			}
			if got.Error.Code != tc.wantCode {
				t.Errorf("code = %q, want %q (message %q)", got.Error.Code, tc.wantCode, got.Error.Message)
			}
			if got.Error.Message == "" {
				t.Error("error message is empty")
			}
		})
	}
}

// Clients rely on error messages to fix their requests, so each kind of bad
// input must be described accurately (not just get the right code).
func TestInvalidDataMessages(t *testing.T) {
	srv := newTestServer(t)
	tests := []struct {
		name, body, wantCode, wantMessage string
	}{
		{"body is an array", `[1,2]`, "invalid_json", `request body must be a JSON object like {"operands": [1, 2]}, got array`},
		{"body is a string", `"hi"`, "invalid_json", `request body must be a JSON object like {"operands": [1, 2]}, got string`},
		{"operands is a number", `{"operands":5}`, "invalid_operand", `"operands" must be an array of numbers, got number`},
		{"operands is a string", `{"operands":"1,2"}`, "invalid_operand", `"operands" must be an array of numbers, got string`},
		{"string operand", `{"operands":["1",2]}`, "invalid_operand", "each operand must be a number, got string"},
		{"bool operand", `{"operands":[true,2]}`, "invalid_operand", "each operand must be a number, got bool"},
		{"nested array operand", `{"operands":[[1],2]}`, "invalid_operand", "each operand must be a number, got array"},
		{"object operand", `{"operands":[{},2]}`, "invalid_operand", "each operand must be a number, got object"},
		{"null operand", `{"operands":[1,null]}`, "invalid_operand", "operand 1 must be a number, got null"},
		{"overflowing operand", `{"operands":[1e400,2]}`, "invalid_operand", "operand is out of range for a 64-bit float"},
		{"unknown field", `{"operands":[1,2],"op":"add"}`, "invalid_json", `unknown field "op"; only "operands" is allowed`},
		{"body is JSON null", `null`, "missing_operands", `"operands" is required`},
		{"empty operands", `{"operands":[]}`, "invalid_operand_count", "expected 2 operand(s), got 0"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			resp, body := do(t, srv, http.MethodPost, "/api/v1/operations/add", "application/json", tc.body)
			var got ErrorBody
			if resp.StatusCode != http.StatusBadRequest || json.Unmarshal(body, &got) != nil {
				t.Fatalf("status = %d, body = %s", resp.StatusCode, body)
			}
			if got.Error.Code != tc.wantCode || got.Error.Message != tc.wantMessage {
				t.Errorf("got %q / %q\nwant %q / %q", got.Error.Code, got.Error.Message, tc.wantCode, tc.wantMessage)
			}
		})
	}
}

func TestUnknownOperationMessageIsBoundedAndHelpful(t *testing.T) {
	srv := newTestServer(t)
	resp, body := do(t, srv, http.MethodPost, "/api/v1/operations/"+strings.Repeat("x", 300), "application/json", `{"operands":[1,2]}`)
	var got ErrorBody
	if resp.StatusCode != http.StatusNotFound || json.Unmarshal(body, &got) != nil {
		t.Fatalf("status = %d, body = %s", resp.StatusCode, body)
	}
	want := `unknown operation "` + strings.Repeat("x", 32) + `…"; supported: add, divide, multiply, percentage, power, sqrt, subtract`
	if got.Error.Message != want {
		t.Errorf("message = %q\nwant      %q", got.Error.Message, want)
	}
}

func TestJSONResponseHeaders(t *testing.T) {
	srv := newTestServer(t)
	for _, tc := range []struct{ path, body string }{
		{"/api/v1/operations/add", `{"operands":[1,2]}`},    // success
		{"/api/v1/operations/divide", `{"operands":[1,0]}`}, // error
	} {
		resp, _ := do(t, srv, http.MethodPost, tc.path, "application/json", tc.body)
		for header, want := range map[string]string{
			"Content-Type":           "application/json",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control":          "no-store",
		} {
			if got := resp.Header.Get(header); got != want {
				t.Errorf("%s: %s = %q, want %q", tc.path, header, got, want)
			}
		}
	}
}

func TestCalculateWithoutContentTypeIsAccepted(t *testing.T) {
	srv := newTestServer(t)
	resp, body := do(t, srv, http.MethodPost, "/api/v1/operations/add", "", `{"operands":[1,1]}`)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, body = %s", resp.StatusCode, body)
	}
}

func TestListOperations(t *testing.T) {
	srv := newTestServer(t)
	resp, body := do(t, srv, http.MethodGet, "/api/v1/operations", "", "")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", resp.StatusCode)
	}
	var got struct {
		Operations []struct {
			Name  string `json:"name"`
			Arity int    `json:"arity"`
		} `json:"operations"`
	}
	if err := json.Unmarshal(body, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Operations) != 7 {
		t.Errorf("got %d operations, want 7", len(got.Operations))
	}
}

func TestHealth(t *testing.T) {
	srv := newTestServer(t)
	resp, body := do(t, srv, http.MethodGet, "/healthz", "", "")
	if resp.StatusCode != http.StatusOK || !strings.Contains(string(body), "ok") {
		t.Fatalf("status = %d, body = %s", resp.StatusCode, body)
	}
}

func TestCORSPreflight(t *testing.T) {
	srv := newTestServer(t)
	req, _ := http.NewRequest(http.MethodOptions, srv.URL+"/api/v1/operations/add", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("Access-Control-Request-Method", "POST")
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Errorf("status = %d, want 204", resp.StatusCode)
	}
	if got := resp.Header.Get("Access-Control-Allow-Origin"); got != "*" {
		t.Errorf("Allow-Origin = %q", got)
	}
}

func TestUnknownPathsReturnJSON404(t *testing.T) {
	srv := newTestServer(t)
	for _, path := range []string{"/", "/index.html", "/api/v2/nothing"} {
		resp, body := do(t, srv, http.MethodGet, path, "", "")
		var got ErrorBody
		if resp.StatusCode != http.StatusNotFound || json.Unmarshal(body, &got) != nil || got.Error.Code != "not_found" {
			t.Errorf("GET %s = %d %s, want JSON 404 not_found", path, resp.StatusCode, body)
		}
	}
}

func TestRecovererReturns500(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := recoverer(logger)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", rec.Code)
	}
}
