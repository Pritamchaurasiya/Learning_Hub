FROM python:3.12-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Final runtime stage
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create non-root runtime user
RUN groupadd --system appuser && useradd --system --gid appuser --create-home appuser

# Copy installed python dependencies from builder
COPY --from=builder --chown=appuser:appuser /root/.local /home/appuser/.local
ENV PATH=/home/appuser/.local/bin:$PATH
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8000

COPY --chown=appuser:appuser . .

USER appuser

# Expose Daphne ASGI port
EXPOSE 8000

# Health check honoring runtime PORT
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f "http://localhost:${PORT:-8000}/api/v1/health/" || exit 1

# Start with Daphne ASGI server supporting both HTTP and WebSockets
CMD ["sh", "-c", "exec daphne -b 0.0.0.0 -p ${PORT:-8000} learninghub_server.asgi:application"]
