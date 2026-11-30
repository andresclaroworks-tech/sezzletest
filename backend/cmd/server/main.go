// Command server runs the calculator REST API and, optionally, serves the
// built frontend from STATIC_DIR.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/example/calculator/internal/api"
)

func main() {
	// `server healthcheck` probes a running instance and exits 0/1. It lets
	// container healthchecks work in the distroless image (no shell or curl).
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		url := "http://127.0.0.1:" + envOr(os.Getenv, "PORT", "8080") + "/healthz"
		if err := healthcheck(url); err != nil {
			fmt.Fprintln(os.Stderr, "unhealthy:", err)
			os.Exit(1)
		}
		return
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, logger, os.Getenv); err != nil {
		logger.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

// run starts the server and blocks until ctx is cancelled (then shuts down
// gracefully) or the listener fails. getenv is injected for testability.
func run(ctx context.Context, logger *slog.Logger, getenv func(string) string) error {
	addr := ":" + envOr(getenv, "PORT", "8080")

	var static http.Handler
	if dir := getenv("STATIC_DIR"); dir != "" {
		static = api.SPAHandler(os.DirFS(dir))
		logger.Info("serving frontend", "dir", dir)
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           api.NewRouter(logger, static),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("listening", "addr", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}

// healthcheck returns nil if url answers 200 OK within a short timeout.
func healthcheck(url string) error {
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("status %d", resp.StatusCode)
	}
	return nil
}

func envOr(getenv func(string) string, key, fallback string) string {
	if v := getenv(key); v != "" {
		return v
	}
	return fallback
}
