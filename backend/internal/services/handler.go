package services

import (
	"encoding/json"
	"net/http"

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

// ---- faculty (10.1–10.5) ----

func (h *Handler) SearchFaculty(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.SearchFaculty(r.Context(), q.Get("q"), q.Get("school"), q.Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) CreateFaculty(w http.ResponseWriter, r *http.Request) {
	var req facultyReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	f, err := h.svc.CreateFaculty(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, f)
}

func (h *Handler) GetFaculty(w http.ResponseWriter, r *http.Request) {
	f, err := h.svc.Faculty(r.Context(), chi.URLParam(r, "facultyID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, f)
}

func (h *Handler) AddReview(w http.ResponseWriter, r *http.Request) {
	var req reviewReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.AddReview(r.Context(), principal(r).UserID, chi.URLParam(r, "facultyID"), req); err != nil {
		respond.Error(w, err)
		return
	}
	f, err := h.svc.Faculty(r.Context(), chi.URLParam(r, "facultyID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, f)
}

func (h *Handler) DeleteReview(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeleteReview(r.Context(), principal(r), chi.URLParam(r, "reviewID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// ---- mess (10.6–10.7) ----

func (h *Handler) MessMenus(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	out, err := h.svc.MessMenus(r.Context(), principal(r).UserID,
		q.Get("date"), q.Get("caterer"), q.Get("mess_type"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) AdminUpsertMessMenus(w http.ResponseWriter, r *http.Request) {
	var req messUpsertReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.UpsertMessMenus(r.Context(), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]int{"upserted": len(req.Menus)})
}

// ---- cab (10.8–10.12) ----

func (h *Handler) CabTrips(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	out, err := h.svc.CabTrips(r.Context(), principal(r).UserID, q.Get("destination"), q.Get("date"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) CreateCabTrip(w http.ResponseWriter, r *http.Request) {
	var req cabTripReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	t, err := h.svc.CreateCabTrip(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, t)
}

func (h *Handler) JoinCabTrip(w http.ResponseWriter, r *http.Request) {
	t, err := h.svc.JoinCabTrip(r.Context(), principal(r).UserID, chi.URLParam(r, "tripID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, t)
}

func (h *Handler) LeaveCabTrip(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.LeaveCabTrip(r.Context(), principal(r).UserID, chi.URLParam(r, "tripID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"left": true})
}

func (h *Handler) CancelCabTrip(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.CancelCabTrip(r.Context(), principal(r).UserID, chi.URLParam(r, "tripID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"cancelled": true})
}

// ---- marketplace (10.13–10.17) ----

func (h *Handler) Listings(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.Listings(r.Context(), q.Get("category"), q.Get("q"), q.Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) CreateListing(w http.ResponseWriter, r *http.Request) {
	var req listingReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	l, err := h.svc.CreateListing(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, l)
}

func (h *Handler) UpdateListing(w http.ResponseWriter, r *http.Request) {
	var req listingReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	l, err := h.svc.UpdateListing(r.Context(), principal(r).UserID, chi.URLParam(r, "listingID"), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, l)
}

func (h *Handler) DeleteListing(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeleteListing(r.Context(), principal(r).UserID, chi.URLParam(r, "listingID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) ExtendListing(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.ExtendListing(r.Context(), principal(r).UserID, chi.URLParam(r, "listingID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"extended": true})
}

func (h *Handler) MarkListingSold(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.MarkListingSold(r.Context(), principal(r).UserID, chi.URLParam(r, "listingID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"sold": true})
}

// ---- chat (10.18–10.21) ----

func (h *Handler) OpenChat(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ListingID   *string `json:"listing_id"`
		LostFoundID *string `json:"lost_found_id"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.OpenChat(r.Context(), principal(r).UserID, req.ListingID, req.LostFoundID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"thread_id": id})
}

func (h *Handler) MyChats(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.MyChats(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) Messages(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Messages(r.Context(), principal(r).UserID, chi.URLParam(r, "threadID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) SendMessage(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Body string `json:"body" validate:"required,max=2000"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	m, err := h.svc.SendMessage(r.Context(), principal(r).UserID, chi.URLParam(r, "threadID"), req.Body)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, m)
}

// ---- lost & found (10.22–10.24) ----

func (h *Handler) LostFound(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	items, meta, err := h.svc.LostFound(r.Context(), q.Get("kind"), q.Get("q"), q.Get("cursor"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.List(w, http.StatusOK, items, meta)
}

func (h *Handler) CreateLostFound(w http.ResponseWriter, r *http.Request) {
	var req lostFoundReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	i, err := h.svc.CreateLostFound(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, i)
}

func (h *Handler) ResolveLostFound(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.ResolveLostFound(r.Context(), principal(r).UserID, chi.URLParam(r, "itemID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"resolved": true})
}
