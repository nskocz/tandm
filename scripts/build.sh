#!/bin/bash
set -e

# Tandm P2P Chat - Build Script
# This script handles the complete build process for the multi-language project

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CPP_DIR="$PROJECT_ROOT/cpp"
BUILD_DIR="$CPP_DIR/build"

echo "🚀 Building Tandm P2P Chat Application"
echo "Project root: $PROJECT_ROOT"

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to install dependencies on different platforms
install_dependencies() {
    echo "📦 Checking and installing dependencies..."
    
    if [[ "$OSTYPE" == "linux-gnu"* ]]; then
        # Linux
        if command_exists apt-get; then
            echo "Installing dependencies on Ubuntu/Debian..."
            sudo apt-get update
            sudo apt-get install -y cmake build-essential libssl-dev zlib1g-dev \
                pkg-config libopencv-dev libavcodec-dev libavformat-dev \
                libavutil-dev libswscale-dev
        elif command_exists yum; then
            echo "Installing dependencies on RHEL/CentOS..."
            sudo yum groupinstall -y "Development Tools"
            sudo yum install -y cmake openssl-devel zlib-devel pkgconfig \
                opencv-devel ffmpeg-devel
        elif command_exists pacman; then
            echo "Installing dependencies on Arch Linux..."
            sudo pacman -S --noconfirm cmake gcc openssl zlib pkg-config \
                opencv ffmpeg
        fi
    elif [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        if command_exists brew; then
            echo "Installing dependencies on macOS..."
            brew install cmake openssl zlib pkg-config opencv ffmpeg
        else
            echo "❌ Homebrew not found. Please install Homebrew first."
            exit 1
        fi
    elif [[ "$OSTYPE" == "cygwin" ]] || [[ "$OSTYPE" == "msys" ]]; then
        # Windows
        echo "Windows detected. Make sure you have vcpkg installed for C++ dependencies."
    fi
    
    # Check Go installation
    if ! command_exists go; then
        echo "❌ Go is not installed. Please install Go from https://golang.org/dl/"
        exit 1
    fi
    
    echo "✅ Dependencies check completed"
}

# Function to build C++ library
build_cpp_library() {
    echo "🔨 Building C++ backend library..."
    
    # Create build directory
    mkdir -p "$BUILD_DIR"
    
    cd "$BUILD_DIR"
    
    # Configure with CMake
    if [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS specific configuration
        cmake .. \
            -DCMAKE_BUILD_TYPE=Release \
            -DOPENSSL_ROOT_DIR=$(brew --prefix openssl) \
            -DOPENSSL_LIBRARIES=$(brew --prefix openssl)/lib
    else
        cmake .. -DCMAKE_BUILD_TYPE=Release
    fi
    
    # Build with make
    make -j$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)
    
    echo "✅ C++ library built successfully"
}

# Function to build Go application
build_go_application() {
    echo "🔨 Building Go application..."
    
    cd "$PROJECT_ROOT"
    
    # Set CGO flags for linking with C++ library
    export CGO_CFLAGS="-I$CPP_DIR/include"
    export CGO_LDFLAGS="-L$BUILD_DIR -ltandm-cpp"
    
    # Update Go modules
    go mod tidy
    
    # Build the application
    go build -ldflags="-s -w" -o tandm cmd/tandm/main.go
    
    echo "✅ Go application built successfully"
}

# Function to run tests
run_tests() {
    echo "🧪 Running tests..."
    
    # Run Go tests
    echo "Running Go tests..."
    cd "$PROJECT_ROOT"
    go test -v ./...
    
    # Run C++ tests (if available)
    if [ -f "$BUILD_DIR/Makefile" ] && grep -q "test" "$BUILD_DIR/Makefile"; then
        echo "Running C++ tests..."
        cd "$BUILD_DIR"
        make test
    fi
    
    echo "✅ Tests completed"
}

# Function to create distribution package
create_distribution() {
    echo "📦 Creating distribution package..."
    
    DIST_DIR="$PROJECT_ROOT/dist"
    VERSION=$(git describe --tags --always 2>/dev/null || echo "dev")
    PACKAGE_NAME="tandm-$VERSION-$(uname -s)-$(uname -m)"
    
    mkdir -p "$DIST_DIR/$PACKAGE_NAME"
    
    # Copy binary and libraries
    cp "$PROJECT_ROOT/tandm" "$DIST_DIR/$PACKAGE_NAME/"
    cp "$BUILD_DIR/libtandm-cpp.so" "$DIST_DIR/$PACKAGE_NAME/" 2>/dev/null || \
    cp "$BUILD_DIR/libtandm-cpp.dylib" "$DIST_DIR/$PACKAGE_NAME/" 2>/dev/null || true
    
    # Copy web assets
    cp -r "$PROJECT_ROOT/web/static" "$DIST_DIR/$PACKAGE_NAME/"
    
    # Copy documentation
    cp "$PROJECT_ROOT/README.md" "$DIST_DIR/$PACKAGE_NAME/" 2>/dev/null || true
    cp "$PROJECT_ROOT/CLAUDE.md" "$DIST_DIR/$PACKAGE_NAME/" 2>/dev/null || true
    
    # Create startup script
    cat > "$DIST_DIR/$PACKAGE_NAME/start.sh" << 'EOF'
#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
export LD_LIBRARY_PATH="$SCRIPT_DIR:$LD_LIBRARY_PATH"
export DYLD_LIBRARY_PATH="$SCRIPT_DIR:$DYLD_LIBRARY_PATH"
./tandm
EOF
    chmod +x "$DIST_DIR/$PACKAGE_NAME/start.sh"
    
    # Create archive
    cd "$DIST_DIR"
    tar -czf "$PACKAGE_NAME.tar.gz" "$PACKAGE_NAME"
    
    echo "✅ Distribution package created: $DIST_DIR/$PACKAGE_NAME.tar.gz"
}

# Main execution
main() {
    case "${1:-build}" in
        deps|dependencies)
            install_dependencies
            ;;
        cpp)
            build_cpp_library
            ;;
        go)
            build_go_application
            ;;
        test)
            run_tests
            ;;
        dist|distribution)
            build_cpp_library
            build_go_application
            create_distribution
            ;;
        clean)
            echo "🧹 Cleaning build artifacts..."
            rm -rf "$BUILD_DIR"
            rm -f "$PROJECT_ROOT/tandm"
            rm -rf "$PROJECT_ROOT/dist"
            cd "$PROJECT_ROOT" && go clean
            echo "✅ Clean completed"
            ;;
        all|build|"")
            install_dependencies
            build_cpp_library
            build_go_application
            echo "🎉 Build completed successfully!"
            echo "Run './tandm' to start the application"
            ;;
        *)
            echo "Usage: $0 [deps|cpp|go|test|dist|clean|all]"
            echo ""
            echo "Commands:"
            echo "  deps  - Install dependencies"
            echo "  cpp   - Build C++ library only"
            echo "  go    - Build Go application only"
            echo "  test  - Run tests"
            echo "  dist  - Create distribution package"
            echo "  clean - Clean build artifacts"
            echo "  all   - Full build (default)"
            exit 1
            ;;
    esac
}

main "$@"