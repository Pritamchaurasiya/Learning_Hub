"""
Custom authentication classes for Learning Hub.
"""
from rest_framework import exceptions
from rest_framework.authentication import CSRFCheck
from rest_framework_simplejwt.authentication import JWTAuthentication


class JWTCookieAuthentication(JWTAuthentication):
    """
    Extends SimpleJWT's JWTAuthentication to check the standard 'Authorization'
    header first, and fall back to the secure HttpOnly 'access_token' cookie.
    Cookie-authenticated requests enforce CSRF verification.
    """

    def enforce_csrf(self, request):
        def dummy_get_response(_req):
            return None

        check = CSRFCheck(dummy_get_response)
        target = getattr(request, '_request', request)
        check.process_request(target)
        reason = check.process_view(target, None, (), {})
        if reason:
            raise exceptions.PermissionDenied(f'CSRF Failed: {reason}')

    def authenticate(self, request):
        header = self.get_header(request)
        used_cookie = header is None
        if used_cookie:
            raw_token = request.COOKIES.get('access_token')
            if raw_token is None:
                return None
        else:
            raw_token = self.get_raw_token(header)

        if raw_token is None:
            return None

        validated_token = self.get_validated_token(raw_token)
        user = self.get_user(validated_token)
        if used_cookie:
            self.enforce_csrf(request)
        return user, validated_token
