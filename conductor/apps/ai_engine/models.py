"""
Consolidated AI Engine Models.

Replaces 20 fragmented models with 8 unified, well-designed models.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.fields import GenericForeignKey
from apps.users.models import User
from apps.core.models import BaseModel


# =============================================================================
# 1. UNIFIED EVENT STORE
# Replaces: ActivityLog + UserBehavior + UserEngagement
# =============================================================================

class UserEvent(BaseModel):
    """
    Unified event store for all user activities.
    Replaces: ActivityLog + UserBehavior + UserEngagement
    
    Single source of truth for all user actions enabling:
    - Real-time analytics
    - ML feature engineering
    - Audit trails
    - Behavioral modeling
    """
    
    class EventCategory(models.TextChoices):
        LEARNING = 'learning', 'Learning Activity'
        ENGAGEMENT = 'engagement', 'Engagement Metric'
        BEHAVIOR = 'behavior', 'Behavioral Action'
        SESSION = 'session', 'Session Lifecycle'
        ASSESSMENT = 'assessment', 'Assessment Activity'
        SOCIAL = 'social', 'Social Interaction'
        AI_INTERACTION = 'ai_interaction', 'AI Interaction'
    
    class EventAction(models.TextChoices):
        # Learning events
        LESSON_VIEW = 'lesson_view', 'Lesson Viewed'
        LESSON_COMPLETE = 'lesson_complete', 'Lesson Completed'
        LESSON_PROGRESS = 'lesson_progress', 'Lesson Progress Updated'
        MODULE_START = 'module_start', 'Module Started'
        MODULE_COMPLETE = 'module_complete', 'Module Completed'
        COURSE_ENROLL = 'course_enroll', 'Course Enrolled'
        COURSE_COMPLETE = 'course_complete', 'Course Completed'
        
        # Assessment events
        QUIZ_START = 'quiz_start', 'Quiz Started'
        QUIZ_COMPLETE = 'quiz_complete', 'Quiz Completed'
        QUIZ_ANSWER = 'quiz_answer', 'Quiz Answer Submitted'
        TEST_START = 'test_start', 'Test Started'
        TEST_COMPLETE = 'test_complete', 'Test Completed'
        CODE_SUBMIT = 'code_submit', 'Code Submitted'
        CODE_RUN = 'code_run', 'Code Run'
        
        # AI events
        AI_QUESTION = 'ai_question', 'AI Question Asked'
        AI_RESPONSE = 'ai_response', 'AI Response Received'
        AI_FEEDBACK = 'ai_feedback', 'AI Feedback Given'
        
        # Engagement events
        SEARCH = 'search', 'Search Performed'
        SEARCH_RESULT_CLICK = 'search_result_click', 'Search Result Clicked'
        CATEGORY_FILTER = 'category_filter', 'Category Filtered'
        DIFFICULTY_FILTER = 'difficulty_filter', 'Difficulty Filtered'
        PRICE_FILTER = 'price_filter', 'Price Filtered'
        BOOKMARK = 'bookmark', 'Bookmark Added'
        NOTE_CREATE = 'note_create', 'Note Created'
        REVIEW_VIEW = 'review_view', 'Reviews Viewed'
        INSTRUCTOR_VIEW = 'instructor_view', 'Instructor Profile Viewed'
        
        # Social events
        DISCUSSION_POST = 'discussion_post', 'Discussion Posted'
        DISCUSSION_REPLY = 'discussion_reply', 'Discussion Reply'
        DISCUSSION_LIKE = 'discussion_like', 'Discussion Liked'
        
        # Session events
        SESSION_START = 'session_start', 'Session Started'
        SESSION_END = 'session_end', 'Session Ended'
        SESSION_HEARTBEAT = 'session_heartbeat', 'Session Heartbeat'
        
        # Gamification events
        XP_EARNED = 'xp_earned', 'XP Earned'
        BADGE_EARNED = 'badge_earned', 'Badge Earned'
        STREAK_MILESTONE = 'streak_milestone', 'Streak Milestone'
        CHALLENGE_START = 'challenge_start', 'Challenge Started'
        CHALLENGE_COMPLETE = 'challenge_complete', 'Challenge Completed'
        LEVEL_UP = 'level_up', 'Level Up'
    
    # Core identification
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='events', db_index=True)
    category = models.CharField(max_length=20, choices=EventCategory.choices, db_index=True)
    action = models.CharField(max_length=50, choices=EventAction.choices, db_index=True)
    
    # Flexible content reference (polymorphic)
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, null=True, blank=True)
    object_id = models.CharField(max_length=64, null=True, blank=True, db_index=True)
    content_object = GenericForeignKey('content_type', 'object_id')
    
    # Session tracking
    session_id = models.CharField(max_length=64, blank=True, db_index=True, help_text="Browser/App session ID")
    
    # Timing
    duration_seconds = models.PositiveIntegerField(default=0, help_text="Time spent on action")
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)
    
    # Context data (flexible JSON)
    metadata = models.JSONField(default=dict, blank=True, help_text="Additional context")
    device_type = models.CharField(max_length=20, blank=True)  # mobile, desktop, tablet
    source_page = models.CharField(max_length=100, blank=True, help_text="Page where action originated")
    
    # Value for searches, filters, etc.
    value = models.CharField(max_length=255, blank=True, help_text="Search query or filter value")
    
    # Related course (denormalized for common queries)
    course = models.ForeignKey('courses.Course', on_delete=models.CASCADE, null=True, blank=True, related_name='events', db_index=True)
    
    class Meta:
        db_table = "user_events"
        ordering = ["-timestamp"]
        indexes = [
            models.Index(fields=['user', 'category', 'timestamp']),
            models.Index(fields=['user', 'action', 'timestamp']),
            models.Index(fields=['session_id', 'timestamp']),
            models.Index(fields=['course', 'user', 'timestamp']),
            models.Index(fields=['category', 'action', 'timestamp']),
        ]
        verbose_name = "User Event"
        verbose_name_plural = "User Events"
    
    def __str__(self):
        return f"{self.user.username} - {self.action} @ {self.timestamp}"
    
    @classmethod
    def log_event(cls, user, action, category=None, **kwargs):
        """Convenience method to log an event."""
        if category is None:
            # Auto-determine category from action
            learning_actions = {a.value for a in cls.EventAction if a.value.startswith(('lesson_', 'module_', 'course_', 'quiz_', 'test_', 'code_'))}
            assessment_actions = {a.value for a in cls.EventAction if a.value.startswith(('quiz_', 'test_', 'code_'))}
            ai_actions = {a.value for a in cls.EventAction if a.value.startswith('ai_')}
            social_actions = {a.value for a in cls.EventAction if a.value.startswith('discussion_')}
            session_actions = {a.value for a in cls.EventAction if a.value.startswith('session_')}
            gamification_actions = {a.value for a in cls.EventAction if a.value in ('xp_earned', 'badge_earned', 'streak_milestone', 'challenge_start', 'challenge_complete', 'level_up')}
            
            if action in learning_actions:
                category = cls.EventCategory.LEARNING
            elif action in assessment_actions:
                category = cls.EventCategory.ASSESSMENT
            elif action in ai_actions:
                category = cls.EventCategory.AI_INTERACTION
            elif action in social_actions:
                category = cls.EventCategory.SOCIAL
            elif action in session_actions:
                category = cls.EventCategory.SESSION
            elif action in gamification_actions:
                category = cls.EventCategory.ENGAGEMENT
            else:
                category = cls.EventCategory.BEHAVIOR
        
        return cls.objects.create(user=user, action=action, category=category, **kwargs)


# =============================================================================
# 2. UNIFIED LEARNER PROFILE
# Replaces: UserProfile + UserPreferences + LearningInsight
# =============================================================================

class LearnerProfile(BaseModel):
    """
    Unified learner profile for AI-driven personalization.
    Replaces: UserProfile + UserPreferences + LearningInsight
    
    Single source of truth for all learner data enabling:
    - Adaptive content recommendations
    - Difficulty calibration
    - Learning path optimization
    - Predictive analytics
    """
    
    class LearningStyle(models.TextChoices):
        VISUAL = 'visual', 'Visual'
        AUDITORY = 'auditory', 'Auditory'
        READING = 'reading', 'Reading/Writing'
        KINESTHETIC = 'kinesthetic', 'Kinesthetic'
        MULTIMODAL = 'multimodal', 'Multimodal'
    
    class LearningVelocity(models.TextChoices):
        SLOW = 'slow', 'Slow (needs more practice)'
        NORMAL = 'normal', 'Normal'
        FAST = 'fast', 'Fast (quick learner)'
        VARIABLE = 'variable', 'Variable (depends on topic)'
    
    class AdaptationFrequency(models.TextChoices):
        LOW = 'low', 'Rare (weekly)'
        MODERATE = 'moderate', 'Moderate (every few days)'
        HIGH = 'high', 'Frequent (daily)'
        ADAPTIVE = 'adaptive', 'Adaptive (AI-driven)'
    
    class DifficultyAdjustment(models.TextChoices):
        GRADUAL = 'gradual', 'Gradual changes'
        MODERATE = 'moderate', 'Moderate adjustments'
        AGGRESSIVE = 'aggressive', 'Rapid adaptation'
        AI_DRIVEN = 'ai_driven', 'AI-driven optimization'
    
    # One-to-one with User
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='learner_profile')
    
    # ===== Activity Statistics (denormalized for performance) =====
    lessons_completed = models.PositiveIntegerField(default=0)
    quizzes_passed = models.PositiveIntegerField(default=0)
    quizzes_attempted = models.PositiveIntegerField(default=0)
    courses_enrolled = models.PositiveIntegerField(default=0)
    courses_completed = models.PositiveIntegerField(default=0)
    average_quiz_score = models.FloatField(default=0.0)
    total_learning_hours = models.FloatField(default=0.0)
    
    # ===== Preferences =====
    preferred_difficulty = models.CharField(max_length=20, default='intermediate')
    preferred_format = models.CharField(max_length=20, default='video')
    preferred_duration = models.PositiveIntegerField(default=30, help_text="Minutes")
    preferred_categories = models.ManyToManyField('courses.Category', blank=True, related_name='preferred_by')
    
    # ===== Personalization Traits =====
    class LearningStyle(models.TextChoices):
        VISUAL = 'visual', 'Visual'
        AUDITORY = 'auditory', 'Auditory'
        READING = 'reading', 'Reading/Writing'
        KINESTHETIC = 'kinesthetic', 'Kinesthetic'
        MULTIMODAL = 'multimodal', 'Multimodal'
    
    class LearningVelocity(models.TextChoices):
        SLOW = 'slow', 'Slow (needs more practice)'
        NORMAL = 'normal', 'Normal'
        FAST = 'fast', 'Fast (quick learner)'
        VARIABLE = 'variable', 'Variable (depends on topic)'
    
    class AdaptationFrequency(models.TextChoices):
        LOW = 'low', 'Rare (weekly)'
        MODERATE = 'moderate', 'Moderate (every few days)'
        HIGH = 'high', 'Frequent (daily)'
        ADAPTIVE = 'adaptive', 'Adaptive (AI-driven)'
    
    class DifficultyAdjustment(models.TextChoices):
        GRADUAL = 'gradual', 'Gradual changes'
        MODERATE = 'moderate', 'Moderate adjustments'
        AGGRESSIVE = 'aggressive', 'Rapid adaptation'
        AI_DRIVEN = 'ai_driven', 'AI-driven optimization'
    
    learning_style = models.CharField(max_length=20, choices=LearningStyle.choices, default=LearningStyle.VISUAL)
    learning_velocity = models.CharField(max_length=20, choices=LearningVelocity.choices, default=LearningVelocity.NORMAL)
    engagement_score = models.FloatField(default=0.5, help_text="Overall engagement level (0-1)")
    
    class AdaptationFrequency(models.TextChoices):
        LOW = 'low', 'Rare (weekly)'
        MODERATE = 'moderate', 'Moderate (every few days)'
        HIGH = 'high', 'Frequent (daily)'
        ADAPTIVE = 'adaptive', 'Adaptive (AI-driven)'
    
    class DifficultyAdjustment(models.TextChoices):
        GRADUAL = 'gradual', 'Gradual changes'
        MODERATE = 'moderate', 'Moderate adjustments'
        AGGRESSIVE = 'aggressive', 'Rapid adaptation'
        AI_DRIVEN = 'ai_driven', 'AI-driven optimization'
    
    adaptation_frequency = models.CharField(max_length=20, choices=AdaptationFrequency.choices, default=AdaptationFrequency.MODERATE)
    difficulty_adjustment = models.CharField(max_length=20, choices=DifficultyAdjustment.choices, default=DifficultyAdjustment.GRADUAL)
    
    # ===== AI-Generated Insights (updated by background tasks) =====
    # Engagement Metrics (0.0 to 1.0 scale)
    consistency_score = models.FloatField(default=0.0, help_text="How regularly user studies")
    completion_rate = models.FloatField(default=0.0, help_text="Lessons completed vs started")
    
    # Learning Style (inferred)
    preferred_time = models.CharField(max_length=20, blank=True, help_text="morning/afternoon/evening/night")
    preferred_duration = models.PositiveIntegerField(default=30, help_text="Avg session length in minutes")
    learning_velocity = models.FloatField(default=1.0, help_text="Speed relative to average")
    
    # AI Predictions
    predicted_topics = models.JSONField(default=list, help_text="Topics user might enjoy")
    strength_areas = models.JSONField(default=list, help_text="User's strong subjects")
    improvement_areas = models.JSONField(default=list, help_text="Areas needing work")
    burnout_risk = models.FloatField(default=0.0, help_text="Risk of user disengaging (0-1)")
    ai_narrative = models.TextField(default='', blank=True, help_text="AI-generated summary of learning patterns")
    
    # Statistics
    weekly_average_hours = models.FloatField(default=0.0)
    last_analyzed_at = models.DateTimeField(null=True, blank=True)
    
    # ===== Relationships =====
    courses_interacted = models.ManyToManyField('courses.Course', blank=True, related_name='interacted_by')
    
    class Meta:
        db_table = "learner_profiles"
        verbose_name = "Learner Profile"
        verbose_name_plural = "Learner Profiles"
    
    def __str__(self):
        return f"Profile: {self.user.username}"


# =============================================================================
# 3. UNIFIED INTERVENTION SYSTEM
# Replaces: Challenge + LearningSchedule + RemedialPlan
# =============================================================================

class Intervention(BaseModel):
    """
    Unified intervention system for engagement and remediation.
    Replaces: Challenge + LearningSchedule + RemedialPlan
    
    Unified system for:
    - Time-limited challenges (gamification)
    - AI-generated study schedules (planning)
    - Remediation plans (remediation)
    """
    
    class InterventionType(models.TextChoices):
        CHALLENGE = 'challenge', 'Time-limited Challenge'
        SCHEDULE = 'schedule', 'Study Schedule'
        REMEDIATION = 'remediation', 'Remediation Plan'
        GOAL = 'goal', 'Learning Goal'
        NUDGE = 'nudge', 'Behavioral Nudge'
    
    class InterventionSubType(models.TextChoices):
        # Challenge subtypes
        DAILY = 'daily', 'Daily Quest'
        WEEKLY = 'weekly', 'Weekly Challenge'
        MONTHLY = 'monthly', 'Monthly Challenge'
        EVENT = 'event', 'Special Event'
        LEARNING_SPRINT = 'learning_sprint', 'Learning Sprint'
        
        # Schedule subtypes
        WEEKLY_PLAN = 'weekly_plan', 'Weekly Study Plan'
        EXAM_PREP = 'exam_prep', 'Exam Preparation'
        SKILL_BUILDING = 'skill_building', 'Skill Building Plan'
        
        # Remediation subtypes
        CONCEPT_REVIEW = 'concept_review', 'Concept Review'
        SKILL_GAP = 'skill_gap', 'Skill Gap Remediation'
        FAILED_MODULE = 'failed_module', 'Failed Module Recovery'
    
    class Difficulty(models.TextChoices):
        EASY = 'easy', 'Easy'
        MEDIUM = 'medium', 'Medium'
        HARD = 'hard', 'Hard'
        LEGENDARY = 'legendary', 'Legendary'
    
    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'
        URGENT = 'urgent', 'Urgent'
    
    class Status(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        ACTIVE = 'active', 'Active'
        PAUSED = 'paused', 'Paused'
        COMPLETED = 'completed', 'Completed'
        EXPIRED = 'expired', 'Expired'
        CANCELLED = 'cancelled', 'Cancelled'
    
    # Core identification
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='interventions', db_index=True)
    intervention_type = models.CharField(max_length=20, choices=InterventionType.choices, db_index=True)
    sub_type = models.CharField(max_length=20, choices=InterventionSubType.choices, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    
    # Content
    title = models.CharField(max_length=200)
    description = models.TextField()
    difficulty = models.CharField(max_length=20, choices=Difficulty.choices, default=Difficulty.MEDIUM)
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.MEDIUM)
    
    # Requirements (JSON for flexibility)
    # Challenge: {"action": "lesson_complete", "count": 5, "course_id": null}
    # Schedule: {"Monday": [{"task": "Intro to Python", "duration": 30, "type": "video"}]}
    # Remediation: [{"topic": "Recursion", "action": "Review Video 2", "priority": "High"}]
    requirements = models.JSONField(default=dict, help_text="Structured requirements based on type")
    
    # AI-generated content
    root_cause_analysis = models.TextField(blank=True, help_text="AI analysis for remediation")
    suggested_actions = models.JSONField(default=list, help_text="AI-suggested actions")
    ai_narrative = models.TextField(blank=True, help_text="AI-generated explanation")
    
    # Rewards
    xp_reward = models.PositiveIntegerField(default=0)
    badge_reward = models.ForeignKey(
        'gamification.Badge', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='interventions'
    )
    
    # Timing
    starts_at = models.DateTimeField(db_index=True)
    ends_at = models.DateTimeField(db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    
    # Progress tracking
    progress = models.PositiveIntegerField(default=0, help_text="Current progress count")
    target_count = models.PositiveIntegerField(default=0, help_text="Target count for completion")
    is_completed = models.BooleanField(default=False, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    
    # Statistics
    participant_count = models.PositiveIntegerField(default=0)
    completion_count = models.PositiveIntegerField(default=0)
    
    # Related module/course (for remediation)
    module_slug = models.CharField(max_length=100, blank=True, db_index=True)
    course = models.ForeignKey('courses.Course', on_delete=models.SET_NULL, null=True, blank=True, related_name='interventions')
    
    class Meta:
        db_table = "interventions"
        ordering = ["-starts_at"]
        indexes = [
            models.Index(fields=['user', 'status', 'starts_at']),
            models.Index(fields=['user', 'intervention_type', 'status']),
            models.Index(fields=['intervention_type', 'is_active', 'starts_at']),
        ]
        verbose_name = "Intervention"
        verbose_name_plural = "Interventions"
    
    def __str__(self):
        return f"{self.title} ({self.intervention_type}) - {self.user.username}"
    
    @property
    def completion_percentage(self):
        if self.target_count == 0:
            return 0
        return round((self.progress / self.target_count) * 100, 1)
    
    @property
    def is_expired(self):
        return timezone.now() > self.ends_at and not self.is_completed


class InterventionParticipant(BaseModel):
    """Tracks user participation and progress in interventions."""
    intervention = models.ForeignKey(Intervention, on_delete=models.CASCADE, related_name='participants')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='intervention_participations')
    
    progress = models.PositiveIntegerField(default=0, help_text="Current progress count")
    target_count = models.PositiveIntegerField(default=0, help_text="Target count for completion")
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    
    # For schedules: which day/task
    current_day = models.CharField(max_length=20, blank=True)
    current_task_index = models.PositiveIntegerField(default=0)
    
    # For remediation: which action
    current_action_index = models.PositiveIntegerField(default=0)
    
    class Meta:
        db_table = "intervention_participants"
        unique_together = ['intervention', 'user']
        verbose_name = "Intervention Participant"
        verbose_name_plural = "Intervention Participants"
    
    def __str__(self):
        return f"{self.user.username} in {self.intervention.title}"


# =============================================================================
# 4. UNIFIED ASSESSMENT SYSTEM
# Replaces: ResearchQuiz + QuizQuestion + QuizChoice + ModuleProgress
# =============================================================================

class Assessment(BaseModel):
    """
    Unified assessment system.
    Replaces: ResearchQuiz + QuizQuestion + QuizChoice + ModuleProgress
    
    Supports:
    - Research/knowledge quizzes
    - Module progress tracking
    - Adaptive assessments
    - Certification prep
    """
    
    class AssessmentType(models.TextChoices):
        RESEARCH_QUIZ = 'research_quiz', 'Research Quiz'
        MODULE_QUIZ = 'module_quiz', 'Module Quiz'
        PRACTICE_TEST = 'practice_test', 'Practice Test'
        CERTIFICATION = 'certification', 'Certification Exam'
        ADAPTIVE = 'adaptive', 'Adaptive Assessment'
        DIAGNOSTIC = 'diagnostic', 'Diagnostic Assessment'
    
    class Status(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        PUBLISHED = 'published', 'Published'
        ARCHIVED = 'archived', 'Archived'
    
    # Core identification
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    description = models.TextField(blank=True)
    assessment_type = models.CharField(max_length=20, choices=AssessmentType.choices, default=AssessmentType.RESEARCH_QUIZ, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)
    
    # Content organization
    module = models.ForeignKey('courses.Module', on_delete=models.SET_NULL, null=True, blank=True, related_name='assessments')
    course = models.ForeignKey('courses.Course', on_delete=models.SET_NULL, null=True, blank=True, related_name='assessments')
    
    # Settings
    xp_reward = models.PositiveIntegerField(default=50)
    time_limit_minutes = models.PositiveIntegerField(default=0, help_text="0 = no limit")
    passing_score = models.PositiveIntegerField(default=70, help_text="Percentage required to pass")
    max_attempts = models.PositiveIntegerField(default=0, help_text="0 = unlimited")
    shuffle_questions = models.BooleanField(default=True)
    shuffle_choices = models.BooleanField(default=True)
    show_explanations = models.BooleanField(default=True)
    
    # AI settings
    is_ai_generated = models.BooleanField(default=False)
    ai_generation_config = models.JSONField(default=dict, blank=True)
    
    # Statistics
    attempt_count = models.PositiveIntegerField(default=0)
    completion_count = models.PositiveIntegerField(default=0)
    average_score = models.FloatField(default=0.0)
    
    class Meta:
        db_table = "assessments"
        ordering = ["-created_at"]
        verbose_name = "Assessment"
        verbose_name_plural = "Assessments"
    
    def __str__(self):
        return self.title


class AssessmentQuestion(BaseModel):
    """Question within an assessment."""
    
    class QuestionType(models.TextChoices):
        MCQ = 'mcq', 'Multiple Choice (Single)'
        MULTI_SELECT = 'multi_select', 'Multiple Choice (Multiple)'
        TRUE_FALSE = 'true_false', 'True/False'
        NUMERICAL = 'numerical', 'Numerical Answer'
        FILL_BLANK = 'fill_blank', 'Fill in the Blank'
        SHORT_ANSWER = 'short_answer', 'Short Answer'
        ESSAY = 'essay', 'Essay'
        CODING = 'coding', 'Code Challenge'
    
    assessment = models.ForeignKey(Assessment, related_name='questions', on_delete=models.CASCADE)
    text = models.TextField()
    question_type = models.CharField(max_length=20, choices=QuestionType.choices, default=QuestionType.MCQ)
    order = models.PositiveIntegerField(default=0)
    
    # Content
    explanation = models.TextField(help_text="Detailed explanation of the correct answer")
    solution_steps = models.JSONField(default=list, blank=True, help_text="Step-by-step solution")
    
    # Coding/Interactive
    code_template = models.TextField(blank=True, default='', help_text="Starter code or solution skeleton")
    language = models.CharField(max_length=30, blank=True, default='python', help_text="Default programming language")
    test_cases = models.JSONField(default=list, blank=True, help_text="List of test cases: [{input, output, explanation}]")
    
    # IRT Parameters for adaptive testing
    difficulty = models.FloatField(default=0.5, help_text="IRT difficulty parameter (0-5)")
    discrimination = models.FloatField(default=1.0, help_text="IRT discrimination parameter")
    guess_factor = models.FloatField(default=0.25, help_text="IRT guessing parameter")
    
    # Bloom's taxonomy level
    class BloomLevel(models.TextChoices):
        REMEMBER = 'remember', 'Remember'
        UNDERSTAND = 'understand', 'Understand'
        APPLY = 'apply', 'Apply'
        ANALYZE = 'analyze', 'Analyze'
        EVALUATE = 'evaluate', 'Evaluate'
        CREATE = 'create', 'Create'
    
    bloom_level = models.CharField(max_length=15, choices=BloomLevel.choices, default=BloomLevel.UNDERSTAND)
    
    # Tags for search and filtering
    tags = models.JSONField(default=list, blank=True, help_text="List of topic tags")
    
    # AI generation metadata
    is_ai_generated = models.BooleanField(default=False)
    ai_model = models.CharField(max_length=50, blank=True, null=True)
    ai_prompt_version = models.CharField(max_length=20, blank=True, null=True)
    ai_generation_id = models.CharField(max_length=100, blank=True, null=True, db_index=True)
    
    # Quality control
    is_verified = models.BooleanField(default=False, help_text="Manually verified by instructor")
    verified_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='verified_assessment_questions')
    
    # Usage statistics
    usage_count = models.IntegerField(default=0)
    correct_count = models.IntegerField(default=0)
    incorrect_count = models.IntegerField(default=0)
    avg_time_seconds = models.FloatField(default=0, help_text="Average time users take to answer")
    
    class Meta:
        db_table = "assessment_questions"
        ordering = ["assessment", "order"]
        verbose_name = "Assessment Question"
        verbose_name_plural = "Assessment Questions"
    
    def __str__(self):
        return f"{self.assessment.title} - Question {self.order}"


class AssessmentChoice(BaseModel):
    """Choices for assessment questions."""
    
    question = models.ForeignKey(AssessmentQuestion, related_name='choices', on_delete=models.CASCADE)
    text = models.TextField()
    is_correct = models.BooleanField(default=False)
    explanation = models.TextField(blank=True, help_text="Why this choice is correct/incorrect")
    order = models.IntegerField(default=0)
    
    class Meta:
        db_table = "assessment_choices"
        ordering = ["order"]
        verbose_name = "Assessment Choice"
        verbose_name_plural = "Assessment Choices"
    
    def __str__(self):
        return f"Choice {self.order}: {self.text[:50]}..."


class AssessmentAttempt(BaseModel):
    """User's attempt at an assessment."""
    
    class Status(models.TextChoices):
        NOT_STARTED = 'not_started', 'Not Started'
        IN_PROGRESS = 'in_progress', 'In Progress'
        SUBMITTED = 'submitted', 'Submitted'
        EXPIRED = 'expired', 'Expired (time ran out)'
        ABANDONED = 'abandoned', 'Abandoned'
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='assessment_attempts', db_index=True)
    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE, related_name='attempts', db_index=True)
    
    # Session management
    session_token = models.CharField(max_length=64, unique=True, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NOT_STARTED, db_index=True)
    
    # Scoring
    score = models.FloatField(default=0)
    max_score = models.FloatField(default=0)
    percentage = models.FloatField(default=0)
    passed = models.BooleanField(null=True, blank=True)
    
    # Timing
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    time_taken_seconds = models.IntegerField(default=0)
    time_limit_seconds = models.IntegerField(default=0)
    last_activity_at = models.DateTimeField(auto_now=True)
    
    # Attempt tracking
    attempt_number = models.IntegerField(default=1)
    
    # Device/IP tracking
    device_info = models.JSONField(default=dict, blank=True, null=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    
    # Autosave data (for resume capability)
    # Structure: {"question_id": {"selected_options": [...], "text_answer": "...", "timestamp": "..."}}
    autosave_data = models.JSONField(default=dict, blank=True)
    autosave_version = models.IntegerField(default=0)
    
    # Metadata
    metadata = models.JSONField(default=dict, blank=True)
    
    class Meta:
        db_table = "assessment_attempts"
        ordering = ["-started_at"]
        unique_together = ['user', 'assessment', 'attempt_number']
        indexes = [
            models.Index(fields=['user', 'status']),
            models.Index(fields=['assessment', 'status']),
            models.Index(fields=['status', 'started_at']),
            models.Index(fields=['session_token']),
        ]
        verbose_name = "Assessment Attempt"
        verbose_name_plural = "Assessment Attempts"
    
    def __str__(self):
        return f"{self.user.username} - {self.assessment.title} (Attempt {self.attempt_number})"
    
    @property
    def time_remaining_seconds(self):
        if self.status != 'in_progress':
            return 0
        elapsed = (timezone.now() - self.started_at).total_seconds()
        remaining = self.time_limit_seconds - elapsed
        return max(0, int(remaining))
    
    @property
    def is_timed_out(self):
        return self.time_remaining_seconds <= 0 and self.status == 'in_progress'


class AssessmentAnswer(BaseModel):
    """User's answer to a specific question in an assessment attempt."""
    
    attempt = models.ForeignKey(AssessmentAttempt, on_delete=models.CASCADE, related_name='answers')
    question = models.ForeignKey(AssessmentQuestion, on_delete=models.CASCADE)
    
    # Answer data
    selected_options = models.ManyToManyField('AssessmentChoice', blank=True, related_name='attempt_answers')
    text_answer = models.TextField(blank=True, help_text="For numerical/fill-blank/short-answer/essay/coding")
    
    # Grading
    is_correct = models.BooleanField(null=True, blank=True, help_text="Null = not yet graded")
    marks_obtained = models.FloatField(default=0)
    
    # Timing
    time_spent_seconds = models.IntegerField(default=0)
    first_answered_at = models.DateTimeField(null=True, blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)
    
    # Flags
    is_flagged = models.BooleanField(default=False, help_text="Marked for review")
    is_bookmarked = models.BooleanField(default=False, help_text="Bookmarked by user")
    
    # Answer change tracking
    answer_changes = models.IntegerField(default=0)
    
    class Meta:
        db_table = "assessment_answers"
        ordering = ["answered_at"]
        unique_together = ['attempt', 'question']
        indexes = [
            models.Index(fields=['attempt', 'is_correct']),
            models.Index(fields=['attempt', 'is_flagged']),
            models.Index(fields=['question']),
        ]
        verbose_name = "Assessment Answer"
        verbose_name_plural = "Assessment Answers"
    
    def __str__(self):
        return f"{self.attempt.user.username} - {self.question.text[:50]}..."


# =============================================================================
# 5. EXISTING MODELS TO KEEP (minimal changes)
# =============================================================================

class CourseEmbedding(BaseModel):
    """
    Stores vector embeddings for course content (Lessons, PDFs).
    High-dimensional vectors allow semantic search (RAG).
    """
    # Link to any content (Video, Article, etc.)
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.CharField(max_length=64, db_index=True)
    content_object = GenericForeignKey('content_type', 'object_id')

    # The actual text chunk used to generate the embedding
    chunk_text = models.TextField(help_text="Text segment used for embedding")

    # Vector Field (Dimension 768 for models/text-embedding-004)
    # Note: Requires 'pgvector' extension in PostgreSQL
    embedding = models.JSONField(blank=True, null=True, help_text="Semantic Vector")

    class Meta:
        db_table = "course_embeddings"
        indexes = [
            # Ivfflat index for speed (optional, good for large datasets)
            # Index(name='embedding_index', fields=['embedding'], opclasses=['vector_l2_ops'])
        ]

    def __str__(self):
        return f"Embedding {self.id} for {self.content_object}"


class HumanPreference(BaseModel):
    """
    Phase 53: RLHF & Direct Preference Optimization (DPO) Dataset.
    Stores explicit human feedback (thumbs up/down) comparing two AI generations.
    A Celery task consumes these records to mathematically shift the embedding policy 
    closer to the 'chosen' outputs and further from 'rejected' outputs (DPO).
    """
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ai_preferences")
    prompt = models.TextField(help_text="The context or question posed to the AI")
    chosen = models.TextField(help_text="The AI generation that the user preferred (Thumbs Up)")
    rejected = models.TextField(help_text="The AI generation that the user rejected (Thumbs Down)")
    
    # Optional metadata like the specific AI model version used, latency, etc.
    metadata = models.JSONField(default=dict, blank=True)
    
    # Tracks if this specific preference pair has already been consumed by the DPO training loop
    applied_to_dpo = models.BooleanField(default=False)

    class Meta:
        db_table = "ai_human_preferences"
        ordering = ["-created_at"]

    def __str__(self):
        return f"Preference ID:{self.id} User:{self.user.username} (Applied:{self.applied_to_dpo})"


class SemanticCache(BaseModel):
    """
    Enterprise ML: Semantic Caching Layer.
    Stores previous LLM queries and their responses along with the query's vector embedding.
    Before hitting the expensive LLM API, we check if a semantically similar query (>0.98 cosine similarity) exists.
    If so, we return the cached response instantly, saving token costs and dropping response time to ~50ms.
    """
    query_text = models.TextField(help_text="The exact prompt or query asked by the user")
    response_payload = models.JSONField(help_text="The structured JSON or text response from the LLM")
    
    # Storing the vector of the query_text
    query_embedding = models.JSONField(blank=True, null=True, help_text="Semantic Vector of the query")

    class Meta:
        db_table = "semantic_cache"

    def __str__(self):
        return f"Cache {self.id} - {self.query_text[:30]}..."


# =============================================================================
# CONSOLIDATION MAP FOR MIGRATION
# =============================================================================

CONSOLIDATION_MAP = {
    # Old model -> New model
    'ActivityLog': 'UserEvent',
    'UserBehavior': 'UserEvent',
    'UserEngagement': 'UserEvent',
    'UserProfile': 'LearnerProfile',
    'UserPreferences': 'LearnerProfile',
    'LearningInsight': 'LearnerProfile',
    'Challenge': 'Intervention',
    'LearningSchedule': 'Intervention',
    'RemedialPlan': 'Intervention',
    'ResearchQuiz': 'Assessment',
    'QuizQuestion': 'AssessmentQuestion',
    'QuizChoice': 'AssessmentChoice',
    'ModuleProgress': 'AssessmentAttempt',
}

DEPRECATED_MODELS = [
    'ActivityLog',
    'UserBehavior', 
    'UserEngagement',
    'UserProfile',
    'UserPreferences',
    'LearningInsight',
    'Challenge',
    'LearningSchedule',
    'RemedialPlan',
    'ResearchQuiz',
    'QuizQuestion',
    'QuizChoice',
    'ModuleProgress',
]

MODELS_TO_KEEP = [
    'CourseEmbedding',
    'HumanPreference',
    'SemanticCache',
]

# Total: 20 old -> 8 new (12 eliminated)

# =============================================================================
# DEPRECATED MODELS (kept for migration compatibility, managed=False)
# These models are replaced by the new consolidated models above.
# They are kept with managed=False so Django doesn't try to delete them.
# =============================================================================

class ActivityLog(BaseModel):
    """Deprecated: Replaced by UserEvent"""
    class ActionType(models.TextChoices):
        LESSON_VIEW = 'lesson_view', 'Lesson Viewed'
        LESSON_COMPLETE = 'lesson_complete', 'Lesson Completed'
        QUIZ_START = 'quiz_start', 'Quiz Started'
        QUIZ_COMPLETE = 'quiz_complete', 'Quiz Completed'
        CODE_SUBMIT = 'code_submit', 'Code Submitted'
        CODE_RUN = 'code_run', 'Code Run'
        AI_QUESTION = 'ai_question', 'AI Question Asked'
        SEARCH = 'search', 'Search Performed'
        NOTE_CREATE = 'note_create', 'Note Created'
        BOOKMARK = 'bookmark', 'Bookmark Added'
        SESSION_START = 'session_start', 'Session Started'
        SESSION_END = 'session_end', 'Session Ended'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='activity_logs')
    action = models.CharField(max_length=50, choices=ActionType.choices)
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, null=True, blank=True)
    object_id = models.PositiveIntegerField(null=True, blank=True)
    content_object = GenericForeignKey('content_type', 'object_id')
    session_id = models.CharField(max_length=64, blank=True)
    duration_seconds = models.PositiveIntegerField(default=0)
    metadata = models.JSONField(default=dict, blank=True)
    device_type = models.CharField(max_length=20, blank=True)

    class Meta:
        db_table = "activity_logs"
        ordering = ["-created_at"]
        managed = False

    def __str__(self):
        return f"{self.user.username} - {self.action} @ {self.created_at}"


class UserBehavior(BaseModel):
    """Deprecated: Replaced by UserEvent"""
    class BehaviorType(models.TextChoices):
        COURSE_VIEW = 'course_view', 'Course Viewed'
        COURSE_CLICK = 'course_click', 'Course Clicked'
        SEARCH = 'search', 'Search Performed'
        CATEGORY_FILTER = 'category_filter', 'Category Filtered'
        DIFFICULTY_FILTER = 'difficulty_filter', 'Difficulty Filtered'
        PRICE_FILTER = 'price_filter', 'Price Filtered'
        ENROLL = 'enroll', 'Course Enrolled'
        WISHLIST = 'wishlist', 'Added to Wishlist'
        REVIEW_VIEW = 'review_view', 'Reviews Viewed'
        INSTRUCTOR_VIEW = 'instructor_view', 'Instructor Profile Viewed'
        TIME_SPENT = 'time_spent', 'Time Spent on Page'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='behavior_logs')
    behavior_type = models.CharField(max_length=50, choices=BehaviorType.choices)
    course = models.ForeignKey('courses.Course', on_delete=models.CASCADE, null=True, blank=True)
    value = models.CharField(max_length=255, blank=True)
    duration_seconds = models.PositiveIntegerField(default=0)
    source_page = models.CharField(max_length=100, blank=True)
    device_type = models.CharField(max_length=20, blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "user_behaviors"
        ordering = ["-created_at"]
        managed = False

    def __str__(self):
        return f"{self.user.username} - {self.behavior_type}"


class UserEngagement(BaseModel):
    """Deprecated: Replaced by UserEvent"""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='daily_engagement')
    date = models.DateField(default=timezone.now)
    total_actions = models.PositiveIntegerField(default=0)
    learning_actions = models.PositiveIntegerField(default=0)
    social_actions = models.PositiveIntegerField(default=0)
    last_activity = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "ai_user_engagement"
        unique_together = ('user', 'date')
        managed = False

    def __str__(self):
        return f"{self.user.username} Engagement on {self.date}"


class UserProfile(BaseModel):
    """Deprecated: Replaced by LearnerProfile"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='ai_profile')
    lessons_completed = models.PositiveIntegerField(default=0)
    quizzes_passed = models.PositiveIntegerField(default=0)
    courses_enrolled = models.PositiveIntegerField(default=0)
    average_quiz_score = models.FloatField(default=0.0)
    courses_interacted = models.ManyToManyField('courses.Course', blank=True, related_name='interested_users')
    learning_style = models.CharField(max_length=20, default='visual')
    learning_velocity = models.CharField(max_length=20, default='normal')
    engagement_score = models.FloatField(default=0.5)

    class Meta:
        db_table = "ai_user_profiles"
        managed = False

    def __str__(self):
        return f"Profile: {self.user.username}"


class UserPreferences(BaseModel):
    """Deprecated: Replaced by LearnerProfile"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='ai_preferences_data')
    preferred_difficulty = models.CharField(max_length=20, default='intermediate')
    preferred_format = models.CharField(max_length=20, default='video')
    preferred_duration = models.PositiveIntegerField(default=30)
    preferred_categories = models.ManyToManyField('courses.Category', blank=True)
    adaptation_frequency = models.CharField(max_length=20, default='moderate')
    difficulty_adjustment = models.CharField(max_length=20, default='gradual')

    class Meta:
        db_table = "ai_user_preferences"
        managed = False

    def __str__(self):
        return f"Preferences: {self.user.username}"


class LearningInsight(BaseModel):
    """Deprecated: Replaced by LearnerProfile"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='learning_insight')
    engagement_score = models.FloatField(default=0.0)
    consistency_score = models.FloatField(default=0.0)
    completion_rate = models.FloatField(default=0.0)
    preferred_time = models.CharField(max_length=20, blank=True)
    preferred_duration = models.PositiveIntegerField(default=30)
    learning_velocity = models.FloatField(default=1.0)
    predicted_topics = models.JSONField(default=list)
    strength_areas = models.JSONField(default=list)
    improvement_areas = models.JSONField(default=list)
    burnout_risk = models.FloatField(default=0.0)
    ai_narrative = models.TextField(default='', blank=True)
    total_learning_hours = models.FloatField(default=0.0)
    weekly_average_hours = models.FloatField(default=0.0)
    last_analyzed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "learning_insights"
        managed = False

    def __str__(self):
        return f"Insights for {self.user.username}"


# Deprecated alias: Replaced by UserEvent (alias for UserBehavior)
UserBehaviorDeprecated = UserBehavior


class Challenge(BaseModel):
    """Deprecated: Replaced by Intervention"""
    class ChallengeType(models.TextChoices):
        DAILY = 'daily', 'Daily Quest'
        WEEKLY = 'weekly', 'Weekly Challenge'
        MONTHLY = 'monthly', 'Monthly Challenge'
        EVENT = 'event', 'Special Event'
        LEARNING = 'learning', 'Learning Sprint'

    class Difficulty(models.TextChoices):
        EASY = 'easy', 'Easy'
        MEDIUM = 'medium', 'Medium'
        HARD = 'hard', 'Hard'
        LEGENDARY = 'legendary', 'Legendary'

    title = models.CharField(max_length=200)
    description = models.TextField()
    challenge_type = models.CharField(max_length=20, choices=ChallengeType.choices)
    difficulty = models.CharField(max_length=20, choices=Difficulty.choices, default=Difficulty.MEDIUM)
    xp_reward = models.PositiveIntegerField(default=100)
    badge_reward = models.ForeignKey('gamification.Badge', on_delete=models.SET_NULL, null=True, blank=True, related_name='challenges')
    requirements = models.JSONField(default=dict)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)
    participant_count = models.PositiveIntegerField(default=0)
    completion_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "challenges"
        ordering = ["-starts_at"]
        managed = False

    def __str__(self):
        return f"{self.title} ({self.challenge_type})"

    @property
    def completion_percentage(self):
        if self.participant_count == 0:
            return 0
        return round((self.completion_count / self.participant_count) * 100, 1)


class ChallengeParticipant(BaseModel):
    """Deprecated: Replaced by InterventionParticipant"""
    challenge = models.ForeignKey(Challenge, on_delete=models.CASCADE, related_name='participants')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='challenge_participations')
    progress = models.PositiveIntegerField(default=0)
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "challenge_participants"
        unique_together = ['challenge', 'user']
        managed = False

    def __str__(self):
        return f"{self.user.username} in {self.challenge.title}"


class LearningSchedule(BaseModel):
    """Deprecated: Replaced by Intervention"""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='schedules')
    week_start_date = models.DateField()
    days_json = models.JSONField(default=dict)
    goal = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "learning_schedules"
        unique_together = ['user', 'week_start_date']
        ordering = ['-week_start_date']
        managed = False

    def __str__(self):
        return f"Schedule for {self.user.username} ({self.week_start_date})"


class RemedialPlan(BaseModel):
    """Deprecated: Replaced by Intervention"""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    module_slug = models.CharField(max_length=100)
    root_cause_analysis = models.TextField()
    suggested_actions = models.JSONField(default=list)
    is_resolved = models.BooleanField(default=False)

    class Meta:
        db_table = "remedial_plans"
        ordering = ["-created_at"]
        managed = False

    def __str__(self):
        return f"Remediation for {self.user.username} - {self.module_slug}"


class ResearchQuiz(BaseModel):
    """Deprecated: Replaced by Assessment"""
    module_slug = models.CharField(max_length=100, unique=True)
    title = models.CharField(max_length=200)
    xp_reward = models.PositiveIntegerField(default=50)

    class Meta:
        db_table = "research_quizzes"
        verbose_name_plural = "Research Quizzes"
        managed = False

    def __str__(self):
        return self.title


class QuizQuestion(BaseModel):
    """Deprecated: Replaced by AssessmentQuestion"""
    quiz = models.ForeignKey(ResearchQuiz, related_name='questions', on_delete=models.CASCADE)
    text = models.TextField()
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "research_quiz_questions"
        ordering = ["order"]
        managed = False

    def __str__(self):
        return f"{self.quiz.title} - Question {self.order}"


class QuizChoice(BaseModel):
    """Deprecated: Replaced by AssessmentChoice"""
    question = models.ForeignKey(QuizQuestion, related_name='choices', on_delete=models.CASCADE)
    text = models.CharField(max_length=255)
    is_correct = models.BooleanField(default=False)

    class Meta:
        db_table = "quiz_choices"
        managed = False

    def __str__(self):
        return self.text


class ModuleProgress(BaseModel):
    """Deprecated: Replaced by AssessmentAttempt"""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="module_progress")
    module_slug = models.CharField(max_length=100)
    is_completed = models.BooleanField(default=False)
    quiz_passed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "module_progress"
        unique_together = ["user", "module_slug"]
        managed = False

    def __str__(self):
        return f"{self.user.email} - {self.module_slug}"


# Total: 20 old -> 8 new (12 eliminated)