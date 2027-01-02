"""
User serializers for Learning Hub API.
"""

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError, transaction
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .two_factor_service import TwoFactorService


def validate_new_password(value):
    # Preserve intentional spaces without accepting an entirely blank password.
    if not value.strip():
        raise serializers.ValidationError("Enter a password that contains more than spaces.")
    validate_password(value)


class UserRegistrationSerializer(serializers.ModelSerializer):
    """Serializer for user registration."""

    password = serializers.CharField(
        write_only=True,
        required=True,
        validators=[validate_new_password],
        trim_whitespace=False,
        style={"input_type": "password"},
    )
    password_confirm = serializers.CharField(
        write_only=True, required=True, trim_whitespace=False, style={"input_type": "password"}
    )

    class Meta:
        model = User
        fields = ["email", "username", "password", "password_confirm", "display_name"]
        extra_kwargs = {
            "email": {"required": True},
            "username": {"required": False},
        }

    def validate_email(self, value):
        # The user manager stores the entire address in lowercase.
        email = value.lower()
        if email != value and User.objects.filter(email=email).exists():
            raise serializers.ValidationError("This address is unavailable. Try signing in.")
        return email

    def validate(self, attrs):
        """Validate that passwords match."""
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "Passwords do not match."}
            )
        return attrs

    def create(self, validated_data):
        """Create a new user."""
        validated_data.pop("password_confirm")
        try:
            with transaction.atomic():
                user = User.objects.create_user(**validated_data)
        except IntegrityError:
            # Two concurrent submissions can both pass uniqueness validation.
            if User.objects.filter(email=validated_data["email"]).exists():
                raise serializers.ValidationError(
                    {"email": ["This address is unavailable. Try signing in."]}
                ) from None
            raise

        # Publish to EventBus — fires welcome notification + gamification XP
        try:
            from apps.core.event_bus import EventBus
            EventBus.publish("user.registered", {
                "user_id": user.id,
                "username": user.username,
                "email": user.email,
            })
        except Exception:
            pass  # EventBus is non-critical

        return user


class LoginCredentialsSerializer(serializers.Serializer):
    """Validate Django credentials before issuing either a session or API tokens."""

    email = serializers.EmailField(required=True)
    password = serializers.CharField(
        required=True, write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )
    code = serializers.CharField(required=False, allow_blank=True, write_only=True, max_length=64)

    def validate(self, attrs):
        email = attrs["email"].lower()
        password = attrs.get("password")

        # Get request from context for django-axes compatibility
        request = self.context.get("request")
        user = authenticate(request=request, username=email, password=password)

        if not user:
            raise serializers.ValidationError({"detail": "Invalid email or password."})

        if not user.is_active:
            raise serializers.ValidationError({"detail": "User account is disabled."})

        if not TwoFactorService.verify_login_2fa(user, attrs.get("code", "")):
            raise serializers.ValidationError(
                {"code": "Enter a valid authenticator or recovery code and re-enter your password."}
            )
        return {"user": user}


class UserLoginSerializer(LoginCredentialsSerializer):
    """Issue the existing JWT response only for API clients."""

    def validate(self, attrs):
        attrs = super().validate(attrs)
        refresh = RefreshToken.for_user(attrs["user"])

        attrs["tokens"] = {
            "access_token": str(refresh.access_token),  # type: ignore
            "refresh_token": str(refresh),
        }

        return attrs


class UserProfileSerializer(serializers.ModelSerializer):
    """
    Serializer for user profile.
    
    Performance Optimization:
    - Uses select_related('xp_profile', 'streak_profile') from queryset
    - Direct field access instead of SerializerMethodField to prevent N+1
    - Expects UserViewSet to prefetch related data
    """
    # Access related fields directly (requires select_related in queryset)
    xp = serializers.IntegerField(source='xp_profile.total_xp', read_only=True, default=0)
    level = serializers.IntegerField(source='xp_profile.level', read_only=True, default=1)
    streak = serializers.IntegerField(source='streak_profile.current_streak', read_only=True, default=0)
    
    # Optional: If you need the old SerializerMethodField behavior for compatibility
    # Keep these commented out unless needed
    # def get_xp(self, obj):
    #     try:
    #         return obj.xp_profile.total_xp
    #     except Exception:
    #         return 0

    # def get_level(self, obj):
    #     try:
    #         return obj.xp_profile.level
    #     except Exception:
    #         return 1

    country_id = serializers.CharField(source='country.id', read_only=True, allow_null=True)
    country_code = serializers.CharField(source='country.code', read_only=True, allow_null=True)
    country_name = serializers.CharField(source='country.name', read_only=True, allow_null=True)

    def get_streak(self, obj):
        try:
            return obj.xp_profile.current_streak
        except Exception:
            return 0

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "username",
            "role",
            "display_name",
            "avatar",
            "bio",
            "phone",
            "is_verified",
            "preferences",
            "country",
            "country_id",
            "country_code",
            "country_name",
            "created_at",
            "last_login_at",
            "xp",
            "level",
            "streak",
        ]
        read_only_fields = [
            "id",
            "email",
            "role",
            "is_verified",
            "created_at",
            "last_login_at",
            "xp",
            "level",
            "streak",
            "country_id",
            "country_code",
            "country_name",
        ]


class UserProfileUpdateSerializer(serializers.ModelSerializer):
    """Serializer for updating user profile."""

    class Meta:
        model = User
        fields = ["display_name", "bio", "phone", "preferences", "country"]


class UserPreferenceSerializer(serializers.Serializer):
    """Serializer for exam and country study preferences."""
    countryId = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    examId = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    subjectIds = serializers.ListField(
        child=serializers.CharField(), required=False, default=list
    )
    difficulty = serializers.ChoiceField(
        choices=['EASY', 'MEDIUM', 'HARD', 'MIXED', 'ADAPTIVE'],
        required=False,
        default='MEDIUM'
    )
    dailyGoal = serializers.IntegerField(required=False, default=15)


class ChangePasswordSerializer(serializers.Serializer):
    """Serializer for changing password."""

    current_password = serializers.CharField(
        required=True, write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )
    new_password = serializers.CharField(
        required=True,
        write_only=True,
        validators=[validate_new_password],
        trim_whitespace=False,
        style={"input_type": "password"},
    )
    new_password_confirm = serializers.CharField(
        required=True, write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )

    def validate(self, attrs):
        """Validate passwords."""
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "New passwords do not match."}
            )
        return attrs

    def validate_current_password(self, value):
        """Validate current password."""
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value


class PasswordResetRequestSerializer(serializers.Serializer):
    """Serializer for requesting password reset."""

    email = serializers.EmailField(required=True)

    def validate_email(self, value):
        return value.lower()


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Serializer for confirming password reset."""

    token = serializers.CharField(required=True)
    new_password = serializers.CharField(
        required=True,
        write_only=True,
        validators=[validate_new_password],
        trim_whitespace=False,
        style={"input_type": "password"},
    )
    new_password_confirm = serializers.CharField(
        required=True, write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )

    def validate(self, attrs):
        """Validate passwords match."""
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "Passwords do not match."}
            )
        return attrs


class UserListSerializer(serializers.ModelSerializer):
    """Serializer for listing users (minimal data)."""

    class Meta:
        model = User
        fields = ["id", "username", "display_name", "avatar", "role"]


class LogoutSerializer(serializers.Serializer):
    """Serializer for logout."""

    refresh_token = serializers.CharField(required=True)


class AvatarResponseSerializer(serializers.Serializer):
    avatar_url = serializers.URLField()


class TokenRefreshResponseSerializer(serializers.Serializer):
    accessToken = serializers.CharField()
    refreshToken = serializers.CharField()


class BookmarkSerializer(serializers.ModelSerializer):
    """Serializer for user bookmarks."""
    from apps.users.models import Bookmark
    
    course_title = serializers.CharField(source='course.title', read_only=True)
    course_slug = serializers.CharField(source='course.slug', read_only=True)
    course_id = serializers.UUIDField(write_only=True)
    
    class Meta:
        from apps.users.models import Bookmark
        model = Bookmark
        fields = ['course_id', 'course_title', 'course_slug', 'notes', 'created_at']
        read_only_fields = ['created_at']
        
    def validate_course_id(self, value):
        from apps.courses.models import Course
        if not Course.objects.filter(id=value).exists():
            raise serializers.ValidationError('Course does not exist.')
        return value
        
    def create(self, validated_data):
        from apps.courses.models import Course
        from apps.users.models import Bookmark
        
        user = self.context['request'].user
        course_id = validated_data.pop('course_id')
        course = Course.objects.get(id=course_id)
        
        if Bookmark.objects.filter(user=user, course=course).exists():
            raise serializers.ValidationError('Bookmark already exists.')
            
        bookmark = Bookmark.objects.create(user=user, course=course, **validated_data)
        return bookmark
