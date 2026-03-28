SHELL := /bin/sh

.PHONY: install dev build test lint typecheck compose-up compose-down

install:
	pnpm install

dev:
	pnpm dev

build:
	pnpm build

test:
	pnpm test

lint:
	pnpm lint

typecheck:
	pnpm typecheck

compose-up:
	docker compose up --build

compose-down:
	docker compose down -v
