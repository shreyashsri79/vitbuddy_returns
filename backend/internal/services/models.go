// Package services — campus services: faculty hub, mess menus, cab sharing,
// marketplace, chat, lost & found (spec 04 §10).
package services

import "time"

type AuthorDTO struct {
	ID       string `json:"id"`
	FullName string `json:"full_name"`
	RegNo    string `json:"reg_no"`
}

// ---- faculty ----

type FacultyDTO struct {
	ID            string    `json:"id"`
	Name          string    `json:"name"`
	School        string    `json:"school"`
	Email         *string   `json:"email"`
	Cabin         *string   `json:"cabin"`
	IsVerified    bool      `json:"is_verified"`
	ReviewCount   int       `json:"review_count"`
	AvgGrading    *float64  `json:"avg_grading"`
	AvgStrictness *float64  `json:"avg_strictness"`
	AvgTeaching   *float64  `json:"avg_teaching"`
	CreatedAt     time.Time `json:"created_at"`
}

type ReviewDTO struct {
	ID              string    `json:"id"`
	Author          AuthorDTO `json:"author"`
	CourseCode      *string   `json:"course_code"`
	GradingScore    int       `json:"grading_score"`
	StrictnessScore int       `json:"strictness_score"`
	TeachingScore   int       `json:"teaching_score"`
	Body            *string   `json:"body"`
	CreatedAt       time.Time `json:"created_at"`
}

type facultyReq struct {
	Name   string  `json:"name" validate:"required,min=3"`
	School string  `json:"school" validate:"required"`
	Email  *string `json:"email" validate:"omitempty,email"`
	Cabin  *string `json:"cabin"`
}

type reviewReq struct {
	CourseCode      *string `json:"course_code"`
	GradingScore    int     `json:"grading_score" validate:"required,min=1,max=5"`
	StrictnessScore int     `json:"strictness_score" validate:"required,min=1,max=5"`
	TeachingScore   int     `json:"teaching_score" validate:"required,min=1,max=5"`
	Body            *string `json:"body"`
}

// ---- mess ----

type MessMenuDTO struct {
	ID       string   `json:"id"`
	Caterer  string   `json:"caterer"`
	MessType string   `json:"mess_type"`
	MenuDate string   `json:"menu_date"` // YYYY-MM-DD
	Meal     string   `json:"meal"`
	Items    []string `json:"items"`
	Score    int      `json:"score"`
	MyVote   int      `json:"my_vote"`
}

type messUpsertReq struct {
	Menus []struct {
		Caterer  string   `json:"caterer" validate:"required"`
		MessType string   `json:"mess_type" validate:"required,oneof=veg non_veg special"`
		MenuDate string   `json:"menu_date" validate:"required"`
		Meal     string   `json:"meal" validate:"required,oneof=breakfast lunch snacks dinner"`
		Items    []string `json:"items" validate:"required,min=1"`
	} `json:"menus" validate:"required,dive"`
}

// ---- cab ----

type CabTripDTO struct {
	ID           string      `json:"id"`
	Creator      AuthorDTO   `json:"creator"`
	Destination  string      `json:"destination"`
	DepartsAt    time.Time   `json:"departs_at"`
	SeatsTotal   int         `json:"seats_total"`
	MembersCount int         `json:"members_count"`
	Status       string      `json:"status"`
	Notes        *string     `json:"notes"`
	Joined       bool        `json:"joined"`
	Members      []AuthorDTO `json:"members,omitempty"` // only for joined members
	CreatedAt    time.Time   `json:"created_at"`
}

type cabTripReq struct {
	Destination string    `json:"destination" validate:"required"`
	DepartsAt   time.Time `json:"departs_at" validate:"required"`
	SeatsTotal  int       `json:"seats_total" validate:"required,min=2,max=8"`
	Notes       *string   `json:"notes"`
}

// ---- marketplace ----

type ListingDTO struct {
	ID          string    `json:"id"`
	Seller      AuthorDTO `json:"seller"`
	Category    string    `json:"category"`
	Title       string    `json:"title"`
	Description *string   `json:"description"`
	PricePaise  int64     `json:"price_paise"`
	ImageKeys   []string  `json:"image_keys"`
	Status      string    `json:"status"`
	ExpiresAt   time.Time `json:"expires_at"`
	CreatedAt   time.Time `json:"created_at"`
}

type listingReq struct {
	Category    string   `json:"category" validate:"required,oneof=calculator mattress cycle lab_coat books electronics other"`
	Title       string   `json:"title" validate:"required"`
	Description *string  `json:"description"`
	PricePaise  int64    `json:"price_paise" validate:"min=0"`
	ImageKeys   []string `json:"image_keys" validate:"max=5"`
}

// ---- chat ----

type ChatThreadDTO struct {
	ID          string     `json:"id"`
	ListingID   *string    `json:"listing_id"`
	LostFoundID *string    `json:"lost_found_id"`
	Subject     string     `json:"subject"` // listing/item title
	OtherParty  AuthorDTO  `json:"other_party"`
	LastMessage *string    `json:"last_message"`
	LastAt      *time.Time `json:"last_at"`
	UnreadCount int        `json:"unread_count"`
	CreatedAt   time.Time  `json:"created_at"`
}

type ChatMessageDTO struct {
	ID        int64     `json:"id"`
	SenderID  string    `json:"sender_id"`
	Body      string    `json:"body"`
	Mine      bool      `json:"mine"`
	CreatedAt time.Time `json:"created_at"`
}

// ---- lost & found ----

type LostFoundDTO struct {
	ID          string    `json:"id"`
	Reporter    AuthorDTO `json:"reporter"`
	Kind        string    `json:"kind"`
	Title       string    `json:"title"`
	Description *string   `json:"description"`
	LocationTag string    `json:"location_tag"`
	ImageKeys   []string  `json:"image_keys"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"created_at"`
}

type lostFoundReq struct {
	Kind        string   `json:"kind" validate:"required,oneof=lost found"`
	Title       string   `json:"title" validate:"required"`
	Description *string  `json:"description"`
	LocationTag string   `json:"location_tag" validate:"required"`
	ImageKeys   []string `json:"image_keys" validate:"max=5"`
}
