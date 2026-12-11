package config

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"log/slog"
	"net/url"
	"strings"

	"github.com/kelseyhightower/envconfig"
)

// Config is loaded from CC_-prefixed env vars (spec agent-assist/03 §2).
type Config struct {
	GeminiAPIKey          string   `envconfig:"GEMINI_API_KEY"`
	GeminiModel           string   `envconfig:"GEMINI_MODEL" default:"gemini-3.1-flash-lite"`
	TimetableScanDevToken string   `envconfig:"TIMETABLE_SCAN_DEV_TOKEN"`
	Env                   string   `default:"dev"` // dev | staging | prod
	Port                  int      `default:"8080"`
	DatabaseURL           string   `envconfig:"DATABASE_URL" required:"true"`
	JWTPrivateKey         string   `envconfig:"JWT_PRIVATE_KEY"` // base64 raw ed25519 seed (32 bytes)
	JWTPublicKey          string   `envconfig:"JWT_PUBLIC_KEY"`  // base64 raw ed25519 public key
	AllowedEmailDomains   []string `envconfig:"ALLOWED_EMAIL_DOMAINS" default:"vitbhopal.ac.in"`
	GoogleClientIDs       []string `envconfig:"GOOGLE_CLIENT_IDS"`
	RegNoPattern          string   `envconfig:"REG_NO_PATTERN" default:"^[0-9]{2}[A-Z]{3}[0-9]{5}$"`
	OTPBypass             bool     `envconfig:"OTP_BYPASS" default:"false"` // dev: any OTP code accepted (spec 02 §1.4)
	RazorpayKeyID         string   `envconfig:"RAZORPAY_KEY_ID" default:"rzp_test_dev"`
	RazorpayKeySecret     string   `envconfig:"RAZORPAY_KEY_SECRET" default:"dev_secret"`
	RazorpayWebhookSecret string   `envconfig:"RAZORPAY_WEBHOOK_SECRET" default:"dev_webhook"`
	SMTPHost              string   `envconfig:"SMTP_HOST" default:"localhost:1025"`
	SMTPUser              string   `envconfig:"SMTP_USER"`
	SMTPPass              string   `envconfig:"SMTP_PASS"`
	MailFrom              string   `envconfig:"MAIL_FROM" default:"noreply@vitbuddy.app"`
	CampusTZ              string   `envconfig:"CAMPUS_TZ" default:"Asia/Kolkata"`
	// Browser origins allowed by CORS (spec 02 §3.3). "prefix*" entries do
	// prefix matching; defaults cover Flutter web dev's random localhost ports.
	CORSAllowedOrigins []string `envconfig:"CORS_ALLOWED_ORIGINS" default:"http://localhost:*,http://127.0.0.1:*"`
	PlatformFeePct     int      `envconfig:"PLATFORM_FEE_PCT" default:"10"` // materials commission

	// Object storage (spec 03 §2, 00 stack). Defaults point at the
	// docker-compose MinIO; set real values outside dev.
	S3Endpoint       string `envconfig:"S3_ENDPOINT" default:"http://localhost:9000"` // empty = real AWS
	S3PublicEndpoint string `envconfig:"S3_PUBLIC_ENDPOINT"`                          // presigned-URL host as clients see it; empty = same as S3Endpoint
	S3Region         string `envconfig:"S3_REGION" default:"ap-south-1"`
	S3Bucket         string `envconfig:"S3_BUCKET" default:"vitbuddy-public"`
	S3PrivateBucket  string `envconfig:"S3_PRIVATE_BUCKET" default:"vitbuddy-private"` // paid materials
	S3AccessKey      string `envconfig:"S3_ACCESS_KEY" default:"minioadmin"`
	S3SecretKey      string `envconfig:"S3_SECRET_KEY" default:"minioadmin"`

	// Derived, not from env.
	Ed25519Private ed25519.PrivateKey `ignored:"true"`
	Ed25519Public  ed25519.PublicKey  `ignored:"true"`
}

func Load() (*Config, error) {
	var cfg Config
	if err := envconfig.Process("cc", &cfg); err != nil {
		return nil, fmt.Errorf("config: %w", err)
	}

	if cfg.TimetableScanDevToken != "" && (cfg.Env != "dev" || len(cfg.TimetableScanDevToken) < 32) {
		return nil, fmt.Errorf("config: timetable scan dev token requires dev mode and at least 32 characters")
	}

	for _, id := range cfg.GoogleClientIDs {
		if !strings.HasSuffix(id, ".apps.googleusercontent.com") {
			return nil, fmt.Errorf("config: CC_GOOGLE_CLIENT_IDS must contain Google OAuth client IDs")
		}
	}
	if cfg.Env != "dev" && len(cfg.GoogleClientIDs) > 0 {
		for _, origin := range cfg.CORSAllowedOrigins {
			parsed, err := url.Parse(origin)
			if err != nil || strings.Contains(origin, "*") || parsed.Scheme != "https" || parsed.Host == "" {
				return nil, fmt.Errorf("config: Google browser sign-in requires explicit HTTPS CC_CORS_ALLOWED_ORIGINS outside dev")
			}
		}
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
