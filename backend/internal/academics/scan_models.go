package academics

// Scan suggestions are transient, untrusted data; they are never course records.
type ScanCourse struct {
	CourseCode  string   `json:"course_code"`
	CourseTitle string   `json:"course_title"`
	FacultyName string   `json:"faculty_name"`
	Slots       string   `json:"slots"`
	Venue       string   `json:"venue"`
	Credits     string   `json:"credits"`
	Source      string   `json:"source"`
	Warnings    []string `json:"warnings"`
}
type ScanResult struct {
	Model   string       `json:"model"`
	Courses []ScanCourse `json:"courses"`
}
type ScanRequest struct {
	Image   string `json:"image"`
	Consent bool   `json:"consent"`
}
