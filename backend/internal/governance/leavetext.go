package governance

// Gatepass text generation (spec 03 §10): no LLM, one reviewed formal template
// per reason_category with slot-in fields. The user edits the result
// client-side before submitting to the real proctor system.

import (
	"fmt"
	"strings"
	"time"
)

type leaveFields struct {
	FullName    string
	RegNo       string
	HostelBlock string
	RoomNo      string
	FromDate    time.Time
	ToDate      time.Time
	Destination string
	ReasonInput string
}

const dateFmt = "02 January 2006"

var leaveTemplates = map[string]string{
	"medical":              "Respected Sir/Madam,\n\nI, %s (Reg. No. %s), residing in %s Block, Room %s, kindly request leave from %s to %s to travel to %s for medical treatment%s. I assure you that I will keep my guardian informed and return to campus on time.\n\nThank you for your consideration.\n\nYours sincerely,\n%s",
	"family_function":      "Respected Sir/Madam,\n\nI, %s (Reg. No. %s), residing in %s Block, Room %s, kindly request leave from %s to %s to attend a family function at %s%s. My parents are aware of this travel and I will return to campus as scheduled.\n\nThank you for your consideration.\n\nYours sincerely,\n%s",
	"internship_interview": "Respected Sir/Madam,\n\nI, %s (Reg. No. %s), residing in %s Block, Room %s, kindly request leave from %s to %s to attend an internship/placement interview at %s%s. Supporting communication from the organisation can be produced on request.\n\nThank you for your consideration.\n\nYours sincerely,\n%s",
	"home_visit":           "Respected Sir/Madam,\n\nI, %s (Reg. No. %s), residing in %s Block, Room %s, kindly request leave from %s to %s to visit my home at %s%s. My parents have requested this visit and are expecting me.\n\nThank you for your consideration.\n\nYours sincerely,\n%s",
	"other":                "Respected Sir/Madam,\n\nI, %s (Reg. No. %s), residing in %s Block, Room %s, kindly request leave from %s to %s to travel to %s%s. I will keep my guardian informed and return to campus on time.\n\nThank you for your consideration.\n\nYours sincerely,\n%s",
}

func generateLeaveText(category string, f leaveFields) (string, bool) {
	tpl, ok := leaveTemplates[category]
	if !ok {
		return "", false
	}
	hint := ""
	if r := strings.TrimSpace(f.ReasonInput); r != "" {
		hint = " (" + r + ")"
	}
	return fmt.Sprintf(tpl, f.FullName, f.RegNo, f.HostelBlock, f.RoomNo,
		f.FromDate.Format(dateFmt), f.ToDate.Format(dateFmt), f.Destination, hint, f.FullName), true
}

// ---- leave state machine (spec 03 §4.2) — pure, table-driven ----

var leaveTransitions = map[string][]string{
	"drafted":          {"submitted", "rejected"},
	"submitted":        {"proctor_approved", "rejected"},
	"proctor_approved": {"warden_pending", "rejected"},
	"warden_pending":   {"warden_approved", "rejected"},
	"warden_approved":  {"left_campus", "rejected"},
	"left_campus":      {"returned"},
}

func canTransitionLeave(from, to string) bool {
	for _, t := range leaveTransitions[from] {
		if t == to {
			return true
		}
	}
	return false
}
