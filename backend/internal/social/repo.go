package social

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errNotFound = errors.New("not found")

type Repo struct{ pool *pgxpool.Pool }

func NewRepo(pool *pgxpool.Pool) *Repo { return &Repo{pool: pool} }

// ---- clubs ----

func (r *Repo) Clubs(ctx context.Context) ([]Club, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id::text, name, description, logo_key, is_active FROM clubs WHERE is_active ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Club{}
	for rows.Next() {
		var c Club
		if err := rows.Scan(&c.ID, &c.Name, &c.Description, &c.LogoKey, &c.IsActive); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *Repo) CreateClub(ctx context.Context, name string, description, logoKey *string) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx,
		`INSERT INTO clubs (name, description, logo_key) VALUES ($1, $2, $3) RETURNING id::text`,
		name, description, logoKey).Scan(&id)
	return id, err
}

func (r *Repo) UpdateClub(ctx context.Context, id, name string, description, logoKey *string, isActive bool) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE clubs SET name = $2, description = $3, logo_key = $4, is_active = $5 WHERE id = $1::uuid`,
		id, name, description, logoKey, isActive)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

// ---- announcements ----

const annCols = `
	a.id::text, a.category::text, a.title, a.body, a.image_key, a.event_mode::text,
	a.event_starts_at, a.event_venue, a.seat_limit, a.price_paise, a.external_pay_url,
	a.registration_closes_at, a.created_at,
	c.id::text, c.name, c.description, c.logo_key, c.is_active,
	(SELECT count(*) FROM event_registrations er WHERE er.announcement_id = a.id),
	EXISTS (SELECT 1 FROM event_registrations er2 WHERE er2.announcement_id = a.id AND er2.user_id = $1::uuid)`

func scanAnnouncement(rows pgx.Row) (*Announcement, error) {
	var a Announcement
	var ev EventBlock
	var clubID, clubName, clubDesc, clubLogo *string
	var clubActive *bool
	err := rows.Scan(&a.ID, &a.Category, &a.Title, &a.Body, &a.ImageKey, &a.EventMode,
		&ev.StartsAt, &ev.Venue, &ev.SeatLimit, &ev.PricePaise, &ev.ExternalPayURL,
		&ev.RegistrationClosesAt, &a.CreatedAt,
		&clubID, &clubName, &clubDesc, &clubLogo, &clubActive,
		&ev.RegisteredCount, &a.MyRegistered)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	if clubID != nil {
		a.Club = &Club{ID: *clubID, Name: *clubName, Description: clubDesc, LogoKey: clubLogo, IsActive: *clubActive}
	}
	if a.EventMode != "none" {
		a.Event = &ev
	}
	return &a, nil
}

func (r *Repo) Announcements(ctx context.Context, viewerID, category string, before time.Time, beforeID string, limit int) ([]Announcement, error) {
	q := `SELECT ` + annCols + `
		FROM announcements a LEFT JOIN clubs c ON c.id = a.club_id
		WHERE NOT a.is_hidden
		  AND ($2 = '' OR a.category = $2::announcement_category)
		  AND (a.created_at, a.id::text) < ($3, $4)
		ORDER BY a.created_at DESC, a.id DESC LIMIT $5`
	rows, err := r.pool.Query(ctx, q, viewerID, category, before, beforeID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Announcement{}
	for rows.Next() {
		a, err := scanAnnouncement(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *a)
	}
	return out, rows.Err()
}

func (r *Repo) Announcement(ctx context.Context, viewerID, id string) (*Announcement, error) {
	return scanAnnouncement(r.pool.QueryRow(ctx, `SELECT `+annCols+`
		FROM announcements a LEFT JOIN clubs c ON c.id = a.club_id
		WHERE a.id = $2::uuid AND NOT a.is_hidden`, viewerID, id))
}

func (r *Repo) AnnouncementClub(ctx context.Context, id string) (*string, error) {
	var clubID *string
	err := r.pool.QueryRow(ctx,
		`SELECT club_id::text FROM announcements WHERE id = $1::uuid`, id).Scan(&clubID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return clubID, err
}

func (r *Repo) InsertAnnouncement(ctx context.Context, authorID string, req announcementReq) (string, error) {
	mode := req.EventMode
	if mode == "" {
		mode = "none"
	}
	var startsAt, closesAt *time.Time
	var venue, payURL *string
	var seats *int
	var price *int64
	if req.Event != nil {
		startsAt, venue, seats = req.Event.StartsAt, req.Event.Venue, req.Event.SeatLimit
		price, payURL, closesAt = req.Event.PricePaise, req.Event.ExternalPayURL, req.Event.RegistrationClosesAt
	}
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO announcements (club_id, author_id, category, title, body, image_key, event_mode,
			event_starts_at, event_venue, seat_limit, price_paise, external_pay_url, registration_closes_at)
		VALUES ($1::uuid, $2::uuid, $3::announcement_category, $4, $5, $6, $7::event_mode, $8, $9, $10, $11, $12, $13)
		RETURNING id::text`,
		req.ClubID, authorID, req.Category, req.Title, req.Body, req.ImageKey, mode,
		startsAt, venue, seats, price, payURL, closesAt).Scan(&id)
	return id, err
}

func (r *Repo) UpdateAnnouncement(ctx context.Context, id string, req announcementReq) error {
	mode := req.EventMode
	if mode == "" {
		mode = "none"
	}
	var startsAt, closesAt *time.Time
	var venue, payURL *string
	var seats *int
	var price *int64
	if req.Event != nil {
		startsAt, venue, seats = req.Event.StartsAt, req.Event.Venue, req.Event.SeatLimit
		price, payURL, closesAt = req.Event.PricePaise, req.Event.ExternalPayURL, req.Event.RegistrationClosesAt
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE announcements SET category = $2::announcement_category, title = $3, body = $4, image_key = $5,
			event_mode = $6::event_mode, event_starts_at = $7, event_venue = $8, seat_limit = $9,
			price_paise = $10, external_pay_url = $11, registration_closes_at = $12, updated_at = now()
		WHERE id = $1::uuid`,
		id, req.Category, req.Title, req.Body, req.ImageKey, mode, startsAt, venue, seats, price, payURL, closesAt)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (r *Repo) DeleteAnnouncement(ctx context.Context, id string) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM announcements WHERE id = $1::uuid`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (r *Repo) Registrations(ctx context.Context, announcementID string) ([]Registration, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT name_snapshot, reg_no_snapshot, email_snapshot, created_at
		FROM event_registrations WHERE announcement_id = $1::uuid ORDER BY created_at`, announcementID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Registration{}
	for rows.Next() {
		var reg Registration
		if err := rows.Scan(&reg.Name, &reg.RegNo, &reg.Email, &reg.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, reg)
	}
	return out, rows.Err()
}

// ---- posts ----

const postCols = `
	p.id::text, p.type::text, p.title, p.body, p.course_code, p.slot_code, p.team_size,
	p.is_closed, p.score, p.comment_count, p.created_at,
	u.id::text, u.full_name, COALESCE(u.reg_no, ''),
	COALESCE((SELECT value FROM votes v WHERE v.votable_type='post' AND v.votable_id=p.id AND v.user_id=$1::uuid), 0)`

func scanPost(row pgx.Row) (*Post, error) {
	var p Post
	err := row.Scan(&p.ID, &p.Type, &p.Title, &p.Body, &p.CourseCode, &p.SlotCode, &p.TeamSize,
		&p.IsClosed, &p.Score, &p.CommentCount, &p.CreatedAt,
		&p.Author.ID, &p.Author.FullName, &p.Author.RegNo, &p.MyVote)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return &p, err
}

func (r *Repo) Posts(ctx context.Context, viewerID, ptype, slot, course, sort string, before time.Time, beforeID string, limit int) ([]Post, error) {
	order := `ORDER BY p.created_at DESC, p.id DESC`
	if sort == "top" {
		order = `ORDER BY p.score DESC, p.created_at DESC, p.id DESC`
	}
	q := `SELECT ` + postCols + `
		FROM community_posts p JOIN users u ON u.id = p.author_id
		WHERE NOT p.is_hidden
		  AND ($2 = '' OR p.type = $2::post_type)
		  AND ($3 = '' OR p.slot_code = $3)
		  AND ($4 = '' OR p.course_code = $4)
		  AND ($5 = 'top' OR (p.created_at, p.id::text) < ($6, $7))
		` + order + ` LIMIT $8`
	rows, err := r.pool.Query(ctx, q, viewerID, ptype, slot, course, sort, before, beforeID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Post{}
	for rows.Next() {
		p, err := scanPost(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (r *Repo) Post(ctx context.Context, viewerID, id string) (*Post, error) {
	return scanPost(r.pool.QueryRow(ctx, `SELECT `+postCols+`
		FROM community_posts p JOIN users u ON u.id = p.author_id
		WHERE p.id = $2::uuid AND NOT p.is_hidden`, viewerID, id))
}

func (r *Repo) InsertPost(ctx context.Context, authorID string, req postReq) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO community_posts (author_id, type, title, body, course_code, slot_code, team_size)
		VALUES ($1::uuid, $2::post_type, $3, $4, $5, $6, $7) RETURNING id::text`,
		authorID, req.Type, req.Title, req.Body, req.CourseCode, req.SlotCode, req.TeamSize).Scan(&id)
	return id, err
}

func (r *Repo) PostAuthor(ctx context.Context, id string) (string, error) {
	var author string
	err := r.pool.QueryRow(ctx,
		`SELECT author_id::text FROM community_posts WHERE id = $1::uuid`, id).Scan(&author)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotFound
	}
	return author, err
}

func (r *Repo) UpdatePost(ctx context.Context, id string, req postUpdateReq) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE community_posts SET title = $2, body = $3, is_closed = $4, updated_at = now()
		WHERE id = $1::uuid`, id, req.Title, req.Body, req.IsClosed)
	return err
}

func (r *Repo) DeletePost(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM community_posts WHERE id = $1::uuid`, id)
	return err
}

// ---- comments ----

func (r *Repo) Comments(ctx context.Context, viewerID, postID string) ([]Comment, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT cm.id::text, cm.parent_id::text, cm.body, cm.score, cm.created_at,
		       u.id::text, u.full_name, COALESCE(u.reg_no, ''),
		       COALESCE((SELECT value FROM votes v WHERE v.votable_type='comment' AND v.votable_id=cm.id AND v.user_id=$1::uuid), 0)
		FROM comments cm JOIN users u ON u.id = cm.author_id
		WHERE cm.post_id = $2::uuid AND NOT cm.is_hidden
		ORDER BY cm.created_at LIMIT 200`, viewerID, postID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Comment{}
	for rows.Next() {
		var c Comment
		if err := rows.Scan(&c.ID, &c.ParentID, &c.Body, &c.Score, &c.CreatedAt,
			&c.Author.ID, &c.Author.FullName, &c.Author.RegNo, &c.MyVote); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *Repo) InsertComment(ctx context.Context, postID, authorID, body string, parentID *string) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO comments (post_id, parent_id, author_id, body)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4) RETURNING id::text`,
		postID, parentID, authorID, body).Scan(&id)
	return id, err
}

func (r *Repo) CommentInfo(ctx context.Context, id string) (authorID string, parentID *string, err error) {
	err = r.pool.QueryRow(ctx,
		`SELECT author_id::text, parent_id::text FROM comments WHERE id = $1::uuid`, id).
		Scan(&authorID, &parentID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, errNotFound
	}
	return authorID, parentID, err
}

func (r *Repo) DeleteComment(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM comments WHERE id = $1::uuid`, id)
	return err
}

// ---- votes (spec 04 §7.9): 0 clears, else upsert ----

func (r *Repo) Vote(ctx context.Context, userID, votableType, votableID string, value int) error {
	if value == 0 {
		_, err := r.pool.Exec(ctx, `
			DELETE FROM votes WHERE user_id = $1::uuid AND votable_type = $2::votable_type AND votable_id = $3::uuid`,
			userID, votableType, votableID)
		return err
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO votes (user_id, votable_type, votable_id, value)
		VALUES ($1::uuid, $2::votable_type, $3::uuid, $4)
		ON CONFLICT (user_id, votable_type, votable_id) DO UPDATE SET value = EXCLUDED.value`,
		userID, votableType, votableID, value)
	return err
}
