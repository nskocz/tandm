# Tandm P2P Chat - Multi-language Build System

# Go binary settings
GO_BINARY=tandm
GO_MAIN=cmd/tandm/main.go
GO_BUILD_FLAGS=-ldflags="-s -w"

# C++ library settings
CPP_LIB_DIR=cpp
CPP_BUILD_DIR=cpp/build
CPP_LIB=libtandm-cpp.so

# Default target
.PHONY: all
all: cpp-lib go-app

# Build C++ library
.PHONY: cpp-lib
cpp-lib:
	@echo "Building C++ backend library..."
	@mkdir -p $(CPP_BUILD_DIR)
	cd $(CPP_BUILD_DIR) && cmake .. && make -j$(shell nproc 2>/dev/null || echo 4)

# Build Go application
.PHONY: go-app
go-app: cpp-lib
	@echo "Building Go application..."
	CGO_CFLAGS="-I./cpp/include" \
	CGO_LDFLAGS="-L./cpp/build -ltandm-cpp" \
	go build $(GO_BUILD_FLAGS) -o $(GO_BINARY) $(GO_MAIN)

# Clean build artifacts
.PHONY: clean
clean:
	@echo "Cleaning build artifacts..."
	rm -rf $(CPP_BUILD_DIR)
	rm -f $(GO_BINARY)
	go clean

# Install dependencies
.PHONY: deps
deps: cpp-deps go-deps

.PHONY: cpp-deps
cpp-deps:
	@echo "Installing C++ dependencies..."
	# Ubuntu/Debian
	if command -v apt-get >/dev/null 2>&1; then \
		sudo apt-get update && \
		sudo apt-get install -y cmake build-essential libssl-dev zlib1g-dev \
		libopencv-dev libavcodec-dev libavformat-dev libavutil-dev libswscale-dev; \
	fi
	# macOS
	if command -v brew >/dev/null 2>&1; then \
		brew install cmake openssl zlib opencv ffmpeg; \
	fi

.PHONY: go-deps
go-deps:
	@echo "Installing Go dependencies..."
	go mod tidy
	go mod download

# Development targets
.PHONY: dev
dev:
	@echo "Starting development server..."
	./$(GO_BINARY)

.PHONY: run
run: all dev

# Test targets
.PHONY: test
test: test-go test-cpp

.PHONY: test-go
test-go:
	@echo "Running Go tests..."
	go test -v ./...

.PHONY: test-cpp
test-cpp:
	@echo "Running C++ tests..."
	cd $(CPP_BUILD_DIR) && make test

# Build for different platforms
.PHONY: build-linux
build-linux: cpp-lib
	GOOS=linux GOARCH=amd64 CGO_ENABLED=1 \
	CGO_CFLAGS="-I./cpp/include" \
	CGO_LDFLAGS="-L./cpp/build -ltandm-cpp" \
	go build $(GO_BUILD_FLAGS) -o $(GO_BINARY)-linux $(GO_MAIN)

.PHONY: build-macos
build-macos: cpp-lib
	GOOS=darwin GOARCH=amd64 CGO_ENABLED=1 \
	CGO_CFLAGS="-I./cpp/include" \
	CGO_LDFLAGS="-L./cpp/build -ltandm-cpp" \
	go build $(GO_BUILD_FLAGS) -o $(GO_BINARY)-macos $(GO_MAIN)

.PHONY: build-windows
build-windows: cpp-lib
	GOOS=windows GOARCH=amd64 CGO_ENABLED=1 \
	CGO_CFLAGS="-I./cpp/include" \
	CGO_LDFLAGS="-L./cpp/build -ltandm-cpp" \
	go build $(GO_BUILD_FLAGS) -o $(GO_BINARY)-windows.exe $(GO_MAIN)

# Docker targets
.PHONY: docker-build
docker-build:
	docker build -t tandm:latest .

.PHONY: docker-run
docker-run:
	docker run -p 8080:8080 tandm:latest

# Install/Uninstall
.PHONY: install
install: all
	@echo "Installing tandm..."
	sudo cp $(GO_BINARY) /usr/local/bin/
	sudo cp $(CPP_BUILD_DIR)/$(CPP_LIB) /usr/local/lib/
	sudo ldconfig 2>/dev/null || true

.PHONY: uninstall
uninstall:
	@echo "Uninstalling tandm..."
	sudo rm -f /usr/local/bin/$(GO_BINARY)
	sudo rm -f /usr/local/lib/$(CPP_LIB)
	sudo ldconfig 2>/dev/null || true

# Help target
.PHONY: help
help:
	@echo "Tandm P2P Chat - Build System"
	@echo ""
	@echo "Available targets:"
	@echo "  all          - Build both C++ library and Go application (default)"
	@echo "  cpp-lib      - Build only the C++ backend library"
	@echo "  go-app       - Build only the Go application"
	@echo "  clean        - Clean all build artifacts"
	@echo "  deps         - Install all dependencies"
	@echo "  cpp-deps     - Install C++ dependencies"
	@echo "  go-deps      - Install Go dependencies"
	@echo "  run          - Build and run the application"
	@echo "  dev          - Start development server (requires build first)"
	@echo "  test         - Run all tests"
	@echo "  test-go      - Run Go tests"
	@echo "  test-cpp     - Run C++ tests"
	@echo "  build-linux  - Build for Linux"
	@echo "  build-macos  - Build for macOS"
	@echo "  build-windows- Build for Windows"
	@echo "  docker-build - Build Docker image"
	@echo "  docker-run   - Run Docker container"
	@echo "  install      - Install to system"
	@echo "  uninstall    - Uninstall from system"
	@echo "  help         - Show this help message"