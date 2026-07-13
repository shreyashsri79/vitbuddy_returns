package food

// Order state machine — spec agent-assist/03 §4.1. Pure, table-driven.

type OrderStatus string

const (
	StatusPendingPayment OrderStatus = "pending_payment"
	StatusPlaced         OrderStatus = "placed"
	StatusAccepted       OrderStatus = "accepted"
	StatusPreparing      OrderStatus = "preparing"
	StatusReady          OrderStatus = "ready"
	StatusCompleted      OrderStatus = "completed"
	StatusCancelled      OrderStatus = "cancelled"
	StatusRefunded       OrderStatus = "refunded"
)

var orderTransitions = map[OrderStatus][]OrderStatus{
	StatusPendingPayment: {StatusPlaced, StatusCancelled},
	StatusPlaced:         {StatusAccepted, StatusCancelled},
	StatusAccepted:       {StatusPreparing, StatusCancelled},
	StatusPreparing:      {StatusReady},
	StatusReady:          {StatusCompleted},
	StatusCancelled:      {StatusRefunded},
}

func CanTransition(from, to OrderStatus) bool {
	for _, t := range orderTransitions[from] {
		if t == to {
			return true
		}
	}
	return false
}

// MerchantTransitions the merchant may trigger directly (webhook/scan own the rest).
var MerchantTransitions = map[OrderStatus]bool{
	StatusAccepted:  true,
	StatusPreparing: true,
	StatusReady:     true,
	StatusCancelled: true,
}
