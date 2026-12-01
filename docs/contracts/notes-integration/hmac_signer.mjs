#!/usr/bin/env node
/** WB-NOTES-V1 raw-byte HMAC reference. Node.js 22+ built-ins only.
 * CLI: --self-test | sign | verify. Options match hmac_signer.py.
 * Use --secret or NOTES_HMAC_SECRET; payload: --body, --body-file, or stdin.
 * --now-seconds enables verify's timestamp window (default skew: 300 seconds).
 * No CLI output includes a secret. All embedded credentials are TEST ONLY.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function bytes(value) {
  if (typeof value === 'string') {
    if (!value.isWellFormed()) throw new TypeError('Expected valid Unicode');
    return Buffer.from(value, 'utf8');
  }
  if (value instanceof Uint8Array) return Buffer.from(value);
  throw new TypeError('Expected UTF-8 text or bytes');
}

export const sha256Hex = value => createHash('sha256').update(bytes(value)).digest('hex');
export const generateNonce = () => randomBytes(24).toString('base64url');

function timestampString(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && value.length <= 16 && /^[0-9]+$/.test(value) && !/[\r\n]/.test(value)
      && Number.isSafeInteger(Number(value)) && Number(value) >= 0) return value;
  throw new TypeError('Timestamp must be non-negative safe integer Unix seconds');
}

export function canonicalString({ integrationId, timestamp, nonce, method,
  pathAndQuery, idempotencyKey = '', rawBody = Buffer.alloc(0) }) {
  timestamp = timestampString(timestamp);
  const fields = [integrationId, timestamp, nonce, method, pathAndQuery, idempotencyKey];
  if (fields.some(v => typeof v !== 'string' || !v.isWellFormed() || /[\r\n]/.test(v))) {
    throw new TypeError('Canonical fields must be strings without CR or LF');
  }
  if (!integrationId || !/^[A-Za-z]+$/.test(method)) throw new TypeError('Invalid integration ID or HTTP method');
  if (!/^[\x21-\x7e]{22,200}$/.test(nonce)) throw new TypeError('Invalid nonce');
  if (!pathAndQuery.startsWith('/')) throw new TypeError('Path and query must start with /');
  return ['WB-NOTES-V1', integrationId, timestamp, nonce, method.toUpperCase(),
    pathAndQuery, idempotencyKey, sha256Hex(rawBody)].join('\n');
}

export function sign(secret, fields) {
  const key = bytes(secret);
  if (!key.length) throw new TypeError('Secret must not be empty');
  return `sha256=${createHmac('sha256', key).update(bytes(canonicalString(fields))).digest('hex')}`;
}

export function verify(signature, secret, fields, { nowSeconds, maxSkewSeconds = 300 } = {}) {
  try {
    if (typeof signature !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(signature)
        || signature.length !== 71) return false;
    if (!timingSafeEqual(Buffer.from(signature, 'ascii'), Buffer.from(sign(secret, fields), 'ascii'))) return false;
    if (nowSeconds !== undefined && nowSeconds !== null) {
      const now = Number(timestampString(nowSeconds));
      const skew = Number(timestampString(maxSkewSeconds));
      if (Math.abs(now - Number(timestampString(fields.timestamp))) > skew) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function signHeaders(secret, fields) {
  const canonical = canonicalString(fields);
  return {
    'X-Integration-Id': fields.integrationId,
    'X-Timestamp': timestampString(fields.timestamp),
    'X-Nonce': fields.nonce,
    'Idempotency-Key': fields.idempotencyKey ?? '',
    'X-Signature-256': sign(secret, fields),
    'Content-Type': 'application/json',
    canonical_sha256: sha256Hex(canonical),
    body_sha256: sha256Hex(fields.rawBody ?? Buffer.alloc(0)),
  };
}

// Fixed expected values, shared byte-for-byte with Python. TEST ONLY.
export const GOLDEN_TEST_VECTOR = {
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
};

export function selfTest() {
  const v = GOLDEN_TEST_VECTOR;
  const fields = { integrationId: v.integration_id, timestamp: v.timestamp, nonce: v.nonce,
    method: v.method, pathAndQuery: v.path_and_query, idempotencyKey: v.idempotency_key, rawBody: v.raw_body };
  const checks = [canonicalString(fields) === v.canonical, sha256Hex(v.raw_body) === v.body_sha256,
    sha256Hex(v.canonical) === v.canonical_sha256, sign(v.secret, fields) === v.signature,
    verify(v.signature, v.secret, fields, { nowSeconds: Number(v.timestamp) }),
    !verify(v.signature, v.secret, { ...fields, rawBody: `${v.raw_body}!` }),
    !verify(v.signature, v.secret, fields, { nowSeconds: Number(v.timestamp) + 301 }),
    !verify(v.signature.toUpperCase(), v.secret, fields)];
  if (!checks.every(Boolean)) throw new Error('Golden vector self-test failed');
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'secret'));
}

function main(argv) {
  try {
    if (argv.length === 1 && argv[0] === '--self-test') {
      process.stdout.write(`${JSON.stringify(selfTest())}\n`);
      return;
    }
    const command = argv.shift();
    if (!['sign', 'verify'].includes(command)) throw new Error('Choose --self-test, sign, or verify');
    const permitted = new Set(['secret', 'integration-id', 'timestamp', 'nonce', 'method',
      'path-and-query', 'idempotency-key', 'body', 'body-file',
      ...(command === 'verify' ? ['signature', 'now-seconds', 'max-skew-seconds'] : [])]);
    const opts = Object.create(null);
    for (let i = 0; i < argv.length; i += 2) {
      const key = argv[i].slice(2);
      if (!argv[i].startsWith('--') || !permitted.has(key) || key in opts || argv[i + 1] === undefined) {
        throw new Error('Invalid option');
      }
      opts[key] = argv[i + 1];
    }
    if ('body' in opts && 'body-file' in opts) throw new Error('Choose one payload source');
    const secret = opts.secret ?? process.env.NOTES_HMAC_SECRET;
    if (!secret) throw new Error('Missing secret');
    const rawBody = 'body-file' in opts ? readFileSync(opts['body-file'])
      : 'body' in opts ? opts.body : readFileSync(0);
    const fields = { integrationId: opts['integration-id'],
      timestamp: opts.timestamp ?? String(Math.floor(Date.now() / 1000)),
      nonce: opts.nonce ?? generateNonce(), method: opts.method ?? 'POST',
      pathAndQuery: opts['path-and-query'], idempotencyKey: opts['idempotency-key'] ?? '', rawBody };
    if (command === 'sign') process.stdout.write(`${JSON.stringify(signHeaders(secret, fields))}\n`);
    else {
      const valid = verify(opts.signature, secret, fields,
        { nowSeconds: opts['now-seconds'], maxSkewSeconds: opts['max-skew-seconds'] ?? 300 });
      process.stdout.write(`${JSON.stringify({ valid })}\n`);
      process.exitCode = valid ? 0 : 1;
    }
  } catch {
    process.stderr.write('{"error":"invalid_input"}\n');
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
