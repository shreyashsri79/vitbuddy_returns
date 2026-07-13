package food

import "time"

type VendorDTO struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Location       string  `json:"location"`
	Description    *string `json:"description"`
	IsOpen         bool    `json:"is_open"`
	Status         string  `json:"status"`
	AvgPrepSeconds int     `json:"avg_prep_seconds"`
	QueueLength    int     `json:"queue_length"`
}

type MenuItemDTO struct {
	ID          string  `json:"id"`
	CategoryID  string  `json:"category_id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	PricePaise  int64   `json:"price_paise"`
	IsVeg       bool    `json:"is_veg"`
	IsAvailable bool    `json:"is_available"`
}

type MenuCategoryDTO struct {
	ID    string        `json:"id"`
	Name  string        `json:"name"`
	Items []MenuItemDTO `json:"items"`
}

type VendorMenuDTO struct {
	Vendor     VendorDTO         `json:"vendor"`
	Categories []MenuCategoryDTO `json:"categories"`
}

type OrderItemDTO struct {
	Name       string  `json:"name"`
	PricePaise int64   `json:"price_paise"`
	Quantity   int     `json:"quantity"`
	ForUserID  string  `json:"for_user_id"`
	Note       *string `json:"note,omitempty"`
}

type OrderDTO struct {
	ID                 string         `json:"id"`
	ShortCode          string         `json:"short_code"`
	VendorID           string         `json:"vendor_id"`
	VendorName         string         `json:"vendor_name"`
	Status             string         `json:"status"`
	SubtotalPaise      int64          `json:"subtotal_paise"`
	PlatformFeePaise   int64          `json:"platform_fee_paise"`
	TotalPaise         int64          `json:"total_paise"`
	PickupNote         *string        `json:"pickup_note"`
	QueueAhead         int            `json:"queue_ahead"`
	EtaSeconds         int            `json:"eta_seconds"`
	PickupTokenPayload *string        `json:"pickup_token_payload,omitempty"`
	Items              []OrderItemDTO `json:"items"`
	CreatedAt          time.Time      `json:"created_at"`
}

type GroupCartItemDTO struct {
	ID         string  `json:"id"`
	UserID     string  `json:"user_id"`
	UserName   string  `json:"user_name"`
	MenuItemID string  `json:"menu_item_id"`
	ItemName   string  `json:"item_name"`
	PricePaise int64   `json:"price_paise"`
	Quantity   int     `json:"quantity"`
	Note       *string `json:"note,omitempty"`
}

type GroupCartDTO struct {
	ID       string             `json:"id"`
	VendorID string             `json:"vendor_id"`
	OwnerID  string             `json:"owner_id"`
	JoinCode string             `json:"join_code"`
	Status   string             `json:"status"`
	Items    []GroupCartItemDTO `json:"items"`
}

// ---- requests ----

type orderLineReq struct {
	MenuItemID string  `json:"menu_item_id" validate:"required"`
	Quantity   int     `json:"quantity" validate:"required,min=1,max=20"`
	Note       *string `json:"note"`
}

type createOrderReq struct {
	VendorID    string         `json:"vendor_id"`
	Items       []orderLineReq `json:"items"`
	GroupCartID string         `json:"group_cart_id"`
	PickupNote  *string        `json:"pickup_note"`
}

type categoryReq struct {
	Name      string `json:"name" validate:"required"`
	SortOrder int    `json:"sort_order"`
}

type itemReq struct {
	CategoryID  string  `json:"category_id" validate:"required"`
	Name        string  `json:"name" validate:"required"`
	Description *string `json:"description"`
	PricePaise  int64   `json:"price_paise" validate:"min=0"`
	IsVeg       bool    `json:"is_veg"`
}

type vendorReq struct {
	Name        string  `json:"name" validate:"required"`
	Location    string  `json:"location" validate:"required"`
	Description *string `json:"description"`
	Status      string  `json:"status" validate:"omitempty,oneof=active paused offboarded"`
}
