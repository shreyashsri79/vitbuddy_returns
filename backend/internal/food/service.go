package food

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/notifications"
	"vitbuddy/backend/internal/payments"
	"vitbuddy/backend/internal/sse"
)

type Service struct {
	pool     *pgxpool.Pool
	payments *payments.Service
	notify   *notifications.Service
	broker   *sse.Broker
	signKey  ed25519.PrivateKey
	pubKey   ed25519.PublicKey
}

func NewService(pool *pgxpool.Pool, pay *payments.Service, notify *notifications.Service,
	broker *sse.Broker, priv ed25519.PrivateKey, pub ed25519.PublicKey) *Service {
	return &Service{pool: pool, payments: pay, notify: notify, broker: broker, signKey: priv, pubKey: pub}
}

// ---- pickup token (spec 02 §6) ----

func (s *Service) orderTokenPayload(orderID string, totalPaise int64) string {
	msg := fmt.Sprintf("order:v1:%s:%d", orderID, totalPaise)
	sig := ed25519.Sign(s.signKey, []byte(msg))
	return fmt.Sprintf("CCOV1|%s|%s", orderID, base64.RawURLEncoding.EncodeToString(sig))
}

func (s *Service) verifyOrderToken(payload string) (orderID string, ok bool) {
	parts := strings.Split(payload, "|")
	if len(parts) != 3 || parts[0] != "CCOV1" {
		return "", false
	}
	return parts[1], true // signature checked against stored hash + recompute below
}

func sha256hex(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

// ---- vendors & menu ----

func (s *Service) ListVendors(ctx context.Context) ([]VendorDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT v.id::text, v.name, v.location, v.description, v.is_open, v.status::text, v.avg_prep_seconds,
		       (SELECT count(*) FROM orders o WHERE o.vendor_id = v.id
		          AND o.status IN ('placed','accepted','preparing','ready'))
		FROM vendors v WHERE v.status <> 'offboarded' ORDER BY v.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []VendorDTO{}
	for rows.Next() {
		var v VendorDTO
		if err := rows.Scan(&v.ID, &v.Name, &v.Location, &v.Description, &v.IsOpen, &v.Status,
			&v.AvgPrepSeconds, &v.QueueLength); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func (s *Service) VendorMenu(ctx context.Context, vendorID string) (*VendorMenuDTO, error) {
	var v VendorDTO
	err := s.pool.QueryRow(ctx, `
		SELECT id::text, name, location, description, is_open, status::text, avg_prep_seconds
		FROM vendors WHERE id = $1::uuid AND status <> 'offboarded'`, vendorID).
		Scan(&v.ID, &v.Name, &v.Location, &v.Description, &v.IsOpen, &v.Status, &v.AvgPrepSeconds)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Vendor not found")
	}
	if err != nil {
		return nil, err
	}

	rows, err := s.pool.Query(ctx, `
		SELECT c.id::text, c.name,
		       i.id::text, i.category_id::text, i.name, i.description, i.price_paise, i.is_veg, i.is_available
		FROM menu_categories c
		LEFT JOIN menu_items i ON i.category_id = c.id AND i.deleted_at IS NULL
		WHERE c.vendor_id = $1::uuid
		ORDER BY c.sort_order, c.name, i.name`, vendorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	menu := &VendorMenuDTO{Vendor: v, Categories: []MenuCategoryDTO{}}
	index := map[string]int{}
	for rows.Next() {
		var catID, catName string
		var itemID, itemCatID, itemName *string
		var desc *string
		var price *int64
		var isVeg, isAvail *bool
		if err := rows.Scan(&catID, &catName, &itemID, &itemCatID, &itemName, &desc, &price, &isVeg, &isAvail); err != nil {
			return nil, err
		}
		pos, ok := index[catID]
		if !ok {
			pos = len(menu.Categories)
			index[catID] = pos
			menu.Categories = append(menu.Categories, MenuCategoryDTO{ID: catID, Name: catName, Items: []MenuItemDTO{}})
		}
		if itemID != nil {
			menu.Categories[pos].Items = append(menu.Categories[pos].Items, MenuItemDTO{
				ID: *itemID, CategoryID: *itemCatID, Name: *itemName, Description: desc,
				PricePaise: *price, IsVeg: *isVeg, IsAvailable: *isAvail,
			})
		}
	}
	return menu, rows.Err()
}

// ---- group carts (spec 04 §4.3–4.8) ----

func joinCode() (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	code := make([]byte, 6)
	for i := range code {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		code[i] = alphabet[n.Int64()]
	}
	return string(code), nil
}

func (s *Service) CreateGroupCart(ctx context.Context, userID, vendorID string) (*GroupCartDTO, error) {
	code, err := joinCode()
	if err != nil {
		return nil, err
	}
	var id string
	err = s.pool.QueryRow(ctx, `
		INSERT INTO group_carts (vendor_id, owner_id, join_code, expires_at)
		VALUES ($1::uuid, $2::uuid, $3, now() + interval '30 minutes') RETURNING id::text`,
		vendorID, userID, code).Scan(&id)
	if err != nil {
		return nil, apperr.Wrap(apperr.Validation, "Could not create group cart", err)
	}
	return s.GroupCart(ctx, id, userID)
}

func (s *Service) JoinGroupCart(ctx context.Context, userID, code string) (*GroupCartDTO, error) {
	var id, status string
	err := s.pool.QueryRow(ctx,
		`SELECT id::text, status::text FROM group_carts WHERE join_code = $1`, strings.ToUpper(code)).
		Scan(&id, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "No cart with that code")
	}
	if err != nil {
		return nil, err
	}
	if status != "open" {
		return nil, apperr.New(apperr.Conflict, "Cart is no longer open")
	}
	return s.GroupCart(ctx, id, userID)
}

func (s *Service) GroupCart(ctx context.Context, cartID, userID string) (*GroupCartDTO, error) {
	var dto GroupCartDTO
	err := s.pool.QueryRow(ctx, `
		SELECT id::text, vendor_id::text, owner_id::text, join_code, status::text
		FROM group_carts WHERE id = $1::uuid`, cartID).
		Scan(&dto.ID, &dto.VendorID, &dto.OwnerID, &dto.JoinCode, &dto.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Cart not found")
	}
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT gci.id::text, gci.user_id::text, u.full_name, gci.menu_item_id::text,
		       mi.name, mi.price_paise, gci.quantity, gci.note
		FROM group_cart_items gci
		JOIN users u ON u.id = gci.user_id
		JOIN menu_items mi ON mi.id = gci.menu_item_id
		WHERE gci.group_cart_id = $1::uuid ORDER BY gci.id`, cartID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	dto.Items = []GroupCartItemDTO{}
	for rows.Next() {
		var it GroupCartItemDTO
		if err := rows.Scan(&it.ID, &it.UserID, &it.UserName, &it.MenuItemID, &it.ItemName,
			&it.PricePaise, &it.Quantity, &it.Note); err != nil {
			return nil, err
		}
		dto.Items = append(dto.Items, it)
	}
	return &dto, rows.Err()
}

func (s *Service) AddGroupCartItem(ctx context.Context, cartID, userID, menuItemID string, qty int, note *string) error {
	var status, cartVendor string
	err := s.pool.QueryRow(ctx,
		`SELECT status::text, vendor_id::text FROM group_carts WHERE id = $1::uuid`, cartID).
		Scan(&status, &cartVendor)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.NotFound, "Cart not found")
	}
	if err != nil {
		return err
	}
	if status != "open" {
		return apperr.New(apperr.InvalidState, "Cart is locked")
	}
	var available bool
	var itemVendor string
	err = s.pool.QueryRow(ctx, `
		SELECT is_available, vendor_id::text FROM menu_items
		WHERE id = $1::uuid AND deleted_at IS NULL`, menuItemID).Scan(&available, &itemVendor)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.NotFound, "Menu item not found")
	}
	if err != nil {
		return err
	}
	if itemVendor != cartVendor {
		return apperr.New(apperr.Validation, "Item belongs to a different vendor")
	}
	if !available {
		return apperr.New(apperr.OutOfStock, "Item is out of stock")
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO group_cart_items (group_cart_id, user_id, menu_item_id, quantity, note)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`, cartID, userID, menuItemID, qty, note)
	return err
}

func (s *Service) RemoveGroupCartItem(ctx context.Context, cartID, itemID, userID string) error {
	tag, err := s.pool.Exec(ctx, `
		DELETE FROM group_cart_items gci
		USING group_carts gc
		WHERE gci.id = $1::uuid AND gci.group_cart_id = $2::uuid AND gc.id = gci.group_cart_id
		  AND gc.status = 'open'
		  AND (gci.user_id = $3::uuid OR gc.owner_id = $3::uuid)`, itemID, cartID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Cart line not found or not yours")
	}
	return nil
}

func (s *Service) LockGroupCart(ctx context.Context, cartID, userID string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE group_carts SET status = 'locked'
		WHERE id = $1::uuid AND owner_id = $2::uuid AND status = 'open'`, cartID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.InvalidState, "Cart not open or not yours")
	}
	return nil
}

// ---- order creation (spec 04 §4.9) ----

type CreateOrderResult struct {
	Order           *OrderDTO `json:"order"`
	RazorpayOrderID string    `json:"razorpay_order_id"`
	RazorpayKeyID   string    `json:"razorpay_key_id"`
	AmountPaise     int64     `json:"amount_paise"`
}

type orderLine struct {
	menuItemID string
	forUserID  string
	name       string
	pricePaise int64
	quantity   int
	note       *string
}

func (s *Service) CreateOrder(ctx context.Context, payerID string, req createOrderReq) (*CreateOrderResult, error) {
	var vendorID string
	var lines []orderLine
	var groupCartID *string

	if req.GroupCartID != "" {
		cart, err := s.GroupCart(ctx, req.GroupCartID, payerID)
		if err != nil {
			return nil, err
		}
		if cart.Status != "locked" {
			return nil, apperr.New(apperr.InvalidState, "Lock the cart before checkout")
		}
		if len(cart.Items) == 0 {
			return nil, apperr.New(apperr.Validation, "Cart is empty")
		}
		vendorID = cart.VendorID
		groupCartID = &cart.ID
		for _, it := range cart.Items {
			lines = append(lines, orderLine{
				menuItemID: it.MenuItemID, forUserID: it.UserID, name: it.ItemName,
				pricePaise: it.PricePaise, quantity: it.Quantity, note: it.Note,
			})
		}
	} else {
		if req.VendorID == "" || len(req.Items) == 0 {
			return nil, apperr.New(apperr.Validation, "vendor_id and items are required")
		}
		vendorID = req.VendorID
		for _, l := range req.Items {
			lines = append(lines, orderLine{menuItemID: l.MenuItemID, forUserID: payerID,
				quantity: l.Quantity, note: l.Note})
		}
	}

	var result *CreateOrderResult
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var isOpen bool
		var vendorName string
		err := tx.QueryRow(ctx, `
			SELECT is_open, name FROM vendors
			WHERE id = $1::uuid AND status = 'active' FOR UPDATE`, vendorID).Scan(&isOpen, &vendorName)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Vendor not found")
		}
		if err != nil {
			return err
		}
		if !isOpen {
			return apperr.New(apperr.InvalidState, "Vendor is closed")
		}

		// Server-side pricing + availability check (client prices ignored).
		var subtotal int64
		var unavailable []string
		for i := range lines {
			var name string
			var price int64
			var available bool
			var itemVendor string
			err := tx.QueryRow(ctx, `
				SELECT name, price_paise, is_available, vendor_id::text FROM menu_items
				WHERE id = $1::uuid AND deleted_at IS NULL`, lines[i].menuItemID).
				Scan(&name, &price, &available, &itemVendor)
			if errors.Is(err, pgx.ErrNoRows) {
				return apperr.New(apperr.NotFound, "Menu item not found")
			}
			if err != nil {
				return err
			}
			if itemVendor != vendorID {
				return apperr.New(apperr.Validation, "Item belongs to a different vendor")
			}
			if !available {
				unavailable = append(unavailable, lines[i].menuItemID)
				continue
			}
			lines[i].name = name
			lines[i].pricePaise = price
			subtotal += price * int64(lines[i].quantity)
		}
		if len(unavailable) > 0 {
			return apperr.WithDetails(apperr.OutOfStock, "Some items just went out of stock",
				map[string]string{"unavailable_item_ids": strings.Join(unavailable, ",")})
		}

		shortCode, err := shortOrderCode()
		if err != nil {
			return err
		}
		var orderID string
		var createdAt time.Time
		err = tx.QueryRow(ctx, `
			INSERT INTO orders (short_code, vendor_id, payer_id, group_cart_id, subtotal_paise, total_paise, pickup_note)
			VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $5, $5, $6)
			RETURNING id::text, created_at`,
			shortCode, vendorID, payerID, groupCartID, subtotal, req.PickupNote).Scan(&orderID, &createdAt)
		if err != nil {
			return err
		}
		for _, l := range lines {
			if _, err := tx.Exec(ctx, `
				INSERT INTO order_items (order_id, menu_item_id, for_user_id, name_snapshot, price_snapshot, quantity, note)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7)`,
				orderID, l.menuItemID, l.forUserID, l.name, l.pricePaise, l.quantity, l.note); err != nil {
				return err
			}
		}
		if groupCartID != nil {
			if _, err := tx.Exec(ctx,
				`UPDATE group_carts SET status = 'ordered' WHERE id = $1::uuid`, *groupCartID); err != nil {
				return err
			}
		}

		gatewayOrderID, err := s.payments.CreateForOrder(ctx, tx, orderID, payerID, subtotal)
		if err != nil {
			return err
		}

		order, err := s.orderDTOTx(ctx, tx, orderID)
		if err != nil {
			return err
		}
		result = &CreateOrderResult{
			Order: order, RazorpayOrderID: gatewayOrderID,
			RazorpayKeyID: s.payments.KeyID(), AmountPaise: subtotal,
		}
		return nil
	})
	return result, err
}

func shortOrderCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(9000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("FD-%d", 1000+n.Int64()), nil
}

// ---- order reads ----

func (s *Service) orderDTOTx(ctx context.Context, q pgx.Tx, orderID string) (*OrderDTO, error) {
	return s.orderDTO(ctx, q, orderID)
}

type queryer interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func (s *Service) orderDTO(ctx context.Context, q queryer, orderID string) (*OrderDTO, error) {
	var o OrderDTO
	err := q.QueryRow(ctx, `
		SELECT o.id::text, o.short_code, o.vendor_id::text, v.name, o.status::text,
		       o.subtotal_paise, o.platform_fee_paise, o.total_paise, o.pickup_note, o.created_at,
		       v.avg_prep_seconds,
		       (SELECT count(*) FROM orders q2 WHERE q2.vendor_id = o.vendor_id
		          AND q2.status IN ('placed','accepted','preparing')
		          AND q2.placed_at < o.placed_at)
		FROM orders o JOIN vendors v ON v.id = o.vendor_id
		WHERE o.id = $1::uuid`, orderID).
		Scan(&o.ID, &o.ShortCode, &o.VendorID, &o.VendorName, &o.Status,
			&o.SubtotalPaise, &o.PlatformFeePaise, &o.TotalPaise, &o.PickupNote, &o.CreatedAt,
			&o.EtaSeconds, &o.QueueAhead)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Order not found")
	}
	if err != nil {
		return nil, err
	}
	o.EtaSeconds = o.QueueAhead * o.EtaSeconds // queue_ahead * avg_prep_seconds (spec 03 §9)

	rows, err := q.Query(ctx, `
		SELECT name_snapshot, price_snapshot, quantity, for_user_id::text, note
		FROM order_items WHERE order_id = $1::uuid ORDER BY id`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	o.Items = []OrderItemDTO{}
	for rows.Next() {
		var it OrderItemDTO
		if err := rows.Scan(&it.Name, &it.PricePaise, &it.Quantity, &it.ForUserID, &it.Note); err != nil {
			return nil, err
		}
		o.Items = append(o.Items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if OrderStatus(o.Status) == StatusPlaced || OrderStatus(o.Status) == StatusAccepted ||
		OrderStatus(o.Status) == StatusPreparing || OrderStatus(o.Status) == StatusReady {
		payload := s.orderTokenPayload(o.ID, o.TotalPaise)
		o.PickupTokenPayload = &payload
	}
	return &o, nil
}

func (s *Service) GetOrder(ctx context.Context, orderID, userID string) (*OrderDTO, error) {
	var payerID string
	err := s.pool.QueryRow(ctx,
		`SELECT payer_id::text FROM orders WHERE id = $1::uuid`, orderID).Scan(&payerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Order not found")
	}
	if err != nil {
		return nil, err
	}
	if payerID != userID {
		// Group members may view too.
		var isMember bool
		err = s.pool.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM order_items WHERE order_id = $1::uuid AND for_user_id = $2::uuid)`,
			orderID, userID).Scan(&isMember)
		if err != nil {
			return nil, err
		}
		if !isMember {
			return nil, apperr.New(apperr.NotFound, "Order not found")
		}
	}
	return s.orderDTO(ctx, s.pool, orderID)
}

func (s *Service) ListOrders(ctx context.Context, userID string) ([]OrderDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id::text FROM orders WHERE payer_id = $1::uuid
		ORDER BY created_at DESC LIMIT 50`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := []OrderDTO{}
	for _, id := range ids {
		o, err := s.orderDTO(ctx, s.pool, id)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

// ---- transitions ----

func (s *Service) publish(orderID, status string, queueAhead, eta int) {
	payload, _ := json.Marshal(map[string]any{
		"order_id": orderID, "status": status, "queue_ahead": queueAhead, "eta_seconds": eta,
	})
	s.broker.Publish("order:"+orderID, payload)
}

// transitionTx moves an order inside an existing tx: guard, update, event, notification.
func (s *Service) transitionTx(ctx context.Context, tx pgx.Tx, orderID string, to OrderStatus, actorID, reason string) error {
	var from OrderStatus
	var payerID, shortCode, vendorName string
	err := tx.QueryRow(ctx, `
		SELECT o.status::text, o.payer_id::text, o.short_code, v.name
		FROM orders o JOIN vendors v ON v.id = o.vendor_id
		WHERE o.id = $1::uuid FOR UPDATE OF o`, orderID).
		Scan(&from, &payerID, &shortCode, &vendorName)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.NotFound, "Order not found")
	}
	if err != nil {
		return err
	}
	if !CanTransition(from, to) {
		return apperr.New(apperr.InvalidState,
			fmt.Sprintf("Cannot move order from %s to %s", from, to))
	}

	set := `status = $2::order_status, updated_at = now()`
	switch to {
	case StatusPlaced:
		set += `, placed_at = now(), queue_position = (SELECT count(*) FROM orders q
			WHERE q.vendor_id = orders.vendor_id AND q.status IN ('placed','accepted','preparing','ready'))`
	case StatusReady:
		set += `, ready_at = now()`
	case StatusCompleted:
		set += `, completed_at = now()`
	case StatusCancelled:
		set += `, cancelled_reason = $3`
	}
	if to == StatusCancelled {
		_, err = tx.Exec(ctx, `UPDATE orders SET `+set+` WHERE id = $1::uuid`, orderID, string(to), reason)
	} else {
		_, err = tx.Exec(ctx, `UPDATE orders SET `+set+` WHERE id = $1::uuid`, orderID, string(to))
	}
	if err != nil {
		return err
	}

	var actor *string
	if actorID != "" {
		actor = &actorID
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO order_events (order_id, from_status, to_status, actor_id)
		VALUES ($1::uuid, $2::order_status, $3::order_status, $4::uuid)`,
		orderID, string(from), string(to), actor); err != nil {
		return err
	}

	// Pickup token hash stored at placement (spec 02 §6).
	if to == StatusPlaced {
		var total int64
		if err := tx.QueryRow(ctx,
			`SELECT total_paise FROM orders WHERE id = $1::uuid`, orderID).Scan(&total); err != nil {
			return err
		}
		payload := s.orderTokenPayload(orderID, total)
		if _, err := tx.Exec(ctx, `
			INSERT INTO order_tokens (order_id, token_hash) VALUES ($1::uuid, $2)
			ON CONFLICT (order_id) DO NOTHING`, orderID, sha256hex(payload)); err != nil {
			return err
		}
	}

	title, body := notificationCopy(to, vendorName, shortCode)
	if title != "" {
		if err := s.notify.Enqueue(ctx, tx, payerID, "order_status", title, body, "/food/track/"+orderID); err != nil {
			return err
		}
	}

	// SSE publish; worst case a rollback sends a stale event, client refetch corrects.
	s.publish(orderID, string(to), 0, 0)
	return nil
}

func notificationCopy(to OrderStatus, vendor, code string) (title, body string) {
	switch to {
	case StatusPlaced:
		return "Order placed 🎉", fmt.Sprintf("%s accepted your payment for %s.", vendor, code)
	case StatusReady:
		return "Order ready! 🍜", fmt.Sprintf("Pick up %s at %s now.", code, vendor)
	case StatusCancelled:
		return "Order cancelled", fmt.Sprintf("%s (%s) was cancelled. Refund on its way if you paid.", code, vendor)
	case StatusRefunded:
		return "Refund processed", fmt.Sprintf("Refund for %s (%s) has been processed.", code, vendor)
	default:
		return "", ""
	}
}

// MerchantTransition — spec 04 §5.7.
func (s *Service) MerchantTransition(ctx context.Context, vendorID, orderID string, to OrderStatus, actorID, reason string) error {
	if !MerchantTransitions[to] {
		return apperr.New(apperr.Validation, "Merchants can set accepted, preparing, ready or cancelled")
	}
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var owner string
		if err := tx.QueryRow(ctx,
			`SELECT vendor_id::text FROM orders WHERE id = $1::uuid`, orderID).Scan(&owner); err != nil {
			return apperr.New(apperr.NotFound, "Order not found")
		}
		if owner != vendorID {
			return apperr.New(apperr.Forbidden, "Order belongs to another vendor")
		}
		if err := s.transitionTx(ctx, tx, orderID, to, actorID, reason); err != nil {
			return err
		}
		if to == StatusCancelled {
			return s.payments.RefundOrder(ctx, tx, orderID, "merchant_cancelled")
		}
		return nil
	})
}

// CancelByStudent — spec 04 §4.12: allowed in placed/accepted only.
func (s *Service) CancelByStudent(ctx context.Context, orderID, userID string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var payer string
		var status OrderStatus
		err := tx.QueryRow(ctx,
			`SELECT payer_id::text, status::text FROM orders WHERE id = $1::uuid FOR UPDATE`, orderID).
			Scan(&payer, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Order not found")
		}
		if err != nil {
			return err
		}
		if payer != userID {
			return apperr.New(apperr.NotFound, "Order not found")
		}
		if status != StatusPlaced && status != StatusAccepted {
			return apperr.New(apperr.InvalidState, "Order can no longer be cancelled")
		}
		if err := s.transitionTx(ctx, tx, orderID, StatusCancelled, userID, "student_cancelled"); err != nil {
			return err
		}
		return s.payments.RefundOrder(ctx, tx, orderID, "student_cancelled")
	})
}

// ---- payments.OrderSettler implementation (wired in main) ----

func (s *Service) OnPaymentCaptured(ctx context.Context, tx pgx.Tx, orderID string) error {
	return s.transitionTx(ctx, tx, orderID, StatusPlaced, "", "")
}

func (s *Service) OnPaymentFailed(ctx context.Context, tx pgx.Tx, orderID, reason string) error {
	var status OrderStatus
	if err := tx.QueryRow(ctx,
		`SELECT status::text FROM orders WHERE id = $1::uuid FOR UPDATE`, orderID).Scan(&status); err != nil {
		return err
	}
	if status != StatusPendingPayment {
		return nil
	}
	return s.transitionTx(ctx, tx, orderID, StatusCancelled, "", "payment_failed: "+reason)
}

func (s *Service) OnRefundProcessed(ctx context.Context, tx pgx.Tx, orderID string) error {
	var status OrderStatus
	if err := tx.QueryRow(ctx,
		`SELECT status::text FROM orders WHERE id = $1::uuid FOR UPDATE`, orderID).Scan(&status); err != nil {
		return err
	}
	if status != StatusCancelled {
		return nil
	}
	return s.transitionTx(ctx, tx, orderID, StatusRefunded, "", "")
}

// ---- merchant scan (spec 02 §6, 04 §5.8) ----

func (s *Service) ScanOrder(ctx context.Context, vendorID, payload, scannerID string) (*OrderDTO, error) {
	orderID, ok := s.verifyOrderToken(payload)
	if !ok {
		return nil, apperr.New(apperr.Validation, "Unrecognized order token")
	}
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var owner string
		var status OrderStatus
		var storedHash *string
		var scannedAt *time.Time
		err := tx.QueryRow(ctx, `
			SELECT o.vendor_id::text, o.status::text, t.token_hash, t.scanned_at
			FROM orders o LEFT JOIN order_tokens t ON t.order_id = o.id
			WHERE o.id = $1::uuid FOR UPDATE OF o`, orderID).
			Scan(&owner, &status, &storedHash, &scannedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Order not found")
		}
		if err != nil {
			return err
		}
		if owner != vendorID {
			return apperr.New(apperr.Forbidden, "Order belongs to another vendor")
		}
		if storedHash == nil || *storedHash != sha256hex(payload) {
			return apperr.New(apperr.Validation, "Token signature mismatch")
		}
		if status == StatusCompleted {
			return apperr.New(apperr.InvalidState, "Already picked up")
		}
		if status != StatusReady {
			return apperr.New(apperr.InvalidState, "Order not ready yet")
		}
		if _, err := tx.Exec(ctx, `
			UPDATE order_tokens SET scanned_at = now(), scanned_by = $2::uuid
			WHERE order_id = $1::uuid`, orderID, scannerID); err != nil {
			return err
		}
		return s.transitionTx(ctx, tx, orderID, StatusCompleted, scannerID, "")
	})
	if err != nil {
		return nil, err
	}
	return s.orderDTO(ctx, s.pool, orderID)
}

// ---- merchant menu management (spec 04 §5) ----

func (s *Service) SetVendorOpen(ctx context.Context, vendorID string, open bool) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE vendors SET is_open = $2, updated_at = now() WHERE id = $1::uuid`, vendorID, open)
	return err
}

func (s *Service) CreateCategory(ctx context.Context, vendorID string, req categoryReq) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO menu_categories (vendor_id, name, sort_order)
		VALUES ($1::uuid, $2, $3) RETURNING id::text`, vendorID, req.Name, req.SortOrder).Scan(&id)
	return id, err
}

func (s *Service) CreateItem(ctx context.Context, vendorID string, req itemReq) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO menu_items (vendor_id, category_id, name, description, price_paise, is_veg)
		SELECT $1::uuid, c.id, $3, $4, $5, $6
		FROM menu_categories c WHERE c.id = $2::uuid AND c.vendor_id = $1::uuid
		RETURNING id::text`,
		vendorID, req.CategoryID, req.Name, req.Description, req.PricePaise, req.IsVeg).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", apperr.New(apperr.NotFound, "Category not found for this vendor")
	}
	return id, err
}

func (s *Service) UpdateItem(ctx context.Context, vendorID, itemID string, req itemReq) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE menu_items SET name = $3, description = $4, price_paise = $5, is_veg = $6, updated_at = now()
		WHERE id = $2::uuid AND vendor_id = $1::uuid AND deleted_at IS NULL`,
		vendorID, itemID, req.Name, req.Description, req.PricePaise, req.IsVeg)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Item not found")
	}
	return nil
}

func (s *Service) DeleteItem(ctx context.Context, vendorID, itemID string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE menu_items SET deleted_at = now()
		WHERE id = $2::uuid AND vendor_id = $1::uuid AND deleted_at IS NULL`, vendorID, itemID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Item not found")
	}
	return nil
}

// SetItemAvailability — the instant stock toggle (spec 04 §5.5).
func (s *Service) SetItemAvailability(ctx context.Context, vendorID, itemID string, available bool) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE menu_items SET is_available = $3, updated_at = now()
		WHERE id = $2::uuid AND vendor_id = $1::uuid AND deleted_at IS NULL`, vendorID, itemID, available)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Item not found")
	}
	return nil
}

func (s *Service) VendorQueue(ctx context.Context, vendorID string) ([]OrderDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id::text FROM orders
		WHERE vendor_id = $1::uuid AND status IN ('placed','accepted','preparing','ready')
		ORDER BY placed_at NULLS LAST, created_at`, vendorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := []OrderDTO{}
	for _, id := range ids {
		o, err := s.orderDTO(ctx, s.pool, id)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func (s *Service) Dashboard(ctx context.Context, vendorID string) (map[string]any, error) {
	counts := map[string]int{}
	rows, err := s.pool.Query(ctx, `
		SELECT status::text, count(*) FROM orders
		WHERE vendor_id = $1::uuid AND created_at::date = now()::date
		GROUP BY status`, vendorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var st string
		var c int
		if err := rows.Scan(&st, &c); err != nil {
			return nil, err
		}
		counts[st] = c
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	var revenue int64
	if err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(sum(total_paise), 0) FROM orders
		WHERE vendor_id = $1::uuid AND created_at::date = now()::date
		  AND status IN ('placed','accepted','preparing','ready','completed')`, vendorID).
		Scan(&revenue); err != nil {
		return nil, err
	}
	return map[string]any{"counts_by_status": counts, "revenue_paise": revenue}, nil
}

// ---- admin (spec 04 §11.11) ----

func (s *Service) CreateVendor(ctx context.Context, req vendorReq) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO vendors (name, location, description) VALUES ($1, $2, $3) RETURNING id::text`,
		req.Name, req.Location, req.Description).Scan(&id)
	return id, err
}

func (s *Service) UpdateVendor(ctx context.Context, vendorID string, req vendorReq) error {
	status := req.Status
	if status == "" {
		status = "active"
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE vendors SET name = $2, location = $3, description = $4, status = $5::vendor_status, updated_at = now()
		WHERE id = $1::uuid`, vendorID, req.Name, req.Location, req.Description, status)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Vendor not found")
	}
	return nil
}
