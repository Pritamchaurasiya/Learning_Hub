"""
Prometheus Metrics for Application Monitoring

Provides custom metrics for cache, database, AI services, and business metrics.
Integrates with django-prometheus and exposes metrics at /health/metrics/
"""

import logging
from functools import wraps
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

# Try to import prometheus_client - graceful degradation if not installed
try:
    from prometheus_client import Counter, Histogram, Gauge, CollectorRegistry, generate_latest, REGISTRY
    PROMETHEUS_AVAILABLE = True
except ImportError:
    PROMETHEUS_AVAILABLE = False
    logger.warning("prometheus_client not installed. Run: pip install prometheus_client")

    # Mock classes for when prometheus is not available
    class _MockMetric:
        def __init__(self, *args, **kwargs):
            pass
        def labels(self, *args, **kwargs):
            return self
        def inc(self, *args, **kwargs):
            pass
        def observe(self, *args, **kwargs):
            pass
        def set(self, *args, **kwargs):
            pass
        def time(self):
            return self
        def __enter__(self):
            return self
        def __exit__(self, *args, **kwargs):
            pass

    Counter = Histogram = Gauge = _MockMetric
    REGISTRY = None


# =============================================================================
# METRICS CREATION - Use try/except to avoid duplicates on module reload
# =============================================================================

def _safe_create(cls, name, *args, **kwargs):
    """Safely create a metric, returning existing one if it exists."""
    if not PROMETHEUS_AVAILABLE:
        return None
    try:
        return cls(name, *args, **kwargs)
    except ValueError:
        # Metric already exists, try to get it from registry
        try:
            for collector in REGISTRY._collector_to_names:
                if name in REGISTRY._collector_to_names[collector]:
                    return collector
        except Exception:
            pass
        return None


# =============================================================================
# CACHE METRICS
# =============================================================================

# Cache hit/miss counters
cache_hits_total = _safe_create(Counter, 'learninghub_cache_hits_total',
    'Total number of cache hits',
    ['cache_layer']  # 'l1' (local), 'l2' (redis)
)

cache_misses_total = _safe_create(Counter, 'learninghub_cache_misses_total',
    'Total number of cache misses',
    ['cache_layer']  # 'l1' (local), 'l2' (redis)
)

cache_sets_total = _safe_create(Counter, 'learninghub_cache_sets_total',
    'Total number of cache set operations',
    ['cache_layer']
)

cache_deletes_total = _safe_create(Counter, 'learninghub_cache_deletes_total',
    'Total number of cache delete operations',
    ['cache_layer']
)

cache_errors_total = _safe_create(Counter, 'learninghub_cache_errors_total',
    'Total number of cache errors',
    ['cache_layer', 'operation']
)

# Cache hit rate gauge (computed)
cache_hit_rate = _safe_create(Gauge, 'learninghub_cache_hit_rate',
    'Cache hit rate percentage',
    ['cache_layer']
)

# Cache size gauge
cache_size = _safe_create(Gauge, 'learninghub_cache_size',
    'Number of entries in local cache'
)


# =============================================================================
# DATABASE METRICS
# =============================================================================

# Database query duration
db_query_duration = _safe_create(Histogram, 'learninghub_database_query_duration_seconds',
    'Database query duration in seconds',
    ['query_type'],  # 'select', 'insert', 'update', 'delete'
    buckets=(0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0)
)

# Database query total
db_queries_total = _safe_create(Counter, 'learninghub_database_queries_total',
    'Total number of database queries',
    ['query_type', 'status']  # status: 'success', 'error'
)

# Database connection pool
db_connection_pool_size = _safe_create(Gauge, 'learninghub_database_connection_pool_size',
    'Current database connection pool size'
)

db_connection_pool_available = _safe_create(Gauge, 'learninghub_database_connection_pool_available',
    'Available connections in pool'
)


# =============================================================================
# AI SERVICE METRICS
# =============================================================================

# AI request duration
ai_request_duration = _safe_create(Histogram, 'learninghub_ai_request_duration_seconds',
    'AI service request duration in seconds',
    ['model', 'operation'],
    buckets=(0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 25.0, 50.0, 100.0)
)

# AI tokens consumed
ai_tokens_total = _safe_create(Counter, 'learninghub_ai_tokens_total',
    'Total AI tokens consumed',
    ['model', 'token_type']  # token_type: 'input', 'output'
)

# AI errors
ai_errors_total = _safe_create(Counter, 'learninghub_ai_errors_total',
    'Total AI service errors',
    ['model', 'error_type']
)

# AI circuit breaker state
ai_circuit_breaker_state = _safe_create(Gauge, 'learninghub_ai_circuit_breaker_state',
    'AI circuit breaker state (0=closed, 1=open)',
    ['model']
)


# =============================================================================
# BUSINESS METRICS
# =============================================================================

# Active users
active_users = _safe_create(Gauge, 'learninghub_active_users',
    'Number of active users',
    ['period']  # 'daily', 'weekly', 'monthly'
)

# Course enrollments
course_enrollments_total = _safe_create(Counter, 'learninghub_course_enrollments_total',
    'Total course enrollments',
    ['course_type']  # 'free', 'paid'
)

# Course completions
course_completions_total = _safe_create(Counter, 'learninghub_course_completions_total',
    'Total course completions',
    ['course_id']
)

# Test attempts
test_attempts_total = _safe_create(Counter, 'learninghub_test_attempts_total',
    'Total test attempts',
    ['test_mode', 'result']  # result: 'passed', 'failed'
)

# Payments
payments_total = _safe_create(Counter, 'learninghub_payments_total',
    'Total payments processed',
    ['payment_type', 'status']  # status: 'success', 'failed', 'refunded'
)


# =============================================================================
# CACHE INSTRUMENTATION HELPERS
# =============================================================================

def record_cache_hit(layer='l2'):
    """Record a cache hit."""
    if PROMETHEUS_AVAILABLE and cache_hits_total:
        cache_hits_total.labels(cache_layer=layer).inc()

def record_cache_miss(layer='l2'):
    """Record a cache miss."""
    if PROMETHEUS_AVAILABLE and cache_misses_total:
        cache_misses_total.labels(cache_layer=layer).inc()

def record_cache_set(layer='l2'):
    """Record a cache set operation."""
    if PROMETHEUS_AVAILABLE and cache_sets_total:
        cache_sets_total.labels(cache_layer=layer).inc()

def record_cache_delete(layer='l2'):
    """Record a cache delete operation."""
    if PROMETHEUS_AVAILABLE and cache_deletes_total:
        cache_deletes_total.labels(cache_layer=layer).inc()

def record_cache_error(layer='l2', operation='unknown'):
    """Record a cache error."""
    if PROMETHEUS_AVAILABLE and cache_errors_total:
        cache_errors_total.labels(cache_layer=layer, operation=operation).inc()

def update_cache_hit_rate(layer='l2'):
    """Update cache hit rate gauge from CacheService stats."""
    if not PROMETHEUS_AVAILABLE or not cache_hit_rate:
        return
    try:
        from apps.core.cache_service import CacheService
        stats = CacheService.get_stats()
        # Calculate overall hit rate from stats
        total = stats['hits'] + stats['misses']
        if total > 0:
            hit_rate = (stats['hits'] / total) * 100
            cache_hit_rate.labels(cache_layer=layer).set(hit_rate)
    except Exception as e:
        logger.debug(f"Could not update cache hit rate: {e}")

def update_cache_size():
    """Update local cache size gauge."""
    if not PROMETHEUS_AVAILABLE or not cache_size:
        return
    try:
        from apps.core.cache_service import CacheService
        stats = CacheService.get_stats()
        cache_size.set(stats.get('l1_cache_size', 0))
    except Exception as e:
        logger.debug(f"Could not update cache size: {e}")


# =============================================================================
# DATABASE INSTRUMENTATION HELPERS
# =============================================================================

def record_db_query(query_type: str, duration: float, success: bool = True):
    """Record a database query."""
    if not PROMETHEUS_AVAILABLE or not db_query_duration:
        return
    db_query_duration.labels(query_type=query_type).observe(duration)
    if db_queries_total:
        db_queries_total.labels(
            query_type=query_type,
            status='success' if success else 'error'
        ).inc()

def update_db_pool_metrics(size: int, available: int):
    """Update database connection pool metrics."""
    if not PROMETHEUS_AVAILABLE:
        return
    if db_connection_pool_size:
        db_connection_pool_size.set(size)
    if db_connection_pool_available:
        db_connection_pool_available.set(available)


# =============================================================================
# AI INSTRUMENTATION HELPERS
# =============================================================================

def record_ai_request(model: str, operation: str, duration: float, 
                     input_tokens: int = 0, output_tokens: int = 0):
    """Record an AI service request."""
    if not PROMETHEUS_AVAILABLE:
        return
    if ai_request_duration:
        ai_request_duration.labels(model=model, operation=operation).observe(duration)
    if ai_tokens_total and input_tokens:
        ai_tokens_total.labels(model=model, token_type='input').inc(input_tokens)
    if ai_tokens_total and output_tokens:
        ai_tokens_total.labels(model=model, token_type='output').inc(output_tokens)

def record_ai_error(model: str, error_type: str):
    """Record an AI service error."""
    if not PROMETHEUS_AVAILABLE or not ai_errors_total:
        return
    ai_errors_total.labels(model=model, error_type=error_type).inc()

def update_ai_circuit_breaker(model: str, is_open: bool):
    """Update AI circuit breaker state."""
    if not PROMETHEUS_AVAILABLE or not ai_circuit_breaker_state:
        return
    ai_circuit_breaker_state.labels(model=model).set(1 if is_open else 0)


# =============================================================================
# BUSINESS METRICS HELPERS
# =============================================================================

def record_enrollment(course_type: str = 'free'):
    """Record a course enrollment."""
    if PROMETHEUS_AVAILABLE and course_enrollments_total:
        course_enrollments_total.labels(course_type=course_type).inc()

def record_course_completion(course_id: str):
    """Record a course completion."""
    if PROMETHEUS_AVAILABLE and course_completions_total:
        course_completions_total.labels(course_id=course_id).inc()

def record_test_attempt(test_mode: str, result: str):
    """Record a test attempt."""
    if PROMETHEUS_AVAILABLE and test_attempts_total:
        test_attempts_total.labels(test_mode=test_mode, result=result).inc()

def record_payment(payment_type: str, status: str):
    """Record a payment."""
    if PROMETHEUS_AVAILABLE and payments_total:
        payments_total.labels(payment_type=payment_type, status=status).inc()

def update_active_users(daily: int = 0, weekly: int = 0, monthly: int = 0):
    """Update active users gauges."""
    if not PROMETHEUS_AVAILABLE or not active_users:
        return
    if daily:
        active_users.labels(period='daily').set(daily)
    if weekly:
        active_users.labels(period='weekly').set(weekly)
    if monthly:
        active_users.labels(period='monthly').set(monthly)


# =============================================================================
# MIDDLEWARE INTEGRATION
# =============================================================================

class MetricsMiddleware:
    """
    Middleware to collect HTTP metrics.
    Should be added early in MIDDLEWARE stack.
    """
    
    def __init__(self, get_response):
        self.get_response = get_response
    
    def __call__(self, request):
        import time
        start_time = time.time()
        
        response = self.get_response(request)
        
        # Record request duration
        if PROMETHEUS_AVAILABLE:
            duration = time.time() - start_time
            # We could add HTTP request metrics here if needed
            # http_request_duration.labels(
            #     method=request.method,
            #     path=request.path,
            #     status=response.status_code
            # ).observe(duration)
        
        return response


# =============================================================================
# PERIODIC METRICS UPDATE TASK
# =============================================================================

def update_all_metrics():
    """
    Update all gauges from current system state.
    Should be called periodically via Celery beat.
    """
    if not PROMETHEUS_AVAILABLE:
        return
    
    # Update cache metrics
    update_cache_hit_rate('l1')
    update_cache_hit_rate('l2')
    update_cache_size()
    
    # Update database pool metrics (if available)
    try:
        from django.db import connection
        # Note: Django doesn't expose pool size directly
        # This would need custom pool implementation
    except Exception:
        pass
    
    # Update active users
    try:
        from apps.users.models import User
        from django.utils import timezone
        from datetime import timedelta
        
        now = timezone.now()
        daily = User.objects.filter(last_login__date=now.date()).count()
        weekly = User.objects.filter(last_login__gte=now - timedelta(days=7)).count()
        monthly = User.objects.filter(last_login__gte=now - timedelta(days=30)).count()
        
        update_active_users(daily=daily, weekly=weekly, monthly=monthly)
    except Exception:
        pass
    
    logger.debug("Periodic metrics update completed")


# =============================================================================
# METRICS ENDPOINT HELPER
# =============================================================================

def get_prometheus_metrics():
    """Generate Prometheus metrics output."""
    if not PROMETHEUS_AVAILABLE:
        return b"# Prometheus client not available\n"
    
    from prometheus_client import generate_latest, CONTENT_TYPE_LATEST
    return generate_latest()