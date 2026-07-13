package food

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-playground/validator/v10"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
	"vitbuddy/backend/internal/sse"
)

type Handler struct {
	svc      *Service
	broker   *sse.Broker
	validate *validator.Validate
}

func NewHandler(svc *Service, broker *sse.Broker) *Handler {
	return &Handler{svc: svc, broker: broker, validate: validator.New(validator.WithRequiredStructEnabled())}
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

// requireVendorScope: merchant scoped to the path vendor, or admin.
func requireVendorScope(r *http.Request) (string, error) {
	vendorID := chi.URLParam(r, "vendorID")
	p := principal(r)
	if !p.HasScopedRole(authz.RoleMerchant, vendorID) {
		return "", apperr.New(apperr.Forbidden, "Not a merchant for this vendor")
	}
	return vendorID, nil
}

// ---- student ----

func (h *Handler) ListVendors(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.ListVendors(r.Context())
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) VendorMenu(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.VendorMenu(r.Context(), chi.URLParam(r, "vendorID"))
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) CreateGroupCart(w http.ResponseWriter, r *http.Request) {
	var req struct {
		VendorID string `json:"vendor_id" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.CreateGroupCart(r.Context(), principal(r).UserID, req.VendorID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

func (h *Handler) JoinGroupCart(w http.ResponseWriter, r *http.Request) {
	var req struct {
		JoinCode string `json:"join_code" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.JoinGroupCart(r.Context(), principal(r).UserID, req.JoinCode)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) GetGroupCart(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.GroupCart(r.Context(), chi.URLParam(r, "cartID"), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) AddGroupCartItem(w http.ResponseWriter, r *http.Request) {
	var req orderLineReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	err := h.svc.AddGroupCartItem(r.Context(), chi.URLParam(r, "cartID"), principal(r).UserID,
		req.MenuItemID, req.Quantity, req.Note)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"added": true})
}

func (h *Handler) RemoveGroupCartItem(w http.ResponseWriter, r *http.Request) {
	err := h.svc.RemoveGroupCartItem(r.Context(), chi.URLParam(r, "cartID"),
		chi.URLParam(r, "itemID"), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"removed": true})
}

func (h *Handler) LockGroupCart(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.LockGroupCart(r.Context(), chi.URLParam(r, "cartID"), principal(r).UserID); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"locked": true})
}

func (h *Handler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	var req createOrderReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.CreateOrder(r.Context(), principal(r).UserID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, out)
}

func (h *Handler) ListOrders(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.ListOrders(r.Context(), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) GetOrder(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.GetOrder(r.Context(), chi.URLParam(r, "orderID"), principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) CancelOrder(w http.ResponseWriter, r *http.Request) {
	orderID := chi.URLParam(r, "orderID")
	if err := h.svc.CancelByStudent(r.Context(), orderID, principal(r).UserID); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.GetOrder(r.Context(), orderID, principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// OrderEvents — SSE stream (spec 03 §9). Auth already handled by middleware
// (header or ?access_token=).
func (h *Handler) OrderEvents(w http.ResponseWriter, r *http.Request) {
	orderID := chi.URLParam(r, "orderID")
	order, err := h.svc.GetOrder(r.Context(), orderID, principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		respond.Error(w, apperr.New(apperr.Internal, "streaming unsupported"))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	send := func(data []byte) {
		fmt.Fprintf(w, "event: status\ndata: %s\n\n", data)
		flusher.Flush()
	}
	first, _ := json.Marshal(map[string]any{
		"order_id": order.ID, "status": order.Status,
		"queue_ahead": order.QueueAhead, "eta_seconds": order.EtaSeconds,
	})
	send(first)

	ch, cancel := h.broker.Subscribe("order:" + orderID)
	defer cancel()
	heartbeat := time.NewTicker(25 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case msg, ok := <-ch:
			if !ok {
				return
			}
			send(msg)
		case <-heartbeat.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}

// ---- merchant ----

func (h *Handler) Dashboard(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.Dashboard(r.Context(), vendorID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) SetOpen(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req struct {
		IsOpen bool `json:"is_open"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "Malformed JSON body"))
		return
	}
	if err := h.svc.SetVendorOpen(r.Context(), vendorID, req.IsOpen); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"is_open": req.IsOpen})
}

func (h *Handler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req categoryReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.CreateCategory(r.Context(), vendorID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) CreateItem(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req itemReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.CreateItem(r.Context(), vendorID, req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) UpdateItem(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req itemReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.UpdateItem(r.Context(), vendorID, chi.URLParam(r, "itemID"), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"updated": true})
}

func (h *Handler) DeleteItem(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.DeleteItem(r.Context(), vendorID, chi.URLParam(r, "itemID")); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) SetAvailability(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req struct {
		IsAvailable bool `json:"is_available"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "Malformed JSON body"))
		return
	}
	if err := h.svc.SetItemAvailability(r.Context(), vendorID, chi.URLParam(r, "itemID"), req.IsAvailable); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"is_available": req.IsAvailable})
}

func (h *Handler) VendorQueue(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.VendorQueue(r.Context(), vendorID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) Transition(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req struct {
		To     string  `json:"to" validate:"required,oneof=accepted preparing ready cancelled"`
		Reason *string `json:"reason"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	reason := ""
	if req.Reason != nil {
		reason = *req.Reason
	}
	err = h.svc.MerchantTransition(r.Context(), vendorID, chi.URLParam(r, "orderID"),
		OrderStatus(req.To), principal(r).UserID, reason)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]string{"status": req.To})
}

func (h *Handler) ScanOrder(w http.ResponseWriter, r *http.Request) {
	vendorID, err := requireVendorScope(r)
	if err != nil {
		respond.Error(w, err)
		return
	}
	var req struct {
		Payload string `json:"payload" validate:"required"`
	}
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	out, err := h.svc.ScanOrder(r.Context(), vendorID, req.Payload, principal(r).UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, out)
}

// ---- admin ----

func (h *Handler) AdminCreateVendor(w http.ResponseWriter, r *http.Request) {
	var req vendorReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	id, err := h.svc.CreateVendor(r.Context(), req)
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) AdminUpdateVendor(w http.ResponseWriter, r *http.Request) {
	var req vendorReq
	if err := h.decode(r, &req); err != nil {
		respond.Error(w, err)
		return
	}
	if err := h.svc.UpdateVendor(r.Context(), chi.URLParam(r, "vendorID"), req); err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"updated": true})
}
