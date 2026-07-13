export CC_DATABASE_URL ?= postgres://vitbuddy:vitbuddy@localhost:5432/vitbuddy?sslmode=disable

.PHONY: run up down migrate-up migrate-down test lint keys create-admin

up:
	docker compose up -d --wait

down:
	docker compose down

run: up
	go run ./cmd/server serve

migrate-up:
	go run ./cmd/server migrate up

migrate-down:
	go run ./cmd/server migrate down

test: up
	go test ./...

lint:
	go vet ./...

keys:
	go run ./cmd/server genkeys

create-admin:
	go run ./cmd/server create-admin --email=$(email)
