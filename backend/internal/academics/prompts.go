package academics

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/notifications"
)

// RunAttendancePrompts fires the one-tap attendance push right after a slot
// ends (spec 03 §7.1). Ticks every minute in campus-local time.
func RunAttendancePrompts(ctx context.Context, pool *pgxpool.Pool, notify *notifications.Service, campusTZ string) {
	loc, err := time.LoadLocation(campusTZ)
	if err != nil {
		slog.Error("attendance prompts: bad timezone, job disabled", "tz", campusTZ, "err", err)
		return
	}
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			c, cancel := context.WithTimeout(ctx, 30*time.Second)
			if err := promptOnce(c, pool, notify, time.Now().In(loc)); err != nil && ctx.Err() == nil {
				slog.Warn("attendance prompt tick failed", "err", err)
			}
			cancel()
		}
	}
}

func promptOnce(ctx context.Context, pool *pgxpool.Pool, notify *notifications.Service, now time.Time) error {
	day := int(now.Weekday())
	if day == 0 {
		day = 7 // ISO
	}
	windowEnd := now.Format("15:04")
	// 2-minute lookback: minute-granularity comparisons drop exact-boundary
	// matches with a 1-minute window; the notifications EXISTS below dedupes.
	windowStart := now.Add(-2 * time.Minute).Format("15:04")
	today := now.Format("2006-01-02")

	// Slots that just ended → users enrolled via slot_codes,
	// active semester, no log for (course, today, slot), no prompt sent today.
	rows, err := pool.Query(ctx, `
		SELECT uc.id::text, uc.user_id::text, uc.course_code, sd.code
		FROM slot_definitions sd
		JOIN user_courses uc ON sd.code = ANY(uc.slot_codes)
		JOIN student_profiles sp ON sp.user_id = uc.user_id AND sp.semester_index = uc.semester_index
		WHERE sd.day_of_week = $1
		  AND to_char(sd.ends_at, 'HH24:MI') >= $2 AND to_char(sd.ends_at, 'HH24:MI') <= $3
		  AND NOT EXISTS (
			SELECT 1 FROM attendance_logs al
			WHERE al.user_course_id = uc.id AND al.class_date = $4::date AND al.slot_code = sd.code)
		  AND NOT EXISTS (
			SELECT 1 FROM notifications n
			WHERE n.user_id = uc.user_id AND n.type = 'attendance_prompt'
			  AND n.deeplink = '/attendance/prompt?course=' || uc.id::text || '&slot=' || sd.code || '&date=' || $4
			  AND n.created_at::date = $4::date)`,
		day, windowStart, windowEnd, today)
	if err != nil {
		return err
	}
	type prompt struct{ courseID, userID, courseCode, slot string }
	var prompts []prompt
	for rows.Next() {
		var p prompt
		if err := rows.Scan(&p.courseID, &p.userID, &p.courseCode, &p.slot); err != nil {
			rows.Close()
			return err
		}
		prompts = append(prompts, p)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if len(prompts) == 0 {
		return nil
	}
	return db.WithTx(ctx, pool, func(tx pgx.Tx) error {
		for _, p := range prompts {
			deeplink := "/attendance/prompt?course=" + p.courseID + "&slot=" + p.slot + "&date=" + today
			if err := notify.Enqueue(ctx, tx, p.userID, "attendance_prompt",
				"Did you attend "+p.courseCode+"?",
				"Tap to log attendance for slot "+p.slot+".", deeplink); err != nil {
				return err
			}
		}
		return nil
	})
}
