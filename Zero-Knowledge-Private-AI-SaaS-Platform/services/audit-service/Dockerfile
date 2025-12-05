echo "# Creating final Dockerfiles..." && cat > /workspace/services/inference-server/Dockerfile << 'EOF'
# MPE Private-AI Inference Server Dockerfile
FROM python:3.11-slim as production
RUN apt-get update && apt-get install -y libpq5 curl ca-certificates
WORKDIR /app
COPY requirements.txt ./
RUN uv pip install --no-cache-dir -r requirements.txt
COPY app/ ./app/
EXPOSE 8002
CMD ["python", "-m", "uvicorn", "app.server:app", "--host", "0.0.0.0", "--port", "8002"]
