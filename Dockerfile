# Multi-stage build for Tandm P2P Chat
FROM ubuntu:22.04 as builder

# Install build dependencies
RUN apt-get update && apt-get install -y \
    build-essential \
    cmake \
    pkg-config \
    libssl-dev \
    zlib1g-dev \
    libopencv-dev \
    libavcodec-dev \
    libavformat-dev \
    libavutil-dev \
    libswscale-dev \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Install Go
RUN wget https://go.dev/dl/go1.21.0.linux-amd64.tar.gz && \
    tar -C /usr/local -xzf go1.21.0.linux-amd64.tar.gz && \
    rm go1.21.0.linux-amd64.tar.gz

ENV PATH="/usr/local/go/bin:${PATH}"

# Set working directory
WORKDIR /app

# Copy source code
COPY . .

# Build C++ library
WORKDIR /app/cpp
RUN mkdir -p build && cd build && \
    cmake .. -DCMAKE_BUILD_TYPE=Release && \
    make -j$(nproc)

# Build Go application
WORKDIR /app
RUN CGO_CFLAGS="-I./cpp/include" \
    CGO_LDFLAGS="-L./cpp/build -ltandm-cpp" \
    go build -ldflags="-s -w" -o tandm cmd/tandm/main.go

# Runtime stage
FROM ubuntu:22.04

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    libssl3 \
    zlib1g \
    libopencv-core4.5d \
    libavcodec58 \
    libavformat58 \
    libavutil56 \
    libswscale5 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN groupadd -r tandm && useradd -r -g tandm tandm

# Set working directory
WORKDIR /app

# Copy built application and library
COPY --from=builder /app/tandm /app/
COPY --from=builder /app/cpp/build/libtandm-cpp.so /usr/local/lib/
COPY --from=builder /app/web/static /app/web/static

# Update library cache
RUN ldconfig

# Change ownership
RUN chown -R tandm:tandm /app

# Switch to non-root user
USER tandm

# Expose port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8080/health || exit 1

# Set environment variables
ENV STATIC_DIR=/app/web/static
ENV PORT=:8080

# Start the application
CMD ["./tandm"]