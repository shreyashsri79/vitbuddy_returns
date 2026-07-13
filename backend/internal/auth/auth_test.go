package auth

import (
	"crypto/ed25519"
	"crypto/rand"
	"strings"
	"testing"
	"time"
)

func TestPasswordHashRoundtrip(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=65536,t=1,p=4$") {
		t.Fatalf("unexpected encoding: %s", hash)
	}
	if !VerifyPassword("correct horse battery staple", hash) {
		t.Fatal("correct password rejected")
	}
	if VerifyPassword("wrong password", hash) {
		t.Fatal("wrong password accepted")
	}
	if VerifyPassword("anything", "garbage") {
		t.Fatal("garbage hash accepted")
	}
}

func TestJWTRoundtrip(t *testing.T) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	issuer := NewTokenIssuer(priv, pub)

	tok, err := issuer.IssueAccess("user-123", []string{"student", "merchant:v-1"}, true)
	if err != nil {
		t.Fatal(err)
	}
	p, err := issuer.Verify(tok)
	if err != nil {
		t.Fatal(err)
	}
	if p.UserID != "user-123" || !p.IsStudent {
		t.Fatalf("principal mismatch: %+v", p)
	}
	if !p.HasRole("merchant") {
		t.Fatal("scoped merchant role not recognized")
	}
	if p.HasRole("admin") {
		t.Fatal("admin role granted incorrectly")
	}

	// Tampered token must fail.
	if _, err := issuer.Verify(tok + "x"); err == nil {
		t.Fatal("tampered token accepted")
	}
	// Token from another key must fail.
	pub2, priv2, _ := ed25519.GenerateKey(rand.Reader)
	other := NewTokenIssuer(priv2, pub2)
	tok2, _ := other.IssueAccess("user-123", nil, true)
	if _, err := issuer.Verify(tok2); err == nil {
		t.Fatal("foreign-key token accepted")
	}
}

// Mirrors the Dart test in app/test/widget_test.dart — payload shape + rotation.
func TestGatePayloadSpec(t *testing.T) {
	secret := make([]byte, 32)
	for i := range secret {
		secret[i] = byte(i)
	}
	t0 := time.Date(2026, 7, 12, 10, 0, 0, 0, time.UTC)
	sameWindow := time.Date(2026, 7, 12, 10, 0, 29, 0, time.UTC)
	nextWindow := time.Date(2026, 7, 12, 10, 0, 31, 0, time.UTC)

	p0 := GatePayload(secret, "22BCE1234", t0)
	if !strings.HasPrefix(p0, "CCGV1|22BCE1234|") {
		t.Fatalf("bad prefix: %s", p0)
	}
	if len(strings.Split(p0, "|")) != 4 {
		t.Fatalf("bad segment count: %s", p0)
	}
	if GatePayload(secret, "22BCE1234", sameWindow) != p0 {
		t.Fatal("payload changed within 30s window")
	}
	if GatePayload(secret, "22BCE1234", nextWindow) == p0 {
		t.Fatal("payload did not rotate across window")
	}
}

func TestVerifyGatePayload(t *testing.T) {
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	payload := GatePayload(secret, "22BCE1234", now)

	lookup := func(regNo string) ([]byte, error) {
		if regNo == "22BCE1234" {
			return secret, nil
		}
		return nil, nil
	}

	if regNo, ok := VerifyGatePayload(payload, now, lookup); !ok || regNo != "22BCE1234" {
		t.Fatalf("valid payload rejected: %v %v", regNo, ok)
	}
	// ±1 window skew accepted.
	if _, ok := VerifyGatePayload(payload, now.Add(30*time.Second), lookup); !ok {
		t.Fatal("payload rejected within skew window")
	}
	// Too old rejected.
	if _, ok := VerifyGatePayload(payload, now.Add(90*time.Second), lookup); ok {
		t.Fatal("stale payload accepted")
	}
	// Wrong secret rejected.
	wrong := func(string) ([]byte, error) { return make([]byte, 32), nil }
	if _, ok := VerifyGatePayload(payload, now, wrong); ok {
		t.Fatal("payload accepted with wrong secret")
	}
	// Garbage rejected.
	if _, ok := VerifyGatePayload("CCGV1|x", now, lookup); ok {
		t.Fatal("garbage accepted")
	}
}
