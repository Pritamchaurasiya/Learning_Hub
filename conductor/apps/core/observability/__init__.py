"""Core observability package for LearningHub Conductor."""

from .tracing import (
    ObservabilityService,
    Span,
    SpanKind,
    SpanStatus,
    DistributedTracingMiddleware,
    _trace_context,
    _span_context,
    _span_stack_context,
    TRACEPARENT_REGEX,
)
from .otel_integration import (
    OpenTelemetryConfig,
    OTEL_AVAILABLE,
)
from .sentry_integration import (
    SentryConfig,
    SENTRY_AVAILABLE,
)
from .metrics import (
    PROMETHEUS_AVAILABLE,
    # Cache metrics helpers
    record_cache_hit,
    record_cache_miss,
    record_cache_set,
    record_cache_delete,
    record_cache_error,
    update_cache_hit_rate,
    update_cache_size,
    # Database metrics helpers
    record_db_query,
    update_db_pool_metrics,
    # AI metrics helpers
    record_ai_request,
    record_ai_error,
    update_ai_circuit_breaker,
    # Business metrics helpers
    record_enrollment,
    record_course_completion,
    record_test_attempt,
    record_payment,
    update_active_users,
    # Periodic update
    update_all_metrics,
    # Metrics endpoint
    get_prometheus_metrics,
)

__all__ = [
    "ObservabilityService",
    "Span",
    "SpanKind",
    "SpanStatus",
    "DistributedTracingMiddleware",
    "_trace_context",
    "_span_context",
    "_span_stack_context",
    "TRACEPARENT_REGEX",
    "OpenTelemetryConfig",
    "OTEL_AVAILABLE",
    "SentryConfig",
    "SENTRY_AVAILABLE",
    "PROMETHEUS_AVAILABLE",
    "record_cache_hit",
    "record_cache_miss",
    "record_cache_set",
    "record_cache_delete",
    "record_cache_error",
    "update_cache_hit_rate",
    "update_cache_size",
    "record_db_query",
    "update_db_pool_metrics",
    "record_ai_request",
    "record_ai_error",
    "update_ai_circuit_breaker",
    "record_enrollment",
    "record_course_completion",
    "record_test_attempt",
    "record_payment",
    "update_active_users",
    "update_all_metrics",
    "get_prometheus_metrics",
]
