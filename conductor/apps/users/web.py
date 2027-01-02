"""Same-origin HTML forms for the Conductor site. API clients still use JWTs."""

from django.contrib.auth import login, logout
from django.shortcuts import redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_http_methods, require_POST
from rest_framework.exceptions import ValidationError

from apps.core.throttles import LoginRateThrottle, RegistrationRateThrottle
from .serializers import LoginCredentialsSerializer, UserRegistrationSerializer


@sensitive_post_parameters("password", "password_confirm", "code")
@never_cache
@require_http_methods(["GET", "POST"])
@csrf_protect
def account_form(request, signup=False):
    if request.user.is_authenticated:
        return redirect("courses")

    context = {"signup": signup}
    if request.method == "GET":
        return render(request, "account_form.html", context)

    throttle = RegistrationRateThrottle() if signup else LoginRateThrottle()
    if not throttle.allow_request(request, None):
        context["message"] = "Too many attempts. Please wait before trying again."
        response = render(request, "account_form.html", context, status=429)
        response["Retry-After"] = str(max(1, int(throttle.wait() or 60)))
        return response

    email = request.POST.get("email", "").strip()
    context.update(email=email, terms=request.POST.get("terms") == "on")
    data = {"email": email, "password": request.POST.get("password", "")}
    try:
        if signup:
            if not context["terms"]:
                raise ValidationError({"terms": ["Accept the terms and privacy policy to continue."]})
            data["password_confirm"] = request.POST.get("password_confirm", "")
            serializer = UserRegistrationSerializer(data=data)
            serializer.is_valid(raise_exception=True)
            user = serializer.save()
            login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        else:
            data["code"] = request.POST.get("code", "")
            credentials = LoginCredentialsSerializer(data=data, context={"request": request})
            credentials.is_valid(raise_exception=True)
            user = credentials.validated_data["user"]
            login(request, user)
            user.update_last_login()
    except ValidationError as exc:
        context["errors"] = exc.detail
        return render(request, "account_form.html", context, status=400)

    request.session.set_expiry(0)
    return redirect("courses")


@never_cache
@require_POST
@csrf_protect
def sign_out(request):
    logout(request)
    return redirect("login")
