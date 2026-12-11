package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"vitbuddy/backend/internal/academics"
	"vitbuddy/backend/internal/auth"
	"vitbuddy/backend/internal/config"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/food"
	"vitbuddy/backend/internal/governance"
	"vitbuddy/backend/internal/httpserver"
	"vitbuddy/backend/internal/httpserver/middleware"
	"vitbuddy/backend/internal/jobs"
	"vitbuddy/backend/internal/mailer"
	"vitbuddy/backend/internal/materials"
	"vitbuddy/backend/internal/notifications"
	"vitbuddy/backend/internal/payments"
	"vitbuddy/backend/internal/services"
	"vitbuddy/backend/internal/social"
	"vitbuddy/backend/internal/sse"
	"vitbuddy/backend/internal/storage"
	"vitbuddy/backend/internal/uploads"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}

	switch cmd {
	case "serve":
		if err := serve(); err != nil {
			slog.Error("server exited", "err", err)
			os.Exit(1)
		}
	case "migrate":
		dir := "up"
		if len(os.Args) > 2 {
			dir = os.Args[2]
		}
		if err := runMigrate(dir); err != nil {
			slog.Error("migrate failed", "err", err)
			os.Exit(1)
		}
	case "genkeys":
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			slog.Error("genkeys failed", "err", err)
			os.Exit(1)
		}
		fmt.Printf("CC_JWT_PRIVATE_KEY=%s\n", base64.StdEncoding.EncodeToString(priv.Seed()))
		fmt.Printf("CC_JWT_PUBLIC_KEY=%s\n", base64.StdEncoding.EncodeToString(pub))
	case "create-admin":
		if err := createAdmin(); err != nil {
			slog.Error("create-admin failed", "err", err)
			os.Exit(1)
		}
	default:
		fmt.Fprintf(os.Stderr, "usage: server [serve|migrate up|migrate down|genkeys|create-admin --email=...]\n")
		os.Exit(2)
	}
}

func runMigrate(dir string) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if dir == "down" {
		return db.MigrateDown(cfg.DatabaseURL)
	}
	return db.MigrateUp(cfg.DatabaseURL)
}

func serve() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	if err := db.MigrateUp(cfg.DatabaseURL); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	var mail mailer.Mailer = &mailer.Fallback{Primary: &mailer.SMTP{
		Host: cfg.SMTPHost, User: cfg.SMTPUser, Pass: cfg.SMTPPass, From: cfg.MailFrom,
	}}
	if cfg.Env != "dev" {
		mail = &mailer.SMTP{Host: cfg.SMTPHost, User: cfg.SMTPUser, Pass: cfg.SMTPPass, From: cfg.MailFrom}
	}

	tokens := auth.NewTokenIssuer(cfg.Ed25519Private, cfg.Ed25519Public)
	authRepo := auth.NewRepo(pool)
	authSvc := auth.NewService(authRepo, tokens, mail, cfg.AllowedEmailDomains, cfg.RegNoPattern)
	if cfg.OTPBypass {
		if cfg.Env != "dev" {
			return fmt.Errorf("CC_OTP_BYPASS is dev-only")
		}
		authSvc.SetOTPBypass(true)
		slog.Warn("OTP bypass enabled — any code accepted (dev)")
	}
	if len(cfg.GoogleClientIDs) > 0 {
		verifier, err := auth.NewGoogleVerifier(ctx, cfg.GoogleClientIDs)
		if err != nil {
			return fmt.Errorf("google sign-in setup: %w", err)
		}
		authSvc.SetGoogleVerifier(verifier)
	}
	authHandler := auth.NewHandler(authSvc)
	authHandler.ConfigureBrowserSessions(cfg.CORSAllowedOrigins, cfg.Env != "dev")

	// Payments: real Razorpay outside dev, mock in dev (same signature paths).
	var gateway payments.Gateway = payments.NewRazorpay(cfg.RazorpayKeyID, cfg.RazorpayKeySecret)
	if cfg.Env == "dev" {
		gateway = payments.MockGateway{}
		slog.Warn("using mock payment gateway (dev)")
	}
	paySvc := payments.NewService(pool, gateway, cfg.RazorpayKeyID, cfg.RazorpayKeySecret, cfg.RazorpayWebhookSecret)
	payHandler := payments.NewHandler(paySvc)

	broker := sse.NewBroker()
	notifSvc := notifications.NewService(pool)
	notifHandler := notifications.NewHandler(pool)
	foodSvc := food.NewService(pool, paySvc, notifSvc, broker, cfg.Ed25519Private, cfg.Ed25519Public)
	foodHandler := food.NewHandler(foodSvc, broker)
	paySvc.SetSettler(foodSvc) // consumer-declared interface wiring (spec 03 §1.1)

	acadSvc := academics.NewService(academics.NewRepo(pool))
	acadHandler := academics.NewHandler(acadSvc)

	socialSvc := social.NewService(social.NewRepo(pool), pool)
	socialHandler := social.NewHandler(socialSvc)

	store, err := storage.New(ctx, cfg)
	if err != nil {
		return err
	}
	store.EnsureBuckets(ctx) // dev/MinIO convenience; harmless on AWS
	uploadsHandler := uploads.NewHandler(store)

	matSvc := materials.NewService(pool, paySvc, notifSvc, cfg.PlatformFeePct)
	matHandler := materials.NewHandler(matSvc, store)
	paySvc.SetPurchaseSettler(matSvc) // material leg of webhook settlement (03 §8.4)

	svcSvc := services.NewService(pool, notifSvc)
	svcHandler := services.NewHandler(svcSvc)

	govSvc := governance.NewService(pool, notifSvc, mail)
	govHandler := governance.NewHandler(govSvc)

	banned := middleware.NewBannedSet()
	go banned.Run(ctx, authRepo)
	go notifications.RunDispatcher(ctx, pool, notifications.LogPusher{}) // FCM pusher lands M8
	go academics.RunAttendancePrompts(ctx, pool, notifSvc, cfg.CampusTZ)
	jobs.Run(ctx, pool)

	router := httpserver.NewRouter(httpserver.Deps{
		AuthHandler:       authHandler,
		ScanHandler:       academics.NewScanHandler(academics.NewScanService(academics.NewGeminiExtractor(cfg.GeminiAPIKey, cfg.GeminiModel))),
		ScanDevToken:      cfg.TimetableScanDevToken,
		Environment:       cfg.Env,
		FoodHandler:       foodHandler,
		PaymentsHandler:   payHandler,
		NotifHandler:      notifHandler,
		AcademicsHandler:  acadHandler,
		SocialHandler:     socialHandler,
		MaterialsHandler:  matHandler,
		ServicesHandler:   svcHandler,
		GovernanceHandler: govHandler,
		UploadsHandler:    uploadsHandler,
		Verifier:          tokens,
		Banned:            banned,
		Pool:              pool,
		CORSOrigins:       cfg.CORSAllowedOrigins,
	})

	srv := &http.Server{
		Addr:              fmt.Sprintf(":%d", cfg.Port),
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("listening", "port", cfg.Port, "env", cfg.Env)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		slog.Info("shutting down")
		shutCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}

func createAdmin() error {
	fs := flag.NewFlagSet("create-admin", flag.ExitOnError)
	email := fs.String("email", "", "admin email")
	password := fs.String("password", "", "admin password (generated if empty)")
	_ = fs.Parse(os.Args[2:])
	if *email == "" {
		return errors.New("--email is required")
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	pw := *password
	if pw == "" {
		raw := make([]byte, 12)
		if _, err := rand.Read(raw); err != nil {
			return err
		}
		pw = base64.RawURLEncoding.EncodeToString(raw)
	}
	hash, err := auth.HashPassword(pw)
	if err != nil {
		return err
	}
	var userID string
	err = pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, full_name, is_student, status)
		VALUES ($1, $2, 'Administrator', FALSE, 'active')
		ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
		RETURNING id::text`, *email, hash).Scan(&userID)
	if err != nil {
		return err
	}
	_, err = pool.Exec(ctx, `
		INSERT INTO user_roles (user_id, role_id)
		SELECT $1::uuid, id FROM roles WHERE name = 'admin'
		ON CONFLICT DO NOTHING`, userID)
	if err != nil {
		return err
	}
	fmt.Printf("admin ready: %s password: %s\n", *email, pw)
	return nil
}
