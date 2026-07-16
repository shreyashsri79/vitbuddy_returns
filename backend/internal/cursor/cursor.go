// Package cursor implements the keyset-pagination cursor (spec 00 §2.8):
// base64("<RFC3339Nano sort value>|<id>"), opaque to clients.
package cursor

import (
	"encoding/base64"
	"strings"
	"time"
)

const MaxID = "ffffffff-ffff-ffff-ffff-ffffffffffff"

func Encode(t time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(t.Format(time.RFC3339Nano) + "|" + id))
}

// Decode returns the keyset bounds; ok=false (with open bounds) on absent or
// malformed cursors — treat as first page.
func Decode(raw string) (t time.Time, id string, ok bool) {
	if raw == "" {
		return time.Now().Add(time.Hour), MaxID, false
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return time.Now().Add(time.Hour), MaxID, false
	}
	parts := strings.SplitN(string(b), "|", 2)
	if len(parts) != 2 {
		return time.Now().Add(time.Hour), MaxID, false
	}
	t, err = time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return time.Now().Add(time.Hour), MaxID, false
	}
	return t, parts[1], true
}

// Meta is the standard list `meta` block.
type Meta struct {
	NextCursor *string `json:"next_cursor"`
	HasMore    bool    `json:"has_more"`
}

// Page trims items to limit and produces Meta. keyOf returns (created_at, id)
// of an element.
func Page[T any](items []T, limit int, keyOf func(T) (time.Time, string)) ([]T, Meta) {
	if len(items) <= limit {
		return items, Meta{}
	}
	items = items[:limit]
	t, id := keyOf(items[len(items)-1])
	c := Encode(t, id)
	return items, Meta{NextCursor: &c, HasMore: true}
}
