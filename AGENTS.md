# VITBuddy — Agent Instructions

Full engineering spec lives in `agent-assist/`. **Read the relevant doc before writing any code. The spec is the source of truth — do not improvise contracts, schema, or structure.**

| Doc | Read when |
|-----|-----------|
| `agent-assist/00-overview.md` | Always first — stack, conventions, error envelope, pagination, money rules |
| `agent-assist/01-database-schema.md` | Touching any table/migration — complete DDL lives here |
| `agent-assist/02-authentication.md` | Auth, roles, JWT, OTP, gate QR, order tokens |
| `agent-assist/03-go-backend-blueprint.md` | Any backend work — layout, layer rules, state machines, payments, jobs |
| `agent-assist/04-api-reference.md` | Any endpoint work — every route's contract |
| `agent-assist/05-flutter-app-blueprint.md` | Any Flutter work |
| `agent-assist/06-build-order.md` | Planning what to build next — milestones + standing rules |

Hard rules (from `06-build-order.md`):
1. Contract source of truth: `04-api-reference.md`. Schema source of truth: `01-database-schema.md`. Conflict with your judgment → the doc wins; flag the conflict, don't improvise.
2. Every money or state mutation: transaction + `SELECT ... FOR UPDATE` + idempotency per doc 03.
3. Historical display uses snapshot columns, never live joins (doc 01 §11.4).
4. Adding an endpoint/table/enum requires updating the matching doc in the same commit.
5. When stuck between two designs, pick the one already used elsewhere in the spec.
