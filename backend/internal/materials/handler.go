package materials

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/go-playground/validator/v10"
	"github.com/jackc/pgx/v5"
	pdfapi "github.com/pdfcpu/pdfcpu/pkg/api"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
	"vitbuddy/backend/internal/storage"
)

type Handler struct {
	svc      *Service
	store    *storage.Client
	validate *validator.Validate
}

func NewHandler(svc *Service, store *storage.Client) *Handler {
	return &Handler{svc: svc, store: store, validate: validator.New(validator.WithRequiredStructEnabled())}
}

func principal(r *http.Request) authz.Principal {
	p, _ := authz.FromContext(r.Context())
	return p
}

func (h *Handler) decode(r *http.Request, v any) error {
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return apperr.New(apperr.Validation, "Malformed JSON body")
	}
	if err := h.validate.Struct(v); err != nil {
		return apperr.New(apperr.Validation, "Validation failed: "+err.Error())
	}
	return nil
}

// GET /materials (9.1)
func (h *Handler) Browse(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.Browse(r.Context(), principal(r).UserID, BrowseFilter{
		Course: q.Get("course"), Category: q.Get("category"), Faculty: q.Get("faculty"),
		Tier: q.Get("tier"), Sort: q.Get("sort"), Query: q.Get("q"), Cursor: q.Get("cursor"),
	})
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

// GET /materials/{id} (9.2)
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	m, err := h.svc.Get(r.Context(), principal(r).UserID, chi.URLParam(r, "materialID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, m)
}

// POST /materials (9.3)
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req createReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	m, err := h.svc.Create(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, m)
}

// DELETE /materials/{id} (9.4)
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Delete(r.Context(), principal(r), chi.URLParam(r, "materialID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// GET /materials/{id}/download (9.5) — free tier only, presigned 5 min.
func (h *Handler) Download(w http.ResponseWriter, r *http.Request) {
	key, err := h.svc.FileForDownload(r.Context(), principal(r).UserID, chi.URLParam(r, "materialID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	url, err := h.store.PresignGet(r.Context(), key, true) // all materials live in the private bucket
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"download_url": url})
}

// POST /materials/{id}/purchase (9.6) — behind Idempotency middleware.
func (h *Handler) Purchase(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Purchase(r.Context(), principal(r).UserID, chi.URLParam(r, "materialID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

// GET /materials/{id}/view?page=N (9.7) — sandbox page stream. The server
// extracts ONE page from the private-bucket PDF and returns its bytes with
// no-store caching; the client renders in-memory with the watermark header
// (spec 05 §6). Never a presigned URL, never the whole file.
func (h *Handler) ViewPage(w http.ResponseWriter, r *http.Request) {
	p := principal(r)
	materialID := chi.URLParam(r, "materialID")
	page, err := strconv.Atoi(r.URL.Query().Get("page"))
	if err != nil || page < 1 {
		respond.Error(w, apperr.New(apperr.Validation, "page must be a positive integer"))
		return
	}

	var fileKey, mime, buyerName, buyerReg string
	var pageCount *int
	var canView bool
	err = h.svc.pool.QueryRow(r.Context(), `
		SELECT m.file_key, m.mime_type, m.page_count,
		       (m.uploader_id = $1::uuid OR m.tier = 'free' OR EXISTS (
		           SELECT 1 FROM material_purchases p
		           WHERE p.material_id = m.id AND p.buyer_id = $1::uuid AND p.status = 'paid')),
		       u.full_name, COALESCE(u.reg_no, '')
		FROM course_materials m, users u
		WHERE m.id = $2::uuid AND m.status <> 'removed' AND u.id = $1::uuid`,
		p.UserID, materialID).Scan(&fileKey, &mime, &pageCount, &canView, &buyerName, &buyerReg)
	if errors.Is(err, pgx.ErrNoRows) {
		respond.Error(w, apperr.New(apperr.NotFound, "Material not found"))
		return
	}
	if err != nil {
		respond.Error(w, err)
		return
	}
	if !canView {
		respond.Error(w, apperr.New(apperr.Forbidden, "Purchase this material to view it"))
		return
	}
	if mime != "application/pdf" {
		respond.Error(w, apperr.New(apperr.Validation, "Page viewing is only available for PDFs"))
		return
	}
	if pageCount != nil && page > *pageCount {
		respond.Error(w, apperr.New(apperr.NotFound, "Page out of range"))
		return
	}

	body, err := h.store.Get(r.Context(), fileKey, true)
	if err != nil {
		respond.Error(w, err)
		return
	}
	defer body.Close()
	raw, err := io.ReadAll(io.LimitReader(body, 60<<20))
	if err != nil {
		respond.Error(w, err)
		return
	}

	// Extract the single requested page as a standalone PDF (no rasterising).
	var pageBuf bytes.Buffer
	if err := pdfapi.Trim(bytes.NewReader(raw), &pageBuf,
		[]string{strconv.Itoa(page)}, nil); err != nil {
		respond.Error(w, apperr.Wrap(apperr.NotFound, "Page out of range", err))
		return
	}

	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Watermark", fmt.Sprintf("%s · %s", buyerName, buyerReg))
	w.Header().Set("X-Page", strconv.Itoa(page))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pageBuf.Bytes())
}

// GET /me/purchases · /me/materials (9.8)
func (h *Handler) MyPurchases(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.MyPurchases(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) MyMaterials(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.MyMaterials(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /me/wallet (9.9)
func (h *Handler) Wallet(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Wallet(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// POST /me/wallet/payouts (9.10) — behind Idempotency middleware.
func (h *Handler) RequestPayout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AmountPaise int64  `json:"amount_paise" validate:"required"`
		UpiVpa      string `json:"upi_vpa" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.RequestPayout(r.Context(), principal(r).UserID, req.AmountPaise, req.UpiVpa)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

// GET /me/wallet/payouts (9.11)
func (h *Handler) MyPayouts(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.MyPayouts(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// ---- admin (11.15–11.16) ----

func (h *Handler) AdminPayouts(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.AdminPayouts(r.Context(), r.URL.Query().Get("status"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) AdminProcessPayout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		GatewayPayoutID *string `json:"gateway_payout_id"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req) // body optional
	if err := h.svc.ProcessPayout(r.Context(), chi.URLParam(r, "payoutID"), req.GatewayPayoutID); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"status": "paid"})
}

func (h *Handler) AdminFailPayout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Reason string `json:"reason" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.FailPayout(r.Context(), chi.URLParam(r, "payoutID"), req.Reason); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"status": "failed"})
}
