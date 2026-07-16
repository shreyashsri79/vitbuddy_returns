package governance

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-playground/validator/v10"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
)

type Handler struct {
	svc      *Service
	validate *validator.Validate
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc, validate: validator.New(validator.WithRequiredStructEnabled())}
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

// ---- leaves (11.1–11.5) ----

func (h *Handler) GenerateLeave(w http.ResponseWriter, r *http.Request) {
	var req leaveReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	text, err := h.svc.GenerateLeaveText(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"generated_text": text})
}

func (h *Handler) CreateLeave(w http.ResponseWriter, r *http.Request) {
	var req leaveReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	l, err := h.svc.CreateLeave(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, l)
}

func (h *Handler) MyLeaves(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.MyLeaves(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) GetLeave(w http.ResponseWriter, r *http.Request) {
	l, err := h.svc.Leave(r.Context(), principal(r).UserID, chi.URLParam(r, "leaveID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, l)
}

func (h *Handler) TransitionLeave(w http.ResponseWriter, r *http.Request) {
	var req struct {
		To string `json:"to" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	l, err := h.svc.TransitionLeave(r.Context(), principal(r).UserID, chi.URLParam(r, "leaveID"), req.To)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, l)
}

func (h *Handler) LeaveStats(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.LeaveStats(r.Context())
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// ---- flags (11.6–11.8) ----

func (h *Handler) CreateFlag(w http.ResponseWriter, r *http.Request) {
	var req struct {
		FlaggableType string `json:"flaggable_type" validate:"required"`
		FlaggableID   string `json:"flaggable_id" validate:"required,uuid"`
		Reason        string `json:"reason" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.CreateFlag(r.Context(), principal(r).UserID,
		req.FlaggableType, req.FlaggableID, req.Reason); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]bool{"flagged": true})
}

func (h *Handler) FlagQueue(w http.ResponseWriter, r *http.Request) {
	items, meta, err := h.svc.FlagQueue(r.Context(), r.URL.Query().Get("status"), r.URL.Query().Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) ResolveFlag(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Action string  `json:"action" validate:"required,oneof=dismiss hide_content remove_material remove_listing"`
		Note   *string `json:"note"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.ResolveFlag(r.Context(), principal(r).UserID,
		chi.URLParam(r, "flagID"), req.Action, req.Note); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"resolved": true})
}

// ---- bans (11.9–11.10) ----

func (h *Handler) Ban(w http.ResponseWriter, r *http.Request) {
	var req struct {
		UserID string     `json:"user_id" validate:"required,uuid"`
		Until  *time.Time `json:"until"`
		Reason string     `json:"reason" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.Ban(r.Context(), principal(r).UserID, req.UserID, req.Until, req.Reason); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"banned": true})
}

func (h *Handler) Unban(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Unban(r.Context(), principal(r).UserID, chi.URLParam(r, "userID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"unbanned": true})
}

// ---- admin (11.12, 11.17) ----

func (h *Handler) AdminCreateUser(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email" validate:"required,email"`
		FullName string `json:"full_name" validate:"required,min=3"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.CreateStaffUser(r.Context(), req.Email, req.FullName)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) AdminPayments(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.AdminPayments(r.Context(), q.Get("order_id"), q.Get("user"), q.Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}
