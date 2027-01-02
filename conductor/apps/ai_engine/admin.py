"""
AI Engine and Cognitive Analytics administration.
"""

from django.contrib import admin
from .models import (
    UserEvent,
    LearnerProfile,
    Intervention,
    InterventionParticipant,
    Assessment,
    AssessmentQuestion,
    AssessmentChoice,
    AssessmentAttempt,
    AssessmentAnswer,
    CourseEmbedding,
    HumanPreference,
    SemanticCache,
)


# =============================================================================
# UNIFIED EVENT STORE
# =============================================================================

@admin.register(UserEvent)
class UserEventAdmin(admin.ModelAdmin):
    list_display = ["user", "category", "action", "timestamp", "course"]
    list_filter = ["category", "action", "timestamp"]
    search_fields = ["user__email", "user__username", "value", "session_id"]
    list_select_related = ["user", "course"]
    autocomplete_fields = ["user", "course"]
    readonly_fields = ["timestamp", "created_at"]
    date_hierarchy = "timestamp"
    list_per_page = 50

    @admin.display(description="Content Object")
    def content_object_display(self, obj):
        if obj.content_object:
            return f"{obj.content_type}: {obj.content_object}"
        return "-"


# =============================================================================
# UNIFIED LEARNER PROFILE
# =============================================================================

@admin.register(LearnerProfile)
class LearnerProfileAdmin(admin.ModelAdmin):
    list_display = [
        "user", "learning_style", "learning_velocity", "engagement_score",
        "consistency_score", "completion_rate", "burnout_risk", "last_analyzed_at"
    ]
    list_filter = ["learning_style", "learning_velocity", "adaptation_frequency", "difficulty_adjustment"]
    search_fields = ["user__email", "user__username", "preferred_time"]
    list_select_related = ["user"]
    autocomplete_fields = ["user", "preferred_categories"]
    readonly_fields = ["created_at", "last_analyzed_at"]
    filter_horizontal = ["preferred_categories"]


# =============================================================================
# UNIFIED INTERVENTION SYSTEM
# =============================================================================

class InterventionParticipantInline(admin.TabularInline):
    model = InterventionParticipant
    extra = 0
    autocomplete_fields = ["user"]
    readonly_fields = ["started_at"]


@admin.register(Intervention)
class InterventionAdmin(admin.ModelAdmin):
    list_display = [
        "title", "intervention_type", "sub_type", "difficulty", "priority",
        "status", "is_active", "xp_reward", "starts_at", "ends_at"
    ]
    list_filter = ["intervention_type", "sub_type", "difficulty", "priority", "status", "is_active"]
    search_fields = ["title", "description", "user__email", "user__username", "module_slug"]
    list_select_related = ["user", "course", "badge_reward"]
    autocomplete_fields = ["user", "course", "badge_reward"]
    inlines = [InterventionParticipantInline]
    readonly_fields = ["created_at", "completed_at"]
    date_hierarchy = "starts_at"
    list_per_page = 50


@admin.register(InterventionParticipant)
class InterventionParticipantAdmin(admin.ModelAdmin):
    list_display = ["user", "intervention", "progress", "target_count", "is_completed", "started_at", "completed_at"]
    list_filter = ["is_completed", "started_at"]
    search_fields = ["user__email", "user__username", "intervention__title"]
    list_select_related = ["user", "intervention"]
    autocomplete_fields = ["user", "intervention"]
    readonly_fields = ["started_at", "completed_at"]


# =============================================================================
# UNIFIED ASSESSMENT SYSTEM
# =============================================================================

class AssessmentChoiceInline(admin.TabularInline):
    model = AssessmentChoice
    extra = 0
    ordering = ["order"]


@admin.register(AssessmentQuestion)
class AssessmentQuestionAdmin(admin.ModelAdmin):
    list_display = ["text_short", "assessment", "question_type", "difficulty", "bloom_level", "order", "is_verified"]
    list_filter = ["question_type", "bloom_level", "is_verified", "is_ai_generated"]
    search_fields = ["text", "assessment__title", "tags"]
    list_select_related = ["assessment", "verified_by"]
    autocomplete_fields = ["verified_by"]
    inlines = [AssessmentChoiceInline]
    readonly_fields = ["created_at", "usage_count", "correct_count", "incorrect_count", "avg_time_seconds"]

    @admin.display(description="Question")
    def text_short(self, obj):
        return obj.text[:80] + "..." if len(obj.text) > 80 else obj.text


class AssessmentQuestionInline(admin.TabularInline):
    model = AssessmentQuestion
    extra = 0
    ordering = ["order"]
    fields = ["text", "question_type", "order", "difficulty", "bloom_level"]


@admin.register(Assessment)
class AssessmentAdmin(admin.ModelAdmin):
    list_display = [
        "title", "assessment_type", "status", "module", "course",
        "xp_reward", "passing_score", "attempt_count", "completion_count", "average_score"
    ]
    list_filter = ["assessment_type", "status", "is_ai_generated"]
    search_fields = ["title", "slug", "description", "module__title", "course__title"]
    list_select_related = ["module", "course"]
    autocomplete_fields = ["module", "course"]
    inlines = [AssessmentQuestionInline]
    readonly_fields = ["created_at", "attempt_count", "completion_count", "average_score"]
    prepopulated_fields = {"slug": ("title",)}
    list_per_page = 25


@admin.register(AssessmentAttempt)
class AssessmentAttemptAdmin(admin.ModelAdmin):
    list_display = ["user", "assessment", "status", "percentage", "attempt_number", "started_at", "submitted_at"]
    list_filter = ["status", "attempt_number"]
    search_fields = ["user__email", "user__username", "assessment__title"]
    list_select_related = ["user", "assessment"]
    autocomplete_fields = ["user", "assessment"]
    readonly_fields = ["started_at", "submitted_at", "time_taken_seconds", "autosave_version"]
    date_hierarchy = "started_at"


@admin.register(AssessmentAnswer)
class AssessmentAnswerAdmin(admin.ModelAdmin):
    list_display = ["attempt", "question", "is_correct", "marks_obtained", "is_flagged", "is_bookmarked", "answered_at"]
    list_filter = ["is_correct", "is_flagged", "is_bookmarked"]
    search_fields = ["attempt__user__email", "question__text"]
    list_select_related = ["attempt", "question", "attempt__user"]
    autocomplete_fields = ["attempt", "question"]
    readonly_fields = ["first_answered_at", "answered_at", "answer_changes"]


# =============================================================================
# EXISTING MODELS TO KEEP
# =============================================================================

@admin.register(CourseEmbedding)
class CourseEmbeddingAdmin(admin.ModelAdmin):
    list_display = ["id", "content_object", "chunk_text_short", "created_at"]
    search_fields = ["chunk_text"]
    readonly_fields = ["created_at", "updated_at"]

    @admin.display(description="Chunk Text")
    def chunk_text_short(self, obj):
        return obj.chunk_text[:60] + "..." if len(obj.chunk_text) > 60 else obj.chunk_text


@admin.register(HumanPreference)
class HumanPreferenceAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "prompt_short", "applied_to_dpo", "created_at"]
    list_filter = ["applied_to_dpo", "created_at"]
    search_fields = ["user__email", "prompt", "chosen", "rejected"]
    readonly_fields = ["created_at"]

    @admin.display(description="Prompt")
    def prompt_short(self, obj):
        return obj.prompt[:60] + "..." if len(obj.prompt) > 60 else obj.prompt


@admin.register(SemanticCache)
class SemanticCacheAdmin(admin.ModelAdmin):
    list_display = ["id", "query_text_short", "created_at", "updated_at"]
    search_fields = ["query_text"]
    readonly_fields = ["query_text", "response_payload", "query_embedding", "created_at", "updated_at"]

    @admin.display(description="Query Text")
    def query_text_short(self, obj):
        return obj.query_text[:60] + "..." if len(obj.query_text) > 60 else obj.query_text