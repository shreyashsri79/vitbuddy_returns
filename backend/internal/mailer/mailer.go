package mailer

import (
	"fmt"
	"log/slog"
	"net/smtp"
	"strings"
)

type Mailer interface {
	Send(to, subject, body string) error
}

// SMTP mailer — dev points at mailhog (localhost:1025), prod at the relay.
type SMTP struct {
	Host string // host:port
	User string
	Pass string
	From string
}

func (s *SMTP) Send(to, subject, body string) error {
	msg := strings.NewReader(
		"From: " + s.From + "\r\n" +
			"To: " + to + "\r\n" +
			"Subject: " + subject + "\r\n" +
			"\r\n" + body + "\r\n")
	raw, _ := readAll(msg)
	var auth smtp.Auth
	if s.User != "" {
		host := s.Host
		if i := strings.IndexByte(host, ':'); i >= 0 {
			host = host[:i]
		}
		auth = smtp.PlainAuth("", s.User, s.Pass, host)
	}
	if err := smtp.SendMail(s.Host, auth, s.From, []string{to}, raw); err != nil {
		return fmt.Errorf("smtp send: %w", err)
	}
	return nil
}

func readAll(r *strings.Reader) ([]byte, error) {
	buf := make([]byte, r.Len())
	_, err := r.Read(buf)
	return buf, err
}

// Log mailer — fallback when SMTP is unreachable in dev; prints OTPs to stdout.
type Log struct{}

func (Log) Send(to, subject, body string) error {
	slog.Info("mail (log mailer)", "to", to, "subject", subject, "body", body)
	return nil
}

// Fallback tries primary, falls back to log — dev never blocks on mailhog being down.
type Fallback struct{ Primary Mailer }

func (f *Fallback) Send(to, subject, body string) error {
	if err := f.Primary.Send(to, subject, body); err != nil {
		slog.Warn("primary mailer failed, using log mailer", "err", err)
		return Log{}.Send(to, subject, body)
	}
	return nil
}
