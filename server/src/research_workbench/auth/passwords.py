"""Bounded, self-describing local credentials; never expose these values in projections."""

import base64
import hashlib
import hmac
import os
import re
import secrets
import unicodedata

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SCRYPT_SALT_BYTES = 16
SCRYPT_MAXMEM = 64 * 1024 * 1024


def normalize_local_username(username: str) -> str:
    return username.strip().casefold()


def validate_local_username(username: str) -> str:
    if not isinstance(username, str):
        raise ValueError("invalid local administrator username")
    value = username.strip()
    if (
        not 1 <= len(value) <= 64
        or not value.isascii()
        or not value[0].isalnum()
        or (len(value) == 64 and not value[-1].isalnum())
        or any(not (char.isalnum() or char in "._-") for char in value)
    ):
        raise ValueError("invalid local administrator username")
    return value


def generate_local_password() -> str:
    return secrets.token_urlsafe(32)


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _derive(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
        maxmem=SCRYPT_MAXMEM,
    )


def hash_password(password: str, *, min_length=16, max_length=256) -> str:
    if (
        not isinstance(password, str)
        or not min_length <= len(password) <= max_length
        or (min_length >= 16 and not password.strip())
        or "\x00" in password
    ):
        raise ValueError("password must contain 16 to 256 non-NUL characters")
    validate_password(password, minimum=min_length, maximum=max_length)
    salt = os.urandom(SCRYPT_SALT_BYTES)
    try:
        derived = _derive(password, salt)
    except UnicodeError:
        raise ValueError("invalid password encoding") from None
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${_encode(salt)}${_encode(derived)}"


def verify_password(password: str, encoded_hash: str) -> bool:
    if not isinstance(password, str) or not 1 <= len(password) <= 256:
        return False
    if not isinstance(encoded_hash, str) or len(encoded_hash) > 160:
        return False
    try:
        validate_password(password, minimum=1, maximum=256)
        kind, n, r, p, salt_text, key_text = encoded_hash.split("$")
        # Only the reviewed cost is accepted: neither weak nor attacker-selected work factors.
        if (kind, n, r, p) != ("scrypt", str(SCRYPT_N), str(SCRYPT_R), str(SCRYPT_P)):
            return False
        salt = base64.b64decode(salt_text + "==", altchars=b"-_", validate=True)
        key = base64.b64decode(key_text + "=", altchars=b"-_", validate=True)
        if (
            len(salt) != SCRYPT_SALT_BYTES
            or len(key) != SCRYPT_DKLEN
            or _encode(salt) != salt_text
            or _encode(key) != key_text
        ):
            return False
        return hmac.compare_digest(_derive(password, salt), key)
    except (ValueError, UnicodeError):
        return False


LOCAL_USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{2,31}\Z")


def validate_username(value):
    if not isinstance(value, str) or not LOCAL_USERNAME_RE.fullmatch(value):
        raise ValueError("invalid username")
    return value


def validate_password(value, *, minimum=8, maximum=128):
    if not isinstance(value, str) or not minimum <= len(value) <= maximum or "\x00" in value:
        raise ValueError("invalid password")
    try:
        encoded = value.encode("utf-8")
    except UnicodeError:
        raise ValueError("invalid password") from None
    if len(encoded) > 512:
        raise ValueError("invalid password")
    return value


def hash_user_password(password):
    validate_password(password, minimum=8, maximum=128)
    return hash_password(password, min_length=8, max_length=128)


def display_name(value, username):
    if value is None:
        return username
    if not isinstance(value, str):
        raise ValueError("invalid display name")
    value = value.strip()
    if not value:
        return username
    if len(value) > 64 or any(unicodedata.category(c) in {"Cc", "Cf"} for c in value):
        raise ValueError("invalid display name")
    return value


DUMMY_PASSWORD_HASH = hash_password(generate_local_password())
