package materials

import "time"

// AuthorDTO mirrors the shared real-name author block (spec 04 header).
type AuthorDTO struct {
	ID       string `json:"id"`
	FullName string `json:"full_name"`
	RegNo    string `json:"reg_no"`
}

type MaterialDTO struct {
	ID            string    `json:"id"`
	CourseCode    string    `json:"course_code"`
	Category      string    `json:"category"`
	FacultyTag    *string   `json:"faculty_tag"`
	Title         string    `json:"title"`
	Description   *string   `json:"description"`
	Tier          string    `json:"tier"`
	PricePaise    *int64    `json:"price_paise"`
	MimeType      string    `json:"mime_type"`
	FileSize      int64     `json:"file_size"`
	PageCount     *int      `json:"page_count"`
	Score         int       `json:"score"`
	MyVote        int       `json:"my_vote"`
	DownloadCount int       `json:"download_count"`
	Uploader      AuthorDTO `json:"uploader"`
	Purchased     bool      `json:"purchased"`
	// CanView: free, purchased, or own upload — client shows viewer/download.
	CanView   bool      `json:"can_view"`
	CreatedAt time.Time `json:"created_at"`
}

type createReq struct {
	CourseCode  string  `json:"course_code" validate:"required"`
	Category    string  `json:"category" validate:"required,oneof=notes pyq lab_manual"`
	FacultyTag  *string `json:"faculty_tag"`
	Title       string  `json:"title" validate:"required"`
	Description *string `json:"description"`
	Tier        string  `json:"tier" validate:"required,oneof=free paid"`
	PricePaise  *int64  `json:"price_paise"`
	FileKey     string  `json:"file_key" validate:"required"`
	FileSize    int64   `json:"file_size" validate:"required,min=1"`
	MimeType    string  `json:"mime_type" validate:"required"`
	PageCount   *int    `json:"page_count"`
}

type PurchaseDTO struct {
	ID            string    `json:"id"`
	MaterialID    string    `json:"material_id"`
	MaterialTitle string    `json:"material_title"`
	CourseCode    string    `json:"course_code"`
	PricePaise    int64     `json:"price_paise"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"created_at"`
}

type LedgerEntryDTO struct {
	ID           int64     `json:"id"`
	EntryType    string    `json:"entry_type"`
	AmountPaise  int64     `json:"amount_paise"`
	BalanceAfter int64     `json:"balance_after"`
	ReferenceID  *string   `json:"reference_id"`
	CreatedAt    time.Time `json:"created_at"`
}

type PayoutDTO struct {
	ID            string    `json:"id"`
	UserID        string    `json:"user_id,omitempty"`
	AmountPaise   int64     `json:"amount_paise"`
	UpiVpa        string    `json:"upi_vpa"`
	Status        string    `json:"status"`
	FailureReason *string   `json:"failure_reason"`
	CreatedAt     time.Time `json:"created_at"`
}
