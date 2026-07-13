package academics

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errNotFound = errors.New("not found")

type Repo struct{ pool *pgxpool.Pool }

func NewRepo(pool *pgxpool.Pool) *Repo { return &Repo{pool: pool} }

func (r *Repo) SlotMeetings(ctx context.Context) ([]SlotMeeting, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT code, day_of_week, to_char(starts_at, 'HH24:MI'), to_char(ends_at, 'HH24:MI'), is_lab
		FROM slot_definitions ORDER BY code, day_of_week, starts_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SlotMeeting{}
	for rows.Next() {
		var m SlotMeeting
		if err := rows.Scan(&m.Code, &m.DayOfWeek, &m.StartsAt, &m.EndsAt, &m.IsLab); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *Repo) MeetingsForCodes(ctx context.Context, codes []string) ([]SlotMeeting, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT code, day_of_week, to_char(starts_at, 'HH24:MI'), to_char(ends_at, 'HH24:MI'), is_lab
		FROM slot_definitions WHERE code = ANY($1)`, codes)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SlotMeeting{}
	for rows.Next() {
		var m SlotMeeting
		if err := rows.Scan(&m.Code, &m.DayOfWeek, &m.StartsAt, &m.EndsAt, &m.IsLab); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *Repo) ActiveSemester(ctx context.Context, userID string) (int, error) {
	var sem int
	err := r.pool.QueryRow(ctx,
		`SELECT semester_index FROM student_profiles WHERE user_id = $1::uuid`, userID).Scan(&sem)
	if errors.Is(err, pgx.ErrNoRows) {
		return 1, nil
	}
	return sem, err
}

func (r *Repo) Courses(ctx context.Context, userID string, semester int) ([]Course, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id::text, course_code, course_title, faculty_name, slot_codes, credits, semester_index, color_hex
		FROM user_courses WHERE user_id = $1::uuid AND semester_index = $2
		ORDER BY course_code`, userID, semester)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Course{}
	for rows.Next() {
		var c Course
		if err := rows.Scan(&c.ID, &c.CourseCode, &c.CourseTitle, &c.FacultyName,
			&c.SlotCodes, &c.Credits, &c.SemesterIndex, &c.ColorHex); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *Repo) CourseOwned(ctx context.Context, courseID, userID string) (*Course, error) {
	var c Course
	err := r.pool.QueryRow(ctx, `
		SELECT id::text, course_code, course_title, faculty_name, slot_codes, credits, semester_index, color_hex
		FROM user_courses WHERE id = $1::uuid AND user_id = $2::uuid`, courseID, userID).
		Scan(&c.ID, &c.CourseCode, &c.CourseTitle, &c.FacultyName, &c.SlotCodes,
			&c.Credits, &c.SemesterIndex, &c.ColorHex)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return &c, err
}

func (r *Repo) InsertCourse(ctx context.Context, userID string, req courseReq) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO user_courses (user_id, course_code, course_title, faculty_name, slot_codes, credits, semester_index, color_hex)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8) RETURNING id::text`,
		userID, req.CourseCode, req.CourseTitle, req.FacultyName, req.SlotCodes,
		req.Credits, req.SemesterIndex, req.ColorHex).Scan(&id)
	return id, err
}

func (r *Repo) UpdateCourse(ctx context.Context, courseID, userID string, req courseReq) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE user_courses SET course_code = $3, course_title = $4, faculty_name = $5,
		       slot_codes = $6, credits = $7, color_hex = $8
		WHERE id = $1::uuid AND user_id = $2::uuid`,
		courseID, userID, req.CourseCode, req.CourseTitle, req.FacultyName,
		req.SlotCodes, req.Credits, req.ColorHex)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (r *Repo) DeleteCourse(ctx context.Context, courseID, userID string) error {
	tag, err := r.pool.Exec(ctx,
		`DELETE FROM user_courses WHERE id = $1::uuid AND user_id = $2::uuid`, courseID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (r *Repo) UpsertAttendance(ctx context.Context, courseID, date, slotCode, mark string) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO attendance_logs (user_course_id, class_date, slot_code, mark)
		VALUES ($1::uuid, $2::date, $3, $4::attendance_mark)
		ON CONFLICT (user_course_id, class_date, slot_code)
		DO UPDATE SET mark = EXCLUDED.mark`, courseID, date, slotCode, mark)
	return err
}

// AttendanceCounts: total excludes 'cancelled'; 'od' counts as present (spec 04 §8.7).
func (r *Repo) AttendanceCounts(ctx context.Context, userID string, semester int) ([]AttendanceSummary, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT uc.id::text, uc.course_code, uc.course_title,
		       count(al.id) FILTER (WHERE al.mark IN ('present','od')),
		       count(al.id) FILTER (WHERE al.mark <> 'cancelled')
		FROM user_courses uc
		LEFT JOIN attendance_logs al ON al.user_course_id = uc.id
		WHERE uc.user_id = $1::uuid AND uc.semester_index = $2
		GROUP BY uc.id, uc.course_code, uc.course_title
		ORDER BY uc.course_code`, userID, semester)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AttendanceSummary{}
	for rows.Next() {
		var id, code, title string
		var attended, total int
		if err := rows.Scan(&id, &code, &title, &attended, &total); err != nil {
			return nil, err
		}
		out = append(out, summarize(id, code, title, attended, total))
	}
	return out, rows.Err()
}

func (r *Repo) Marks(ctx context.Context, courseID string) ([]MarkEntry, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT component, scored, max_marks, weight_pct
		FROM mark_entries WHERE user_course_id = $1::uuid ORDER BY created_at, component`, courseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []MarkEntry{}
	for rows.Next() {
		var e MarkEntry
		if err := rows.Scan(&e.Component, &e.Scored, &e.MaxMarks, &e.WeightPct); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (r *Repo) ReplaceMarks(ctx context.Context, courseID string, entries []MarkEntry) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx,
		`DELETE FROM mark_entries WHERE user_course_id = $1::uuid`, courseID); err != nil {
		return err
	}
	for _, e := range entries {
		if _, err := tx.Exec(ctx, `
			INSERT INTO mark_entries (user_course_id, component, scored, max_marks, weight_pct)
			VALUES ($1::uuid, $2, $3, $4, $5)`,
			courseID, e.Component, e.Scored, e.MaxMarks, e.WeightPct); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (r *Repo) SemesterRecords(ctx context.Context, userID string) ([]SemesterRecord, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT semester_index, sgpa, credits FROM semester_records
		WHERE user_id = $1::uuid ORDER BY semester_index`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SemesterRecord{}
	for rows.Next() {
		var s SemesterRecord
		if err := rows.Scan(&s.SemesterIndex, &s.SGPA, &s.Credits); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *Repo) UpsertSemesterRecords(ctx context.Context, userID string, records []SemesterRecord) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	for _, rec := range records {
		if _, err := tx.Exec(ctx, `
			INSERT INTO semester_records (user_id, semester_index, sgpa, credits)
			VALUES ($1::uuid, $2, $3, $4)
			ON CONFLICT (user_id, semester_index)
			DO UPDATE SET sgpa = EXCLUDED.sgpa, credits = EXCLUDED.credits`,
			userID, rec.SemesterIndex, rec.SGPA, rec.Credits); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
