package auth

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
)

const accessTTL = 15 * time.Minute

// Claims — exact set from spec agent-assist/02 §3.1.
type Claims struct {
	jwt.RegisteredClaims
	Roles     []string `json:"rls"`
	IsStudent bool     `json:"stu"`
}

type TokenIssuer struct {
	priv ed25519.PrivateKey
	pub  ed25519.PublicKey
}

func NewTokenIssuer(priv ed25519.PrivateKey, pub ed25519.PublicKey) *TokenIssuer {
	return &TokenIssuer{priv: priv, pub: pub}
}

func (t *TokenIssuer) IssueAccess(userID string, roles []string, isStudent bool) (string, error) {
	now := time.Now()
	jti := make([]byte, 16)
	if _, err := rand.Read(jti); err != nil {
		return "", err
	}
	claims := Claims{
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "vitbuddy",
			Subject:   userID,
			ExpiresAt: jwt.NewNumericDate(now.Add(accessTTL)),
			IssuedAt:  jwt.NewNumericDate(now),
			ID:        hex.EncodeToString(jti),
		},
		Roles:     roles,
		IsStudent: isStudent,
	}
	return jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims).SignedString(t.priv)
}

func (t *TokenIssuer) Verify(token string) (authz.Principal, error) {
	var claims Claims
	parsed, err := jwt.ParseWithClaims(token, &claims, func(tok *jwt.Token) (any, error) {
		if _, ok := tok.Method.(*jwt.SigningMethodEd25519); !ok {
			return nil, apperr.New(apperr.Unauthenticated, "unexpected signing method")
		}
		return t.pub, nil
	}, jwt.WithIssuer("vitbuddy"), jwt.WithExpirationRequired())
	if err != nil || !parsed.Valid {
		return authz.Principal{}, apperr.New(apperr.Unauthenticated, "Invalid or expired token")
	}
	return authz.Principal{
		UserID:    claims.Subject,
		Roles:     claims.Roles,
		IsStudent: claims.IsStudent,
	}, nil
}
