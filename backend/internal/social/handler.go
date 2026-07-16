package social

import (
	"encoding/csv"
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

func (h *Handler) decode(r *http.Request, v any) error {
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return apperr.New(apperr.Validation, "Malformed JSON body")
	}
	if err := h.validate.Struct(v); err != nil {
		return apperr.New(apperr.Validation, "Validation failed: "+err.Error())
	}
	return nil
}

func principal(r *http.Request) authz.Principal {
	p, _ := authz.FromContext(r.Context())
	return p
}

// ---- announcements ----

func (h *Handler) ListAnnouncements(w http.ResponseWriter, r *http.Request) {
	items, meta, err := h.svc.Announcements(r.Context(), principal(r).UserID,
		r.URL.Query().Get("category"), r.URL.Query().Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) GetAnnouncement(w http.ResponseWriter, r *http.Request) {
	a, err := h.svc.Announcement(r.Context(), principal(r).UserID, chi.URLParam(r, "annID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, a)
}

func (h *Handler) CreateAnnouncement(w http.ResponseWriter, r *http.Request) {
	var req announcementReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	a, err := h.svc.CreateAnnouncement(r.Context(), principal(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, a)
}

func (h *Handler) UpdateAnnouncement(w http.ResponseWriter, r *http.Request) {
	var req announcementReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	a, err := h.svc.UpdateAnnouncement(r.Context(), principal(r), chi.URLParam(r, "annID"), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, a)
}

func (h *Handler) DeleteAnnouncement(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeleteAnnouncement(r.Context(), principal(r), chi.URLParam(r, "annID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	a, err := h.svc.Register(r.Context(), principal(r).UserID, chi.URLParam(r, "annID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, a)
}

func (h *Handler) Unregister(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Unregister(r.Context(), principal(r).UserID, chi.URLParam(r, "annID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"unregistered": true})
}

// Registrations — JSON or CSV export (spec 04 §6.8).
func (h *Handler) Registrations(w http.ResponseWriter, r *http.Request) {
	regs, err := h.svc.Registrations(r.Context(), principal(r), chi.URLParam(r, "annID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	if r.URL.Query().Get("format") == "csv" {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="registrations.csv"`)
		cw := csv.NewWriter(w)
		_ = cw.Write([]string{"name", "reg_no", "email", "registered_at"})
		for _, reg := range regs {
			_ = cw.Write([]string{reg.Name, reg.RegNo, reg.Email, reg.CreatedAt.UTC().Format(time.RFC3339)})
		}
		cw.Flush()
		return
	}
	respond.JSON(w, http.StatusOK, regs)
}

func (h *Handler) Clubs(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.repo.Clubs(r.Context())
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// ---- admin clubs (spec 04 §11.14) ----

type clubReq struct {
	Name        string  `json:"name" validate:"required"`
	Description *string `json:"description"`
	LogoKey     *string `json:"logo_key"`
	IsActive    *bool   `json:"is_active"`
}

func (h *Handler) AdminCreateClub(w http.ResponseWriter, r *http.Request) {
	var req clubReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.repo.CreateClub(r.Context(), req.Name, req.Description, req.LogoKey)
	if err != nil {
		respond.Error(w, apperr.Wrap(apperr.Conflict, "Club name already exists", err))
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) AdminUpdateClub(w http.ResponseWriter, r *http.Request) {
	var req clubReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	if err := h.svc.repo.UpdateClub(r.Context(), chi.URLParam(r, "clubID"), req.Name, req.Description, req.LogoKey, active); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"updated": true})
}

// ---- posts ----

func (h *Handler) ListPosts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.Posts(r.Context(), principal(r).UserID,
		q.Get("type"), q.Get("slot"), q.Get("course"), q.Get("sort"), q.Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) GetPost(w http.ResponseWriter, r *http.Request) {
	p, err := h.svc.Post(r.Context(), principal(r).UserID, chi.URLParam(r, "postID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, p)
}

func (h *Handler) CreatePost(w http.ResponseWriter, r *http.Request) {
	var req postReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	p, err := h.svc.CreatePost(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, p)
}

func (h *Handler) UpdatePost(w http.ResponseWriter, r *http.Request) {
	var req postUpdateReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	p, err := h.svc.UpdatePost(r.Context(), principal(r), chi.URLParam(r, "postID"), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, p)
}

func (h *Handler) DeletePost(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeletePost(r.Context(), principal(r), chi.URLParam(r, "postID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// ---- comments ----

func (h *Handler) ListComments(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Comments(r.Context(), principal(r).UserID, chi.URLParam(r, "postID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) AddComment(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Body     string  `json:"body" validate:"required"`
		ParentID *string `json:"parent_id"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.AddComment(r.Context(), principal(r).UserID, chi.URLParam(r, "postID"), req.Body, req.ParentID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

func (h *Handler) DeleteComment(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeleteComment(r.Context(), principal(r), chi.URLParam(r, "commentID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// ---- votes ----

func (h *Handler) Vote(w http.ResponseWriter, r *http.Request) {
	var req voteReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.Vote(r.Context(), principal(r).UserID, req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"voted": true})
}
