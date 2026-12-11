.PHONY: build web go dev dev-demo test clean

BIN := displayctrlui

build: web go

web:
	cd web && pnpm install --frozen-lockfile && pnpm build
	touch web/dist/.gitkeep

go:
	go build -trimpath -ldflags="-s -w" -o $(BIN) .

# Backend on :8765 (real hardware) + Vite dev server on :5173 with /api proxied.
dev:
	@trap 'kill 0' EXIT; go run . & (cd web && pnpm dev)

# Same as dev but with an emulated AOC 22B1H — no hardware touched.
dev-demo:
	@trap 'kill 0' EXIT; go run . --demo & (cd web && pnpm dev)

test:
	go vet ./...
	go test -race ./...
	cd web && pnpm exec tsc -b && pnpm exec eslint src

clean:
	rm -rf $(BIN) web/dist
	mkdir -p web/dist && touch web/dist/.gitkeep
