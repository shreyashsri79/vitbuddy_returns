package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Offline rotating gate QR — spec agent-assist/02 §5.
// payload = CCGV1|<reg_no>|<T>|<base64url(HMAC-SHA256(secret, "gate:v1:regNo:T")[0:10])>
// T = floor(unix_seconds / 30). The Flutter app generates; scanners verify here.

const gateStep = 30

func GateMAC(secret []byte, regNo string, t int64) string {
	mac := hmac.New(sha256.New, secret)
	fmt.Fprintf(mac, "gate:v1:%s:%d", regNo, t)
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil)[:10])
}

func GatePayload(secret []byte, regNo string, now time.Time) string {
	t := now.UTC().Unix() / gateStep
	return fmt.Sprintf("CCGV1|%s|%d|%s", regNo, t, GateMAC(secret, regNo, t))
}

// VerifyGatePayload checks format and MAC across a ±1 window clock skew.
// Returns the reg_no on success.
func VerifyGatePayload(payload string, now time.Time, secretFor func(regNo string) ([]byte, error)) (string, bool) {
	parts := strings.Split(payload, "|")
	if len(parts) != 4 || parts[0] != "CCGV1" {
		return "", false
	}
	regNo := parts[1]
	t, err := strconv.ParseInt(parts[2], 10, 64)
	if err != nil {
		return "", false
	}
	nowT := now.UTC().Unix() / gateStep
	if t < nowT-1 || t > nowT+1 {
		return "", false
	}
	secret, err := secretFor(regNo)
	if err != nil || secret == nil {
		return "", false
	}
	want := GateMAC(secret, regNo, t)
	if !hmac.Equal([]byte(want), []byte(parts[3])) {
		return "", false
	}
	return regNo, true
}
