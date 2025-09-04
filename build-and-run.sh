#!/bin/bash
set -e

# Tandm P2P Chat - Build and Run Script
# This script builds all components and starts the application

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CPP_DIR="$PROJECT_ROOT/cpp"
BUILD_DIR="$CPP_DIR/build"

echo "🚀 Tandm P2P Chat - Build and Run"
echo "=================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to kill existing tandm processes
cleanup_existing() {
    print_status "Cleaning up existing tandm processes..."
    pkill -f "./tandm" 2>/dev/null || true
    pkill -f "tandm" 2>/dev/null || true
    sleep 1
}

# Function to check dependencies
check_dependencies() {
    print_status "Checking dependencies..."
    
    local missing_deps=()
    
    # Check Go
    if ! command_exists go; then
        missing_deps+=("go")
    fi
    
    # Check CMake
    if ! command_exists cmake; then
        missing_deps+=("cmake")
    fi
    
    # Check make
    if ! command_exists make; then
        missing_deps+=("make")
    fi
    
    # Check C++ compiler
    if ! command_exists g++ && ! command_exists clang++; then
        missing_deps+=("g++/clang++")
    fi
    
    if [ ${#missing_deps[@]} -ne 0 ]; then
        print_error "Missing dependencies: ${missing_deps[*]}"
        print_status "Please install missing dependencies:"
        
        if [[ "$OSTYPE" == "darwin"* ]]; then
            echo "  brew install go cmake"
        elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
            echo "  sudo apt-get install golang-go cmake build-essential"
        fi
        
        exit 1
    fi
    
    print_success "All dependencies found"
}

# Function to install system dependencies
install_system_deps() {
    print_status "Installing system dependencies..."
    
    if [[ "$OSTYPE" == "linux-gnu"* ]]; then
        if command_exists apt-get; then
            print_status "Installing Ubuntu/Debian dependencies..."
            sudo apt-get update -qq
            sudo apt-get install -y -qq \
                libssl-dev \
                zlib1g-dev \
                pkg-config \
                libopencv-dev \
                libavcodec-dev \
                libavformat-dev \
                libavutil-dev \
                libswscale-dev 2>/dev/null || print_warning "Some optional dependencies could not be installed"
        fi
    elif [[ "$OSTYPE" == "darwin"* ]]; then
        if command_exists brew; then
            print_status "Installing macOS dependencies..."
            brew install openssl zlib pkg-config opencv ffmpeg 2>/dev/null || print_warning "Some optional dependencies could not be installed"
        fi
    fi
    
    print_success "System dependencies installed"
}

# Function to build C++ library
build_cpp_library() {
    print_status "Building C++ backend library..."
    
    # Create build directory
    mkdir -p "$BUILD_DIR"
    cd "$BUILD_DIR"
    
    # Configure with CMake
    if [[ "$OSTYPE" == "darwin"* ]] && command_exists brew; then
        # macOS with Homebrew
        cmake .. \
            -DCMAKE_BUILD_TYPE=Release \
            -DOPENSSL_ROOT_DIR="$(brew --prefix openssl)" \
            -DOPENSSL_LIBRARIES="$(brew --prefix openssl)/lib" 2>/dev/null || \
        cmake .. -DCMAKE_BUILD_TYPE=Release
    else
        cmake .. -DCMAKE_BUILD_TYPE=Release
    fi
    
    # Build with appropriate number of jobs
    local jobs=$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)
    make -j$jobs
    
    print_success "C++ library built successfully"
}

# Function to update Go modules
update_go_modules() {
    print_status "Updating Go modules..."
    
    cd "$PROJECT_ROOT"
    
    # Initialize go.mod if it doesn't exist or update it
    go mod tidy 2>/dev/null || {
        go mod init tandm
        go mod tidy
    }
    
    print_success "Go modules updated"
}

# Function to build Go application
build_go_application() {
    print_status "Building Go application..."
    
    cd "$PROJECT_ROOT"
    
    # Set CGO flags for linking with C++ library
    export CGO_CFLAGS="-I$CPP_DIR/include"
    export CGO_LDFLAGS="-L$BUILD_DIR -ltandm-cpp"
    export CGO_ENABLED=1
    
    # Try to build with C++ integration first
    if [ -f "$BUILD_DIR/libtandm-cpp.so" ] || [ -f "$BUILD_DIR/libtandm-cpp.dylib" ]; then
        print_status "Building with C++ backend integration..."
        go build -ldflags="-s -w" -o tandm cmd/tandm/main.go 2>/dev/null || {
            print_warning "C++ integration build failed, falling back to original main.go..."
            go build -ldflags="-s -w" -o tandm main.go
        }
    else
        print_warning "C++ library not found, building with original main.go..."
        go build -ldflags="-s -w" -o tandm main.go
    fi
    
    print_success "Go application built successfully"
}

# Function to start the application
start_application() {
    print_status "Starting Tandm P2P Chat..."
    
    cd "$PROJECT_ROOT"
    
    # Set library path for runtime linking
    if [[ "$OSTYPE" == "darwin"* ]]; then
        export DYLD_LIBRARY_PATH="$BUILD_DIR:$DYLD_LIBRARY_PATH"
    else
        export LD_LIBRARY_PATH="$BUILD_DIR:$LD_LIBRARY_PATH"
    fi
    
    # Set static directory path
    export STATIC_DIR="./web/static"
    
    print_success "Application starting..."
    print_status "Press Ctrl+C to stop the server"
    echo ""
    
    # Start the application
    ./tandm
}

# Function to run quick health check
health_check() {
    print_status "Performing health check..."
    
    if [ -f "$PROJECT_ROOT/tandm" ]; then
        print_success "Binary exists"
    else
        print_error "Binary not found"
        return 1
    fi
    
    if [ -d "$PROJECT_ROOT/web/static" ]; then
        print_success "Static files found"
    else
        print_warning "Static files directory not found"
    fi
    
    print_success "Health check passed"
}

# Main execution
main() {
    case "${1:-run}" in
        deps|dependencies)
            check_dependencies
            install_system_deps
            ;;
        build)
            cleanup_existing
            check_dependencies
            install_system_deps
            build_cpp_library
            update_go_modules
            build_go_application
            health_check
            print_success "Build completed! Run './build-and-run.sh run' to start"
            ;;
        clean)
            print_status "Cleaning build artifacts..."
            cleanup_existing
            rm -rf "$BUILD_DIR"
            rm -f "$PROJECT_ROOT/tandm"
            cd "$PROJECT_ROOT" && go clean 2>/dev/null || true
            print_success "Clean completed"
            ;;
        run|start|"")
            cleanup_existing
            check_dependencies
            install_system_deps
            build_cpp_library
            update_go_modules
            build_go_application
            health_check
            start_application
            ;;
        quick)
            # Quick run without dependency checks (assumes everything is installed)
            cleanup_existing
            build_cpp_library
            update_go_modules
            build_go_application
            start_application
            ;;
        help|--help|-h)
            echo "Tandm P2P Chat - Build and Run Script"
            echo ""
            echo "Usage: $0 [command]"
            echo ""
            echo "Commands:"
            echo "  run, start     - Build all components and start application (default)"
            echo "  build          - Build all components but don't start"
            echo "  quick          - Quick build and run (skip dependency checks)"
            echo "  deps           - Install dependencies only"
            echo "  clean          - Clean all build artifacts"
            echo "  help           - Show this help message"
            echo ""
            echo "Examples:"
            echo "  $0              # Build and run (default)"
            echo "  $0 run          # Same as above"
            echo "  $0 build        # Build only"
            echo "  $0 quick        # Fast build and run"
            echo "  $0 clean        # Clean everything"
            exit 0
            ;;
        *)
            print_error "Unknown command: $1"
            print_status "Run '$0 help' for available commands"
            exit 1
            ;;
    esac
}

# Trap Ctrl+C to cleanup
trap 'echo -e "\n${YELLOW}[INFO]${NC} Shutting down..."; cleanup_existing; exit 0' INT

main "$@"