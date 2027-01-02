import pytest
from django.contrib.auth import SESSION_KEY
from django.test import Client
from django.urls import reverse
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from apps.core.middleware import CORSHardeningMiddleware
from apps.users.models import TwoFactorAuth, User
from apps.users.serializers import ChangePasswordSerializer, PasswordResetConfirmSerializer
from apps.users.services import UserService
from apps.users.two_factor_service import TwoFactorService

pytestmark = [pytest.mark.django_db, pytest.mark.urls("config.urls")]

EMAIL = "Learner@Example.ORG"
PASSWORD = "  Summer trail!73  "


def signup_data(**overrides):
    return {
        "email": EMAIL,
        "password": PASSWORD,
        "password_confirm": PASSWORD,
        "terms": "on",
        **overrides,
    }


def test_browser_signup_login_and_logout_with_csrf():
    client = Client(enforce_csrf_checks=True)
    page = client.get("/signup")
    assert page.status_code == 200
    assert b'csrfmiddlewaretoken' in page.content
    assert b'name="username"' not in page.content
    assert client.post("/signup", signup_data()).status_code == 403

    def submit(path, data):
        return client.post(path, {**data, "csrfmiddlewaretoken": client.cookies["csrftoken"].value})

    response = submit("/signup/", signup_data(role="admin", is_staff=True))
    assert response.url == reverse("courses")
    user = User.objects.get(email=EMAIL.lower())
    assert user.username and user.role == User.Role.STUDENT and not user.is_staff
    assert user.check_password(PASSWORD) and not user.check_password(PASSWORD.strip())
    assert client.session[SESSION_KEY] == str(user.pk)
    assert response.cookies["sessionid"]["httponly"]
    assert b'Sign out' in client.get("/courses").content
    assert client.get("/login").url == reverse("courses")
    assert client.get("/logout").status_code == 405
    assert client.post("/logout").status_code == 403
    assert submit("/logout", {}).url == reverse("login")
    assert SESSION_KEY not in client.session
    assert client.post("/login", {"email": EMAIL, "password": PASSWORD}).status_code == 403
    assert submit("/login/", {"email": EMAIL, "password": PASSWORD}).url == reverse("courses")
    assert client.session[SESSION_KEY] == str(user.pk)
    assert not OutstandingToken.objects.filter(user=user).exists()


def test_registration_errors_keep_only_the_email(client):
    response = client.post("/signup", signup_data(password_confirm="different"))
    assert response.status_code == 400
    assert b"Passwords do not match" in response.content
    assert EMAIL.encode() in response.content
    assert PASSWORD.encode() not in response.content
    assert client.post("/signup", signup_data(terms="")).status_code == 400
    blank = signup_data(password=" " * 12, password_confirm=" " * 12)
    assert client.post("/signup", blank).status_code == 400
    assert not User.objects.exists()
    user = User.objects.create_user(email=EMAIL, password=PASSWORD)
    assert client.post("/signup", signup_data()).status_code == 400
    assert User.objects.count() == 1
    assert SESSION_KEY not in client.session
    user.is_active = False
    user.save()
    assert client.post("/login", {"email": EMAIL, "password": PASSWORD}).status_code == 400
    assert SESSION_KEY not in client.session


def test_api_login_accepts_browser_signup_and_stale_header(client, api_client):
    client.post("/signup", signup_data())
    api_client.credentials(HTTP_AUTHORIZATION="Bearer expired")
    data = {"email": EMAIL, "password": PASSWORD}
    result = api_client.post(reverse("auth:login"), data, format="json")
    assert result.status_code == 200
    assert result.data["data"]["accessToken"]
    assert result.data["data"]["user"]["email"] == EMAIL.lower()
    result = api_client.post(reverse("auth:register"), signup_data(email="new@example.org"), format="json")
    assert result.status_code == 201
    assert result.data["data"]["user"]["username"]


def test_two_factor_before_session_or_tokens(client, api_client):
    user = User.objects.create_user(email=EMAIL, password=PASSWORD)
    factor = TwoFactorAuth.objects.create(
        user=user, is_enabled=True, recovery_codes=["ABCD-9876"],
        secret=TwoFactorService._generate_secret(),
    )
    data = {"email": EMAIL, "password": PASSWORD}
    response = client.post("/login", data)
    assert response.status_code == 400
    assert b"authenticator or recovery code" in response.content
    assert SESSION_KEY not in client.session
    url = reverse("auth:login")
    assert api_client.post(url, {**data, "code": "invalid"}).status_code == 400
    assert not OutstandingToken.objects.filter(user=user).exists()
    assert client.post("/login", {**data, "code": "abcd-9876"}).status_code == 302
    assert client.session[SESSION_KEY] == str(user.pk)
    assert api_client.post(url, {**data, "code": "abcd-9876"}).status_code == 400
    code = TwoFactorService._get_totp_code(factor.secret)
    assert api_client.post(url, {**data, "code": code}).status_code == 200


def test_same_origin_forms_work_without_opening_cross_origin_posts(rf, settings):
    settings.CORS_ALLOWED_ORIGINS = []
    settings.CORS_ALLOW_ALL_ORIGINS = False
    middleware = CORSHardeningMiddleware(lambda request: "accepted")
    assert middleware(rf.post("/login", HTTP_ORIGIN="http://testserver")) == "accepted"
    assert middleware(rf.post("/login", HTTP_ORIGIN="https://another.invalid")).status_code == 403


def test_service_signup_and_password_updates_preserve_spaces(rf):
    user = UserService.register_user(
        {"email": EMAIL, "password": PASSWORD, "first_name": "New", "last_name": "Learner"}
    )["user"]
    assert user.display_name == "New Learner" and user.check_password(PASSWORD)
    request = rf.post("/login")
    request.user = user
    updated = "  Another trail!47  "
    data = {"new_password": updated, "new_password_confirm": updated}
    change = ChangePasswordSerializer(
        data={**data, "current_password": PASSWORD}, context={"request": request}
    )
    reset = PasswordResetConfirmSerializer(data={**data, "token": "example"})
    for serializer in (change, reset):
        assert serializer.is_valid()
        assert serializer.validated_data["new_password"] == updated


def test_web_throttle_prevents_account_creation(client, monkeypatch):
    from apps.core.throttles import RegistrationRateThrottle

    monkeypatch.setattr(RegistrationRateThrottle, "allow_request", lambda *args: False)
    monkeypatch.setattr(RegistrationRateThrottle, "wait", lambda self: 42)
    response = client.post("/signup", signup_data())
    assert response.status_code == 429
    assert response["Retry-After"] == "42"
    assert not User.objects.exists()
