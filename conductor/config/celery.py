"""
Celery configuration for Learning Hub Backend.
"""

import os

from celery import Celery

# Set default Django settings
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.development")

app = Celery("learning_hub")

# Load config from Django settings
app.config_from_object("django.conf:settings", namespace="CELERY")

# Auto-discover tasks in all registered apps
app.autodiscover_tasks()

# Celery configuration
app.conf.update(
    # Broker settings
    broker_connection_retry_on_startup=True,
    # Task settings
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    # Task execution
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    # Task routing - aligned with config/settings/base.py CELERY_TASK_ROUTES
    task_queues={
        "default": {"exchange": "default", "routing_key": "default"},
        "ai_queue": {"exchange": "ai_queue", "routing_key": "ai_queue"},
        "ai_computation": {"exchange": "ai_computation", "routing_key": "ai_computation"},
        "payment_queue": {"exchange": "payment_queue", "routing_key": "payment_queue"},
        "notifications_queue": {"exchange": "notifications_queue", "routing_key": "notifications_queue"},
        "test_engine": {"exchange": "test_engine", "routing_key": "test_engine"},
        "courses": {"exchange": "courses", "routing_key": "courses"},
        "analytics": {"exchange": "analytics", "routing_key": "analytics"},
    },
    task_routes={
        "apps.ai_engine.tasks.*": {"queue": "ai_queue"},
        "apps.ai_engine.*": {"queue": "ai_queue"},
        "apps.payments.tasks.*": {"queue": "payment_queue"},
        "apps.notifications.tasks.*": {"queue": "notifications_queue"},
        "apps.test_engine.tasks.*": {"queue": "test_engine"},
        "apps.courses.tasks.*": {"queue": "courses"},
        "apps.analytics_v2.tasks.*": {"queue": "analytics"},
        "apps.core.background_tasks.*": {"queue": "default"},
        "*": {"queue": "default"},
    },
    # Limits
    task_time_limit=300,  # 5 minutes soft limit
    task_soft_time_limit=240,
    worker_prefetch_multiplier=1,  # Prevent worker from hogging tasks
    # Rate limits
    task_default_rate_limit="100/m",
    # Logging
    worker_hijack_root_logger=False,
    # Periodic Tasks (Celery Beat)
    beat_schedule={
        "check-expired-attempts-every-minute": {
            "task": "apps.test_engine.tasks.check_expired_attempts",
            "schedule": 60.0,
        },
        "cleanup-abandoned-attempts-every-hour": {
            "task": "apps.test_engine.tasks.cleanup_abandoned_attempts",
            "schedule": 3600.0,
        },
        "recalculate-question-stats-daily": {
            "task": "apps.test_engine.tasks.recalculate_question_stats",
            "schedule": 86400.0,
        },
        "calibrate-question-bank-irt-parameters-daily": {
            "task": "apps.test_engine.tasks.calibrate_question_bank_irt_parameters",
            "schedule": 86400.0,
        },
        "check-achievements-batch": {
            "task": "apps.gamification.tasks.check_achievements_task",
            "schedule": 21600.0,
        },
        "cleanup-expired-sessions": {
            "task": "apps.users.tasks.cleanup_expired_sessions_task",
            "schedule": 86400.0,
        },
        "cleanup-expired-subscriptions": {
            "task": "apps.subscriptions.tasks.cleanup_expired_subscriptions",
            "schedule": 3600.0,
        },
        "send-subscription-expiry-reminders": {
            "task": "apps.subscriptions.tasks.send_expiry_reminders",
            "schedule": 86400.0,
        },
        "convert-expired-trials": {
            "task": "apps.subscriptions.tasks.convert_expired_trials",
            "schedule": 86400.0,
        },
        "update-prometheus-metrics": {
            "task": "apps.core.background_tasks.update_prometheus_metrics",
            "schedule": 60.0,  # Every minute
        },
    },
)


@app.task(bind=True)
def debug_task(self):
    """Debug task for testing Celery setup."""
    print(f"Request: {self.request!r}")
