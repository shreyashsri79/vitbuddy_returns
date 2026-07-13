// Package jobs: ticker-driven background maintenance (spec 03 §7).
package jobs

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func Run(ctx context.Context, pool *pgxpool.Pool) {
	go every(ctx, time.Minute, "expire_pending_orders", func(c context.Context) error {
		// pending_payment older than 15 min → cancelled (spec 03 §7).
		_, err := pool.Exec(c, `
			WITH expired AS (
				UPDATE orders SET status = 'cancelled', cancelled_reason = 'payment_timeout', updated_at = now()
				WHERE status = 'pending_payment' AND created_at < now() - interval '15 minutes'
				RETURNING id, status)
			INSERT INTO order_events (order_id, from_status, to_status)
			SELECT id, 'pending_payment', 'cancelled' FROM expired`)
		return err
	})

	go every(ctx, 5*time.Minute, "abandon_stale_group_carts", func(c context.Context) error {
		_, err := pool.Exec(c, `
			UPDATE group_carts SET status = 'abandoned'
			WHERE status IN ('open','locked') AND expires_at < now()`)
		return err
	})

	go every(ctx, 10*time.Minute, "recompute_vendor_prep_time", func(c context.Context) error {
		_, err := pool.Exec(c, `
			UPDATE vendors v SET avg_prep_seconds = sub.avg_secs, updated_at = now()
			FROM (
				SELECT vendor_id, GREATEST(60, avg(EXTRACT(EPOCH FROM (ready_at - placed_at)))::int) AS avg_secs
				FROM (
					SELECT vendor_id, ready_at, placed_at,
					       row_number() OVER (PARTITION BY vendor_id ORDER BY ready_at DESC) AS rn
					FROM orders
					WHERE ready_at IS NOT NULL AND placed_at IS NOT NULL
				) recent
				WHERE rn <= 50
				GROUP BY vendor_id
			) sub
			WHERE v.id = sub.vendor_id`)
		return err
	})

	go every(ctx, 24*time.Hour, "purge_expired", func(c context.Context) error {
		for _, q := range []string{
			`DELETE FROM otp_verifications WHERE created_at < now() - interval '7 days'`,
			`DELETE FROM idempotency_keys WHERE created_at < now() - interval '24 hours'`,
			`DELETE FROM rate_limit_counters WHERE window_ends < now() - interval '1 day'`,
			`DELETE FROM refresh_tokens WHERE revoked_at < now() - interval '60 days'`,
			`DELETE FROM notification_outbox WHERE sent_at < now() - interval '7 days'`,
		} {
			if _, err := pool.Exec(c, q); err != nil {
				return err
			}
		}
		return nil
	})
}

func every(ctx context.Context, interval time.Duration, name string, fn func(context.Context) error) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			c, cancel := context.WithTimeout(ctx, time.Minute)
			if err := fn(c); err != nil && ctx.Err() == nil {
				slog.Warn("job failed", "job", name, "err", err)
			}
			cancel()
		}
	}
}
