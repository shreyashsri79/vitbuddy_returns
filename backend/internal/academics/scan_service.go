package academics

import (
	"bytes"
	"context"
	"encoding/base64"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/time/rate"
	"vitbuddy/backend/internal/apperr"
)

type TimetableExtractor interface {
	Extract(context.Context, string, string) (*ScanResult, error)
}
type ScanService struct {
	extractor TimetableExtractor
	limiter   *rate.Limiter
	active    chan struct{}
}

func NewScanService(extractor TimetableExtractor) *ScanService {
	return &ScanService{extractor: extractor, limiter: rate.NewLimiter(rate.Every(20*time.Second), 1), active: make(chan struct{}, 1)}
}
func (s *ScanService) Scan(ctx context.Context, req ScanRequest) (*ScanResult, error) {
	if !req.Consent {
		return nil, apperr.New(apperr.Validation, "Confirm that you want to send this image to Google Gemini.")
	}
	if s.extractor == nil {
		return nil, apperr.New(apperr.InvalidState, "Gemini scanning is not configured yet.")
	}
	if len(req.Image) > 16000100 {
		return nil, apperr.New(apperr.Validation, "Choose an image smaller than 12 MB.")
	}
	header, data, ok := strings.Cut(req.Image, ",")
	mime := ""
	switch header {
	case "data:image/jpeg;base64":
		mime = "image/jpeg"
	case "data:image/png;base64":
		mime = "image/png"
	}
	if !ok || mime == "" {
		return nil, apperr.New(apperr.Validation, "Send a PNG or JPEG timetable image.")
	}
	raw, err := base64.StdEncoding.Strict().DecodeString(data)
	if err != nil || len(raw) == 0 || len(raw) > 12000000 {
		return nil, apperr.New(apperr.Validation, "Choose an image smaller than 12 MB.")
	}
	dimensions, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || dimensions.Width <= 0 || dimensions.Height <= 0 || int64(dimensions.Width)*int64(dimensions.Height) > 24000000 || "image/"+format != mime {
		return nil, apperr.New(apperr.Validation, "The image is unreadable or too large. Choose a clearer crop.")
	}
	select {
	case s.active <- struct{}{}:
		defer func() { <-s.active }()
	default:
		return nil, apperr.New(apperr.RateLimited, "Another timetable is being scanned. Try again shortly.")
	}
	if !s.limiter.Allow() {
		return nil, apperr.New(apperr.RateLimited, "Too many scans. Wait a minute and try again.")
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	result, err := s.extractor.Extract(ctx, mime, data)
	if err != nil {
		return nil, err
	}
	if !validScanResult(result) {
		return nil, apperr.New(apperr.Internal, "Gemini returned an incomplete timetable. Try a clearer crop.")
	}
	return result, nil
}
func validScanResult(result *ScanResult) bool {
	if result == nil || result.Courses == nil || len(result.Courses) > 40 {
		return false
	}
	for _, course := range result.Courses {
		if utf8.RuneCountInString(course.CourseCode) > 40 || utf8.RuneCountInString(course.Credits) > 10 || len(course.Warnings) > 10 || course.Warnings == nil {
			return false
		}
		for _, value := range []string{course.CourseTitle, course.FacultyName, course.Slots, course.Venue, course.Source} {
			if utf8.RuneCountInString(value) > 2000 {
				return false
			}
		}
		for _, warning := range course.Warnings {
			if utf8.RuneCountInString(warning) > 500 {
				return false
			}
		}
	}
	return true
}
