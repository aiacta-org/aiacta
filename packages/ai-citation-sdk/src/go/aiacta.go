// Package aiacta provides the Go implementation of the AIACTA Citation SDK (§3.4).
//
// Implements:
//   - VerifyWebhookSignature — HMAC-SHA256 request verification (§3.4A)
//   - ProcessEvent           — Idempotent citation event processing (§3.2)
//   - WithRetry              — Delivery retry schedule (§3.5, sender/gateway side)
//   - WithRetryContext       — Context-aware delivery retry with jitter, Retry-After, and attempt timeouts (§3.5)
//   - TruncateToMinute       — Event timestamp minute precision (§3.2)
package aiacta

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// TimestampToleranceSeconds is the maximum allowed clock skew for webhook
// signature verification, preventing replay attacks (§3.4A).
const TimestampToleranceSeconds = 300

// DefaultAttemptTimeout is the default per-attempt timeout (§3.5: 10s limit).
const DefaultAttemptTimeout = 10 * time.Second

// RetryDelaysSeconds defines the delivery retry schedule (§3.5).
// Attempt 1: immediate, Attempt 2: 30s, 3: 5m, 4: 30m, 5: 2h, 6: 12h.
var RetryDelaysSeconds = []int{0, 30, 300, 1800, 7200, 43200}

// HTTPStatusError represents a non-2xx HTTP response and optional Retry-After delay.
type HTTPStatusError struct {
	StatusCode int
	RetryAfter time.Duration
	Err        error
}

func (e *HTTPStatusError) Error() string {
	if e.Err != nil {
		return fmt.Sprintf("HTTP %d: %v", e.StatusCode, e.Err)
	}
	return fmt.Sprintf("HTTP %d", e.StatusCode)
}

func (e *HTTPStatusError) Unwrap() error {
	return e.Err
}

// ParseRetryAfter parses an HTTP Retry-After header (delta-seconds or HTTP-date).
func ParseRetryAfter(headerVal string, now time.Time) (time.Duration, bool) {
	trimmed := strings.TrimSpace(headerVal)
	if trimmed == "" {
		return 0, false
	}
	if secs, err := strconv.ParseFloat(trimmed, 64); err == nil && !math.IsNaN(secs) && !math.IsInf(secs, 0) && secs >= 0 {
		return time.Duration(secs * float64(time.Second)), true
	}
	if t, err := http.ParseTime(trimmed); err == nil {
		diff := t.Sub(now)
		if diff < 0 {
			return 0, true
		}
		return diff, true
	}
	return 0, false
}

// DefaultShouldRetry skips permanent 4xx client errors except 408 and 429.
func DefaultShouldRetry(err error) bool {
	if err == nil {
		return true
	}
	if errors.Is(err, context.Canceled) {
		return false
	}
	var statusErr *HTTPStatusError
	if errors.As(err, &statusErr) {
		if statusErr.StatusCode >= 400 && statusErr.StatusCode < 500 {
			return statusErr.StatusCode == http.StatusRequestTimeout || statusErr.StatusCode == http.StatusTooManyRequests
		}
	}
	return true
}

// RetryConfig configures WithRetryContext behavior.
type RetryConfig struct {
	ShouldRetry    func(error) bool
	Jitter         bool
	AttemptTimeout time.Duration
	DelaysSeconds  []int
	MaxDelay       time.Duration
	Sleep          func(context.Context, time.Duration) error
	RandFloat64    func() float64
}

// RetryOption customizes RetryConfig.
type RetryOption func(*RetryConfig)

// WithShouldRetry sets a custom retry predicate.
func WithShouldRetry(fn func(error) bool) RetryOption {
	return func(c *RetryConfig) {
		if fn != nil {
			c.ShouldRetry = fn
		}
	}
}

// WithJitter enables or disables full jitter on retry delays (default false).
func WithJitter(enabled bool) RetryOption {
	return func(c *RetryConfig) {
		c.Jitter = enabled
	}
}

// WithAttemptTimeout sets the per-attempt timeout (0 disables timeout).
func WithAttemptTimeout(d time.Duration) RetryOption {
	return func(c *RetryConfig) {
		c.AttemptTimeout = d
	}
}

// WithDelaysSeconds overrides the retry delay schedule in seconds.
func WithDelaysSeconds(delays []int) RetryOption {
	return func(c *RetryConfig) {
		if len(delays) > 0 {
			c.DelaysSeconds = delays
		}
	}
}

// WithMaxDelay caps the computed backoff / Retry-After delay.
func WithMaxDelay(d time.Duration) RetryOption {
	return func(c *RetryConfig) {
		c.MaxDelay = d
	}
}

// WithSleep overrides the sleep function (primarily for deterministic tests).
func WithSleep(fn func(context.Context, time.Duration) error) RetryOption {
	return func(c *RetryConfig) {
		if fn != nil {
			c.Sleep = fn
		}
	}
}

func defaultSleepContext(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
			return nil
		}
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func runAttemptWithTimeout(ctx context.Context, timeout time.Duration, fn func(context.Context) error) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if timeout <= 0 {
		return fn(ctx)
	}

	attemptCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	done := make(chan error, 1)
	go func() {
		done <- fn(attemptCtx)
	}()

	select {
	case <-attemptCtx.Done():
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("attempt timed out after %s (§3.5): %w", timeout, attemptCtx.Err())
	case err := <-done:
		return err
	}
}

// CitationEvent represents a single AIACTA citation event payload (§3.2).
type CitationEvent struct {
	SchemaVersion  string      `json:"schema_version"`
	Provider       string      `json:"provider"`
	EventType      string      `json:"event_type"`
	EventID        string      `json:"event_id"`
	IdempotencyKey string      `json:"idempotency_key"`
	Timestamp      string      `json:"timestamp"` // minute precision only (§3.2)
	Citation       Citation    `json:"citation"`
	Attribution    Attribution `json:"attribution"`
}

// Citation holds the per-event citation details.
type Citation struct {
	URL             string `json:"url"`
	CitationType    string `json:"citation_type"`
	ContextSummary  string `json:"context_summary,omitempty"`
	QueryCategoryL1 string `json:"query_category_l1,omitempty"`
	QueryCategoryL2 string `json:"query_category_l2,omitempty"`
	Model           string `json:"model,omitempty"`
	ResponseLocale  string `json:"response_locale,omitempty"`
	UserCountry     string `json:"user_country,omitempty"` // country-level only (§3.3)
}

// Attribution describes how the citation was presented to the user.
type Attribution struct {
	DisplayType   string `json:"display_type"`
	UserInterface string `json:"user_interface"`
}

// VerifyWebhookSignature validates an AIACTA-Webhook-Signature header.
func VerifyWebhookSignature(rawBody []byte, timestamp, sigHeader, secret string) (bool, error) {
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return false, fmt.Errorf("invalid timestamp value %q: %w", timestamp, err)
	}
	if math.Abs(float64(time.Now().Unix()-ts)) > TimestampToleranceSeconds {
		return false, fmt.Errorf("timestamp outside %ds tolerance window — possible replay attack", TimestampToleranceSeconds)
	}

	signed := append([]byte(timestamp+"."), rawBody...)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(signed)
	expected := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	received := strings.TrimPrefix(sigHeader, "sha256=")

	return hmac.Equal([]byte(expected), []byte("sha256="+received)), nil
}

// TruncateToMinute truncates an ISO 8601 timestamp to minute precision
// as required by §3.2 (prevents timing-attack re-identification of users).
func TruncateToMinute(t time.Time) string {
	u := t.UTC()
	truncated := time.Date(u.Year(), u.Month(), u.Day(), u.Hour(), u.Minute(), 0, 0, time.UTC)
	return truncated.Format("2006-01-02T15:04:00Z")
}

// IdempotencyStore is the interface that callers must implement to track
// processed event keys (§3.2: safe at-least-once reprocessing).
type IdempotencyStore interface {
	Has(key string) bool
	Set(key string)
}

// EventHandler is called once per unique citation event.
type EventHandler func(event CitationEvent) error

// ProcessEvent processes a single CitationEvent or a batch, skipping
// events whose idempotency_key has already been processed (§3.2).
func ProcessEvent(events []CitationEvent, store IdempotencyStore, handler EventHandler) error {
	for _, e := range events {
		if store.Has(e.IdempotencyKey) {
			continue
		}
		if err := handler(e); err != nil {
			return fmt.Errorf("handler error for event %s: %w", e.EventID, err)
		}
		store.Set(e.IdempotencyKey)
	}
	return nil
}

// WithRetryContext executes fn using the AIACTA delivery retry schedule (§3.5)
// with cancellation, per-attempt timeout, Retry-After, jitter, and permanent error handling.
func WithRetryContext(ctx context.Context, fn func(context.Context) error, opts ...RetryOption) error {
	if ctx == nil {
		ctx = context.Background()
	}
	cfg := RetryConfig{
		ShouldRetry:    DefaultShouldRetry,
		Jitter:         false,
		AttemptTimeout: DefaultAttemptTimeout,
		DelaysSeconds:  RetryDelaysSeconds,
		Sleep:          defaultSleepContext,
		RandFloat64:    rand.Float64,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(&cfg)
		}
	}

	var lastErr error
	for attempt, baseSec := range cfg.DelaysSeconds {
		if err := ctx.Err(); err != nil {
			return err
		}

		if attempt > 0 {
			delay := time.Duration(baseSec) * time.Second
			if cfg.Jitter && delay > 0 {
				delay = time.Duration(cfg.RandFloat64() * float64(delay))
			}
			var statusErr *HTTPStatusError
			if errors.As(lastErr, &statusErr) && statusErr.RetryAfter > delay {
				delay = statusErr.RetryAfter
			}
			if cfg.MaxDelay > 0 && delay > cfg.MaxDelay {
				delay = cfg.MaxDelay
			}
			if err := cfg.Sleep(ctx, delay); err != nil {
				return err
			}
		}

		err := runAttemptWithTimeout(ctx, cfg.AttemptTimeout, fn)
		if err == nil {
			return nil
		}
		lastErr = err
		if errors.Is(err, context.Canceled) || ctx.Err() != nil {
			return err
		}
		if !cfg.ShouldRetry(err) {
			return err
		}
		if attempt == len(cfg.DelaysSeconds)-1 {
			return fmt.Errorf("dead-lettered after %d attempts: %w", len(cfg.DelaysSeconds), err)
		}
	}
	return nil
}

// WithRetry executes fn up to len(RetryDelaysSeconds) times using the
// AIACTA delivery retry schedule (§3.5). Returns an error if all attempts fail.
func WithRetry(fn func() error) error {
	return WithRetryContext(context.Background(), func(_ context.Context) error {
		return fn()
	})
}
