package social

import (
	"encoding/base64"
	"strings"
	"time"
)

// Author block — real-name accountability (spec 04 header). Never leaks email.
type Author struct {
	ID       string `json:"id"`
	FullName string `json:"full_name"`
	RegNo    string `json:"reg_no"`
}

type Club struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	// Spec 04 §6.1 says logo_url; storage presign (04 §3.1) isn't built yet,
	// so the raw object key is exposed until then — flagged, not improvised.
	LogoKey  *string `json:"logo_key"`
	IsActive bool    `json:"is_active"`
}

type EventBlock struct {
	StartsAt             *time.Time `json:"starts_at"`
	Venue                *string    `json:"venue"`
	SeatLimit            *int       `json:"seat_limit"`
	PricePaise           *int64     `json:"price_paise"`
	ExternalPayURL       *string    `json:"external_pay_url"`
	RegistrationClosesAt *time.Time `json:"registration_closes_at"`
	RegisteredCount      int        `json:"registered_count"`
}

type Announcement struct {
	ID           string      `json:"id"`
	Club         *Club       `json:"club"`
	Category     string      `json:"category"`
	Title        string      `json:"title"`
	Body         string      `json:"body"`
	ImageKey     *string     `json:"image_key"`
	EventMode    string      `json:"event_mode"`
	Event        *EventBlock `json:"event,omitempty"`
	MyRegistered bool        `json:"my_registered"`
	CreatedAt    time.Time   `json:"created_at"`
}

type announcementReq struct {
	ClubID    *string `json:"club_id"`
	Category  string  `json:"category" validate:"required,oneof=clubs_events academics festivals official"`
	Title     string  `json:"title" validate:"required"`
	Body      string  `json:"body" validate:"required"`
	ImageKey  *string `json:"image_key"`
	EventMode string  `json:"event_mode" validate:"omitempty,oneof=none free_register paid_external"`
	Event     *struct {
		StartsAt             *time.Time `json:"starts_at"`
		Venue                *string    `json:"venue"`
		SeatLimit            *int       `json:"seat_limit"`
		PricePaise           *int64     `json:"price_paise"`
		ExternalPayURL       *string    `json:"external_pay_url"`
		RegistrationClosesAt *time.Time `json:"registration_closes_at"`
	} `json:"event"`
}

type Registration struct {
	Name      string    `json:"name"`
	RegNo     string    `json:"reg_no"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"created_at"`
}

type Post struct {
	ID           string    `json:"id"`
	Type         string    `json:"type"`
	Title        string    `json:"title"`
	Body         string    `json:"body"`
	Author       Author    `json:"author"`
	CourseCode   *string   `json:"course_code"`
	SlotCode     *string   `json:"slot_code"`
	TeamSize     *int      `json:"team_size"`
	IsClosed     bool      `json:"is_closed"`
	Score        int       `json:"score"`
	CommentCount int       `json:"comment_count"`
	MyVote       int       `json:"my_vote"`
	CreatedAt    time.Time `json:"created_at"`
}

type postReq struct {
	Type       string  `json:"type" validate:"required,oneof=general project_recruit slot_notice"`
	Title      string  `json:"title" validate:"required"`
	Body       string  `json:"body" validate:"required"`
	CourseCode *string `json:"course_code"`
	SlotCode   *string `json:"slot_code"`
	TeamSize   *int    `json:"team_size"`
}

type postUpdateReq struct {
	Title    string `json:"title" validate:"required"`
	Body     string `json:"body" validate:"required"`
	IsClosed bool   `json:"is_closed"`
}

type Comment struct {
	ID        string    `json:"id"`
	ParentID  *string   `json:"parent_id"`
	Author    Author    `json:"author"`
	Body      string    `json:"body"`
	Score     int       `json:"score"`
	MyVote    int       `json:"my_vote"`
	CreatedAt time.Time `json:"created_at"`
}

type voteReq struct {
	VotableType string `json:"votable_type" validate:"required,oneof=post comment material mess_menu faculty_review"`
	VotableID   string `json:"votable_id" validate:"required"`
	Value       int    `json:"value" validate:"min=-1,max=1"`
}

// ---- cursor pagination (spec 00 §2.8): base64("<RFC3339Nano>|<id>") ----

type PageMeta struct {
	NextCursor *string `json:"next_cursor"`
	HasMore    bool    `json:"has_more"`
}

func encodeCursor(t time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(t.Format(time.RFC3339Nano) + "|" + id))
}

func decodeCursor(raw string) (time.Time, string, bool) {
	if raw == "" {
		return time.Time{}, "", false
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return time.Time{}, "", false
	}
	parts := strings.SplitN(string(b), "|", 2)
	if len(parts) != 2 {
		return time.Time{}, "", false
	}
	t, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return time.Time{}, "", false
	}
	return t, parts[1], true
}
