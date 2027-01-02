FROM python:3.12-slim

# Create non-root user for security
RUN addgroup --system appgroup && adduser --system appuser --ingroup appgroup

WORKDIR /app

# Install dependencies first (better layer caching)
COPY requirements/ ./requirements/
RUN pip install --no-cache-dir -r requirements/production.txt && \
    rm -rf /root/.cache/pip

# Copy app code
COPY --chown=appuser:appgroup . .

RUN install -d -o appuser -g appgroup /app/logs /app/staticfiles && \
    install -o appuser -g appgroup -m 600 /dev/null /app/django.log
USER appuser

# Build without runtime credentials. Fail the image if the auth assets are absent.
RUN SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(64))')" \
    python manage.py collectstatic --settings=config.settings.base --noinput && \
    test -s staticfiles/css/account.css && test -s staticfiles/js/account.js

ENV DJANGO_SETTINGS_MODULE=config.settings.production

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD ["python", "scripts/check-ready.py"]

CMD ["gunicorn", "config.wsgi:application", "--config", "gunicorn_config.py"]
