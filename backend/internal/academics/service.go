package academics

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"

	"vitbuddy/backend/internal/apperr"
)

type Service struct {
	repo *Repo
}

func NewService(repo *Repo) *Service { return &Service{repo: repo} }

func (s *Service) Slots(ctx context.Context) ([]SlotMeeting, error) {
	return s.repo.SlotMeetings(ctx)
}

func (s *Service) Courses(ctx context.Context, userID string, semester int) ([]Course, error) {
	if semester == 0 {
		var err error
		semester, err = s.repo.ActiveSemester(ctx, userID)
		if err != nil {
			return nil, err
		}
	}
	return s.repo.Courses(ctx, userID, semester)
}

// validateSlots: every code exists; meetings don't clash with the user's other
// courses in the same semester (spec 04 §8.3).
func (s *Service) validateSlots(ctx context.Context, userID string, semester int, codes []string, excludeCourseID string) error {
	meetings, err := s.repo.MeetingsForCodes(ctx, codes)
	if err != nil {
		return err
	}
	found := map[string]bool{}
	for _, m := range meetings {
		found[m.Code] = true
	}
	for _, c := range codes {
		if !found[c] {
			return apperr.WithDetails(apperr.Validation, "Unknown slot code",
				map[string]string{"slot_code": c})
		}
	}

	existing, err := s.repo.Courses(ctx, userID, semester)
	if err != nil {
		return err
	}
	var otherCodes []string
	codeToCourse := map[string]string{}
	for _, c := range existing {
		if c.ID == excludeCourseID {
			continue
		}
		for _, sc := range c.SlotCodes {
			otherCodes = append(otherCodes, sc)
			codeToCourse[sc] = c.CourseCode
		}
	}
	if len(otherCodes) == 0 {
		return nil
	}
	otherMeetings, err := s.repo.MeetingsForCodes(ctx, otherCodes)
	if err != nil {
		return err
	}
	var clashes []string
	for _, m := range meetings {
		for _, o := range otherMeetings {
			if m.DayOfWeek == o.DayOfWeek && m.StartsAt < o.EndsAt && o.StartsAt < m.EndsAt {
				clashes = append(clashes, fmt.Sprintf("%s clashes with %s (%s)", m.Code, o.Code, codeToCourse[o.Code]))
			}
		}
	}
	if len(clashes) > 0 {
		return apperr.WithDetails(apperr.Conflict, "Slot clash detected",
			map[string]string{"clashing": strings.Join(clashes, "; ")})
	}
	return nil
}

func (s *Service) CreateCourse(ctx context.Context, userID string, req courseReq) (*Course, error) {
	if req.SemesterIndex == 0 {
		sem, err := s.repo.ActiveSemester(ctx, userID)
		if err != nil {
			return nil, err
		}
		req.SemesterIndex = sem
	}
	if req.ColorHex == "" {
		req.ColorHex = "#4F46E5"
	}
	req.CourseCode = strings.ToUpper(strings.TrimSpace(req.CourseCode))
	for i := range req.SlotCodes {
		req.SlotCodes[i] = strings.ToUpper(strings.TrimSpace(req.SlotCodes[i]))
	}
	if err := s.validateSlots(ctx, userID, req.SemesterIndex, req.SlotCodes, ""); err != nil {
		return nil, err
	}
	id, err := s.repo.InsertCourse(ctx, userID, req)
	if err != nil {
		return nil, apperr.Wrap(apperr.Conflict, "Course already exists this semester", err)
	}
	c, err := s.repo.CourseOwned(ctx, id, userID)
	if err != nil {
		return nil, err
	}
	return c, nil
}

func (s *Service) UpdateCourse(ctx context.Context, courseID, userID string, req courseReq) (*Course, error) {
	current, err := s.repo.CourseOwned(ctx, courseID, userID)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Course not found")
	}
	if err != nil {
		return nil, err
	}
	for i := range req.SlotCodes {
		req.SlotCodes[i] = strings.ToUpper(strings.TrimSpace(req.SlotCodes[i]))
	}
	if err := s.validateSlots(ctx, userID, current.SemesterIndex, req.SlotCodes, courseID); err != nil {
		return nil, err
	}
	if err := s.repo.UpdateCourse(ctx, courseID, userID, req); err != nil {
		return nil, err
	}
	return s.repo.CourseOwned(ctx, courseID, userID)
}

func (s *Service) DeleteCourse(ctx context.Context, courseID, userID string) error {
	if err := s.repo.DeleteCourse(ctx, courseID, userID); errors.Is(err, errNotFound) {
		return apperr.New(apperr.NotFound, "Course not found")
	} else if err != nil {
		return err
	}
	return nil
}

// Timetable: server joins courses × slot_definitions into the weekly grid (spec 04 §8.5).
func (s *Service) Timetable(ctx context.Context, userID string) ([]TimetableDay, error) {
	courses, err := s.Courses(ctx, userID, 0)
	if err != nil {
		return nil, err
	}
	byCode := map[string]Course{}
	var allCodes []string
	for _, c := range courses {
		for _, sc := range c.SlotCodes {
			byCode[sc] = c
			allCodes = append(allCodes, sc)
		}
	}
	days := make([]TimetableDay, 7)
	for i := range days {
		days[i] = TimetableDay{Day: i + 1, Entries: []TimetableEntry{}}
	}
	if len(allCodes) == 0 {
		return days, nil
	}
	meetings, err := s.repo.MeetingsForCodes(ctx, allCodes)
	if err != nil {
		return nil, err
	}
	for _, m := range meetings {
		c, ok := byCode[m.Code]
		if !ok {
			continue
		}
		days[m.DayOfWeek-1].Entries = append(days[m.DayOfWeek-1].Entries, TimetableEntry{
			StartsAt: m.StartsAt, EndsAt: m.EndsAt, CourseCode: c.CourseCode,
			CourseTitle: c.CourseTitle, SlotCode: m.Code, ColorHex: c.ColorHex,
			IsLab: m.IsLab, FacultyName: c.FacultyName,
		})
	}
	for i := range days {
		sort.Slice(days[i].Entries, func(a, b int) bool {
			return days[i].Entries[a].StartsAt < days[i].Entries[b].StartsAt
		})
	}
	return days, nil
}

func (s *Service) LogAttendance(ctx context.Context, userID string, req attendanceLogReq) ([]AttendanceSummary, error) {
	course, err := s.repo.CourseOwned(ctx, req.UserCourseID, userID)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Course not found")
	}
	if err != nil {
		return nil, err
	}
	if err := s.repo.UpsertAttendance(ctx, req.UserCourseID, req.ClassDate,
		strings.ToUpper(req.SlotCode), req.Mark); err != nil {
		return nil, apperr.Wrap(apperr.Validation, "Could not record attendance", err)
	}
	return s.repo.AttendanceCounts(ctx, userID, course.SemesterIndex)
}

func (s *Service) AttendanceSummary(ctx context.Context, userID string) ([]AttendanceSummary, error) {
	sem, err := s.repo.ActiveSemester(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.repo.AttendanceCounts(ctx, userID, sem)
}

func (s *Service) Marks(ctx context.Context, userID, courseID string) (*CourseMarks, error) {
	course, err := s.repo.CourseOwned(ctx, courseID, userID)
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Course not found")
	}
	if err != nil {
		return nil, err
	}
	entries, err := s.repo.Marks(ctx, courseID)
	if err != nil {
		return nil, err
	}
	cm := &CourseMarks{UserCourseID: courseID, CourseCode: course.CourseCode, Entries: entries}
	for _, e := range entries {
		if e.Scored != nil {
			cm.Earned += *e.Scored / e.MaxMarks * e.WeightPct
		} else {
			cm.RemainingWeight += e.WeightPct
		}
	}
	return cm, nil
}

func (s *Service) PutMarks(ctx context.Context, userID, courseID string, req marksPutReq) (*CourseMarks, error) {
	if _, err := s.repo.CourseOwned(ctx, courseID, userID); errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Course not found")
	} else if err != nil {
		return nil, err
	}
	var totalWeight float64
	seen := map[string]bool{}
	for _, e := range req.Entries {
		totalWeight += e.WeightPct
		if seen[e.Component] {
			return nil, apperr.WithDetails(apperr.Validation, "Duplicate component",
				map[string]string{"component": e.Component})
		}
		seen[e.Component] = true
		if e.Scored != nil && *e.Scored > e.MaxMarks {
			return nil, apperr.WithDetails(apperr.Validation, "Score exceeds max marks",
				map[string]string{"component": e.Component})
		}
	}
	if totalWeight > 100.01 {
		return nil, apperr.New(apperr.Validation, "Component weights exceed 100%")
	}
	if err := s.repo.ReplaceMarks(ctx, courseID, req.Entries); err != nil {
		return nil, err
	}
	return s.Marks(ctx, userID, courseID)
}

type TargetResult struct {
	Grade                  string   `json:"grade"`
	Cutoff                 float64  `json:"cutoff"`
	RequiredPctInRemaining *float64 `json:"required_pct_in_remaining"`
	Achievable             bool     `json:"achievable"`
}

// Target — spec 04 §8.10.
func (s *Service) Target(ctx context.Context, userID, courseID, grade string) (*TargetResult, error) {
	cutoff, ok := gradeCutoffs[strings.ToUpper(grade)]
	if !ok {
		return nil, apperr.New(apperr.Validation, "grade must be one of S A B C D E")
	}
	cm, err := s.Marks(ctx, userID, courseID)
	if err != nil {
		return nil, err
	}
	res := &TargetResult{Grade: strings.ToUpper(grade), Cutoff: cutoff}
	if cm.RemainingWeight == 0 {
		res.Achievable = cm.Earned >= cutoff
		return res, nil
	}
	required := (cutoff - cm.Earned) / cm.RemainingWeight * 100
	if required < 0 {
		required = 0
	}
	res.RequiredPctInRemaining = &required
	res.Achievable = required <= 100
	return res, nil
}

type GpaResponse struct {
	Records []SemesterRecord `json:"records"`
	CGPA    float64          `json:"cgpa"`
}

func (s *Service) Gpa(ctx context.Context, userID string) (*GpaResponse, error) {
	records, err := s.repo.SemesterRecords(ctx, userID)
	if err != nil {
		return nil, err
	}
	return &GpaResponse{Records: records, CGPA: cgpaOf(records)}, nil
}

func (s *Service) PutGpa(ctx context.Context, userID string, req gpaPutReq) (*GpaResponse, error) {
	if err := s.repo.UpsertSemesterRecords(ctx, userID, req.Records); err != nil {
		return nil, err
	}
	return s.Gpa(ctx, userID)
}

type WhatIfResult struct {
	Scenario      SemesterRecord `json:"scenario"`
	ProjectedCGPA float64        `json:"projected_cgpa"`
}

// WhatIf — spec 04 §8.12: project CGPA per scenario appended to history.
func (s *Service) WhatIf(ctx context.Context, userID string, req whatIfReq) ([]WhatIfResult, error) {
	records, err := s.repo.SemesterRecords(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]WhatIfResult, 0, len(req.Scenarios))
	for _, sc := range req.Scenarios {
		out = append(out, WhatIfResult{
			Scenario:      sc,
			ProjectedCGPA: cgpaOf(append(append([]SemesterRecord{}, records...), sc)),
		})
	}
	return out, nil
}
