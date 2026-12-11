package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"google.golang.org/api/idtoken"
	"google.golang.org/api/option"
)

func TestRegistrationFromVerifiedEmail(t *testing.T) {
	s := NewService(nil, nil, nil, nil, `^[0-9]{2}[A-Z]{3}[0-9]{5}$`)
	for _, tc := range []struct{ email, want string }{
		{"name.22bce10045@vitbhopal.ac.in", "22BCE10045"}, {"first.last.26BCE12345@vitbhopal.ac.in", "26BCE12345"},
		{"name@vitbhopal.ac.in", ""}, {"22BCE10045@vitbhopal.ac.in", ""}, {"name.22BCE10045.extra@vitbhopal.ac.in", ""}, {".22BCE10045@vitbhopal.ac.in", ""}, {"name.22BCE1234@vitbhopal.ac.in", ""},
	} {
		if got := s.registrationFromEmail(tc.email); got != tc.want {
			t.Errorf("email %q: got %q, want %q", tc.email, got, tc.want)
		}
	}
}
func TestGoogleIdentityDomainRules(t *testing.T) {
	valid := func() *idtoken.Payload {
		return &idtoken.Payload{Subject: "google-user", Issuer: "https://accounts.google.com", Claims: map[string]interface{}{"email": "name.22BCE10045@vitbhopal.ac.in", "email_verified": true, "hd": universityDomain, "name": "Student Name", "picture": "https://lh3.googleusercontent.com/photo"}}
	}
	for _, tc := range []struct {
		name   string
		change func(*idtoken.Payload)
	}{
		{"gmail", func(p *idtoken.Payload) { p.Claims["email"] = "student@gmail.com" }},
		{"suffix attack", func(p *idtoken.Payload) { p.Claims["email"] = "student@vitbhopal.ac.in.attacker.example" }},
		{"subdomain", func(p *idtoken.Payload) { p.Claims["email"] = "student@students.vitbhopal.ac.in" }},
		{"wrong workspace", func(p *idtoken.Payload) { p.Claims["hd"] = "other.edu" }},
		{"missing workspace", func(p *idtoken.Payload) { delete(p.Claims, "hd") }},
		{"unverified", func(p *idtoken.Payload) { p.Claims["email_verified"] = false }},
		{"string boolean", func(p *idtoken.Payload) { p.Claims["email_verified"] = "true" }},
		{"wrong issuer", func(p *idtoken.Payload) { p.Issuer = "https://attacker.example" }},
		{"no subject", func(p *idtoken.Payload) { p.Subject = "" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := valid()
			tc.change(p)
			if _, err := googleIdentity(p); err == nil {
				t.Fatal("unsafe identity accepted")
			}
		})
	}
	identity, err := googleIdentity(valid())
	if err != nil || identity.FullName != "Student Name" || identity.AvatarURL == nil {
		t.Fatal("valid Google profile rejected")
	}
	p := valid()
	p.Claims["picture"] = "http://insecure.example/photo"
	identity, err = googleIdentity(p)
	if err != nil || identity.AvatarURL != nil {
		t.Fatal("unsafe avatar accepted")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestGoogleVerifierValidatesSignatureAudienceAndExpiry(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	keys, _ := json.Marshal(map[string]any{"keys": []any{map[string]string{"kid": "test-key", "kty": "RSA", "alg": "RS256", "use": "sig", "n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()), "e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes())}}})
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: http.Header{"Cache-Control": []string{"max-age=3600"}}, Body: io.NopCloser(strings.NewReader(string(keys)))}, nil
	})}
	validator, err := idtoken.NewValidator(context.Background(), option.WithHTTPClient(client))
	if err != nil {
		t.Fatal(err)
	}
	verifier := &googleVerifier{validator: validator, audiences: []string{"client.apps.googleusercontent.com"}}
	sign := func(aud string, expires int64, signer *rsa.PrivateKey) string {
		token := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{"iss": "https://accounts.google.com", "sub": "subject", "aud": aud, "exp": expires, "email": "name.22BCE10045@vitbhopal.ac.in", "email_verified": true, "hd": universityDomain, "name": "Verified Name"})
		token.Header["kid"] = "test-key"
		raw, err := token.SignedString(signer)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	now := time.Now().Unix()
	if _, err = verifier.Verify(context.Background(), sign("client.apps.googleusercontent.com", now+300, key)); err != nil {
		t.Fatal("valid signed token rejected:", err)
	}
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	for name, token := range map[string]string{"wrong audience": sign("other.apps.googleusercontent.com", now+300, key), "expired": sign("client.apps.googleusercontent.com", now-60, key), "wrong signature": sign("client.apps.googleusercontent.com", now+300, other), "malformed": "not-a-token"} {
		t.Run(name, func(t *testing.T) {
			if _, err := verifier.Verify(context.Background(), token); err == nil {
				t.Fatal("invalid Google token accepted")
			}
		})
	}
}
