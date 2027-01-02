"""
Course serializers for Learning Hub API.
"""

from rest_framework import serializers

from apps.users.serializers import UserListSerializer

from .models import Category, Course, Enrollment, Review, Certificate, Module, Lesson, CareerTrack, TrackCourse


from drf_spectacular.utils import extend_schema_field


class CategorySerializer(serializers.ModelSerializer):
    """Serializer for course categories."""

    subcategories = serializers.SerializerMethodField()
    course_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "icon",
            "parent",
            "subcategories",
            "course_count",
        ]

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_subcategories(self, obj):
        """Get nested subcategories."""
        # Use active_subcategories from prefetch if available, else fallback to query
        if hasattr(obj, "active_subcategories"):
            subs = obj.active_subcategories
        else:
            subs = obj.subcategories.filter(is_active=True)
        return CategorySerializer(subs, many=True).data

    @extend_schema_field(serializers.IntegerField())
    def get_course_count(self, obj):
        """Get count of published courses."""
        # Use annotated count if available
        if hasattr(obj, "published_course_count"):
            return obj.published_course_count
        return obj.courses.filter(is_published=True).count()


class CourseListSerializer(serializers.ModelSerializer):
    """
    Serializer for course listings (minimal data).
    
    Performance Optimization:
    - Uses annotated fields from queryset instead of SerializerMethodField
    - Expects queryset to include: review_count, avg_rating, enrollment_count_cached
    - Prevents N+1 queries by relying on select_related('instructor', 'category')
    """

    instructor = UserListSerializer(read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    
    # Use annotated fields from queryset (see CourseViewSet.get_queryset)
    review_count = serializers.IntegerField(read_only=True)
    avg_rating = serializers.DecimalField(max_digits=3, decimal_places=2, read_only=True)
    enrollment_count = serializers.IntegerField(source='enrollment_count_cached', read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            "title",
            "slug",
            "short_description",
            "thumbnail",
            "instructor",
            "category_name",
            "price",
            "is_free",
            "difficulty",
            "duration_hours",
            "lessons_count",
            "enrollment_count",
            "avg_rating",
            "review_count",
            "is_featured",
        ]


class LessonSerializer(serializers.ModelSerializer):
    """Serializer for individual lessons."""
    class Meta:
        model = Lesson
        fields = ['id', 'title', 'slug', 'content_type', 'duration_minutes', 'is_preview', 'is_pro_only', 'order']

class ModuleSerializer(serializers.ModelSerializer):
    """Serializer for course modules."""
    lessons = LessonSerializer(many=True, read_only=True)

    class Meta:
        model = Module
        fields = ['id', 'title', 'description', 'order', 'lessons']

class CourseDetailSerializer(serializers.ModelSerializer):
    """
    Serializer for course detail view.
    
    Performance Optimization:
    - Uses annotated fields (review_count, avg_rating, enrollment_count_cached)
    - Expects prefetched relations: modules.lessons, reviews
    - Uses user_enrollment from Prefetch for is_enrolled check
    """

    instructor = UserListSerializer(read_only=True)
    category = CategorySerializer(read_only=True)
    is_enrolled = serializers.SerializerMethodField()
    user_progress = serializers.SerializerMethodField()
    modules = ModuleSerializer(many=True, read_only=True)
    
    # Use annotated fields from queryset
    review_count = serializers.IntegerField(read_only=True)
    avg_rating = serializers.DecimalField(max_digits=3, decimal_places=2, read_only=True)
    enrollment_count = serializers.IntegerField(source='enrollment_count_cached', read_only=True)

    class Meta:
        model = Course
        fields = [
            "id",
            "title",
            "slug",
            "description",
            "short_description",
            "thumbnail",
            "preview_video",
            "hls_playlist",
            "instructor",
            "category",
            "price",
            "is_free",
            "difficulty",
            "duration_hours",
            "lessons_count",
            "enrollment_count",
            "avg_rating",
            "review_count",
            "requirements",
            "learning_objectives",
            "is_published",
            "is_featured",
            "is_enrolled",
            "user_progress",
            "modules",
            "created_at",
            "published_at",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_is_enrolled(self, obj):
        """
        Check if current user is enrolled.
        Uses prefetched 'user_enrollment' from queryset to avoid extra query.
        """
        # Use prefetched user_enrollment attribute from CourseViewSet
        if hasattr(obj, 'user_enrollment'):
            return len(obj.user_enrollment) > 0
        
        # Fallback for cases without prefetch
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            # This will use cached query if prefetched
            return obj.enrollments.filter(user=request.user).exists()
        return False

    @extend_schema_field(serializers.FloatField(allow_null=True))
    def get_user_progress(self, obj):
        """Get current user's progress."""
        if hasattr(obj, '_user_enrollment'):
            return obj._user_enrollment.progress_percentage if obj._user_enrollment else None
        enrollments_map = self.context.get('enrollments_map')
        if enrollments_map is not None:
            enrollment = enrollments_map.get(obj.id)
            return enrollment.progress_percentage if enrollment else None
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            try:
                enrollment = Enrollment.objects.get(user=request.user, course=obj)
                return enrollment.progress_percentage
            except Enrollment.DoesNotExist:
                pass
        return None


class EnrollmentSerializer(serializers.ModelSerializer):
    """Serializer for enrollment."""

    course = CourseListSerializer(read_only=True)

    class Meta:
        model = Enrollment
        fields = [
            "id",
            "course",
            "progress_percentage",
            "completed_at",
            "last_accessed_at",
            "created_at",
        ]


class ReviewSerializer(serializers.ModelSerializer):
    """Serializer for course reviews."""

    user = UserListSerializer(read_only=True)

    class Meta:
        model = Review
        fields = ["id", "user", "rating", "title", "content", "created_at"]
        read_only_fields = ["id", "user", "created_at"]

    def validate_rating(self, value):
        """Validate rating is between 1 and 5."""
        if value < 1 or value > 5:
            raise serializers.ValidationError("Rating must be between 1 and 5.")
        return value

class CreateReviewSerializer(serializers.ModelSerializer):
    """Serializer for creating a review."""

    class Meta:
        model = Review
        fields = ["rating", "title", "content"]

    def validate_rating(self, value):
        """Validate rating is between 1 and 5."""
        if value < 1 or value > 5:
            raise serializers.ValidationError("Rating must be between 1 and 5.")
        return value


class CertificateSerializer(serializers.ModelSerializer):
    """Serializer for course certificates."""
    
    course_title = serializers.CharField(source='course.title', read_only=True)
    student_name = serializers.CharField(source='user.get_full_name', read_only=True)
    
    class Meta:
        model = Certificate
        fields = ['id', 'certificate_code', 'course_title', 'student_name', 'issued_at', 'signature']
        read_only_fields = ['id', 'certificate_code', 'issued_at']


class TrackCourseSerializer(serializers.ModelSerializer):
    """Serializer for courses within a track."""
    course = CourseListSerializer()
    
    class Meta:
        model = TrackCourse
        fields = ['course', 'order', 'is_required']

class CareerTrackSerializer(serializers.ModelSerializer):
    """Serializer for Career Tracks."""
    courses = serializers.SerializerMethodField()
    course_count = serializers.SerializerMethodField()
    
    class Meta:
        model = CareerTrack
        fields = ['id', 'title', 'slug', 'description', 'thumbnail', 'courses', 'course_count']
    
    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_courses(self, obj):
        """Get courses in this track."""
        if hasattr(obj, "_prefetched_objects_cache") and "trackcourse_set" in obj._prefetched_objects_cache:
            track_courses = sorted(obj.trackcourse_set.all(), key=lambda tc: tc.order)
        else:
            track_courses = obj.trackcourse_set.select_related('course__instructor', 'course__category').order_by('order')
        return TrackCourseSerializer(track_courses, many=True).data
    
    @extend_schema_field(serializers.IntegerField())
    def get_course_count(self, obj):
        """Get count of courses in this track."""
        if hasattr(obj, "course_count"):
            return obj.course_count
        if hasattr(obj, "_prefetched_objects_cache") and "courses" in obj._prefetched_objects_cache:
            return len(obj.courses.all())
        return obj.courses.count()
