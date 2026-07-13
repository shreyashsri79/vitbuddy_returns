package food

import "testing"

func TestOrderTransitions(t *testing.T) {
	allowed := [][2]OrderStatus{
		{StatusPendingPayment, StatusPlaced},
		{StatusPendingPayment, StatusCancelled},
		{StatusPlaced, StatusAccepted},
		{StatusPlaced, StatusCancelled},
		{StatusAccepted, StatusPreparing},
		{StatusAccepted, StatusCancelled},
		{StatusPreparing, StatusReady},
		{StatusReady, StatusCompleted},
		{StatusCancelled, StatusRefunded},
	}
	for _, tr := range allowed {
		if !CanTransition(tr[0], tr[1]) {
			t.Errorf("expected %s -> %s allowed", tr[0], tr[1])
		}
	}
	denied := [][2]OrderStatus{
		{StatusPreparing, StatusCancelled}, // no cancel after preparing (spec 03 §4.1)
		{StatusReady, StatusAccepted},
		{StatusCompleted, StatusCancelled},
		{StatusRefunded, StatusPlaced},
		{StatusPendingPayment, StatusReady},
		{StatusPlaced, StatusCompleted},
	}
	for _, tr := range denied {
		if CanTransition(tr[0], tr[1]) {
			t.Errorf("expected %s -> %s denied", tr[0], tr[1])
		}
	}
}
