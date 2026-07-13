package social

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/db"
)

const pageLimit = 20

type Service struct {
	repo *Repo
	pool *pgxpool.Pool
}

func NewService(repo *Repo, pool *pgxpool.Pool) *Service {
	return &Service{repo: repo, pool: pool}
}

// ---- announcements ----

func (s *Service) Announcements(ctx context.Context, viewerID, category, cursor string) ([]Announcement, PageMeta, error) {
	before, beforeID, ok := decodeCursor(cursor)
	if !ok {
		before, beforeID = time.Now().Add(time.Hour), "ffffffff-ffff-ffff-ffff-ffffffffffff"
	}
	items, err := s.repo.Announcements(ctx, viewerID, category, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, PageMeta{}, err
	}
	meta := PageMeta{}
	if len(items) > pageLimit {
		items = items[:pageLimit]
		last := items[len(items)-1]
		c := encodeCursor(last.CreatedAt, last.ID)
		meta.NextCursor, meta.HasMore = &c, true
	}
	return items, meta, nil
}

func (s *Service) Announcement(ctx context.Context, viewerID, id string) (*Announcement, error) {
	a, err := s.repo.Announcement(ctx, viewerID, id)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Announcement not found")
	}
	return a, err
}

// canPublish: club_publisher scoped to the club, or admin. Official posts (nil club) = admin only.
func canPublish(p authz.Principal, clubID *string) bool {
	for _, r := range p.Roles {
		if r == authz.RoleAdmin {
			return true
		}
	}
	if clubID == nil {
		return false
	}
	return p.HasScopedRole(authz.RoleClubPublisher, *clubID)
}

func validateEvent(req *announcementReq) error {
	if req.EventMode == "paid_external" {
		if req.Event == nil || req.Event.ExternalPayURL == nil ||
			!strings.HasPrefix(*req.Event.ExternalPayURL, "https://") {
			return apperr.New(apperr.Validation, "paid_external events need an https external_pay_url")
		}
	}
	return nil
}

func (s *Service) CreateAnnouncement(ctx context.Context, p authz.Principal, req announcementReq) (*Announcement, error) {
	if !canPublish(p, req.ClubID) {
		return nil, apperr.New(apperr.Forbidden, "No publishing rights for this club")
	}
	if err := validateEvent(&req); err != nil {
		return nil, err
	}
	id, err := s.repo.InsertAnnouncement(ctx, p.UserID, req)
	if err != nil {
		return nil, err
	}
	return s.repo.Announcement(ctx, p.UserID, id)
}

func (s *Service) UpdateAnnouncement(ctx context.Context, p authz.Principal, id string, req announcementReq) (*Announcement, error) {
	clubID, err := s.repo.AnnouncementClub(ctx, id)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Announcement not found")
	}
	if err != nil {
		return nil, err
	}
	if !canPublish(p, clubID) {
		return nil, apperr.New(apperr.Forbidden, "No publishing rights for this club")
	}
	if err := validateEvent(&req); err != nil {
		return nil, err
	}
	if err := s.repo.UpdateAnnouncement(ctx, id, req); err != nil {
		return nil, err
	}
	return s.repo.Announcement(ctx, p.UserID, id)
}

func (s *Service) DeleteAnnouncement(ctx context.Context, p authz.Principal, id string) error {
	clubID, err := s.repo.AnnouncementClub(ctx, id)
	if errors.Is(err, errNotFound) {
		return apperr.New(apperr.NotFound, "Announcement not found")
	}
	if err != nil {
		return err
	}
	if !canPublish(p, clubID) {
		return apperr.New(apperr.Forbidden, "No publishing rights for this club")
	}
	return s.repo.DeleteAnnouncement(ctx, id)
}

// Register — free events only; snapshots profile data (spec 04 §6.6).
func (s *Service) Register(ctx context.Context, userID, announcementID string) (*Announcement, error) {
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var mode string
		var seatLimit *int
		var closesAt *time.Time
		err := tx.QueryRow(ctx, `
			SELECT event_mode::text, seat_limit, registration_closes_at
			FROM announcements WHERE id = $1::uuid AND NOT is_hidden FOR UPDATE`, announcementID).
			Scan(&mode, &seatLimit, &closesAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Event not found")
		}
		if err != nil {
			return err
		}
		if mode != "free_register" {
			return apperr.New(apperr.InvalidState, "This event has no in-app registration")
		}
		if closesAt != nil && time.Now().After(*closesAt) {
			return apperr.New(apperr.Expired, "Registration has closed")
		}
		if seatLimit != nil {
			var count int
			if err := tx.QueryRow(ctx,
				`SELECT count(*) FROM event_registrations WHERE announcement_id = $1::uuid`,
				announcementID).Scan(&count); err != nil {
				return err
			}
			if count >= *seatLimit {
				return apperr.WithDetails(apperr.Conflict, "Event is full",
					map[string]string{"reason": "seats_full"})
			}
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO event_registrations (announcement_id, user_id, name_snapshot, reg_no_snapshot, email_snapshot)
			SELECT $1::uuid, u.id, u.full_name, COALESCE(u.reg_no, ''), u.email::text
			FROM users u WHERE u.id = $2::uuid
			ON CONFLICT (announcement_id, user_id) DO NOTHING`, announcementID, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.Conflict, "Already registered")
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.repo.Announcement(ctx, userID, announcementID)
}

func (s *Service) Unregister(ctx context.Context, userID, announcementID string) error {
	_, err := s.pool.Exec(ctx, `
		DELETE FROM event_registrations WHERE announcement_id = $1::uuid AND user_id = $2::uuid`,
		announcementID, userID)
	return err
}

func (s *Service) Registrations(ctx context.Context, p authz.Principal, announcementID string) ([]Registration, error) {
	clubID, err := s.repo.AnnouncementClub(ctx, announcementID)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Announcement not found")
	}
	if err != nil {
		return nil, err
	}
	if !canPublish(p, clubID) {
		return nil, apperr.New(apperr.Forbidden, "No access to this registration list")
	}
	return s.repo.Registrations(ctx, announcementID)
}

// ---- posts ----

func (s *Service) Posts(ctx context.Context, viewerID, ptype, slot, course, sort, cursor string) ([]Post, PageMeta, error) {
	before, beforeID, ok := decodeCursor(cursor)
	if !ok {
		before, beforeID = time.Now().Add(time.Hour), "ffffffff-ffff-ffff-ffff-ffffffffffff"
	}
	items, err := s.repo.Posts(ctx, viewerID, ptype, strings.ToUpper(slot), strings.ToUpper(course), sort, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, PageMeta{}, err
	}
	meta := PageMeta{}
	// Cursor pagination only for sort=new; top is a bounded single page.
	if sort != "top" && len(items) > pageLimit {
		items = items[:pageLimit]
		last := items[len(items)-1]
		c := encodeCursor(last.CreatedAt, last.ID)
		meta.NextCursor, meta.HasMore = &c, true
	} else if len(items) > pageLimit {
		items = items[:pageLimit]
	}
	return items, meta, nil
}

func (s *Service) Post(ctx context.Context, viewerID, id string) (*Post, error) {
	p, err := s.repo.Post(ctx, viewerID, id)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Post not found")
	}
	return p, err
}

func (s *Service) slotExists(ctx context.Context, code string) (bool, error) {
	var exists bool
	err := s.pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM slot_definitions WHERE code = $1)`, code).Scan(&exists)
	return exists, err
}

func (s *Service) CreatePost(ctx context.Context, authorID string, req postReq) (*Post, error) {
	if req.CourseCode != nil {
		up := strings.ToUpper(strings.TrimSpace(*req.CourseCode))
		req.CourseCode = &up
	}
	if req.SlotCode != nil {
		up := strings.ToUpper(strings.TrimSpace(*req.SlotCode))
		req.SlotCode = &up
	}
	switch req.Type {
	case "project_recruit":
		if req.CourseCode == nil || *req.CourseCode == "" {
			return nil, apperr.New(apperr.Validation, "project_recruit posts need course_code")
		}
	case "slot_notice":
		if req.SlotCode == nil || *req.SlotCode == "" {
			return nil, apperr.New(apperr.Validation, "slot_notice posts need slot_code")
		}
	}
	if req.SlotCode != nil && *req.SlotCode != "" {
		ok, err := s.slotExists(ctx, *req.SlotCode)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, apperr.WithDetails(apperr.Validation, "Unknown slot code",
				map[string]string{"slot_code": *req.SlotCode})
		}
	}
	id, err := s.repo.InsertPost(ctx, authorID, req)
	if err != nil {
		return nil, err
	}
	return s.repo.Post(ctx, authorID, id)
}

func (s *Service) UpdatePost(ctx context.Context, p authz.Principal, id string, req postUpdateReq) (*Post, error) {
	author, err := s.repo.PostAuthor(ctx, id)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Post not found")
	}
	if err != nil {
		return nil, err
	}
	if author != p.UserID {
		return nil, apperr.New(apperr.Forbidden, "Only the author can edit this post")
	}
	if err := s.repo.UpdatePost(ctx, id, req); err != nil {
		return nil, err
	}
	return s.repo.Post(ctx, p.UserID, id)
}

func (s *Service) DeletePost(ctx context.Context, p authz.Principal, id string) error {
	author, err := s.repo.PostAuthor(ctx, id)
	if errors.Is(err, errNotFound) {
		return apperr.New(apperr.NotFound, "Post not found")
	}
	if err != nil {
		return err
	}
	if author != p.UserID && !p.HasRole(authz.RoleModerator) {
		return apperr.New(apperr.Forbidden, "Only the author or a moderator can remove this post")
	}
	return s.repo.DeletePost(ctx, id)
}

// ---- comments ----

func (s *Service) Comments(ctx context.Context, viewerID, postID string) ([]Comment, error) {
	return s.repo.Comments(ctx, viewerID, postID)
}

// AddComment — one level of nesting max (spec 01 §5).
func (s *Service) AddComment(ctx context.Context, userID, postID, body string, parentID *string) ([]Comment, error) {
	if _, err := s.repo.PostAuthor(ctx, postID); errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Post not found")
	} else if err != nil {
		return nil, err
	}
	if parentID != nil {
		_, grandparent, err := s.repo.CommentInfo(ctx, *parentID)
		if errors.Is(err, errNotFound) {
			return nil, apperr.New(apperr.NotFound, "Parent comment not found")
		}
		if err != nil {
			return nil, err
		}
		if grandparent != nil {
			return nil, apperr.New(apperr.Validation, "Replies can only nest one level")
		}
	}
	if _, err := s.repo.InsertComment(ctx, postID, userID, body, parentID); err != nil {
		return nil, err
	}
	return s.repo.Comments(ctx, userID, postID)
}

func (s *Service) DeleteComment(ctx context.Context, p authz.Principal, id string) error {
	author, _, err := s.repo.CommentInfo(ctx, id)
	if errors.Is(err, errNotFound) {
		return apperr.New(apperr.NotFound, "Comment not found")
	}
	if err != nil {
		return err
	}
	if author != p.UserID && !p.HasRole(authz.RoleModerator) {
		return apperr.New(apperr.Forbidden, "Only the author or a moderator can remove this comment")
	}
	return s.repo.DeleteComment(ctx, id)
}

// ---- votes ----

func (s *Service) Vote(ctx context.Context, userID string, req voteReq) error {
	return s.repo.Vote(ctx, userID, req.VotableType, req.VotableID, req.Value)
}
