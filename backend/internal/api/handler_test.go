package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	static := SPAHandler(fstest.MapFS{
		"index.html":    {Data: []byte("<html>app</html>")},
		"assets/app.js": {Data: []byte("console.log(1)")},
	})
	srv := httptest.NewServer(NewRouter(slog.New(slog.NewTextHandler(io.Discard, nil)), static))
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

func TestStaticFallsBackToIndex(t *testing.T) {
	srv := newTestServer(t)
	for path, want := range map[string]string{
		"/":              "<html>app</html>",
		"/some/route":    "<html>app</html>",
		"/assets/app.js": "console.log(1)",
	} {
		resp, body := do(t, srv, http.MethodGet, path, "", "")
		if resp.StatusCode != http.StatusOK || string(body) != want {
			t.Errorf("GET %s = %d %q, want %q", path, resp.StatusCode, body, want)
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
