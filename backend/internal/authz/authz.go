// Package authz holds the request principal and role constants,
// shared by middleware and handlers without import cycles.
package authz

import "context"

const (
	RoleStudent       = "student"
	RoleMerchant      = "merchant"
	RoleClubPublisher = "club_publisher"
	RoleModerator     = "moderator"
	RoleAdmin         = "admin"
)

// Principal is the authenticated caller extracted from the access JWT.
type Principal struct {
	UserID    string
	Roles     []string // "student", "merchant:<scope>", ...
	IsStudent bool
}

// HasRole reports whether the principal holds the role (any scope). Admin passes everything.
func (p Principal) HasRole(role string) bool {
	for _, r := range p.Roles {
		if r == role || r == RoleAdmin {
			return true
		}
		if len(r) > len(role) && r[:len(role)] == role && r[len(role)] == ':' {
			return true
		}
	}
	return false
}

// HasScopedRole reports whether the principal holds role scoped to scopeID
// (e.g. "merchant:<vendor-uuid>"). Admin passes everything.
func (p Principal) HasScopedRole(role, scopeID string) bool {
	want := role + ":" + scopeID
	for _, r := range p.Roles {
		if r == want || r == RoleAdmin {
			return true
		}
	}
	return false
}

type ctxKey struct{}

func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, ctxKey{}, p)
}

func FromContext(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(ctxKey{}).(Principal)
	return p, ok
}
