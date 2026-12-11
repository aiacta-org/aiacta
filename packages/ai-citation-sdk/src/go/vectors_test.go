package aiacta

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

type sharedVectors struct {
	WebhookSignature struct {
		Secret  string `json:"secret"`
		Payload string `json:"payload"`
		Cases   []struct {
			Name          string  `json:"name"`
			SigHeader     *string `json:"sig_header"`
			Secret        *string `json:"secret"`
			ExpectedValid bool    `json:"expected_valid"`
			ExpectedError bool    `json:"expected_error"`
		} `json:"cases"`
	} `json:"webhook_signature"`
}

func signPayload(ts, payload, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(fmt.Sprintf("%s.%s", ts, payload)))
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

func TestSharedVectors(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "shared", "test-vectors.json"))
	if err != nil {
		t.Fatalf("failed to read shared test vectors: %v", err)
	}
	var vec sharedVectors
	if err := json.Unmarshal(data, &vec); err != nil {
		t.Fatalf("failed to parse shared test vectors: %v", err)
	}

	ts := strconv.FormatInt(time.Now().Unix(), 10)
	validSig := signPayload(ts, vec.WebhookSignature.Payload, vec.WebhookSignature.Secret)
	ok, err := VerifyWebhookSignature([]byte(vec.WebhookSignature.Payload), ts, validSig, vec.WebhookSignature.Secret)
	if err != nil || !ok {
		t.Fatalf("expected valid signature to pass, got ok=%v err=%v", ok, err)
	}

	for _, c := range vec.WebhookSignature.Cases {
		sec := vec.WebhookSignature.Secret
		if c.Secret != nil {
			sec = *c.Secret
		}
		sig := validSig
		if c.SigHeader != nil {
			sig = *c.SigHeader
		}
		ok, err := VerifyWebhookSignature([]byte(vec.WebhookSignature.Payload), ts, sig, sec)
		if c.ExpectedError {
			if err == nil {
				t.Errorf("case %s: expected error, got nil", c.Name)
			}
			continue
		}
		if err != nil {
			t.Errorf("case %s: unexpected error: %v", c.Name, err)
			continue
		}
		if ok != c.ExpectedValid {
			t.Errorf("case %s: got %v, want %v", c.Name, ok, c.ExpectedValid)
		}
	}
}
