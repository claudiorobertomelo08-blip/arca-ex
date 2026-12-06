// ============================================================================
// ARKA EX — Stage 2 Server RFC 6238 TOTP (2FA / aal2) Engine
// Pure node:crypto HMAC-SHA1 TOTP with Base32 & timingSafeEqual validation
// ============================================================================

import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error('INVALID_BASE32_TOTP_SECRET');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

export function generateTotpSecret(byteLength = 20): string {
  return encodeBase32(crypto.randomBytes(byteLength));
}

export function generateTotpUri(params: {
  secretBase32: string;
  accountEmail: string;
  issuer?: string;
}): string {
  const issuer = params.issuer ?? 'ARKA EX Admin';
  const label = encodeURIComponent(`${issuer}:${params.accountEmail}`);
  const encodedIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${params.secretBase32}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpCode(
  secretBase32: string,
  timestampMs: number = Date.now(),
  stepSeconds = 30,
  digits = 6,
): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  timestampMs: number = Date.now(),
  windowSteps = 1,
): { valid: boolean; matchedStepOffset: number | null } {
  const normalized = submittedCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, matchedStepOffset: null };
  }

  const submittedBuf = Buffer.from(normalized, 'utf8');

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidate = computeTotpCode(secretBase32, timestampMs + offset * 30_000);
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (
      candidateBuf.length === submittedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, submittedBuf)
    ) {
      return { valid: true, matchedStepOffset: offset };
    }
  }

  return { valid: false, matchedStepOffset: null };
}
