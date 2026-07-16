// Package uploads implements POST /uploads/presign (spec 04 §3.1).
package uploads

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/google/uuid"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/httpserver/respond"
	"vitbuddy/backend/internal/storage"
)

type Handler struct{ store *storage.Client }

func NewHandler(store *storage.Client) *Handler { return &Handler{store: store} }

var extFor = map[string]string{
	"image/jpeg":      "jpg",
	"image/png":       "png",
	"image/webp":      "webp",
	"application/pdf": "pdf",
}

// Per-purpose rules: allowed content types + max size. Only `material` allows
// PDF and lands in the private bucket.
type rule struct {
	pdf      bool
	maxBytes int64
	private  bool
}

var rules = map[string]rule{
	"avatar":       {maxBytes: 5 << 20},
	"listing":      {maxBytes: 10 << 20},
	"lost_found":   {maxBytes: 10 << 20},
	"announcement": {maxBytes: 10 << 20},
	"menu_item":    {maxBytes: 10 << 20},
	"material":     {pdf: true, maxBytes: 50 << 20, private: true},
}

func (h *Handler) Presign(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ContentType string `json:"content_type"`
		SizeBytes   int64  `json:"size_bytes"`
		Purpose     string `json:"purpose"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "Malformed JSON body"))
		return
	}
	rl, ok := rules[req.Purpose]
	if !ok {
		respond.Error(w, apperr.New(apperr.Validation, "Unknown upload purpose"))
		return
	}
	ext, ok := extFor[req.ContentType]
	if !ok || (ext == "pdf" && !rl.pdf) {
		respond.Error(w, apperr.New(apperr.Validation, "Content type not allowed for this purpose"))
		return
	}
	if req.SizeBytes <= 0 || req.SizeBytes > rl.maxBytes {
		respond.Error(w, apperr.WithDetails(apperr.Validation, "File too large",
			map[string]string{"max_bytes": fmt.Sprint(rl.maxBytes)}))
		return
	}
	key := fmt.Sprintf("%s/%s.%s", req.Purpose, uuid.NewString(), ext)
	url, err := h.store.PresignPut(r.Context(), key, req.ContentType, rl.private)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{
		"upload_url": url,
		"object_key": key,
		"expires_in": 600,
	})
}
