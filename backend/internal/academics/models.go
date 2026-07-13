package academics

type SlotMeeting struct {
	Code      string `json:"code"`
	DayOfWeek int    `json:"day_of_week"`
	StartsAt  string `json:"starts_at"` // 'HH:MM' campus-local
	EndsAt    string `json:"ends_at"`
	IsLab     bool   `json:"is_lab"`
}

type Course struct {
	ID            string   `json:"id"`
	CourseCode    string   `json:"course_code"`
	CourseTitle   string   `json:"course_title"`
	FacultyName   *string  `json:"faculty_name"`
	SlotCodes     []string `json:"slot_codes"`
	Credits       int      `json:"credits"`
	SemesterIndex int      `json:"semester_index"`
	ColorHex      string   `json:"color_hex"`
}

type courseReq struct {
	CourseCode    string   `json:"course_code" validate:"required"`
	CourseTitle   string   `json:"course_title" validate:"required"`
	FacultyName   *string  `json:"faculty_name"`
	SlotCodes     []string `json:"slot_codes" validate:"required,min=1"`
	Credits       int      `json:"credits" validate:"required,min=1,max=30"`
	SemesterIndex int      `json:"semester_index" validate:"omitempty,min=1,max=12"`
	ColorHex      string   `json:"color_hex"`
}

// TimetableEntry is one cell of the computed weekly grid (spec 04 §8.5).
type TimetableEntry struct {
	StartsAt    string  `json:"starts_at"`
	EndsAt      string  `json:"ends_at"`
	CourseCode  string  `json:"course_code"`
	CourseTitle string  `json:"course_title"`
	SlotCode    string  `json:"slot_code"`
	ColorHex    string  `json:"color_hex"`
	IsLab       bool    `json:"is_lab"`
	FacultyName *string `json:"faculty_name"`
}

type TimetableDay struct {
	Day     int              `json:"day"` // ISO 1=Mon
	Entries []TimetableEntry `json:"entries"`
}

type attendanceLogReq struct {
	UserCourseID string `json:"user_course_id" validate:"required"`
	ClassDate    string `json:"class_date" validate:"required"` // YYYY-MM-DD
	SlotCode     string `json:"slot_code" validate:"required"`
	Mark         string `json:"mark" validate:"required,oneof=present absent cancelled od"`
}

// AttendanceSummary — formulas fixed in spec 04 §8.7.
type AttendanceSummary struct {
	UserCourseID string  `json:"user_course_id"`
	CourseCode   string  `json:"course_code"`
	CourseTitle  string  `json:"course_title"`
	Attended     int     `json:"attended"`
	Total        int     `json:"total"`
	Percentage   float64 `json:"percentage"`
	ThresholdPct float64 `json:"threshold_pct"`
	CanSkip      int     `json:"can_skip"`
	MustAttend   int     `json:"must_attend"`
}

func summarize(courseID, code, title string, attended, total int) AttendanceSummary {
	s := AttendanceSummary{
		UserCourseID: courseID, CourseCode: code, CourseTitle: title,
		Attended: attended, Total: total, ThresholdPct: 75,
	}
	if total == 0 {
		s.Percentage = 100
		return s
	}
	s.Percentage = float64(attended) / float64(total) * 100
	if s.Percentage >= 75 {
		// max n with attended/(total+n) >= 0.75 → floor(attended/0.75 - total)
		n := int(float64(attended)/0.75) - total
		if n < 0 {
			n = 0
		}
		s.CanSkip = n
	} else {
		// min n with (attended+n)/(total+n) >= 0.75 → ceil((0.75*total - attended)/0.25)
		need := (0.75*float64(total) - float64(attended)) / 0.25
		n := int(need)
		if need > float64(n) {
			n++
		}
		s.MustAttend = n
	}
	return s
}

type MarkEntry struct {
	Component string   `json:"component" validate:"required"`
	Scored    *float64 `json:"scored" validate:"omitempty,min=0"`
	MaxMarks  float64  `json:"max_marks" validate:"required,gt=0"`
	WeightPct float64  `json:"weight_pct" validate:"required,gt=0,lte=100"`
}

type marksPutReq struct {
	Entries []MarkEntry `json:"entries" validate:"required,dive"`
}

type CourseMarks struct {
	UserCourseID    string      `json:"user_course_id"`
	CourseCode      string      `json:"course_code"`
	Entries         []MarkEntry `json:"entries"`
	Earned          float64     `json:"earned"`
	RemainingWeight float64     `json:"remaining_weight"`
}

// Grade cutoffs (weighted /100) — spec 04 §8.10 defaults.
var gradeCutoffs = map[string]float64{"S": 90, "A": 80, "B": 70, "C": 60, "D": 55, "E": 50}

type SemesterRecord struct {
	SemesterIndex int     `json:"semester_index" validate:"required,min=1,max=12"`
	SGPA          float64 `json:"sgpa" validate:"min=0,max=10"`
	Credits       int     `json:"credits" validate:"required,min=1,max=40"`
}

type gpaPutReq struct {
	Records []SemesterRecord `json:"records" validate:"required,dive"`
}

type whatIfReq struct {
	Scenarios []SemesterRecord `json:"scenarios" validate:"required,dive"`
}

func cgpaOf(records []SemesterRecord) float64 {
	var credits int
	var weighted float64
	for _, r := range records {
		credits += r.Credits
		weighted += r.SGPA * float64(r.Credits)
	}
	if credits == 0 {
		return 0
	}
	return weighted / float64(credits)
}
