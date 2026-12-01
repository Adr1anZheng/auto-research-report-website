"""Bounded, self-describing local credentials; never expose these values in projections."""

import base64
import hashlib
import hmac
import os
import secrets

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


def hash_password(password: str) -> str:
    if (
        not isinstance(password, str)
        or not 16 <= len(password) <= 256
        or not password.strip()
        or "\x00" in password
    ):
        raise ValueError("password must contain 16 to 256 non-NUL characters")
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


DUMMY_PASSWORD_HASH = hash_password(generate_local_password())
