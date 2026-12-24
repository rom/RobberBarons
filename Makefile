# Robber Barons - build, test and packaging.
# The arcade launcher builds games with `make build` and installs bin/robberbarons.

BINARY     := robberbarons
PKG        := ./cmd/robberbarons
BIN_DIR    := bin
DIST_DIR   := dist
VERSION    ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
GO         ?= go
GOFLAGS    ?=
LDFLAGS    := -s -w -X main.version=$(VERSION)
GOOS       ?= $(shell $(GO) env GOOS)
GOARCH     ?= $(shell $(GO) env GOARCH)
ARGS       ?=
CERT_DIR   ?= tls
CERT_NAMES ?=
STAGE      := $(DIST_DIR)/$(BINARY)-$(VERSION)-$(GOOS)-$(GOARCH)

export CGO_ENABLED := 0

.PHONY: all build run test test-race vet fmt fmt-check lint check clean install uninstall \
        certs-selfsigned dist help

all: check build

help: ## show this help
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z_-]+:.*## /{printf "  %-17s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

build: ## build bin/robberbarons (static, trimmed, version stamped)
	@mkdir -p $(BIN_DIR)
	$(GO) build $(GOFLAGS) -trimpath -ldflags "$(LDFLAGS)" -o $(BIN_DIR)/$(BINARY) $(PKG)
	@echo "built $(BIN_DIR)/$(BINARY) $(VERSION) ($(GOOS)/$(GOARCH))"

run: build ## build and run locally (ARGS="-port 9000 -web-dir web")
	./$(BIN_DIR)/$(BINARY) -data-dir ./data $(ARGS)

test: ## run the unit tests
	$(GO) test $(GOFLAGS) ./...

test-race: ## run the unit tests with the race detector (needs cgo)
	CGO_ENABLED=1 $(GO) test -race ./...

vet: ## go vet
	$(GO) vet ./...

fmt: ## format the Go code
	gofmt -s -w cmd internal web/embed.go

fmt-check: ## fail if the Go code is not formatted
	@out=$$(gofmt -s -l cmd internal web/embed.go); if [ -n "$$out" ]; then echo "not formatted:"; echo "$$out"; exit 1; fi

lint: ## bash -n and shellcheck (if installed) on all scripts
	@for f in scripts/*.sh deploy/selinux/build.sh; do bash -n "$$f" || exit 1; done
	@if command -v shellcheck >/dev/null; then shellcheck scripts/*.sh deploy/selinux/build.sh; else echo "shellcheck not installed, skipped"; fi

check: fmt-check vet test ## formatting, vet and tests

clean: ## remove build output
	rm -rf ./$(BIN_DIR) ./$(DIST_DIR)

install: build ## install as a hardened systemd service (needs root)
	sudo scripts/install.sh -b $(BIN_DIR)/$(BINARY)

uninstall: ## remove the service (keeps configuration and data)
	sudo scripts/uninstall.sh

certs-selfsigned: ## local CA + certificate in $(CERT_DIR) (CERT_NAMES="-n game.lan -i 192.168.1.10")
	scripts/gen-selfsigned.sh -o $(CERT_DIR) $(CERT_NAMES)

dist: build ## release tarball + checksum in dist/
	@mkdir -p $(STAGE)
	cp $(BIN_DIR)/$(BINARY) $(STAGE)/
	cp -r configs deploy scripts $(STAGE)/
	@mkdir -p $(STAGE)/docs
	cp -r docs/. $(STAGE)/docs/
	-cp README.md LICENSE $(STAGE)/
	tar -C $(DIST_DIR) -czf $(STAGE).tar.gz $(notdir $(STAGE))
	cd $(DIST_DIR) && sha256sum $(notdir $(STAGE)).tar.gz > $(notdir $(STAGE)).tar.gz.sha256
	rm -r ./$(STAGE)
	@echo "created $(STAGE).tar.gz"
