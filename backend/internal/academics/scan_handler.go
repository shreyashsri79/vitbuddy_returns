package academics

import (
	"crypto/subtle"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/httpserver/respond"
)

type ScanHandler struct{ service *ScanService }

func NewScanHandler(service *ScanService) *ScanHandler { return &ScanHandler{service: service} }
func (h *ScanHandler) Scan(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 17000000)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	var req ScanRequest
	if err := decoder.Decode(&req); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "Invalid image request or image too large."))
		return
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		respond.Error(w, apperr.New(apperr.Validation, "Invalid image request."))
		return
	}
	out, err := h.service.Scan(r.Context(), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// Only the router may register this, and only for an opted-in local dev server.
func (h *ScanHandler) Dev(token string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		supplied, bearer := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !bearer || len(token) < 32 || subtle.ConstantTimeCompare([]byte(supplied), []byte(token)) != 1 {
			respond.Error(w, apperr.New(apperr.Unauthenticated, "The development scanner is not connected."))
			return
		}
		h.Scan(w, r)
	}
}
