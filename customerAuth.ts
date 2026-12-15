import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createPanelUserForSignup } from './provisioning';

// Simple customer accounts (email + password). No Firebase, no Google.
// Registering also creates the SAME login on the Pterodactyl panel.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE = path.join(__dirname, '.areex-users.json');

interface UserRec {
  uid: string;
  email: string;
  salt: string;
  hash: string;
  createdAt: string;
}

let users: Record<string, UserRec> = {};
try {
  if (fs.existsSync(USERS_FILE)) users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
} catch {
  users = {};
}
const saveUsers = () => {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
  } catch {
    /* read-only host */
  }
};

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---- tiny in-memory rate limiter (per IP) ----
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new AuthError(429, 'Too many attempts. Please wait a few minutes and try again.');
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    // forget visitors who have been quiet for a while
    for (const [k, v] of hits) {
      if (!v.length || now - v[v.length - 1] > 60 * 60 * 1000) hits.delete(k);
    }
  }
}

// ---- signed session tokens ----
const SECRET = () => process.env.SESSION_SECRET || process.env.AES_MASTER_KEY || 'areex-session-fallback-change-me';
const TTL_MS = 30 * 24 * 3600 * 1000;
const sign = (body: string) => crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');

function issueToken(u: UserRec) {
  const body = Buffer.from(JSON.stringify({ uid: u.uid, email: u.email, exp: Date.now() + TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyToken(token: string): { uid: string; email: string } | null {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = sign(body);
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!p.uid || !p.email || Date.now() > Number(p.exp)) return null;
    if (!users[p.email]) return null;
    return { uid: String(p.uid), email: String(p.email) };
  } catch {
    return null;
  }
}

export function customerFromRequest(req: { headers: Record<string, unknown> }) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return token ? verifyToken(token) : null;
}

// ---- register / login ----
const hashPassword = (password: string, salt: string) => crypto.scryptSync(password, salt, 64).toString('hex');
const cleanEmail = (e: unknown) => String(e || '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function registerCustomer(emailRaw: unknown, passwordRaw: unknown) {
  const email = cleanEmail(emailRaw);
  const password = String(passwordRaw || '');
  if (!EMAIL_RE.test(email) || email.length > 120) throw new AuthError(400, 'Please enter a valid email address.');
  if (password.length < 8 || password.length > 72) throw new AuthError(400, 'Password must be 8 to 72 characters.');
  if (users[email]) throw new AuthError(409, 'An account with this email already exists. Please log in.');

  // Create the same login on the panel. If the panel already has this email, refuse.
  try {
    const r = await createPanelUserForSignup(email, password);
    if (r.status === 'exists') {
      throw new AuthError(
        409,
        'This email already has a game-panel account. Please use a different email, or contact support.'
      );
    }
  } catch (e) {
    if (e instanceof AuthError) throw e;
    // panel unreachable: still allow signup; the panel account is created at payment time instead
    console.error('[register] panel account not created:', e instanceof Error ? e.message : e);
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const rec: UserRec = {
    uid: crypto.randomUUID(),
    email,
    salt,
    hash: hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };
  users[email] = rec;
  saveUsers();
  return { token: issueToken(rec), email };
}

export function loginCustomer(emailRaw: unknown, passwordRaw: unknown) {
  const email = cleanEmail(emailRaw);
  const password = String(passwordRaw || '');
  const rec = users[email];
  const wrong = new AuthError(401, 'Wrong email or password.');
  if (!rec) throw wrong;
  const a = Buffer.from(hashPassword(password.slice(0, 72), rec.salt), 'hex');
  const b = Buffer.from(rec.hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw wrong;
  return { token: issueToken(rec), email };
}

// ---- admin tokens (issued by /api/admin/login, required to edit plans) ----
const ADMIN_TTL_MS = 4 * 3600 * 1000; // admin must log in again every 4 hours

export function issueAdminToken(email: string) {
  const body = Buffer.from(JSON.stringify({ role: 'admin', email, exp: Date.now() + ADMIN_TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function adminFromRequest(req: { headers: Record<string, unknown> }, allowedEmails: string[]) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = sign(body);
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (p.role !== 'admin' || Date.now() > Number(p.exp)) return null;
    if (!allowedEmails.includes(String(p.email).toLowerCase())) return null;
    return { email: String(p.email) };
  } catch {
    return null;
  }
}
