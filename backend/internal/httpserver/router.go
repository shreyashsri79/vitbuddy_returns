// Package httpserver declares the route tree — the ONLY place routes live (spec 03 §1.1).
package httpserver

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"golang.org/x/time/rate"

	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/academics"
	"vitbuddy/backend/internal/auth"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/food"
	"vitbuddy/backend/internal/governance"
	"vitbuddy/backend/internal/httpserver/middleware"
	"vitbuddy/backend/internal/materials"
	"vitbuddy/backend/internal/notifications"
	"vitbuddy/backend/internal/payments"
	"vitbuddy/backend/internal/services"
	"vitbuddy/backend/internal/social"
	"vitbuddy/backend/internal/uploads"
)

type Deps struct {
	ScanHandler       *academics.ScanHandler
	ScanDevToken      string
	Environment       string
	AuthHandler       *auth.Handler
	FoodHandler       *food.Handler
	PaymentsHandler   *payments.Handler
	NotifHandler      *notifications.Handler
	AcademicsHandler  *academics.Handler
	SocialHandler     *social.Handler
	MaterialsHandler  *materials.Handler
	ServicesHandler   *services.Handler
	GovernanceHandler *governance.Handler
	UploadsHandler    *uploads.Handler
	Verifier          middleware.TokenVerifier
	Banned            *middleware.BannedSet
	Pool              *pgxpool.Pool // idempotency middleware store
	CORSOrigins       []string      // spec 02 §3.3; "prefix*" entries allowed
}

func NewRouter(d Deps) http.Handler {
	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(middleware.Logger)
	r.Use(chimw.Recoverer)
	r.Use(middleware.CORS(d.CORSOrigins))             // before rate limit — preflights are free (spec 02 §3.3)
	r.Use(middleware.IPRateLimit(rate.Limit(5), 300)) // ~300/min per IP

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	})

	r.Route("/api/v1", func(r chi.Router) {
		// Public
		if d.ScanHandler != nil && d.Environment == "dev" && len(d.ScanDevToken) >= 32 {
			r.Post("/dev/timetable/scan", d.ScanHandler.Dev(d.ScanDevToken))
		}
		r.Post("/auth/register", d.AuthHandler.Register)
		r.Post("/auth/verify-otp", d.AuthHandler.VerifyOTP)
		r.Post("/auth/resend-otp", d.AuthHandler.ResendOTP)
		r.Post("/auth/login", d.AuthHandler.Login)
		r.Post("/auth/google", d.AuthHandler.Google)
		r.Post("/auth/refresh", d.AuthHandler.Refresh)
		r.Post("/auth/forgot-password", d.AuthHandler.ForgotPassword)
		r.Post("/auth/reset-password", d.AuthHandler.ResetPassword)

		// Payment webhook — public, HMAC-gated (spec 03 §8.4)
		r.Post("/webhooks/razorpay", d.PaymentsHandler.Webhook)

		// Authenticated (any verified user)
		r.Group(func(r chi.Router) {
			r.Use(middleware.Auth(d.Verifier, d.Banned))
			r.Post("/auth/logout", d.AuthHandler.Logout)
			r.Get("/me", d.AuthHandler.Me)
			r.Put("/me/profile", d.AuthHandler.SaveProfile)
			r.Put("/me/devices/fcm", d.AuthHandler.SetFCM)
			r.Put("/me/password", d.AuthHandler.ChangePassword)
			r.Post("/me/gate-credential/rotate", d.AuthHandler.RotateGate)
			r.Get("/me/notifications", d.NotifHandler.List)
			r.Post("/me/notifications/read", d.NotifHandler.MarkRead)

			// Food — student (spec 04 §4)
			r.Get("/vendors", d.FoodHandler.ListVendors)
			r.Get("/vendors/{vendorID}", d.FoodHandler.VendorMenu)
			r.Post("/group-carts", d.FoodHandler.CreateGroupCart)
			r.Post("/group-carts/join", d.FoodHandler.JoinGroupCart)
			r.Get("/group-carts/{cartID}", d.FoodHandler.GetGroupCart)
			r.Post("/group-carts/{cartID}/items", d.FoodHandler.AddGroupCartItem)
			r.Delete("/group-carts/{cartID}/items/{itemID}", d.FoodHandler.RemoveGroupCartItem)
			r.Post("/group-carts/{cartID}/lock", d.FoodHandler.LockGroupCart)
			r.Post("/orders", d.FoodHandler.CreateOrder)
			r.Get("/orders", d.FoodHandler.ListOrders)
			r.Get("/orders/{orderID}", d.FoodHandler.GetOrder)
			r.Post("/orders/{orderID}/cancel", d.FoodHandler.CancelOrder)
			r.Get("/orders/{orderID}/events", d.FoodHandler.OrderEvents)
			r.Post("/payments/verify", d.PaymentsHandler.Verify)

			// Announcements (spec 04 §6)
			r.Get("/announcements", d.SocialHandler.ListAnnouncements)
			r.Post("/announcements", d.SocialHandler.CreateAnnouncement)
			r.Get("/announcements/{annID}", d.SocialHandler.GetAnnouncement)
			r.Put("/announcements/{annID}", d.SocialHandler.UpdateAnnouncement)
			r.Delete("/announcements/{annID}", d.SocialHandler.DeleteAnnouncement)
			r.Post("/announcements/{annID}/register", d.SocialHandler.Register)
			r.Delete("/announcements/{annID}/register", d.SocialHandler.Unregister)
			r.Get("/announcements/{annID}/registrations", d.SocialHandler.Registrations)
			r.Get("/clubs", d.SocialHandler.Clubs)

			// Community (spec 04 §7)
			r.Get("/posts", d.SocialHandler.ListPosts)
			r.Post("/posts", d.SocialHandler.CreatePost)
			r.Get("/posts/{postID}", d.SocialHandler.GetPost)
			r.Put("/posts/{postID}", d.SocialHandler.UpdatePost)
			r.Delete("/posts/{postID}", d.SocialHandler.DeletePost)
			r.Get("/posts/{postID}/comments", d.SocialHandler.ListComments)
			r.Post("/posts/{postID}/comments", d.SocialHandler.AddComment)
			r.Delete("/comments/{commentID}", d.SocialHandler.DeleteComment)
			r.Put("/votes", d.SocialHandler.Vote)

			// Academics (spec 04 §8)
			if d.ScanHandler != nil {
				r.Post("/timetable/scan", d.ScanHandler.Scan)
			}
			r.Get("/slots", d.AcademicsHandler.Slots)
			r.Get("/courses", d.AcademicsHandler.Courses)
			r.Post("/courses", d.AcademicsHandler.CreateCourse)
			r.Put("/courses/{courseID}", d.AcademicsHandler.UpdateCourse)
			r.Delete("/courses/{courseID}", d.AcademicsHandler.DeleteCourse)
			r.Get("/timetable", d.AcademicsHandler.Timetable)
			r.Post("/attendance/logs", d.AcademicsHandler.LogAttendance)
			r.Get("/attendance/summary", d.AcademicsHandler.AttendanceSummary)
			r.Get("/marks/{courseID}", d.AcademicsHandler.Marks)
			r.Put("/marks/{courseID}", d.AcademicsHandler.PutMarks)
			r.Get("/marks/{courseID}/target", d.AcademicsHandler.Target)
			r.Get("/gpa", d.AcademicsHandler.Gpa)
			r.Put("/gpa/records", d.AcademicsHandler.PutGpa)
			r.Post("/gpa/what-if", d.AcademicsHandler.WhatIf)

			// Uploads (spec 04 §3.1)
			r.Post("/uploads/presign", d.UploadsHandler.Presign)

			// Materials vault + wallet (spec 04 §9)
			r.Get("/materials", d.MaterialsHandler.Browse)
			r.Post("/materials", d.MaterialsHandler.Create)
			r.Get("/materials/{materialID}", d.MaterialsHandler.Get)
			r.Delete("/materials/{materialID}", d.MaterialsHandler.Delete)
			r.Get("/materials/{materialID}/download", d.MaterialsHandler.Download)
			r.With(middleware.Idempotency(d.Pool)).
				Post("/materials/{materialID}/purchase", d.MaterialsHandler.Purchase)
			r.Get("/materials/{materialID}/view", d.MaterialsHandler.ViewPage)
			r.Get("/me/purchases", d.MaterialsHandler.MyPurchases)
			r.Get("/me/materials", d.MaterialsHandler.MyMaterials)
			r.Get("/me/wallet", d.MaterialsHandler.Wallet)
			r.With(middleware.Idempotency(d.Pool)).
				Post("/me/wallet/payouts", d.MaterialsHandler.RequestPayout)
			r.Get("/me/wallet/payouts", d.MaterialsHandler.MyPayouts)

			// Campus services (spec 04 §10)
			r.Get("/faculty", d.ServicesHandler.SearchFaculty)
			r.Post("/faculty", d.ServicesHandler.CreateFaculty)
			r.Get("/faculty/{facultyID}", d.ServicesHandler.GetFaculty)
			r.Post("/faculty/{facultyID}/reviews", d.ServicesHandler.AddReview)
			r.Delete("/reviews/{reviewID}", d.ServicesHandler.DeleteReview)
			r.Get("/mess-menus", d.ServicesHandler.MessMenus)
			r.Get("/cab-trips", d.ServicesHandler.CabTrips)
			r.Post("/cab-trips", d.ServicesHandler.CreateCabTrip)
			r.Post("/cab-trips/{tripID}/join", d.ServicesHandler.JoinCabTrip)
			r.Delete("/cab-trips/{tripID}/join", d.ServicesHandler.LeaveCabTrip)
			r.Post("/cab-trips/{tripID}/cancel", d.ServicesHandler.CancelCabTrip)
			r.Get("/listings", d.ServicesHandler.Listings)
			r.Post("/listings", d.ServicesHandler.CreateListing)
			r.Put("/listings/{listingID}", d.ServicesHandler.UpdateListing)
			r.Delete("/listings/{listingID}", d.ServicesHandler.DeleteListing)
			r.Post("/listings/{listingID}/extend", d.ServicesHandler.ExtendListing)
			r.Post("/listings/{listingID}/sold", d.ServicesHandler.MarkListingSold)
			r.Post("/chats", d.ServicesHandler.OpenChat)
			r.Get("/chats", d.ServicesHandler.MyChats)
			r.Get("/chats/{threadID}/messages", d.ServicesHandler.Messages)
			r.Post("/chats/{threadID}/messages", d.ServicesHandler.SendMessage)
			r.Get("/lost-found", d.ServicesHandler.LostFound)
			r.Post("/lost-found", d.ServicesHandler.CreateLostFound)
			r.Post("/lost-found/{itemID}/resolve", d.ServicesHandler.ResolveLostFound)

			// Governance — leaves + flags (spec 04 §11)
			r.Post("/leaves/generate", d.GovernanceHandler.GenerateLeave)
			r.Post("/leaves", d.GovernanceHandler.CreateLeave)
			r.Get("/leaves", d.GovernanceHandler.MyLeaves)
			r.Get("/leaves/stats", d.GovernanceHandler.LeaveStats)
			r.Get("/leaves/{leaveID}", d.GovernanceHandler.GetLeave)
			r.Post("/leaves/{leaveID}/transition", d.GovernanceHandler.TransitionLeave)
			r.Post("/flags", d.GovernanceHandler.CreateFlag)

			// Moderation (spec 04 §11.7–11.9)
			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRole(authz.RoleModerator))
				r.Get("/moderation/flags", d.GovernanceHandler.FlagQueue)
				r.Post("/moderation/flags/{flagID}/resolve", d.GovernanceHandler.ResolveFlag)
				r.Post("/moderation/bans", d.GovernanceHandler.Ban)
			})

			// Food — merchant (spec 04 §5); vendor-scope checked in handlers
			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRole(authz.RoleMerchant))
				r.Post("/scan/gate", d.AuthHandler.ScanGate)
				r.Get("/vendors/{vendorID}/dashboard", d.FoodHandler.Dashboard)
				r.Put("/vendors/{vendorID}/open", d.FoodHandler.SetOpen)
				r.Post("/vendors/{vendorID}/categories", d.FoodHandler.CreateCategory)
				r.Post("/vendors/{vendorID}/items", d.FoodHandler.CreateItem)
				r.Put("/vendors/{vendorID}/items/{itemID}", d.FoodHandler.UpdateItem)
				r.Delete("/vendors/{vendorID}/items/{itemID}", d.FoodHandler.DeleteItem)
				r.Put("/vendors/{vendorID}/items/{itemID}/availability", d.FoodHandler.SetAvailability)
				r.Get("/vendors/{vendorID}/orders", d.FoodHandler.VendorQueue)
				r.Post("/vendors/{vendorID}/orders/{orderID}/transition", d.FoodHandler.Transition)
				r.Post("/vendors/{vendorID}/scan-order", d.FoodHandler.ScanOrder)
			})

			// Admin (spec 04 §11.11–11.17)
			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRole(authz.RoleAdmin))
				r.Post("/admin/vendors", d.FoodHandler.AdminCreateVendor)
				r.Put("/admin/vendors/{vendorID}", d.FoodHandler.AdminUpdateVendor)
				r.Post("/admin/users", d.GovernanceHandler.AdminCreateUser)
				r.Post("/admin/roles", d.AuthHandler.GrantRole)
				r.Delete("/admin/roles", d.AuthHandler.RevokeRole)
				r.Post("/admin/clubs", d.SocialHandler.AdminCreateClub)
				r.Put("/admin/clubs/{clubID}", d.SocialHandler.AdminUpdateClub)
				r.Put("/admin/mess-menus", d.ServicesHandler.AdminUpsertMessMenus)
				r.Get("/admin/payouts", d.MaterialsHandler.AdminPayouts)
				r.Post("/admin/payouts/{payoutID}/process", d.MaterialsHandler.AdminProcessPayout)
				r.Post("/admin/payouts/{payoutID}/fail", d.MaterialsHandler.AdminFailPayout)
				r.Get("/admin/payments", d.GovernanceHandler.AdminPayments)
				r.Delete("/moderation/bans/{userID}", d.GovernanceHandler.Unban)
			})
		})
	})

	return r
}
