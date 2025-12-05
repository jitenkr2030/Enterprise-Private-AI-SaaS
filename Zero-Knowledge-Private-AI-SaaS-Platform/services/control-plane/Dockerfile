# MPE Private-AI Control Plane Dockerfile
# Multi-stage build for production optimization

FROM python:3.11-slim as builder

# Install system dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Copy requirements and install Python dependencies
COPY requirements.txt .
RUN uv pip install --no-cache-dir --user -r requirements.txt

# Production stage
FROM python:3.11-slim as production

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /bin/bash mpe

# Create application directory
WORKDIR /app

# Copy Python packages from builder
COPY --from=builder /root/.local /home/mpe/.local

# Copy application code
COPY app/ ./app/
COPY requirements.txt ./

# Install only production dependencies
RUN uv pip install --no-cache-dir --user -r requirements.txt \
    && chown -R mpe:mpe /app /home/mpe/.local

# Switch to non-root user
USER mpe

# Set environment variables
ENV PYTHONPATH=/app
ENV PATH="/home/mpe/.local/bin:$PATH"

# Health check
HEALTHCHECK --interval=30s --timeout=30s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Expose port
EXPOSE 8000

# Run application
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
