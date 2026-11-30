package main

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func fakeEnv(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestEnvOr(t *testing.T) {
	env := fakeEnv(map[string]string{"SET": "value"})
	if got := envOr(env, "SET", "fallback"); got != "value" {
		t.Errorf("got %q, want value", got)
	}
	if got := envOr(env, "UNSET", "fallback"); got != "fallback" {
		t.Errorf("got %q, want fallback", got)
	}
}

func TestRunShutsDownOnCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	done := make(chan error, 1)
	go func() {
		done <- run(ctx, logger, fakeEnv(map[string]string{"PORT": "0", "STATIC_DIR": t.TempDir()}))
	}()

	time.Sleep(50 * time.Millisecond)
	cancel()

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("run returned %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("run did not shut down")
	}
}

func TestRunReturnsListenError(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	err := run(context.Background(), logger, fakeEnv(map[string]string{"PORT": "not-a-port"}))
	if err == nil {
		t.Fatal("expected an error for an invalid port")
	}
}

func TestHealthcheck(t *testing.T) {
	ok := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	defer ok.Close()
	if err := healthcheck(ok.URL); err != nil {
		t.Errorf("healthy server: %v", err)
	}

	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer bad.Close()
	if err := healthcheck(bad.URL); err == nil {
		t.Error("expected error for 503")
	}

	if err := healthcheck("http://127.0.0.1:1/healthz"); err == nil {
		t.Error("expected error for unreachable server")
	}
}
