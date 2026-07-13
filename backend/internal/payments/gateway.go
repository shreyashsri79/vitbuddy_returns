package payments

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"vitbuddy/backend/internal/apperr"
)

// Gateway abstracts the payment rail (spec 03 §8). Prod: Razorpay HTTP API.
// Dev: MockGateway — same signature scheme so verify/webhook code paths are identical.
type Gateway interface {
	CreateOrder(ctx context.Context, amountPaise int64, receipt string) (gatewayOrderID string, err error)
	CreateRefund(ctx context.Context, gatewayPaymentID string, amountPaise int64) (refundID string, err error)
}

// VerifySignature checks the Razorpay client-callback signature:
// HMAC-SHA256(key_secret, "<order_id>|<payment_id>") hex (spec 03 §8.3).
func VerifySignature(keySecret, gatewayOrderID, gatewayPaymentID, signature string) bool {
	mac := hmac.New(sha256.New, []byte(keySecret))
	fmt.Fprintf(mac, "%s|%s", gatewayOrderID, gatewayPaymentID)
	want := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(want), []byte(signature))
}

// VerifyWebhook checks X-Razorpay-Signature = HMAC-SHA256(webhook_secret, raw body) hex.
func VerifyWebhook(webhookSecret string, body []byte, signature string) bool {
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	mac.Write(body)
	want := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(want), []byte(signature))
}

// ---- Razorpay (prod) ----

type Razorpay struct {
	KeyID     string
	KeySecret string
	HTTP      *http.Client
}

func NewRazorpay(keyID, keySecret string) *Razorpay {
	return &Razorpay{KeyID: keyID, KeySecret: keySecret, HTTP: &http.Client{Timeout: 10 * time.Second}}
}

func (r *Razorpay) CreateOrder(ctx context.Context, amountPaise int64, receipt string) (string, error) {
	payload, _ := json.Marshal(map[string]any{
		"amount": amountPaise, "currency": "INR", "receipt": receipt,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		"https://api.razorpay.com/v1/orders", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.SetBasicAuth(r.KeyID, r.KeySecret)
	req.Header.Set("Content-Type", "application/json")
	resp, err := r.HTTP.Do(req)
	if err != nil {
		return "", apperr.Wrap(apperr.PaymentGatewayDown, "Payment gateway unreachable", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", apperr.New(apperr.PaymentGatewayDown, fmt.Sprintf("gateway order create failed: %d", resp.StatusCode))
	}
	var out struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	return out.ID, nil
}

func (r *Razorpay) CreateRefund(ctx context.Context, gatewayPaymentID string, amountPaise int64) (string, error) {
	payload, _ := json.Marshal(map[string]any{"amount": amountPaise})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		"https://api.razorpay.com/v1/payments/"+gatewayPaymentID+"/refund", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.SetBasicAuth(r.KeyID, r.KeySecret)
	req.Header.Set("Content-Type", "application/json")
	resp, err := r.HTTP.Do(req)
	if err != nil {
		return "", apperr.Wrap(apperr.PaymentGatewayDown, "Payment gateway unreachable", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", apperr.New(apperr.PaymentGatewayDown, fmt.Sprintf("gateway refund failed: %d", resp.StatusCode))
	}
	var out struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	return out.ID, nil
}

// ---- Mock (dev) ----

type MockGateway struct{}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (MockGateway) CreateOrder(context.Context, int64, string) (string, error) {
	return "order_dev_" + randHex(8), nil
}

func (MockGateway) CreateRefund(context.Context, string, int64) (string, error) {
	return "rfnd_dev_" + randHex(8), nil
}
