package auth

import (
	"mime"
	"net/http"
	"time"
	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/httpserver/middleware"
	"vitbuddy/backend/internal/httpserver/respond"
)

const refreshCookie = "vitbuddy_refresh"

func (h *Handler) ConfigureBrowserSessions(origins []string, secure bool) {
	h.browserOrigins = origins
	h.secureCookies = secure
}
func (h *Handler) checkBrowser(r *http.Request) error {
	origin := r.Header.Get("Origin")
	if origin == "" || !middleware.OriginAllowed(origin, h.browserOrigins) {
		return apperr.New(apperr.Forbidden, "This sign-in origin is not allowed")
	}
	kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/json" {
		return apperr.New(apperr.Validation, "Use a JSON request")
	}
	return nil
}
func (h *Handler) setCookie(w http.ResponseWriter, token string) {
	cookie := &http.Cookie{Name: refreshCookie, Value: token, Path: "/api/v1/auth", HttpOnly: true, Secure: h.secureCookies, SameSite: http.SameSiteLaxMode, MaxAge: int(refreshTTL.Seconds()), Expires: time.Now().Add(refreshTTL)}
	if token == "" {
		cookie.MaxAge = -1
		cookie.Expires = time.Unix(1, 0)
	}
	http.SetCookie(w, cookie)
}
func (h *Handler) Google(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	r.Body = http.MaxBytesReader(w, r.Body, 32*1024)
	req, err := decode[googleReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	browser := req.Device.Platform == "web"
	if browser || r.Header.Get("Origin") != "" {
		if err = h.checkBrowser(r); err != nil {
			respond.Error(w, err)
			return
		}
	}
	if r.Header.Get("Origin") != "" && !browser {
		respond.Error(w, apperr.New(apperr.Validation, "Browser sign-in must use the web platform"))
		return
	}
	result, err := h.svc.GoogleSignIn(r.Context(), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if browser && result.SessionDTO != nil {
		h.setCookie(w, result.Tokens.RefreshToken)
		result.Tokens.RefreshToken = ""
	}
	respond.JSON(w, http.StatusOK, result)
}

type refreshInput struct {
	RefreshToken string `json:"refresh_token" validate:"max=512"`
}

func (h *Handler) refreshToken(r *http.Request) (string, bool, error) {
	req, err := decode[refreshInput](h, r)
	if err != nil {
		return "", false, err
	}
	if r.Header.Get("Origin") != "" {
		if err = h.checkBrowser(r); err != nil {
			return "", false, err
		}
	}
	if req.RefreshToken != "" {
		return req.RefreshToken, false, nil
	}
	if err = h.checkBrowser(r); err != nil {
		return "", false, err
	}
	cookie, err := r.Cookie(refreshCookie)
	if err != nil || cookie.Value == "" {
		return "", false, apperr.New(apperr.Unauthenticated, "Sign in to continue")
	}
	return cookie.Value, true, nil
}
func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	raw, browser, err := h.refreshToken(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	tokens, err := h.svc.Refresh(r.Context(), raw)
	if err != nil {
		if browser && apperr.From(err).Kind == apperr.Unauthenticated {
			h.setCookie(w, "")
		}
		respond.Error(w, err)
		return
	}
	if browser {
		h.setCookie(w, tokens.RefreshToken)
		tokens.RefreshToken = ""
	}
	respond.JSON(w, http.StatusOK, map[string]any{"tokens": tokens})
}
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	raw, browser, err := h.refreshToken(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err = h.svc.Logout(r.Context(), raw); err != nil {
		respond.Error(w, err)
		return
	}
	if browser {
		h.setCookie(w, "")
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"logged_out": true})
}
