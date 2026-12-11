package academics

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"vitbuddy/backend/internal/apperr"
)

type extractorFunc func(context.Context, string, string) (*ScanResult, error)

func (f extractorFunc) Extract(c context.Context, m, d string) (*ScanResult, error) {
	return f(c, m, d)
}

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func scanImageFixture(t *testing.T) string {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 10, 10))); err != nil {
		t.Fatal(err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(b.Bytes())
}
func validCourses() *ScanResult {
	return &ScanResult{Model: "gemini-2.5-flash", Courses: []ScanCourse{{CourseCode: "CSE1001", CourseTitle: "Programming", Slots: "A11+A12", Credits: "", Warnings: []string{"Credits missing"}}}}
}
func TestScanConsentImageValidationAndRateLimit(t *testing.T) {
	calls := 0
	service := NewScanService(extractorFunc(func(ctx context.Context, mime, data string) (*ScanResult, error) {
		calls++
		if _, ok := ctx.Deadline(); !ok {
			t.Fatal("missing deadline")
		}
		return validCourses(), nil
	}))
	for _, request := range []ScanRequest{{Image: scanImageFixture(t)}, {Consent: true, Image: "data:image/png;base64,bm90YW5pbWFnZQ=="}, {Consent: true, Image: strings.Replace(scanImageFixture(t), "image/png", "image/jpeg", 1)}} {
		if _, err := service.Scan(context.Background(), request); apperr.From(err).Kind != apperr.Validation {
			t.Fatalf("expected validation: %v", err)
		}
	}
	if calls != 0 {
		t.Fatal("invalid requests reached provider")
	}
	result, err := service.Scan(context.Background(), ScanRequest{Consent: true, Image: scanImageFixture(t)})
	if err != nil || result.Courses[0].Credits != "" {
		t.Fatalf("missing credit was not preserved: %v", err)
	}
	if _, err = service.Scan(context.Background(), ScanRequest{Consent: true, Image: scanImageFixture(t)}); apperr.From(err).Kind != apperr.RateLimited {
		t.Fatalf("expected throttle: %v", err)
	}
	if calls != 1 {
		t.Fatal("throttled request reached provider")
	}
}
func TestScanNoKeyAndInvalidResults(t *testing.T) {
	if _, err := NewScanService(nil).Scan(context.Background(), ScanRequest{Consent: true}); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatal(err)
	}
	service := NewScanService(extractorFunc(func(context.Context, string, string) (*ScanResult, error) { return &ScanResult{}, nil }))
	if _, err := service.Scan(context.Background(), ScanRequest{Consent: true, Image: scanImageFixture(t)}); apperr.From(err).Kind != apperr.Internal {
		t.Fatal("accepted invalid provider data")
	}
}
func TestScanDevAuthorizationAndStrictBody(t *testing.T) {
	token := strings.Repeat("x", 32)
	handler := NewScanHandler(NewScanService(nil)).Dev(token)
	for _, authorization := range []string{"", "Bearer bad", token} {
		request := httptest.NewRequest("POST", "/", strings.NewReader(`{"consent":true}`))
		request.Header.Set("Authorization", authorization)
		response := httptest.NewRecorder()
		handler(response, request)
		if response.Code != 401 {
			t.Fatalf("accepted bad auth %q: %d", authorization, response.Code)
		}
	}
	request := httptest.NewRequest("POST", "/", strings.NewReader(`{"consent":true,"unexpected":true}`))
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	handler(response, request)
	if response.Code != 400 || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(response.Code)
	}
}
func TestGeminiRequestAndResponseGuards(t *testing.T) {
	for _, scenario := range []struct {
		name   string
		status int
		reply  string
		kind   apperr.Kind
	}{
		{"valid", 200, `{"courses":[{"course_code":"CSE1001","course_title":"Programming","faculty_name":"","slots":"L31","venue":"","credits":"","source":"CSE1001 L31","warnings":[]}]}`, ""},
		{"missing fields", 200, `{"courses":[{"course_code":"CSE1001"}]}`, apperr.Internal},
		{"wrong type", 200, `{"courses":[{"course_code":1001,"course_title":"Programming","faculty_name":"","slots":"L31","venue":"","credits":"","source":"","warnings":[]}]}`, apperr.Internal},
		{"quota", 429, "private upstream error", apperr.RateLimited},
		{"retired model", 404, "private upstream error", apperr.InvalidState},
		{"invalid key", 403, "private upstream error", apperr.InvalidState},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			client := NewGeminiExtractor("private-test-key", "gemini-2.5-flash").(*GeminiExtractor)
			client.client.Transport = transportFunc(func(request *http.Request) (*http.Response, error) {
				if request.URL.Host != "generativelanguage.googleapis.com" || request.URL.RawQuery != "" || request.Header.Get("x-goog-api-key") != "private-test-key" {
					t.Fatal("credential routing")
				}
				var body map[string]any
				if json.NewDecoder(request.Body).Decode(&body) != nil {
					t.Fatal("request JSON")
				}
				config := body["generationConfig"].(map[string]any)
				if config["responseMimeType"] != "application/json" || config["responseJsonSchema"] == nil {
					t.Fatal("missing structured output")
				}
				raw, _ := json.Marshal(map[string]any{"candidates": []any{map[string]any{"finishReason": "STOP", "content": map[string]any{"parts": []any{map[string]string{"text": scenario.reply}}}}}})
				return &http.Response{StatusCode: scenario.status, Body: io.NopCloser(bytes.NewReader(raw))}, nil
			})
			out, err := client.Extract(context.Background(), "image/png", "imagebytes")
			if scenario.kind == "" {
				if err != nil || out.Courses[0].Slots != "L31" || out.Courses[0].Credits != "" {
					t.Fatalf("%v %v", out, err)
				}
			} else if err == nil || apperr.From(err).Kind != scenario.kind || strings.Contains(err.Error(), "private") {
				t.Fatalf("unsafe error: %v", err)
			}
		})
	}
}
func TestGeminiCancellationAndTruncation(t *testing.T) {
	client := NewGeminiExtractor("secret", "gemini-2.5-flash").(*GeminiExtractor)
	client.client.Transport = transportFunc(func(r *http.Request) (*http.Response, error) { <-r.Context().Done(); return nil, r.Context().Err() })
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := client.Extract(ctx, "image/png", "data"); err == nil || errors.Is(err, context.Canceled) {
		t.Fatal("cancellation must become safe domain error")
	}
	client.client.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"{\"courses\":[]}"}]}}]}`))}, nil
	})
	if _, err := client.Extract(context.Background(), "image/png", "data"); err == nil {
		t.Fatal("accepted truncated output")
	}
}

func TestScanResultBounds(t *testing.T) {
	result := validCourses()
	result.Courses = make([]ScanCourse, 41)
	if validScanResult(result) {
		t.Fatal("accepted more than forty rows")
	}
	result = validCourses()
	result.Courses[0].Source = strings.Repeat("x", 2001)
	if validScanResult(result) {
		t.Fatal("accepted oversized text")
	}
	result = validCourses()
	result.Courses[0].Warnings = make([]string, 11)
	if validScanResult(result) {
		t.Fatal("accepted too many warnings")
	}
	result = validCourses()
	result.Courses[0].Warnings = nil
	if validScanResult(result) {
		t.Fatal("accepted null warnings")
	}
}
