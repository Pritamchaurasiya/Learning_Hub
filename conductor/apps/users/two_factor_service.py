"""
Two-Factor Authentication (TOTP) Service for Learning Hub.
Implements RFC 6238 time-based one-time passwords without third-party external dependencies.
"""

import base64
import hashlib
import hmac
import os
import secrets
import struct
import time
import urllib.parse

from django.db import transaction
from django.utils import timezone

from .models import TwoFactorAuth, User

_RECOVERY_HASH_PREFIX = "sha256:"


class TwoFactorService:
    """Service to generate TOTP secrets, verification codes, QR data, and recovery codes."""

    @staticmethod
    def _generate_secret() -> str:
        """Generate base32-compatible secret string."""
        random_bytes = os.urandom(20)
        return base64.b32encode(random_bytes).decode("utf-8").rstrip("=")

    @staticmethod
    def _hash_recovery_code(code: str) -> str:
        """Hash a normalized recovery code for storage."""
        digest = hashlib.sha256(code.strip().upper().encode("utf-8")).hexdigest()
        return f"{_RECOVERY_HASH_PREFIX}{digest}"

    @staticmethod
    def _is_valid_totp_format(code: object) -> bool:
        """Return True iff code is a 6-digit ASCII numeric string."""
        if not isinstance(code, str):
            return False
        stripped = code.strip()
        return len(stripped) == 6 and stripped.isascii() and stripped.isdigit()

    @staticmethod
    def _get_totp_code(secret: str, time_step: int = 30, t: int = None) -> str:
        """Calculate TOTP code for a given timestamp."""
        if t is None:
            t = int(time.time())
        counter = t // time_step

        # Pad secret if needed
        padding = (8 - len(secret) % 8) % 8
        padded_secret = secret + "=" * padding
        key = base64.b32decode(padded_secret, casefold=True)

        msg = struct.pack(">Q", counter)
        h = hmac.new(key, msg, hashlib.sha1).digest()
        offset = h[19] & 0x0F
        code_int = struct.unpack(">I", h[offset : offset + 4])[0] & 0x7FFFFFFF
        return str(code_int % 1000000).zfill(6)

    @classmethod
    def verify_totp(cls, secret: str, code: str, window: int = 1) -> bool:
        """Verify 6-digit ASCII TOTP code with time drift window tolerance."""
        if not isinstance(secret, str) or not secret or not cls._is_valid_totp_format(code):
            return False

        normalized = code.strip()
        current_time = int(time.time())
        matched = False
        for step_offset in range(-window, window + 1):
            target_t = current_time + (step_offset * 30)
            expected = cls._get_totp_code(secret, t=target_t)
            if hmac.compare_digest(expected, normalized):
                matched = True
        return matched

    @classmethod
    def setup_2fa(cls, user: User) -> dict:
        """Initialize or retrieve TOTP secret for setup without exposing active secrets."""
        two_factor, _ = TwoFactorAuth.objects.get_or_create(user=user)
        issuer = "LearningHub"
        account_name = user.email

        if two_factor.is_enabled:
            return {
                "is_enabled": True,
                "issuer": issuer,
                "account": account_name,
                "message": "Two-Factor Authentication is already enabled.",
            }

        if not two_factor.secret:
            two_factor.secret = cls._generate_secret()
            two_factor.save(update_fields=["secret"])

        encoded_issuer = urllib.parse.quote(issuer)
        encoded_account = urllib.parse.quote(account_name)
        otpauth_url = (
            f"otpauth://totp/{encoded_issuer}:{encoded_account}"
            f"?secret={two_factor.secret}&issuer={encoded_issuer}&algorithm=SHA1&digits=6&period=30"
        )

        return {
            "secret": two_factor.secret,
            "otpauth_url": otpauth_url,
            "is_enabled": False,
            "issuer": issuer,
            "account": account_name,
        }

    @classmethod
    def enable_2fa(cls, user: User, code: str) -> dict:
        """Verify initial TOTP code and enable 2FA, storing hashed 64-bit recovery codes."""
        with transaction.atomic():
            two_factor = TwoFactorAuth.objects.select_for_update().filter(user=user).first()
            if not two_factor or not two_factor.secret:
                raise ValueError("2FA has not been initialized. Please run setup first.")

            if two_factor.is_enabled:
                raise ValueError("2FA is already enabled.")

            if not cls.verify_totp(two_factor.secret, code):
                raise ValueError("Invalid verification code. Please check your authenticator app.")

            now = timezone.now()
            # Generate 8 backup recovery codes (64-bit entropy each); store only SHA-256 digests.
            recovery_codes = [secrets.token_hex(8).upper() for _ in range(8)]
            two_factor.recovery_codes = [cls._hash_recovery_code(c) for c in recovery_codes]
            two_factor.is_enabled = True
            two_factor.last_verified_at = now
            two_factor.backup_codes_generated_at = now
            two_factor.save(
                update_fields=[
                    "is_enabled",
                    "recovery_codes",
                    "last_verified_at",
                    "backup_codes_generated_at",
                ]
            )

        return {
            "is_enabled": True,
            "recovery_codes": recovery_codes,
            "message": "Two-Factor Authentication successfully enabled.",
        }

    @classmethod
    def disable_2fa(cls, user: User, password: str) -> bool:
        """Disable 2FA after password confirmation."""
        if not isinstance(password, str) or not password or not user.check_password(password):
            raise ValueError("Invalid password.")

        with transaction.atomic():
            two_factor = TwoFactorAuth.objects.select_for_update().filter(user=user).first()
            if two_factor:
                two_factor.is_enabled = False
                two_factor.secret = ""
                two_factor.recovery_codes = []
                two_factor.backup_codes_generated_at = None
                two_factor.save(
                    update_fields=[
                        "is_enabled",
                        "secret",
                        "recovery_codes",
                        "backup_codes_generated_at",
                    ]
                )
        return True

    @classmethod
    @transaction.atomic
    def verify_login_2fa(cls, user: User, code_or_recovery: str) -> bool:
        """Verify 6-digit ASCII TOTP code or single-use recovery code during login."""
        if not isinstance(code_or_recovery, str):
            return False

        code = code_or_recovery.strip()
        if not code:
            return False

        # Concurrent browser and API requests must not spend the same recovery code.
        two_factor = (
            TwoFactorAuth.objects.select_for_update()
            .filter(user=user, is_enabled=True)
            .first()
        )
        if not two_factor or not two_factor.is_enabled:
            return True

        if two_factor.is_locked():
            return False

        # Check standard 6-digit ASCII TOTP
        if cls._is_valid_totp_format(code) and cls.verify_totp(two_factor.secret, code):
            two_factor.last_verified_at = timezone.now()
            two_factor.save(update_fields=["last_verified_at"])
            two_factor.reset_failed_attempts()
            return True

        # Check hashed recovery codes (and legacy plaintext entries) in constant time.
        code_upper = code.upper()
        hashed_candidate = cls._hash_recovery_code(code_upper)
        stored_codes = list(two_factor.recovery_codes or [])
        matched_index = None
        for idx, entry in enumerate(stored_codes):
            if not isinstance(entry, str):
                continue
            if entry.startswith(_RECOVERY_HASH_PREFIX):
                if hmac.compare_digest(entry, hashed_candidate):
                    matched_index = idx
            elif hmac.compare_digest(entry.upper(), code_upper):
                matched_index = idx

        if matched_index is not None:
            stored_codes.pop(matched_index)
            two_factor.recovery_codes = stored_codes
            two_factor.last_verified_at = timezone.now()
            two_factor.save(update_fields=["recovery_codes", "last_verified_at"])
            two_factor.reset_failed_attempts()
            return True

        two_factor.record_failed_attempt()
        return False
