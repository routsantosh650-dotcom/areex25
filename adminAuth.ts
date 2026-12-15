import crypto from 'crypto';

// Admin password + 2-factor (authenticator app) checks. No outside packages needed.

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The 6-digit code an authenticator app shows for a given 30-second step (RFC 6238, SHA-1). */
export function totpForStep(secret: Buffer, step: number, digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', secret).update(counter).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin =
    ((h[off] & 0x7f) << 24) | ((h[off + 1] & 0xff) << 16) | ((h[off + 2] & 0xff) << 8) | (h[off + 3] & 0xff);
  return String(bin % 10 ** digits).padStart(digits, '0');
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Checks a 6-digit code (allows 30 seconds early / late for clock drift).
 * Returns the time-step it matched, or null. A step can only be used once (pass the last used step).
 */
export function verifyTotp(secretB32: string, code: string, now = Date.now(), lastUsedStep = 0): number | null {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const secret = base32Decode(secretB32);
  if (secret.length < 10) return null;
  const current = Math.floor(now / 1000 / 30);
  let matched: number | null = null;
  for (const delta of [-1, 0, 1]) {
    const step = current + delta;
    if (step > lastUsedStep && same(totpForStep(secret, step), clean) && matched === null) matched = step;
  }
  return matched;
}

/** spec looks like "salt:hash" (scrypt). Used for ADMIN_HASH in .env. */
export function passwordMatches(spec: string, input: string): boolean {
  const [salt, hash] = String(spec || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(String(input), salt, 64).toString('hex');
  return same(calc, hash);
}

export interface AdminConfig {
  email: string;
  hash: string;
  totp: string;
}

/** Email + password + 6-digit code must ALL be right. All three are always checked (same effort every time). */
export function checkAdminLogin(
  cfg: AdminConfig,
  body: { email?: unknown; password?: unknown; code?: unknown },
  now: number,
  lastStep: number
): { ok: true; step: number } | { ok: false; reason: 'email' | 'password' | '2fa' } {
  const emailOk = same(String(body.email || '').trim().toLowerCase(), cfg.email);
  const passOk = passwordMatches(cfg.hash, String(body.password || ''));
  const step = verifyTotp(cfg.totp, String(body.code || ''), now, lastStep);
  if (!emailOk) return { ok: false, reason: 'email' };
  if (!passOk) return { ok: false, reason: 'password' };
  if (step === null) return { ok: false, reason: '2fa' };
  return { ok: true, step };
}
