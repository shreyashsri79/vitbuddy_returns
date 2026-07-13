// Package migrations embeds the SQL migration files so the binary can
// self-migrate on boot (spec agent-assist/03 §1.2).
package migrations

import "embed"

//go:embed *.sql
var FS embed.FS
