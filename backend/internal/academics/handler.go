package academics

import (
	"encoding/json"
	"net/http"
	"strconv"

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

func uid(r *http.Request) string {
	p, _ := authz.FromContext(r.Context())
	return p.UserID
}

// GET /slots
func (h *Handler) Slots(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Slots(r.Context())
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /courses?semester=
func (h *Handler) Courses(w http.ResponseWriter, r *http.Request) {
	semester, _ := strconv.Atoi(r.URL.Query().Get("semester"))
	out, err := h.svc.Courses(r.Context(), uid(r), semester)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// POST /courses
func (h *Handler) CreateCourse(w http.ResponseWriter, r *http.Request) {
	var req courseReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.CreateCourse(r.Context(), uid(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

// PUT /courses/{courseID}
func (h *Handler) UpdateCourse(w http.ResponseWriter, r *http.Request) {
	var req courseReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.UpdateCourse(r.Context(), chi.URLParam(r, "courseID"), uid(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// DELETE /courses/{courseID}
func (h *Handler) DeleteCourse(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.DeleteCourse(r.Context(), chi.URLParam(r, "courseID"), uid(r)); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// GET /timetable
func (h *Handler) Timetable(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Timetable(r.Context(), uid(r))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// POST /attendance/logs
func (h *Handler) LogAttendance(w http.ResponseWriter, r *http.Request) {
	var req attendanceLogReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.LogAttendance(r.Context(), uid(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /attendance/summary
func (h *Handler) AttendanceSummary(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.AttendanceSummary(r.Context(), uid(r))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /marks/{courseID}
func (h *Handler) Marks(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Marks(r.Context(), uid(r), chi.URLParam(r, "courseID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// PUT /marks/{courseID}
func (h *Handler) PutMarks(w http.ResponseWriter, r *http.Request) {
	var req marksPutReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.PutMarks(r.Context(), uid(r), chi.URLParam(r, "courseID"), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /marks/{courseID}/target?grade=S
func (h *Handler) Target(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Target(r.Context(), uid(r), chi.URLParam(r, "courseID"), r.URL.Query().Get("grade"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// GET /gpa
func (h *Handler) Gpa(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Gpa(r.Context(), uid(r))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// PUT /gpa/records
func (h *Handler) PutGpa(w http.ResponseWriter, r *http.Request) {
	var req gpaPutReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.PutGpa(r.Context(), uid(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// POST /gpa/what-if
func (h *Handler) WhatIf(w http.ResponseWriter, r *http.Request) {
	var req whatIfReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.WhatIf(r.Context(), uid(r), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}
