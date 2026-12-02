#!/usr/bin/env python3
"""WB-NOTES-V1 raw-byte HMAC reference, Python 3.12 stdlib only.

CLI: --self-test | sign | verify. Supply --secret or NOTES_HMAC_SECRET,
--integration-id, --path-and-query, and optionally --method, --timestamp,
--nonce, --idempotency-key, --body / --body-file (otherwise binary stdin).
verify also takes --signature and optional --now-seconds/--max-skew-seconds.
Secrets are never included in CLI output. GOLDEN_TEST_VECTOR is TEST ONLY.
"""

import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import time

MAX_SAFE_INTEGER = 9007199254740991


def _bytes(value):
    if isinstance(value, str):
        return value.encode("utf-8")
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value)
    raise ValueError("Expected UTF-8 text or bytes")


def sha256_hex(value):
    return hashlib.sha256(_bytes(value)).hexdigest()


def generate_nonce():
    """192 random bits, encoded as 32 URL-safe ASCII characters."""
    return secrets.token_urlsafe(24)


def _timestamp(value):
    if type(value) is int and 0 <= value <= MAX_SAFE_INTEGER:
        return str(value)
    if (isinstance(value, str) and re.fullmatch(r"[0-9]+", value)
            and len(value) <= 16 and int(value) <= MAX_SAFE_INTEGER):
        return value
    raise ValueError("Timestamp must be non-negative safe integer Unix seconds")


def canonical_string(*, integration_id, timestamp, nonce, method,
                     path_and_query, idempotency_key="", raw_body=b""):
    timestamp = _timestamp(timestamp)
    fields = (integration_id, timestamp, nonce, method, path_and_query, idempotency_key)
    if any(not isinstance(v, str) or "\r" in v or "\n" in v for v in fields):
        raise ValueError("Canonical fields must be strings without CR or LF")
    for value in fields:
        value.encode("utf-8")
    if not integration_id or not re.fullmatch(r"[A-Za-z]+", method):
        raise ValueError("Integration ID and HTTP method are required")
    if not re.fullmatch(r"[\x21-\x7e]{22,200}", nonce):
        raise ValueError("Nonce must be 22..200 printable non-whitespace ASCII characters")
    if not path_and_query.startswith("/"):
        raise ValueError("Path and query must start with /")
    return "\n".join(("WB-NOTES-V1", integration_id, timestamp, nonce,
                      method.upper(), path_and_query, idempotency_key,
                      sha256_hex(raw_body)))


def sign(secret, **fields):
    key = _bytes(secret)
    if not key:
        raise ValueError("Secret must not be empty")
    return "sha256=" + hmac.new(key, canonical_string(**fields).encode("utf-8"),
                                hashlib.sha256).hexdigest()


def verify(signature, secret, *, now_seconds=None, max_skew_seconds=300, **fields):
    """Return False on malformed input, bad HMAC, or an enabled window failure."""
    try:
        if not isinstance(signature, str) or not re.fullmatch(r"sha256=[0-9a-f]{64}", signature):
            return False
        if not hmac.compare_digest(signature, sign(secret, **fields)):
            return False
        if now_seconds is not None:
            now = int(_timestamp(now_seconds))
            skew = int(_timestamp(max_skew_seconds))
            if abs(now - int(_timestamp(fields["timestamp"]))) > skew:
                return False
        return True
    except (ValueError, TypeError, KeyError, OverflowError):
        return False


def sign_headers(secret, **fields):
    canonical = canonical_string(**fields)
    return {
        "X-Integration-Id": fields["integration_id"],
        "X-Timestamp": _timestamp(fields["timestamp"]),
        "X-Nonce": fields["nonce"],
        "Idempotency-Key": fields.get("idempotency_key", ""),
        "X-Signature-256": sign(secret, **fields),
        "Content-Type": "application/json",
        "canonical_sha256": sha256_hex(canonical),
        "body_sha256": sha256_hex(fields.get("raw_body", b"")),
    }


# Filled with fixed expected values, not calculated by the implementation under test.
GOLDEN_TEST_VECTOR = {
  "secret": "wb_test_hmac_secret_vector_do_not_use_in_prod",
  "integration_id": "int_notes_local",
  "timestamp": "1764547200",
  "nonce": "wb_test_nonce_0123456789abcdef",
  "method": "POST",
  "path_and_query": "/api/integrations/notes/v1/events:batch?dry_run=1&label=%E7%AC%94%E8%AE%B0",
  "idempotency_key": "wb_test_idempotency_vector_01",
  "raw_body": "{\"schemaVersion\":1,\"message\":\"研究笔记 📝\"}\n",
  "body_sha256": "1cd8304af434062c0f01e14400db81a3cc00b065ea57e3df4302bc1daa684cbc",
  "canonical": "WB-NOTES-V1\nint_notes_local\n1764547200\nwb_test_nonce_0123456789abcdef\nPOST\n/api/integrations/notes/v1/events:batch?dry_run=1&label=%E7%AC%94%E8%AE%B0\nwb_test_idempotency_vector_01\n1cd8304af434062c0f01e14400db81a3cc00b065ea57e3df4302bc1daa684cbc",
  "canonical_sha256": "17eb351039382d50cf0b13250c0a225c4ad3890768e4aadfc3509857eb628afc",
  "signature": "sha256=b2be9a2a2caf7fe1decd5522f9cc464fe76c8d814d4bf6d5d99cdf4887a71eb5"
}


def self_test():
    v = GOLDEN_TEST_VECTOR
    fields = {k: v[k] for k in ("integration_id", "timestamp", "nonce", "method",
                               "path_and_query", "idempotency_key", "raw_body")}
    checks = (
        canonical_string(**fields) == v["canonical"],
        sha256_hex(v["raw_body"]) == v["body_sha256"],
        sha256_hex(v["canonical"]) == v["canonical_sha256"],
        sign(v["secret"], **fields) == v["signature"],
        verify(v["signature"], v["secret"], now_seconds=int(v["timestamp"]), **fields),
        not verify(v["signature"], v["secret"], **{**fields, "raw_body": v["raw_body"] + "!"}),
        not verify(v["signature"], v["secret"], now_seconds=int(v["timestamp"]) + 301, **fields),
        not verify(v["signature"].upper(), v["secret"], **fields),
    )
    if not all(checks):
        raise ValueError("Golden vector self-test failed")
    return {k: value for k, value in v.items() if k != "secret"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    sub = parser.add_subparsers(dest="command")
    for command in ("sign", "verify"):
        p = sub.add_parser(command)
        p.add_argument("--secret", default=os.environ.get("NOTES_HMAC_SECRET"))
        p.add_argument("--integration-id", required=True)
        p.add_argument("--timestamp", default=str(int(time.time())))
        p.add_argument("--nonce", default=None)
        p.add_argument("--method", default="POST")
        p.add_argument("--path-and-query", required=True)
        p.add_argument("--idempotency-key", default="")
        body = p.add_mutually_exclusive_group()
        body.add_argument("--body")
        body.add_argument("--body-file")
        if command == "verify":
            p.add_argument("--signature", required=True)
            p.add_argument("--now-seconds")
            p.add_argument("--max-skew-seconds", default="300")
    args = parser.parse_args()
    try:
        if args.self_test:
            result = self_test()
        elif args.command:
            if not args.secret:
                raise ValueError("Missing secret")
            if args.body_file is not None:
                with open(args.body_file, "rb") as stream:
                    raw_body = stream.read()
            elif args.body is not None:
                raw_body = args.body
            else:
                raw_body = sys.stdin.buffer.read()
            fields = dict(integration_id=args.integration_id, timestamp=args.timestamp,
                          nonce=args.nonce if args.nonce is not None else generate_nonce(),
                          method=args.method, path_and_query=args.path_and_query,
                          idempotency_key=args.idempotency_key, raw_body=raw_body)
            if args.command == "sign":
                result = sign_headers(args.secret, **fields)
            else:
                valid = verify(args.signature, args.secret, now_seconds=args.now_seconds,
                               max_skew_seconds=args.max_skew_seconds, **fields)
                print(json.dumps({"valid": valid}, separators=(",", ":")))
                return 0 if valid else 1
        else:
            parser.error("Choose --self-test, sign, or verify")
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
        return 0
    except (ValueError, TypeError, OSError):
        print('{"error":"invalid_input"}', file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
