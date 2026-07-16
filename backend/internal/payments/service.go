package payments

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/httpserver/respond"
)

// OrderSettler is implemented by the food service (consumer-declared interface,
// wired in main — spec 03 §1.1). Called inside the capture/refund transaction.
type OrderSettler interface {
	OnPaymentCaptured(ctx context.Context, tx pgx.Tx, orderID string) error
	OnPaymentFailed(ctx context.Context, tx pgx.Tx, orderID, reason string) error
	OnRefundProcessed(ctx context.Context, tx pgx.Tx, orderID string) error
}

// PurchaseSettler is implemented by the materials service — the material
// purchase leg of webhook settlement (spec 03 §8.4). A failed payment leaves
// the purchase `pending` (client may retry with a fresh payment), so there is
// no failure hook.
type PurchaseSettler interface {
	OnPurchaseCaptured(ctx context.Context, tx pgx.Tx, purchaseID string) error
}

type Service struct {
	pool            *pgxpool.Pool
	gateway         Gateway
	keyID           string
	keySecret       string
	webhookSecret   string
	settler         OrderSettler
	purchaseSettler PurchaseSettler
}

func NewService(pool *pgxpool.Pool, gateway Gateway, keyID, keySecret, webhookSecret string) *Service {
	return &Service{pool: pool, gateway: gateway, keyID: keyID, keySecret: keySecret, webhookSecret: webhookSecret}
}

func (s *Service) SetSettler(settler OrderSettler) { s.settler = settler }

func (s *Service) SetPurchaseSettler(settler PurchaseSettler) { s.purchaseSettler = settler }

func (s *Service) KeyID() string { return s.keyID }

// CreateForOrder creates the payments row + gateway order inside the caller's tx.
func (s *Service) CreateForOrder(ctx context.Context, tx pgx.Tx, orderID, userID string, amountPaise int64) (gatewayOrderID string, err error) {
	gatewayOrderID, err = s.gateway.CreateOrder(ctx, amountPaise, orderID)
	if err != nil {
		return "", err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO payments (order_id, user_id, amount_paise, gateway_order_id)
		VALUES ($1::uuid, $2::uuid, $3, $4)`, orderID, userID, amountPaise, gatewayOrderID)
	return gatewayOrderID, err
}

// CreateForPurchase — the material-purchase leg of payment creation (spec 04 §9.6).
func (s *Service) CreateForPurchase(ctx context.Context, tx pgx.Tx, purchaseID, userID string, amountPaise int64) (gatewayOrderID string, err error) {
	gatewayOrderID, err = s.gateway.CreateOrder(ctx, amountPaise, purchaseID)
	if err != nil {
		return "", err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO payments (material_purchase_id, user_id, amount_paise, gateway_order_id)
		VALUES ($1::uuid, $2::uuid, $3, $4)`, purchaseID, userID, amountPaise, gatewayOrderID)
	return gatewayOrderID, err
}

// MarkCaptured is idempotent and shared by the client-verify path and the
// webhook (spec 03 §8.3–8.4).
func (s *Service) MarkCaptured(ctx context.Context, gatewayOrderID, gatewayPaymentID, signature string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var paymentID, status string
		var orderID, purchaseID *string
		err := tx.QueryRow(ctx, `
			SELECT id::text, status::text, order_id::text, material_purchase_id::text FROM payments
			WHERE gateway_order_id = $1 FOR UPDATE`, gatewayOrderID).
			Scan(&paymentID, &status, &orderID, &purchaseID)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Payment not found")
		}
		if err != nil {
			return err
		}
		if status == "captured" {
			return nil // replay — already settled
		}
		if _, err := tx.Exec(ctx, `
			UPDATE payments SET status = 'captured', gateway_payment_id = $2,
			       gateway_signature = $3, updated_at = now()
			WHERE id = $1::uuid`, paymentID, gatewayPaymentID, signature); err != nil {
			return err
		}
		if orderID != nil && s.settler != nil {
			return s.settler.OnPaymentCaptured(ctx, tx, *orderID)
		}
		if purchaseID != nil && s.purchaseSettler != nil {
			return s.purchaseSettler.OnPurchaseCaptured(ctx, tx, *purchaseID)
		}
		return nil
	})
}

func (s *Service) markFailed(ctx context.Context, gatewayOrderID, reason string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var paymentID, status string
		var orderID *string
		err := tx.QueryRow(ctx, `
			SELECT id::text, status::text, order_id::text FROM payments
			WHERE gateway_order_id = $1 FOR UPDATE`, gatewayOrderID).
			Scan(&paymentID, &status, &orderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // unknown gateway order — ignore
		}
		if err != nil {
			return err
		}
		if status == "captured" || status == "failed" {
			return nil
		}
		if _, err := tx.Exec(ctx, `
			UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = now()
			WHERE id = $1::uuid`, paymentID, reason); err != nil {
			return err
		}
		if orderID != nil && s.settler != nil {
			return s.settler.OnPaymentFailed(ctx, tx, *orderID, reason)
		}
		return nil
	})
}

// Refund initiates a full refund for an order's captured payment (spec 03 §8.5).
// Called by food on merchant-reject / student-cancel. With MockGateway the refund
// settles synchronously.
func (s *Service) RefundOrder(ctx context.Context, tx pgx.Tx, orderID, reason string) error {
	var paymentID, gatewayPaymentID string
	var amount int64
	err := tx.QueryRow(ctx, `
		SELECT id::text, COALESCE(gateway_payment_id, ''), amount_paise FROM payments
		WHERE order_id = $1::uuid AND status = 'captured' FOR UPDATE`, orderID).
		Scan(&paymentID, &gatewayPaymentID, &amount)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // unpaid order — nothing to refund
	}
	if err != nil {
		return err
	}
	refundID, err := s.gateway.CreateRefund(ctx, gatewayPaymentID, amount)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO refunds (payment_id, amount_paise, gateway_refund_id, reason, status)
		VALUES ($1::uuid, $2, $3, $4, 'initiated')`, paymentID, amount, refundID, reason); err != nil {
		return err
	}
	_, err = tx.Exec(ctx,
		`UPDATE payments SET status = 'refund_initiated', updated_at = now() WHERE id = $1::uuid`, paymentID)
	return err
}

func (s *Service) markRefundProcessed(ctx context.Context, gatewayRefundID string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var paymentID string
		var orderID *string
		err := tx.QueryRow(ctx, `
			SELECT p.id::text, p.order_id::text
			FROM refunds r JOIN payments p ON p.id = r.payment_id
			WHERE r.gateway_refund_id = $1 FOR UPDATE OF p`, gatewayRefundID).
			Scan(&paymentID, &orderID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`UPDATE refunds SET status = 'processed' WHERE gateway_refund_id = $1`, gatewayRefundID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`UPDATE payments SET status = 'refunded', updated_at = now() WHERE id = $1::uuid`, paymentID); err != nil {
			return err
		}
		if orderID != nil && s.settler != nil {
			return s.settler.OnRefundProcessed(ctx, tx, *orderID)
		}
		return nil
	})
}

// ---- HTTP ----

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// POST /payments/verify — client callback path (spec 04 §4.14).
func (h *Handler) Verify(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RazorpayOrderID   string `json:"razorpay_order_id"`
		RazorpayPaymentID string `json:"razorpay_payment_id"`
		RazorpaySignature string `json:"razorpay_signature"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RazorpayOrderID == "" {
		respond.Error(w, apperr.New(apperr.Validation, "Malformed JSON body"))
		return
	}
	if !VerifySignature(h.svc.keySecret, req.RazorpayOrderID, req.RazorpayPaymentID, req.RazorpaySignature) {
		respond.Error(w, apperr.New(apperr.Validation, "Invalid payment signature"))
		return
	}
	if err := h.svc.MarkCaptured(r.Context(), req.RazorpayOrderID, req.RazorpayPaymentID, req.RazorpaySignature); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"payment_status": "captured"})
}

// POST /webhooks/razorpay — authoritative capture path (spec 03 §8.4).
func (h *Handler) Webhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "unreadable body"))
		return
	}
	if !VerifyWebhook(h.svc.webhookSecret, body, r.Header.Get("X-Razorpay-Signature")) {
		respond.Error(w, apperr.New(apperr.Validation, "bad webhook signature"))
		return
	}
	var evt struct {
		Event   string `json:"event"`
		Payload struct {
			Payment struct {
				Entity struct {
					ID               string `json:"id"`
					OrderID          string `json:"order_id"`
					ErrorDescription string `json:"error_description"`
				} `json:"entity"`
			} `json:"payment"`
			Refund struct {
				Entity struct {
					ID string `json:"id"`
				} `json:"entity"`
			} `json:"refund"`
		} `json:"payload"`
	}
	if err := json.Unmarshal(body, &evt); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "bad webhook payload"))
		return
	}
	switch evt.Event {
	case "payment.captured":
		err = h.svc.MarkCaptured(r.Context(), evt.Payload.Payment.Entity.OrderID, evt.Payload.Payment.Entity.ID, "webhook")
	case "payment.failed":
		err = h.svc.markFailed(r.Context(), evt.Payload.Payment.Entity.OrderID, evt.Payload.Payment.Entity.ErrorDescription)
	case "refund.processed":
		err = h.svc.markRefundProcessed(r.Context(), evt.Payload.Refund.Entity.ID)
	default:
		// Unhandled events are acknowledged (spec 03 §8.4.2).
	}
	if err != nil {
		slog.Error("webhook processing failed", "event", evt.Event, "err", err)
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
