// Package respond is the ONLY way handlers write responses (spec 03 §1.1).
package respond

import (
	"encoding/json"
	"log/slog"
	"net/http"

	"vitbuddy/backend/internal/apperr"
)

type envelope struct {
	Data any   `json:"data,omitempty"`
	Meta any   `json:"meta,omitempty"`
	Err  *body `json:"error,omitempty"`
}

type body struct {
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Details map[string]string `json:"details,omitempty"`
}

func JSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(envelope{Data: data})
}

func List(w http.ResponseWriter, status int, data, meta any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(envelope{Data: data, Meta: meta})
}

func Error(w http.ResponseWriter, err error) {
	ae := apperr.From(err)
	if ae.Kind == apperr.Internal {
		slog.Error("internal error", "err", err)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(ae.Kind.HTTPStatus())
	_ = json.NewEncoder(w).Encode(envelope{
		Err: &body{Code: string(ae.Kind), Message: ae.Message, Details: ae.Details},
	})
}
