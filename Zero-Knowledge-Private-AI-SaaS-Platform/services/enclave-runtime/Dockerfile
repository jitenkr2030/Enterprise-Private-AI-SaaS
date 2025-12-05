# MPE Private-AI Enclave Runtime Dockerfile
# Multi-stage build for ARM64 (Nitro Enclaves) compatibility

# Builder stage
FROM rust:1.72 as builder

# Install build dependencies
RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Copy Cargo files
COPY Cargo.toml Cargo.lock ./

# Create src directory and dummy main.rs for dependency resolution
RUN mkdir src && echo 'fn main() { println!("dummy"); }' > src/main.rs

# Build dependencies
RUN cargo build --release && rm src/main.rs

# Copy source code
COPY src/ ./src/

# Build application
RUN cargo build --release

# Production stage - ARM64 for Nitro Enclaves
FROM --platform=linux/arm64 debian:12-slim as production

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    ca-certificates \
    libssl3 \
    libgcc-s1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r mpe && useradd -r -g mpe mpe

# Set working directory
WORKDIR /app

# Copy binary from builder
COPY --from=builder /app/target/release/enclave-runtime .

# Change ownership
RUN chown mpe:mpe enclave-runtime

# Switch to non-root user
USER mpe

# Set environment variables
ENV RUST_LOG=info
ENV ENCLAVE_MODE=production

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8001/health || exit 1

# Expose enclave port
EXPOSE 8001

# Run application
CMD ["./enclave-runtime"]
