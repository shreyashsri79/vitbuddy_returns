package auth

import (
	"encoding/json"
	"net/http"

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

func decode[T any](h *Handler, r *http.Request) (T, error) {
	var v T
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		return v, apperr.New(apperr.Validation, "Malformed JSON body")
	}
	if err := h.validate.Struct(v); err != nil {
		details := map[string]string{}
		var verrs validator.ValidationErrors
		if ok := asValidationErrors(err, &verrs); ok {
			for _, fe := range verrs {
				details[fe.Field()] = "failed rule: " + fe.Tag()
			}
		}
		return v, apperr.WithDetails(apperr.Validation, "Validation failed", details)
	}
	return v, nil
}

func asValidationErrors(err error, target *validator.ValidationErrors) bool {
	if verrs, ok := err.(validator.ValidationErrors); ok {
		*target = verrs
		return true
	}
	return false
}

func principal(r *http.Request) authz.Principal {
	p, _ := authz.FromContext(r.Context())
	return p
}

// POST /auth/register
func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	req, err := decode[registerReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.Register(r.Context(), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"otp_sent": true})
}

// POST /auth/verify-otp
func (h *Handler) VerifyOTP(w http.ResponseWriter, r *http.Request) {
	req, err := decode[verifyOTPReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	session, err := h.svc.VerifyOTP(r.Context(), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, session)
}

// POST /auth/resend-otp
func (h *Handler) ResendOTP(w http.ResponseWriter, r *http.Request) {
	req, err := decode[resendOTPReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.ResendOTP(r.Context(), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"otp_sent": true})
}

// POST /auth/login
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	req, err := decode[loginReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	session, err := h.svc.Login(r.Context(), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, session)
}

// POST /auth/refresh
func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	req, err := decode[refreshReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	tokens, err := h.svc.Refresh(r.Context(), req.RefreshToken)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{"tokens": tokens})
}

// POST /auth/logout
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	req, err := decode[refreshReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.Logout(r.Context(), req.RefreshToken); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"logged_out": true})
}

// POST /auth/forgot-password — always 200 (spec 04 §1.7)
func (h *Handler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	req, err := decode[forgotReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.ForgotPassword(r.Context(), req.Email); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"otp_sent": true})
}

// POST /auth/reset-password
func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	req, err := decode[resetReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.ResetPassword(r.Context(), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"password_reset": true})
}

// GET /me
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	me, err := h.svc.Me(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, me)
}

// PUT /me/profile
func (h *Handler) SaveProfile(w http.ResponseWriter, r *http.Request) {
	req, err := decode[Profile](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.SaveProfile(r.Context(), principal(r).UserID, req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, req)
}

// PUT /me/devices/fcm
func (h *Handler) SetFCM(w http.ResponseWriter, r *http.Request) {
	req, err := decode[fcmReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.SetFCM(r.Context(), principal(r).UserID, req.FCMToken); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"updated": true})
}

// PUT /me/password
func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	req, err := decode[changePasswordReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.ChangePassword(r.Context(), principal(r).UserID, req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"changed": true})
}

// POST /me/gate-credential/rotate
func (h *Handler) RotateGate(w http.ResponseWriter, r *http.Request) {
	cred, err := h.svc.RotateGateCredential(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{"gate_credential": cred})
}

type roleReq struct {
	UserID  string  `json:"user_id" validate:"required"`
	Role    string  `json:"role" validate:"required,oneof=merchant club_publisher moderator admin"`
	ScopeID *string `json:"scope_id"`
}

// POST /admin/roles
func (h *Handler) GrantRole(w http.ResponseWriter, r *http.Request) {
	req, err := decode[roleReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.repo.GrantRole(r.Context(), req.UserID, req.Role, req.ScopeID, principal(r).UserID); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"granted": true})
}

// DELETE /admin/roles
func (h *Handler) RevokeRole(w http.ResponseWriter, r *http.Request) {
	req, err := decode[roleReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.repo.RevokeRole(r.Context(), req.UserID, req.Role, req.ScopeID); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"revoked": true})
}

// POST /scan/gate — merchant/admin scanner accounts
func (h *Handler) ScanGate(w http.ResponseWriter, r *http.Request) {
	req, err := decode[scanGateReq](h, r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	res, err := h.svc.ScanGate(r.Context(), req.Payload)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, res)
}
