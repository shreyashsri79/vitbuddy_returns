package config

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"log/slog"

	"github.com/kelseyhightower/envconfig"
)

// Config is loaded from CC_-prefixed env vars (spec agent-assist/03 §2).
type Config struct {
	Env                   string   `default:"dev"` // dev | staging | prod
	Port                  int      `default:"8080"`
	DatabaseURL           string   `envconfig:"DATABASE_URL" required:"true"`
	JWTPrivateKey         string   `envconfig:"JWT_PRIVATE_KEY"` // base64 raw ed25519 seed (32 bytes)
	JWTPublicKey          string   `envconfig:"JWT_PUBLIC_KEY"`  // base64 raw ed25519 public key
	AllowedEmailDomains   []string `envconfig:"ALLOWED_EMAIL_DOMAINS" default:"vitstudent.ac.in"`
	RegNoPattern          string   `envconfig:"REG_NO_PATTERN" default:"^[0-9]{2}[A-Z]{3}[0-9]{4}$"`
	RazorpayKeyID         string   `envconfig:"RAZORPAY_KEY_ID" default:"rzp_test_dev"`
	RazorpayKeySecret     string   `envconfig:"RAZORPAY_KEY_SECRET" default:"dev_secret"`
	RazorpayWebhookSecret string   `envconfig:"RAZORPAY_WEBHOOK_SECRET" default:"dev_webhook"`
	SMTPHost              string   `envconfig:"SMTP_HOST" default:"localhost:1025"`
	SMTPUser              string   `envconfig:"SMTP_USER"`
	SMTPPass              string   `envconfig:"SMTP_PASS"`
	MailFrom              string   `envconfig:"MAIL_FROM" default:"noreply@vitbuddy.app"`
	CampusTZ              string   `envconfig:"CAMPUS_TZ" default:"Asia/Kolkata"`

	// Derived, not from env.
	Ed25519Private ed25519.PrivateKey `ignored:"true"`
	Ed25519Public  ed25519.PublicKey  `ignored:"true"`
}

func Load() (*Config, error) {
	var cfg Config
	if err := envconfig.Process("cc", &cfg); err != nil {
		return nil, fmt.Errorf("config: %w", err)
	}

	switch {
	case cfg.JWTPrivateKey != "":
		seed, err := base64.StdEncoding.DecodeString(cfg.JWTPrivateKey)
		if err != nil || len(seed) != ed25519.SeedSize {
			return nil, fmt.Errorf("config: CC_JWT_PRIVATE_KEY must be base64 of a 32-byte ed25519 seed")
		}
		cfg.Ed25519Private = ed25519.NewKeyFromSeed(seed)
		cfg.Ed25519Public = cfg.Ed25519Private.Public().(ed25519.PublicKey)
	case cfg.Env == "dev":
		// Dev convenience: ephemeral keys. Tokens die on restart — fine locally.
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			return nil, err
		}
		cfg.Ed25519Private, cfg.Ed25519Public = priv, pub
		slog.Warn("CC_JWT_PRIVATE_KEY not set; generated ephemeral dev keys (tokens invalid after restart)")
	default:
		return nil, fmt.Errorf("config: CC_JWT_PRIVATE_KEY is required outside dev")
	}
	return &cfg, nil
}
