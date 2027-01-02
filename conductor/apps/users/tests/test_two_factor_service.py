"""Tests for hardened Django TwoFactorService."""

import time

import pytest

from apps.users.models import TwoFactorAuth, User
from apps.users.two_factor_service import TwoFactorService


@pytest.mark.django_db
class TestTwoFactorService:
    def _make_user(self, email="2fa@example.com", password="StrongPassword!123"):
        return User.objects.create_user(email=email, password=password)

    def test_verify_totp_rejects_unicode_digits_and_non_strings(self):
        secret = TwoFactorService._generate_secret()
        valid = TwoFactorService._get_totp_code(secret, t=int(time.time()))
        assert TwoFactorService.verify_totp(secret, valid) is True
        arabic_indic = valid.translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))
        assert TwoFactorService.verify_totp(secret, arabic_indic) is False
        assert TwoFactorService.verify_totp(secret, int(valid)) is False  # type: ignore[arg-type]
        assert TwoFactorService.verify_totp(secret, f"{valid}0") is False

    def test_enable_stores_hashed_64bit_recovery_codes_and_hides_active_secret(self):
        user = self._make_user()
        setup = TwoFactorService.setup_2fa(user)
        assert setup["is_enabled"] is False
        assert "secret" in setup and "otpauth_url" in setup

        valid = TwoFactorService._get_totp_code(setup["secret"], t=int(time.time()))
        enabled = TwoFactorService.enable_2fa(user, valid)
        assert enabled["is_enabled"] is True
        assert len(enabled["recovery_codes"]) == 8
        assert all(len(c) == 16 for c in enabled["recovery_codes"])

        tf = TwoFactorAuth.objects.get(user=user)
        assert tf.backup_codes_generated_at is not None
        assert all(entry.startswith("sha256:") for entry in tf.recovery_codes)
        assert enabled["recovery_codes"][0] not in tf.recovery_codes

        # Already-enabled setup must NOT leak the active TOTP secret.
        repeat_setup = TwoFactorService.setup_2fa(user)
        assert repeat_setup["is_enabled"] is True
        assert "secret" not in repeat_setup
        assert "otpauth_url" not in repeat_setup

        # Calling enable_2fa again must fail cleanly.
        with pytest.raises(ValueError, match="already enabled"):
            TwoFactorService.enable_2fa(user, valid)

    def test_recovery_code_is_single_use_and_legacy_plaintext_supported(self):
        user = self._make_user(email="rec@example.com")
        setup = TwoFactorService.setup_2fa(user)
        valid = TwoFactorService._get_totp_code(setup["secret"], t=int(time.time()))
        enabled = TwoFactorService.enable_2fa(user, valid)
        first_code = enabled["recovery_codes"][0]

        assert TwoFactorService.verify_login_2fa(user, first_code.lower()) is True
        # Replaying the consumed recovery code must fail.
        assert TwoFactorService.verify_login_2fa(user, first_code) is False

        # Legacy plaintext entry continues to work and is consumed on use.
        tf = TwoFactorAuth.objects.get(user=user)
        tf.recovery_codes = ["ABCD1234"]
        tf.save(update_fields=["recovery_codes"])
        assert TwoFactorService.verify_login_2fa(user, "abcd1234") is True
        assert TwoFactorService.verify_login_2fa(user, "ABCD1234") is False

    def test_disable_2fa_rejects_non_string_and_clears_credentials(self):
        user = self._make_user(email="dis@example.com", password="StrongPassword!123")
        setup = TwoFactorService.setup_2fa(user)
        valid = TwoFactorService._get_totp_code(setup["secret"], t=int(time.time()))
        TwoFactorService.enable_2fa(user, valid)

        with pytest.raises(ValueError, match="Invalid password"):
            TwoFactorService.disable_2fa(user, None)  # type: ignore[arg-type]

        assert TwoFactorService.disable_2fa(user, "StrongPassword!123") is True
        tf = TwoFactorAuth.objects.get(user=user)
        assert tf.is_enabled is False
        assert tf.secret == ""
        assert tf.recovery_codes == []
        assert tf.backup_codes_generated_at is None
