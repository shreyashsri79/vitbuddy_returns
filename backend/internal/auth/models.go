package auth

import "time"

type User struct {
	ID              string
	Email           string
	Phone           *string
	PasswordHash    string
	FullName        string
	GoogleSub       *string
	GoogleAvatarURL *string
	IsStudent       bool
	RegNo           *string
	Status          string
	BannedUntil     *time.Time
}

type Profile struct {
	HostelBlock   string  `json:"hostel_block" validate:"required"`
	RoomNo        string  `json:"room_no" validate:"required"`
	Branch        string  `json:"branch" validate:"required"`
	School        string  `json:"school" validate:"required"`
	MessType      string  `json:"mess_type" validate:"required,oneof=veg non_veg special"`
	MessCaterer   *string `json:"mess_caterer"`
	SemesterIndex int     `json:"semester_index" validate:"required,min=1,max=12"`
	AvatarKey     *string `json:"avatar_key"`
}

// ---- wire DTOs (spec agent-assist/04 §1) ----

type UserDTO struct {
	ID        string   `json:"id"`
	Email     string   `json:"email"`
	FullName  string   `json:"full_name"`
	AvatarURL *string  `json:"avatar_url"`
	RegNo     string   `json:"reg_no"`
	Roles     []string `json:"roles"`
	Status    string   `json:"status"`
}

type TokensDTO struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token,omitempty"`
	ExpiresIn    int    `json:"expires_in"`
}

type GateCredentialDTO struct {
	SecretB64 string `json:"secret_b64"`
	Version   int    `json:"version"`
	RegNo     string `json:"reg_no"`
}

type SessionDTO struct {
	User           UserDTO            `json:"user"`
	Profile        *Profile           `json:"profile"`
	Tokens         TokensDTO          `json:"tokens"`
	GateCredential *GateCredentialDTO `json:"gate_credential,omitempty"`
}

type registerReq struct {
	Email    string `json:"email" validate:"required,email"`
	Password string `json:"password" validate:"required,min=8"`
	FullName string `json:"full_name" validate:"required,min=3"`
	RegNo    string `json:"reg_no" validate:"required"`
}

type verifyOTPReq struct {
	Email   string `json:"email" validate:"required,email"`
	Code    string `json:"code" validate:"required,len=6"`
	Purpose string `json:"purpose" validate:"required,oneof=register password_reset"`
}

type resendOTPReq struct {
	Email   string `json:"email" validate:"required,email"`
	Purpose string `json:"purpose" validate:"required,oneof=register password_reset"`
}

type loginReq struct {
	Email    string    `json:"email" validate:"required,email"`
	Password string    `json:"password" validate:"required"`
	Device   deviceReq `json:"device"`
}

type deviceReq struct {
	Platform   string `json:"platform"`
	DeviceName string `json:"device_name"`
}

type refreshReq struct {
	RefreshToken string `json:"refresh_token" validate:"required"`
}

type forgotReq struct {
	Email string `json:"email" validate:"required,email"`
}

type resetReq struct {
	Email       string `json:"email" validate:"required,email"`
	Code        string `json:"code" validate:"required,len=6"`
	NewPassword string `json:"new_password" validate:"required,min=8"`
}

type changePasswordReq struct {
	CurrentPassword string `json:"current_password" validate:"required"`
	NewPassword     string `json:"new_password" validate:"required,min=8"`
}

type fcmReq struct {
	FCMToken string `json:"fcm_token" validate:"required"`
}

type scanGateReq struct {
	Payload string `json:"payload" validate:"required"`
}
