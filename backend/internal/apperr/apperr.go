// Package apperr defines typed domain errors mapping 1:1 to the canonical
// error codes in agent-assist/00-overview.md §2.7.
package apperr

import (
	"errors"
	"fmt"
	"net/http"
)

type Kind string

const (
	Validation         Kind = "VALIDATION_FAILED"
	InvalidState       Kind = "INVALID_STATE"
	Unauthenticated    Kind = "UNAUTHENTICATED"
	OTPInvalid         Kind = "OTP_INVALID"
	Forbidden          Kind = "FORBIDDEN"
	Banned             Kind = "BANNED"
	NotFound           Kind = "NOT_FOUND"
	Conflict           Kind = "CONFLICT"
	Expired            Kind = "EXPIRED"
	InsufficientFunds  Kind = "INSUFFICIENT_FUNDS"
	OutOfStock         Kind = "OUT_OF_STOCK"
	RateLimited        Kind = "RATE_LIMITED"
	Internal           Kind = "INTERNAL"
	PaymentGatewayDown Kind = "PAYMENT_GATEWAY_DOWN"
)

func (k Kind) HTTPStatus() int {
	switch k {
	case Validation, InvalidState:
		return http.StatusBadRequest
	case Unauthenticated, OTPInvalid:
		return http.StatusUnauthorized
	case Forbidden, Banned:
		return http.StatusForbidden
	case NotFound:
		return http.StatusNotFound
	case Conflict:
		return http.StatusConflict
	case Expired:
		return http.StatusGone
	case InsufficientFunds, OutOfStock:
		return http.StatusUnprocessableEntity
	case RateLimited:
		return http.StatusTooManyRequests
	case PaymentGatewayDown:
		return http.StatusServiceUnavailable
	default:
		return http.StatusInternalServerError
	}
}

type Error struct {
	Kind    Kind
	Message string
	Details map[string]string
	wrapped error
}

func (e *Error) Error() string {
	if e.wrapped != nil {
		return fmt.Sprintf("%s: %s: %v", e.Kind, e.Message, e.wrapped)
	}
	return fmt.Sprintf("%s: %s", e.Kind, e.Message)
}

func (e *Error) Unwrap() error { return e.wrapped }

func New(kind Kind, message string) *Error {
	return &Error{Kind: kind, Message: message}
}

func Wrap(kind Kind, message string, err error) *Error {
	return &Error{Kind: kind, Message: message, wrapped: err}
}

func WithDetails(kind Kind, message string, details map[string]string) *Error {
	return &Error{Kind: kind, Message: message, Details: details}
}

// From extracts an *Error, or wraps unknown errors as Internal.
func From(err error) *Error {
	var ae *Error
	if errors.As(err, &ae) {
		return ae
	}
	return &Error{Kind: Internal, Message: "Something went wrong", wrapped: err}
}
