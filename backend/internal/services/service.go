package services

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/cursor"
	"vitbuddy/backend/internal/db"
)

const pageLimit = 20

type Notifier interface {
	Enqueue(ctx context.Context, tx pgx.Tx, userID, ntype, title, body, deeplink string) error
}

type Service struct {
	pool     *pgxpool.Pool
	notifier Notifier
}

func NewService(pool *pgxpool.Pool, notifier Notifier) *Service {
	return &Service{pool: pool, notifier: notifier}
}

func isUniqueViolation(err error) bool {
	return err != nil && strings.Contains(err.Error(), "23505")
}

// ---- faculty (10.1–10.5) ----

func (s *Service) SearchFaculty(ctx context.Context, q, school, cur string) ([]FacultyDTO, cursor.Meta, error) {
	before, beforeID, _ := cursor.Decode(cur)
	rows, err := s.pool.Query(ctx, `
		SELECT f.id::text, f.name, f.school, f.email::text, f.cabin, f.is_verified, f.created_at,
		       count(r.id), avg(r.grading_score), avg(r.strictness_score), avg(r.teaching_score)
		FROM faculty f LEFT JOIN faculty_reviews r ON r.faculty_id = f.id AND NOT r.is_hidden
		WHERE ($1 = '' OR f.name ILIKE '%' || $1 || '%')
		  AND ($2 = '' OR f.school = $2)
		  AND (f.created_at, f.id::text) < ($3, $4)
		GROUP BY f.id
		ORDER BY f.created_at DESC, f.id DESC LIMIT $5`, q, strings.ToUpper(school), before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []FacultyDTO{}
	for rows.Next() {
		var f FacultyDTO
		if err := rows.Scan(&f.ID, &f.Name, &f.School, &f.Email, &f.Cabin, &f.IsVerified,
			&f.CreatedAt, &f.ReviewCount, &f.AvgGrading, &f.AvgStrictness, &f.AvgTeaching); err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, f)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	items, meta := cursor.Page(out, pageLimit, func(f FacultyDTO) (time.Time, string) { return f.CreatedAt, f.ID })
	return items, meta, nil
}

func (s *Service) CreateFaculty(ctx context.Context, creatorID string, req facultyReq) (*FacultyDTO, error) {
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO faculty (name, school, email, cabin, created_by)
		VALUES ($1, $2, $3, $4, $5::uuid) RETURNING id::text`,
		strings.TrimSpace(req.Name), strings.ToUpper(req.School), req.Email, req.Cabin, creatorID).Scan(&id)
	if err != nil {
		return nil, err
	}
	f, _, err := s.facultyByID(ctx, id)
	return f, err
}

func (s *Service) facultyByID(ctx context.Context, id string) (*FacultyDTO, bool, error) {
	var f FacultyDTO
	err := s.pool.QueryRow(ctx, `
		SELECT f.id::text, f.name, f.school, f.email::text, f.cabin, f.is_verified, f.created_at,
		       count(r.id), avg(r.grading_score), avg(r.strictness_score), avg(r.teaching_score)
		FROM faculty f LEFT JOIN faculty_reviews r ON r.faculty_id = f.id AND NOT r.is_hidden
		WHERE f.id = $1::uuid GROUP BY f.id`, id).
		Scan(&f.ID, &f.Name, &f.School, &f.Email, &f.Cabin, &f.IsVerified,
			&f.CreatedAt, &f.ReviewCount, &f.AvgGrading, &f.AvgStrictness, &f.AvgTeaching)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, apperr.New(apperr.NotFound, "Faculty not found")
	}
	return &f, true, err
}

type FacultyDetail struct {
	FacultyDTO
	Reviews []ReviewDTO `json:"reviews"`
}

func (s *Service) Faculty(ctx context.Context, id string) (*FacultyDetail, error) {
	f, _, err := s.facultyByID(ctx, id)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT r.id::text, u.id::text, u.full_name, COALESCE(u.reg_no, ''), r.course_code,
		       r.grading_score, r.strictness_score, r.teaching_score, r.body, r.created_at
		FROM faculty_reviews r JOIN users u ON u.id = r.author_id
		WHERE r.faculty_id = $1::uuid AND NOT r.is_hidden
		ORDER BY r.created_at DESC LIMIT 100`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	detail := &FacultyDetail{FacultyDTO: *f, Reviews: []ReviewDTO{}}
	for rows.Next() {
		var r ReviewDTO
		if err := rows.Scan(&r.ID, &r.Author.ID, &r.Author.FullName, &r.Author.RegNo, &r.CourseCode,
			&r.GradingScore, &r.StrictnessScore, &r.TeachingScore, &r.Body, &r.CreatedAt); err != nil {
			return nil, err
		}
		detail.Reviews = append(detail.Reviews, r)
	}
	return detail, rows.Err()
}

func (s *Service) AddReview(ctx context.Context, authorID, facultyID string, req reviewReq) error {
	if req.CourseCode != nil {
		up := strings.ToUpper(strings.TrimSpace(*req.CourseCode))
		req.CourseCode = &up
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO faculty_reviews (faculty_id, author_id, course_code, grading_score, strictness_score, teaching_score, body)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
		facultyID, authorID, req.CourseCode, req.GradingScore, req.StrictnessScore, req.TeachingScore, req.Body)
	if isUniqueViolation(err) {
		return apperr.New(apperr.Conflict, "You already reviewed this faculty for this course")
	}
	return err
}

func (s *Service) DeleteReview(ctx context.Context, p authz.Principal, reviewID string) error {
	var authorID string
	err := s.pool.QueryRow(ctx,
		`SELECT author_id::text FROM faculty_reviews WHERE id = $1::uuid`, reviewID).Scan(&authorID)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.NotFound, "Review not found")
	}
	if err != nil {
		return err
	}
	if authorID != p.UserID && !p.HasRole(authz.RoleModerator) {
		return apperr.New(apperr.Forbidden, "Only the author or a moderator can remove this review")
	}
	_, err = s.pool.Exec(ctx, `DELETE FROM faculty_reviews WHERE id = $1::uuid`, reviewID)
	return err
}

// ---- mess (10.6–10.7) ----

func (s *Service) MessMenus(ctx context.Context, viewerID, date, caterer, messType string) ([]MessMenuDTO, error) {
	if date == "" {
		date = time.Now().Format("2006-01-02")
	}
	rows, err := s.pool.Query(ctx, `
		SELECT m.id::text, m.caterer, m.mess_type::text, m.menu_date::text, m.meal::text, m.items, m.score,
		       COALESCE((SELECT value FROM votes v WHERE v.votable_type='mess_menu' AND v.votable_id=m.id AND v.user_id=$1::uuid), 0)
		FROM mess_menus m
		WHERE m.menu_date = $2::date
		  AND ($3 = '' OR m.caterer = $3)
		  AND ($4 = '' OR m.mess_type = $4::mess_type)
		ORDER BY m.meal`, viewerID, date, caterer, messType)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []MessMenuDTO{}
	for rows.Next() {
		var m MessMenuDTO
		if err := rows.Scan(&m.ID, &m.Caterer, &m.MessType, &m.MenuDate, &m.Meal, &m.Items, &m.Score, &m.MyVote); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Service) UpsertMessMenus(ctx context.Context, req messUpsertReq) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		for _, m := range req.Menus {
			if _, err := tx.Exec(ctx, `
				INSERT INTO mess_menus (caterer, mess_type, menu_date, meal, items)
				VALUES ($1, $2::mess_type, $3::date, $4::meal_type, $5)
				ON CONFLICT (caterer, mess_type, menu_date, meal) DO UPDATE SET items = EXCLUDED.items`,
				m.Caterer, m.MessType, m.MenuDate, m.Meal, m.Items); err != nil {
				return err
			}
		}
		return nil
	})
}

// ---- cab sharing (10.8–10.12) ----

const tripCols = `
	t.id::text, t.destination, t.departs_at, t.seats_total, t.status::text, t.notes, t.created_at,
	u.id::text, u.full_name, COALESCE(u.reg_no, ''),
	(SELECT count(*) FROM cab_trip_members m WHERE m.trip_id = t.id),
	EXISTS (SELECT 1 FROM cab_trip_members m2 WHERE m2.trip_id = t.id AND m2.user_id = $1::uuid)`

func scanTrip(row pgx.Row) (*CabTripDTO, error) {
	var t CabTripDTO
	err := row.Scan(&t.ID, &t.Destination, &t.DepartsAt, &t.SeatsTotal, &t.Status, &t.Notes, &t.CreatedAt,
		&t.Creator.ID, &t.Creator.FullName, &t.Creator.RegNo, &t.MembersCount, &t.Joined)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Trip not found")
	}
	return &t, err
}

func (s *Service) CabTrips(ctx context.Context, viewerID, destination, date string) ([]CabTripDTO, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+tripCols+`
		FROM cab_trips t JOIN users u ON u.id = t.creator_id
		WHERE t.status = 'open' AND t.departs_at > now()
		  AND ($2 = '' OR t.destination ILIKE '%' || $2 || '%')
		  AND ($3 = '' OR t.departs_at::date = $3::date)
		ORDER BY t.departs_at LIMIT 100`, viewerID, destination, date)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CabTripDTO{}
	for rows.Next() {
		t, err := scanTrip(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (s *Service) tripWithMembers(ctx context.Context, viewerID, tripID string) (*CabTripDTO, error) {
	t, err := scanTrip(s.pool.QueryRow(ctx, `SELECT `+tripCols+`
		FROM cab_trips t JOIN users u ON u.id = t.creator_id WHERE t.id = $2::uuid`, viewerID, tripID))
	if err != nil {
		return nil, err
	}
	if t.Joined { // joined members see each other's names+reg_no (04 §10.10)
		rows, err := s.pool.Query(ctx, `
			SELECT u.id::text, u.full_name, COALESCE(u.reg_no, '')
			FROM cab_trip_members m JOIN users u ON u.id = m.user_id
			WHERE m.trip_id = $1::uuid ORDER BY m.joined_at`, tripID)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		for rows.Next() {
			var a AuthorDTO
			if err := rows.Scan(&a.ID, &a.FullName, &a.RegNo); err != nil {
				return nil, err
			}
			t.Members = append(t.Members, a)
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return t, nil
}

func (s *Service) CreateCabTrip(ctx context.Context, creatorID string, req cabTripReq) (*CabTripDTO, error) {
	if !req.DepartsAt.After(time.Now()) {
		return nil, apperr.New(apperr.Validation, "departs_at must be in the future")
	}
	var id string
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO cab_trips (creator_id, destination, departs_at, seats_total, notes)
			VALUES ($1::uuid, $2, $3, $4, $5) RETURNING id::text`,
			creatorID, strings.TrimSpace(req.Destination), req.DepartsAt, req.SeatsTotal, req.Notes).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO cab_trip_members (trip_id, user_id) VALUES ($1::uuid, $2::uuid)`, id, creatorID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.tripWithMembers(ctx, creatorID, id)
}

func (s *Service) JoinCabTrip(ctx context.Context, userID, tripID string) (*CabTripDTO, error) {
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var status string
		var seats int
		err := tx.QueryRow(ctx, `
			SELECT status::text, seats_total FROM cab_trips WHERE id = $1::uuid FOR UPDATE`, tripID).
			Scan(&status, &seats)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Trip not found")
		}
		if err != nil {
			return err
		}
		if status != "open" {
			return apperr.New(apperr.Conflict, "Trip is not open")
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO cab_trip_members (trip_id, user_id) VALUES ($1::uuid, $2::uuid)
			ON CONFLICT DO NOTHING`, tripID, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.Conflict, "Already in this trip")
		}
		var count int
		if err := tx.QueryRow(ctx,
			`SELECT count(*) FROM cab_trip_members WHERE trip_id = $1::uuid`, tripID).Scan(&count); err != nil {
			return err
		}
		if count > seats {
			return apperr.New(apperr.Conflict, "Trip is full")
		}
		if count == seats {
			if _, err := tx.Exec(ctx,
				`UPDATE cab_trips SET status = 'full' WHERE id = $1::uuid`, tripID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.tripWithMembers(ctx, userID, tripID)
}

func (s *Service) LeaveCabTrip(ctx context.Context, userID, tripID string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var creatorID, status string
		err := tx.QueryRow(ctx, `
			SELECT creator_id::text, status::text FROM cab_trips WHERE id = $1::uuid FOR UPDATE`, tripID).
			Scan(&creatorID, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Trip not found")
		}
		if err != nil {
			return err
		}
		if creatorID == userID { // creator leaving cancels the trip (04 §10.11)
			return s.cancelTripTx(ctx, tx, tripID, creatorID)
		}
		tag, err := tx.Exec(ctx, `
			DELETE FROM cab_trip_members WHERE trip_id = $1::uuid AND user_id = $2::uuid`, tripID, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.NotFound, "You are not in this trip")
		}
		if status == "full" {
			_, err = tx.Exec(ctx, `UPDATE cab_trips SET status = 'open' WHERE id = $1::uuid`, tripID)
		}
		return err
	})
}

func (s *Service) CancelCabTrip(ctx context.Context, userID, tripID string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var creatorID string
		err := tx.QueryRow(ctx,
			`SELECT creator_id::text FROM cab_trips WHERE id = $1::uuid FOR UPDATE`, tripID).Scan(&creatorID)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Trip not found")
		}
		if err != nil {
			return err
		}
		if creatorID != userID {
			return apperr.New(apperr.Forbidden, "Only the creator can cancel this trip")
		}
		return s.cancelTripTx(ctx, tx, tripID, creatorID)
	})
}

func (s *Service) cancelTripTx(ctx context.Context, tx pgx.Tx, tripID, creatorID string) error {
	if _, err := tx.Exec(ctx,
		`UPDATE cab_trips SET status = 'cancelled' WHERE id = $1::uuid`, tripID); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `
		SELECT user_id::text FROM cab_trip_members WHERE trip_id = $1::uuid AND user_id <> $2::uuid`,
		tripID, creatorID)
	if err != nil {
		return err
	}
	members := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		members = append(members, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, m := range members {
		if err := s.notifier.Enqueue(ctx, tx, m, "cab_trip_update",
			"Cab trip cancelled", "A trip you joined was cancelled by its creator.",
			"/services/cab-trips"); err != nil {
			return err
		}
	}
	return nil
}

// ---- marketplace (10.13–10.17) ----

const listingCols = `
	l.id::text, l.category::text, l.title, l.description, l.price_paise, l.image_keys,
	l.status::text, l.expires_at, l.created_at,
	u.id::text, u.full_name, COALESCE(u.reg_no, '')`

func scanListing(row pgx.Row) (*ListingDTO, error) {
	var l ListingDTO
	err := row.Scan(&l.ID, &l.Category, &l.Title, &l.Description, &l.PricePaise, &l.ImageKeys,
		&l.Status, &l.ExpiresAt, &l.CreatedAt, &l.Seller.ID, &l.Seller.FullName, &l.Seller.RegNo)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Listing not found")
	}
	return &l, err
}

func (s *Service) Listings(ctx context.Context, category, q, cur string) ([]ListingDTO, cursor.Meta, error) {
	before, beforeID, _ := cursor.Decode(cur)
	rows, err := s.pool.Query(ctx, `SELECT `+listingCols+`
		FROM marketplace_listings l JOIN users u ON u.id = l.seller_id
		WHERE l.status = 'active'
		  AND ($1 = '' OR l.category = $1::listing_category)
		  AND ($2 = '' OR l.title ILIKE '%' || $2 || '%')
		  AND (l.created_at, l.id::text) < ($3, $4)
		ORDER BY l.created_at DESC, l.id DESC LIMIT $5`, category, q, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []ListingDTO{}
	for rows.Next() {
		l, err := scanListing(rows)
		if err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, *l)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	items, meta := cursor.Page(out, pageLimit, func(l ListingDTO) (time.Time, string) { return l.CreatedAt, l.ID })
	return items, meta, nil
}

func (s *Service) listing(ctx context.Context, id string) (*ListingDTO, error) {
	return scanListing(s.pool.QueryRow(ctx, `SELECT `+listingCols+`
		FROM marketplace_listings l JOIN users u ON u.id = l.seller_id WHERE l.id = $1::uuid`, id))
}

func (s *Service) CreateListing(ctx context.Context, sellerID string, req listingReq) (*ListingDTO, error) {
	if req.ImageKeys == nil {
		req.ImageKeys = []string{}
	}
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO marketplace_listings (seller_id, category, title, description, price_paise, image_keys, expires_at)
		VALUES ($1::uuid, $2::listing_category, $3, $4, $5, $6, now() + interval '7 days')
		RETURNING id::text`,
		sellerID, req.Category, req.Title, req.Description, req.PricePaise, req.ImageKeys).Scan(&id)
	if err != nil {
		return nil, err
	}
	return s.listing(ctx, id)
}

func (s *Service) sellerGate(ctx context.Context, tx pgx.Tx, listingID, userID string) error {
	var sellerID string
	err := tx.QueryRow(ctx,
		`SELECT seller_id::text FROM marketplace_listings WHERE id = $1::uuid FOR UPDATE`, listingID).
		Scan(&sellerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.NotFound, "Listing not found")
	}
	if err != nil {
		return err
	}
	if sellerID != userID {
		return apperr.New(apperr.Forbidden, "Only the seller can do this")
	}
	return nil
}

func (s *Service) UpdateListing(ctx context.Context, userID, listingID string, req listingReq) (*ListingDTO, error) {
	if req.ImageKeys == nil {
		req.ImageKeys = []string{}
	}
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.sellerGate(ctx, tx, listingID, userID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE marketplace_listings SET category = $2::listing_category, title = $3,
			       description = $4, price_paise = $5, image_keys = $6, updated_at = now()
			WHERE id = $1::uuid`,
			listingID, req.Category, req.Title, req.Description, req.PricePaise, req.ImageKeys)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.listing(ctx, listingID)
}

func (s *Service) transitionListing(ctx context.Context, userID, listingID, from, to string, resetExpiry bool) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		if err := s.sellerGate(ctx, tx, listingID, userID); err != nil {
			return err
		}
		set := `status = $2::listing_status, updated_at = now()`
		if resetExpiry {
			set += `, expires_at = now() + interval '7 days'`
		}
		tag, err := tx.Exec(ctx, `
			UPDATE marketplace_listings SET `+set+`
			WHERE id = $1::uuid AND status = ANY(string_to_array($3, ',')::listing_status[])`,
			listingID, to, from)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.InvalidState, "Listing state doesn't allow this")
		}
		return nil
	})
}

// DeleteListing — seller removes (state machine 03 §4.3: any → removed).
func (s *Service) DeleteListing(ctx context.Context, userID, listingID string) error {
	return s.transitionListing(ctx, userID, listingID, "active,sold,expired", "removed", false)
}

// ExtendListing — expired|active → active, expires_at = now()+7d (03 §4.3).
func (s *Service) ExtendListing(ctx context.Context, userID, listingID string) error {
	return s.transitionListing(ctx, userID, listingID, "active,expired", "active", true)
}

func (s *Service) MarkListingSold(ctx context.Context, userID, listingID string) error {
	return s.transitionListing(ctx, userID, listingID, "active", "sold", false)
}

// ---- chat (10.18–10.21) ----

// OpenChat returns the existing thread on duplicate (04 §10.18).
func (s *Service) OpenChat(ctx context.Context, initiatorID string, listingID, lostFoundID *string) (string, error) {
	if (listingID == nil) == (lostFoundID == nil) {
		return "", apperr.New(apperr.Validation, "Provide exactly one of listing_id or lost_found_id")
	}
	var ownerID string
	var err error
	if listingID != nil {
		err = s.pool.QueryRow(ctx,
			`SELECT seller_id::text FROM marketplace_listings WHERE id = $1::uuid AND status IN ('active','sold')`,
			*listingID).Scan(&ownerID)
	} else {
		err = s.pool.QueryRow(ctx,
			`SELECT reporter_id::text FROM lost_found_items WHERE id = $1::uuid AND status = 'open'`,
			*lostFoundID).Scan(&ownerID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", apperr.New(apperr.NotFound, "Subject not found")
	}
	if err != nil {
		return "", err
	}
	if ownerID == initiatorID {
		return "", apperr.New(apperr.Validation, "You can't chat with yourself")
	}
	var threadID string
	err = s.pool.QueryRow(ctx, `
		SELECT id::text FROM chat_threads
		WHERE buyer_id = $1::uuid
		  AND (listing_id = $2::uuid OR (listing_id IS NULL AND $2::uuid IS NULL))
		  AND (lost_found_id = $3::uuid OR (lost_found_id IS NULL AND $3::uuid IS NULL))`,
		initiatorID, listingID, lostFoundID).Scan(&threadID)
	if err == nil {
		return threadID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	err = s.pool.QueryRow(ctx, `
		INSERT INTO chat_threads (listing_id, lost_found_id, buyer_id, seller_id)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid) RETURNING id::text`,
		listingID, lostFoundID, initiatorID, ownerID).Scan(&threadID)
	return threadID, err
}

func (s *Service) MyChats(ctx context.Context, userID string) ([]ChatThreadDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id::text, t.listing_id::text, t.lost_found_id::text, t.created_at,
		       COALESCE(l.title, lf.title, ''),
		       u.id::text, u.full_name, COALESCE(u.reg_no, ''),
		       (SELECT body FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1),
		       (SELECT created_at FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1),
		       (SELECT count(*) FROM chat_messages m WHERE m.thread_id = t.id
		          AND m.sender_id <> $1::uuid AND m.read_at IS NULL)
		FROM chat_threads t
		LEFT JOIN marketplace_listings l ON l.id = t.listing_id
		LEFT JOIN lost_found_items lf ON lf.id = t.lost_found_id
		JOIN users u ON u.id = CASE WHEN t.buyer_id = $1::uuid THEN t.seller_id ELSE t.buyer_id END
		WHERE t.buyer_id = $1::uuid OR t.seller_id = $1::uuid
		ORDER BY COALESCE((SELECT max(created_at) FROM chat_messages m WHERE m.thread_id = t.id), t.created_at) DESC
		LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ChatThreadDTO{}
	for rows.Next() {
		var t ChatThreadDTO
		if err := rows.Scan(&t.ID, &t.ListingID, &t.LostFoundID, &t.CreatedAt, &t.Subject,
			&t.OtherParty.ID, &t.OtherParty.FullName, &t.OtherParty.RegNo,
			&t.LastMessage, &t.LastAt, &t.UnreadCount); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Service) threadParticipants(ctx context.Context, threadID string) (buyerID, sellerID string, err error) {
	err = s.pool.QueryRow(ctx,
		`SELECT buyer_id::text, seller_id::text FROM chat_threads WHERE id = $1::uuid`, threadID).
		Scan(&buyerID, &sellerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", apperr.New(apperr.NotFound, "Thread not found")
	}
	return
}

// Messages — participant-only; marks the other party's messages read (10.20).
func (s *Service) Messages(ctx context.Context, userID, threadID string) ([]ChatMessageDTO, error) {
	buyer, seller, err := s.threadParticipants(ctx, threadID)
	if err != nil {
		return nil, err
	}
	if userID != buyer && userID != seller {
		return nil, apperr.New(apperr.Forbidden, "Not your thread")
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE chat_messages SET read_at = now()
		WHERE thread_id = $1::uuid AND sender_id <> $2::uuid AND read_at IS NULL`,
		threadID, userID); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, sender_id::text, body, created_at FROM chat_messages
		WHERE thread_id = $1::uuid ORDER BY id LIMIT 500`, threadID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ChatMessageDTO{}
	for rows.Next() {
		var m ChatMessageDTO
		if err := rows.Scan(&m.ID, &m.SenderID, &m.Body, &m.CreatedAt); err != nil {
			return nil, err
		}
		m.Mine = m.SenderID == userID
		out = append(out, m)
	}
	return out, rows.Err()
}

// SendMessage — FCM push to the other party in the same transaction (10.21).
func (s *Service) SendMessage(ctx context.Context, userID, threadID, body string) (*ChatMessageDTO, error) {
	buyer, seller, err := s.threadParticipants(ctx, threadID)
	if err != nil {
		return nil, err
	}
	if userID != buyer && userID != seller {
		return nil, apperr.New(apperr.Forbidden, "Not your thread")
	}
	other := buyer
	if userID == buyer {
		other = seller
	}
	var msg ChatMessageDTO
	err = db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO chat_messages (thread_id, sender_id, body)
			VALUES ($1::uuid, $2::uuid, $3) RETURNING id, sender_id::text, body, created_at`,
			threadID, userID, body).Scan(&msg.ID, &msg.SenderID, &msg.Body, &msg.CreatedAt); err != nil {
			return err
		}
		preview := body
		if len(preview) > 80 {
			preview = preview[:77] + "..."
		}
		return s.notifier.Enqueue(ctx, tx, other, "chat_message",
			"New message", preview, "/chats/"+threadID)
	})
	if err != nil {
		return nil, err
	}
	msg.Mine = true
	return &msg, nil
}

// ---- lost & found (10.22–10.24) ----

const lfCols = `
	i.id::text, i.kind::text, i.title, i.description, i.location_tag, i.image_keys,
	i.status::text, i.created_at, u.id::text, u.full_name, COALESCE(u.reg_no, '')`

func (s *Service) LostFound(ctx context.Context, kind, q, cur string) ([]LostFoundDTO, cursor.Meta, error) {
	before, beforeID, _ := cursor.Decode(cur)
	rows, err := s.pool.Query(ctx, `SELECT `+lfCols+`
		FROM lost_found_items i JOIN users u ON u.id = i.reporter_id
		WHERE i.status = 'open'
		  AND ($1 = '' OR i.kind = $1::lf_kind)
		  AND ($2 = '' OR i.title ILIKE '%' || $2 || '%' OR i.location_tag ILIKE '%' || $2 || '%')
		  AND (i.created_at, i.id::text) < ($3, $4)
		ORDER BY i.created_at DESC, i.id DESC LIMIT $5`, kind, q, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []LostFoundDTO{}
	for rows.Next() {
		var i LostFoundDTO
		if err := rows.Scan(&i.ID, &i.Kind, &i.Title, &i.Description, &i.LocationTag, &i.ImageKeys,
			&i.Status, &i.CreatedAt, &i.Reporter.ID, &i.Reporter.FullName, &i.Reporter.RegNo); err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, i)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	items, meta := cursor.Page(out, pageLimit, func(i LostFoundDTO) (time.Time, string) { return i.CreatedAt, i.ID })
	return items, meta, nil
}

func (s *Service) CreateLostFound(ctx context.Context, reporterID string, req lostFoundReq) (*LostFoundDTO, error) {
	if req.ImageKeys == nil {
		req.ImageKeys = []string{}
	}
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO lost_found_items (reporter_id, kind, title, description, location_tag, image_keys)
		VALUES ($1::uuid, $2::lf_kind, $3, $4, $5, $6) RETURNING id::text`,
		reporterID, req.Kind, req.Title, req.Description, req.LocationTag, req.ImageKeys).Scan(&id)
	if err != nil {
		return nil, err
	}
	var i LostFoundDTO
	err = s.pool.QueryRow(ctx, `SELECT `+lfCols+`
		FROM lost_found_items i JOIN users u ON u.id = i.reporter_id WHERE i.id = $1::uuid`, id).
		Scan(&i.ID, &i.Kind, &i.Title, &i.Description, &i.LocationTag, &i.ImageKeys,
			&i.Status, &i.CreatedAt, &i.Reporter.ID, &i.Reporter.FullName, &i.Reporter.RegNo)
	return &i, err
}

func (s *Service) ResolveLostFound(ctx context.Context, userID, itemID string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE lost_found_items SET status = 'resolved'
		WHERE id = $1::uuid AND reporter_id = $2::uuid AND status = 'open'`, itemID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return apperr.New(apperr.NotFound, "Item not found, not yours, or already resolved")
	}
	return nil
}
