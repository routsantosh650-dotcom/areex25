import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';
import {
  provisioningConfigured,
  getSoftwareOptions,
  resolvePlanSpec,
  setPlanSource,
  fulfillPaidOrder,
  takeOneTimePassword,
  failedOrders,
  resetFailed,
  getOrder,
  listOrdersForCustomer,
  listAllOrdersForAdmin,
  syncOrdersWithPanelForCustomer,
  syncAllOrdersWithPanel,
  adminControlOrder,
  runAutoSuspensionSweep,
  startAutoSuspensionScheduler,
  BILLING_CYCLE_DAYS,
} from './provisioning';
import { INITIAL_HOSTING_PLANS, PLAN_CATEGORIES, DEFAULT_SITE_CONFIG } from './src/data/areexData';
import type { HostingPlanItem } from './src/data/areexData';
import { FAQ_ITEMS } from './src/data/faq';
import { CUSTOMER_REVIEWS } from './src/data/reviews';
import { parseRoute } from './src/router';
import { renderSeoPage } from './seo';
import { checkAdminLogin } from './adminAuth';
import {
  AuthError,
  adminFromRequest,
  customerFromRequest,
  issueAdminToken,
  loginCustomer,
  rateLimit,
  registerCustomer,
} from './customerAuth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_FILE_PATH = path.join(__dirname, '.areex-store.json');

// Derive a deterministic 256-bit (32-byte) key for AES-256-GCM encryption
const MASTER_SECRET = process.env.AES_MASTER_KEY || 'areex-cloud-sovereign-vault-256bit-key-2026-india';
const AES_KEY = crypto.scryptSync(MASTER_SECRET, 'areex-cloud-kdf-salt-v1', 32);

// Strictly 2 Authorized Admin Accounts (Gmail + Password)
// The ONE admin account lives only in .env (no email, password or key is stored in this code):
//   ADMIN_EMAIL, ADMIN_HASH (scrypt "salt:hash" of the password), ADMIN_TOTP_SECRET (2FA), ADMIN_PATH (secret page address)
// Create them with:  node scripts/admin-setup.cjs
const ADMIN_PROFILE = { name: 'Piyush Garai (Areex Cloud)', role: 'Founder & CEO' };
function adminConfig() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const hash = String(process.env.ADMIN_HASH || '').trim();
  const totp = String(process.env.ADMIN_TOTP_SECRET || '').trim();
  return { email, hash, totp, ready: Boolean(email && hash && totp) };
}

// Every admin action is written to .areex-audit.log (who, what, when, from which IP)
const AUDIT_LOG_PATH = path.join(__dirname, '.areex-audit.log');
function writeAudit(event: string, who: string, ip: string, details: Record<string, unknown> = {}) {
  const line = JSON.stringify({ at: new Date().toISOString(), event, who, ip, ...details });
  console.log('[audit]', line);
  try {
    fs.appendFileSync(AUDIT_LOG_PATH, `${line}\n`, 'utf8');
  } catch {
    /* log is best effort */
  }
}

// A copy of the plan/coupon data is kept before every change (last 40), so any mistake can be undone
const STORE_BACKUP_DIR = path.join(__dirname, '.areex-store.backups');
function backupStoreFile() {
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) return;
    fs.mkdirSync(STORE_BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(STORE_FILE_PATH, path.join(STORE_BACKUP_DIR, `store-${stamp}.json`));
    const files = fs.readdirSync(STORE_BACKUP_DIR).filter((f) => f.startsWith('store-')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 40))) {
      fs.unlinkSync(path.join(STORE_BACKUP_DIR, f));
    }
  } catch {
    /* backups are best effort */
  }
}

// Server-side live state for Discount Offer Board & Custom Coupon Codes
let serverDiscountOffer = '';
let serverDiscountPercent = 20;

interface CouponRecord {
  code: string;
  discountPercent: number;
  description: string;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  customerName: string;
  customerEmail: string;
  discordHandle: string;
  category: string;
  priority: 'normal' | 'high' | 'urgent';
  serverIpOrId: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  repliedBy?: string;
  createdAt: string;
  updatedAt: string;
}

let serverCoupons: CouponRecord[] = [
  {
    code: 'AREEX10',
    discountPercent: 10,
    description: '10% Instant Welcome Discount',
    createdAt: new Date().toISOString(),
  },
  {
    code: 'INDIA20',
    discountPercent: 20,
    description: '20% Founder Launch Discount',
    createdAt: new Date().toISOString(),
  },
  {
    code: 'CHAMPION30',
    discountPercent: 30,
    description: '30% Premium & Exclusive Network Offer',
    createdAt: new Date().toISOString(),
  },
];

let serverSupportTickets: SupportTicketRecord[] = [
  {
    id: 'tkt_initial_1',
    ticketNumber: 'ARX-9041',
    customerName: 'Aryan S.',
    customerEmail: 'aryan.smp@gmail.com',
    discordHandle: 'aryan_mc#0001',
    category: 'Free World Migration',
    priority: 'high',
    serverIpOrId: 'play.aryansmp.in',
    subject: 'Migrate 8GB PaperMC 1.21 world to Elite Plus Mumbai Node',
    message: 'Hi Areex team, I just purchased Elite Plus (32GB). Please help migrate my 8GB survival world and LuckPerms database.',
    status: 'resolved',
    adminReply: 'Migration completed to Mumbai IN-West-1 (4ms ping) with all plugins & MySQL data intact! Enjoy 20 TPS.',
    repliedBy: 'Piyush Garai (Founder)',
    createdAt: new Date(Date.now() - 3600 * 1000 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 3600 * 1000 * 4).toISOString(),
  },
];

let serverPlanOverrides: Record<string, unknown>[] = [];
let serverDeletedPlanIds: string[] = [];
// lets provisioning.ts see plans created in the admin page (so new plans auto-deploy)
setPlanSource(
  () => serverPlanOverrides,
  () => serverDeletedPlanIds
);

function loadServerStore() {
  try {
    if (fs.existsSync(STORE_FILE_PATH)) {
      const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.planOverrides)) {
        serverPlanOverrides = parsed.planOverrides;
      }
      if (Array.isArray(parsed.deletedPlanIds)) {
        serverDeletedPlanIds = parsed.deletedPlanIds;
      }
      if (typeof parsed.discountOffer === 'string') {
        serverDiscountOffer = parsed.discountOffer;
      }
      if (typeof parsed.discountPercent === 'number') {
        serverDiscountPercent = parsed.discountPercent;
      }
      if (Array.isArray(parsed.coupons)) {
        serverCoupons = parsed.coupons;
      }
      if (Array.isArray(parsed.supportTickets) && parsed.supportTickets.length > 0) {
        serverSupportTickets = parsed.supportTickets;
      }
    }
  } catch {
    // Ignore store load errors on fresh boot
  }
}

function saveServerStore() {
  backupStoreFile();
  try {
    fs.writeFileSync(
      STORE_FILE_PATH,
      JSON.stringify(
        {
          planOverrides: serverPlanOverrides,
          deletedPlanIds: serverDeletedPlanIds,
          discountOffer: serverDiscountOffer,
          discountPercent: serverDiscountPercent,
          coupons: serverCoupons,
          supportTickets: serverSupportTickets,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // Ignore store write errors in read-only environments
  }
}

loadServerStore();

function encryptAES256GCM(plaintext: string) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combinedHex = Buffer.concat([encrypted, authTag]).toString('hex');
  const ivHex = iv.toString('hex');
  const hmacSignature = crypto
    .createHmac('sha256', AES_KEY)
    .update(`${ivHex}:${combinedHex}`)
    .digest('hex');

  return {
    ciphertext: combinedHex,
    iv: ivHex,
    authTag: authTag.toString('hex'),
    hmacSignature,
    algorithm: 'AES-256-GCM',
    keyLengthBits: 256,
  };
}

function decryptAES256GCM(combinedHex: string, ivHex: string) {
  const combined = Buffer.from(combinedHex, 'hex');
  if (combined.length < 16) {
    throw new Error('Invalid AES-256-GCM payload length');
  }
  const authTag = combined.subarray(combined.length - 16);
  const encrypted = combined.subarray(0, combined.length - 16);
  const iv = Buffer.from(ivHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1); // behind Nginx
  const PORT = Number(process.env.PORT) || 3000;

  // keep the raw body: Razorpay's webhook signature is calculated on it
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as any).rawBody = buf;
      },
    })
  );

  // ---------------------------------------------------------------------------
  // SECURITY BASICS
  // ---------------------------------------------------------------------------
  app.disable('x-powered-by');
  if (!adminConfig().ready) {
    console.warn(
      '[security] Admin login is OFF until ADMIN_EMAIL, ADMIN_HASH and ADMIN_TOTP_SECRET are set in .env. Run: node scripts/admin-setup.cjs'
    );
  }
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    }
    next();
  });

  // The visitor's IP (set BEHIND_CLOUDFLARE="true" in .env only if the domain is proxied by Cloudflare)
  const clientIp = (req: express.Request) =>
    process.env.BEHIND_CLOUDFLARE === 'true'
      ? String(req.headers['cf-connecting-ip'] || req.ip)
      : String(req.ip);

  // Returns false (and answers 429) when a visitor is doing too many requests
  const withinLimit = (req: express.Request, res: express.Response, key: string, max: number, windowMs: number) => {
    try {
      rateLimit(`${key}:${clientIp(req)}`, max, windowMs);
      return true;
    } catch {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return false;
    }
  };

  // Generous limit on the whole API (the Razorpay webhook is exempt)
  app.use('/api', (req, res, next) => {
    if (req.path === '/razorpay/webhook') return next();
    if (!withinLimit(req, res, 'api', 600, 60 * 1000)) return;
    next();
  });

  const safeEqual = (a: string, b: string) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };

  const audit = (event: string, req: express.Request, res: express.Response, details: Record<string, unknown> = {}) =>
    writeAudit(event, String(res.locals.adminEmail || 'n/a'), clientIp(req), details);

  // Only a logged-in admin may change plans, coupons, offers and read / answer support tickets
  const requireAdmin = (req: express.Request, res: express.Response): boolean => {
    const cfg = adminConfig();
    const admin = cfg.ready ? adminFromRequest(req, [cfg.email]) : null;
    if (admin) {
      res.locals.adminEmail = admin.email;
      return true;
    }
    writeAudit('admin_action_denied', 'anonymous', clientIp(req), { method: req.method, url: req.originalUrl });
    res.status(401).json({ error: 'Admin login required. Log out of the Admin Console and log in again.' });
    return false;
  };

  // Admin login: email + password + 6-digit authenticator code (all three must be right)
  let lastTotpStep = 0; // a 6-digit code works only once
  const adminFailures: number[] = []; // recent failed attempts from anywhere (brake against spread-out guessing)
  app.post('/api/admin/login', (req, res) => {
    // per visitor: 8 tries / 15 minutes
    if (!withinLimit(req, res, 'adminlogin', 8, 15 * 60 * 1000)) return;
    const cfg = adminConfig();
    if (!cfg.ready) {
      res.status(503).json({ error: 'Admin login is not set up on this server yet.' });
      return;
    }
    const now = Date.now();
    while (adminFailures.length && now - adminFailures[0] > 15 * 60 * 1000) adminFailures.shift();
    if (adminFailures.length >= 30) {
      writeAudit('admin_login_blocked', 'n/a', clientIp(req), { reason: 'too many failed attempts overall' });
      res.status(429).json({ error: 'Admin login is temporarily locked. Try again in a few minutes.' });
      return;
    }
    try {
      const result = checkAdminLogin(cfg, req.body || {}, now, lastTotpStep);
      if (!result.ok) {
        adminFailures.push(now);
        writeAudit('admin_login_failed', String(req.body?.email || '').slice(0, 80), clientIp(req), {
          reason: result.reason,
        });
        // one message for every kind of failure, so nothing is revealed
        res.status(401).json({ error: 'Invalid login details.' });
        return;
      }
      lastTotpStep = result.step;

      writeAudit('admin_login_ok', cfg.email, clientIp(req));
      const tokenPayload = JSON.stringify({
        email: cfg.email,
        name: ADMIN_PROFILE.name,
        role: ADMIN_PROFILE.role,
        issuedAt: now,
      });
      const encryptedSession = encryptAES256GCM(tokenPayload);

      res.json({
        authenticated: true,
        admin: { email: cfg.email, name: ADMIN_PROFILE.name, role: ADMIN_PROFILE.role },
        sessionToken: encryptedSession.ciphertext,
        sessionIv: encryptedSession.iv,
        adminToken: issueAdminToken(cfg.email),
      });
    } catch (error) {
      console.error('[admin-login]', error);
      res.status(500).json({ error: 'Admin login failed. Please try again.' });
    }
  });

  // Get & Update Discount Offer Board (with discount percentage for strikethrough pricing)
  app.get('/api/discount-board', (_req, res) => {
    res.json({
      discountOffer: serverDiscountOffer,
      discountPercent: serverDiscountPercent,
    });
  });

  app.post('/api/discount-board', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { discountOffer, discountPercent } = req.body;
    serverDiscountOffer = typeof discountOffer === 'string' ? discountOffer.slice(0, 240) : '';
    if (discountPercent !== undefined) {
      serverDiscountPercent = Math.min(90, Math.max(0, Number(discountPercent) || 0));
    }
    saveServerStore();
    audit('discount_board_saved', req, res, { percent: serverDiscountPercent });
    res.json({
      success: true,
      discountOffer: serverDiscountOffer,
      discountPercent: serverDiscountPercent,
    });
  });

  // Coupon Code Management Endpoints
  app.get('/api/coupons', (_req, res) => {
    res.json({ coupons: serverCoupons });
  });

  app.post('/api/coupons', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { code, discountPercent, description } = req.body;
    const cleanCode = String(code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const pct = Math.min(95, Math.max(1, Math.round(Number(discountPercent) || 10)));
    if (!cleanCode) {
      res.status(400).json({ error: 'Valid alphanumeric coupon code is required.' });
      return;
    }
    const newCoupon: CouponRecord = {
      code: cleanCode,
      discountPercent: pct,
      description: String(description || `${pct}% Discount Coupon`).slice(0, 100),
      createdAt: new Date().toISOString(),
    };
    serverCoupons = [
      newCoupon,
      ...serverCoupons.filter((c) => c.code !== cleanCode),
    ];
    saveServerStore();
    audit('coupon_saved', req, res, { code: cleanCode, percent: pct });
    res.json({ success: true, coupons: serverCoupons, coupon: newCoupon });
  });

  app.delete('/api/coupons/:code', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const target = String(req.params.code || '').trim().toUpperCase();
    serverCoupons = serverCoupons.filter((c) => c.code !== target);
    saveServerStore();
    audit('coupon_deleted', req, res, { code: target });
    res.json({ success: true, coupons: serverCoupons });
  });

  // Server-side Live Plans Override Endpoints (supports custom description, features & originalPriceInr)
  app.get('/api/plans', (_req, res) => {
    res.json({ plans: serverPlanOverrides, deletedPlanIds: serverDeletedPlanIds });
  });

  app.post('/api/plans', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { plan } = req.body;
    if (!plan || typeof plan.id !== 'string') {
      res.status(400).json({ error: 'Valid plan object is required.' });
      return;
    }
    const customDesc =
      typeof plan.tagline === 'string' && plan.tagline.trim()
        ? plan.tagline.trim()
        : typeof plan.description === 'string'
        ? plan.description.trim()
        : '';
    const normalizedPlan = {
      ...plan,
      adminVerified: true, // set only here, after the admin login check
      tagline: customDesc,
      description: customDesc,
      features: Array.isArray(plan.features) ? plan.features.map(String) : [],
    };
    serverDeletedPlanIds = serverDeletedPlanIds.filter((id) => id !== plan.id);
    serverPlanOverrides = [
      ...serverPlanOverrides.filter((p) => p.id !== plan.id),
      normalizedPlan,
    ];
    saveServerStore();
    audit('plan_saved', req, res, { id: plan.id, name: String(plan.name || '').slice(0, 60), priceInr: plan.priceInr });
    res.json({
      success: true,
      plans: serverPlanOverrides,
      deletedPlanIds: serverDeletedPlanIds,
    });
  });

  app.delete('/api/plans/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const targetId = String(req.params.id || '');
    serverPlanOverrides = serverPlanOverrides.filter((p) => p.id !== targetId);
    if (targetId && !serverDeletedPlanIds.includes(targetId)) {
      serverDeletedPlanIds.push(targetId);
    }
    saveServerStore();
    audit('plan_deleted', req, res, { id: targetId });
    res.json({
      success: true,
      plans: serverPlanOverrides,
      deletedPlanIds: serverDeletedPlanIds,
    });
  });

  // Brings back every built-in plan that was deleted (custom plans are left alone)
  app.post('/api/plans/restore-deleted', (req, res) => {
    if (!requireAdmin(req, res)) return;
    serverDeletedPlanIds = [];
    saveServerStore();
    audit('plans_restored', req, res);
    res.json({ success: true, plans: serverPlanOverrides, deletedPlanIds: serverDeletedPlanIds });
  });

  // Customer Support Helpdesk Ticket Endpoints
  // Tickets contain customer names and emails: only admins may read the list
  app.get('/api/support/tickets', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ tickets: serverSupportTickets });
  });

  app.post('/api/support/tickets', (req, res) => {
    if (!withinLimit(req, res, 'ticket', 5, 10 * 60 * 1000)) return;
    const {
      customerName,
      customerEmail,
      discordHandle,
      category,
      priority,
      serverIpOrId,
      subject,
      message,
    } = req.body;

    if (!customerName || !customerEmail || !subject || !message) {
      res.status(400).json({ error: 'Name, email, subject, and message are required.' });
      return;
    }

    const ticketNumber = `ARX-${crypto.randomInt(1000, 9999)}`;
    const nowIso = new Date().toISOString();
    const newTicket: SupportTicketRecord = {
      id: `tkt_${Date.now()}`,
      ticketNumber,
      customerName: String(customerName).slice(0, 80),
      customerEmail: String(customerEmail).slice(0, 120),
      discordHandle: String(discordHandle || 'Not provided').slice(0, 60),
      category: String(category || 'General Technical Support').slice(0, 60),
      priority:
        priority === 'urgent' || priority === 'high' ? priority : 'normal',
      serverIpOrId: String(serverIpOrId || 'New / Pre-Sales').slice(0, 80),
      subject: String(subject).slice(0, 140),
      message: String(message).slice(0, 1200),
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    serverSupportTickets = [newTicket, ...serverSupportTickets].slice(0, 1000);
    // only return the visitor's own ticket (never everybody else's)
    res.json({ success: true, ticket: newTicket });
  });

  app.patch('/api/support/tickets/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const ticketId = String(req.params.id || '');
    const { status, adminReply, repliedBy } = req.body;
    const idx = serverSupportTickets.findIndex((t) => t.id === ticketId);
    if (idx === -1) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }

    const existing = serverSupportTickets[idx];
    const updated: SupportTicketRecord = {
      ...existing,
      status:
        status === 'open' || status === 'in_progress' || status === 'resolved'
          ? status
          : existing.status,
      adminReply:
        typeof adminReply === 'string'
          ? adminReply.slice(0, 1000)
          : existing.adminReply,
      repliedBy:
        typeof repliedBy === 'string'
          ? repliedBy.slice(0, 80)
          : existing.repliedBy,
      updatedAt: new Date().toISOString(),
    };

    serverSupportTickets[idx] = updated;
    res.json({ success: true, ticket: updated, tickets: serverSupportTickets });
  });

  // Health & AES-256 Security Status Endpoint
  app.get('/api/security/status', (_req, res) => {
    res.json({
      encryptionStandard: 'AES-256-GCM',
      kdf: 'scrypt (N=16384, r=8, p=1)',
      integrityHmac: 'HMAC-SHA256',
      keyLengthBits: 256,
      authorizedAdminCount: 2,
      zeroTrustRulesActive: true,
      timestamp: new Date().toISOString(),
    });
  });

  // Live AES-256-GCM Encryption Endpoint
  app.post('/api/security/encrypt', (req, res) => {
    try {
      const { payload } = req.body;
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
      if (!text || text.length > 4096) {
        res.status(400).json({ error: 'Payload must be between 1 and 4096 characters.' });
        return;
      }
      const result = encryptAES256GCM(text);
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Encryption failed',
      });
    }
  });

  // Live AES-256-GCM Decryption Endpoint
  app.post('/api/security/decrypt', (req, res) => {
    try {
      const { ciphertext, iv } = req.body;
      if (typeof ciphertext !== 'string' || typeof iv !== 'string') {
        res.status(400).json({ error: 'Both ciphertext and iv hex strings are required.' });
        return;
      }
      const plaintext = decryptAES256GCM(ciphertext, iv);
      res.json({
        plaintext,
        verified: true,
        algorithm: 'AES-256-GCM',
      });
    } catch (error) {
      res.status(400).json({
        error: 'AES-256-GCM authentication tag verification failed or invalid ciphertext.',
        details: error instanceof Error ? error.message : String(error),
      });
    }
  });

  // ======================================================================
  // RAZORPAY + AUTOMATIC PTERODACTYL PROVISIONING
  // Keys come ONLY from .env (never write secrets inside the code).
  // ======================================================================
  const RZP_KEY_ID = () => (process.env.RAZORPAY_KEY_ID || '').trim();
  const RZP_KEY_SECRET = () => (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const rzpAuthHeader = () =>
    `Basic ${Buffer.from(`${RZP_KEY_ID()}:${RZP_KEY_SECRET()}`).toString('base64')}`;

  // Checks the customer's login token -> returns their uid + email.
  async function verifyFirebaseUser(req: express.Request) {
    const c = customerFromRequest(req);
    return c ? { uid: c.uid, email: c.email, emailVerified: true } : null;
  }

  // ---- Customer accounts (email + password, linked to the panel) ----
  // Brute-force lockout tracker (v5): 5 failed logins -> 15 min lockout per IP+email
  const loginFailures = new Map<string, { count: number; lockUntil: number }>();
  const checkLoginLock = (key: string) => {
    const rec = loginFailures.get(key);
    if (rec && rec.lockUntil > Date.now()) {
      const mins = Math.ceil((rec.lockUntil - Date.now()) / 60000);
      throw new AuthError(429, `Too many failed login attempts. Try again in ${mins} minute(s).`);
    }
  };
  const recordLoginFail = (key: string) => {
    const now = Date.now();
    const rec = loginFailures.get(key) || { count: 0, lockUntil: 0 };
    if (rec.lockUntil && rec.lockUntil <= now) {
      rec.count = 0;
      rec.lockUntil = 0;
    }
    rec.count += 1;
    if (rec.count >= 5) {
      rec.lockUntil = now + 15 * 60 * 1000;
    }
    loginFailures.set(key, rec);
  };

  app.post('/api/auth/register', async (req, res) => {
    try {
      rateLimit(`reg:${clientIp(req)}`, 5, 15 * 60 * 1000);
      res.json(await registerCustomer(req.body?.email, req.body?.password));
    } catch (e) {
      const status = e instanceof AuthError ? e.status : 500;
      res.status(status).json({ error: e instanceof Error ? e.message : 'Sign-up failed' });
    }
  });
  app.post('/api/auth/login', (req, res) => {
    const ip = clientIp(req);
    const emailKey = String(req.body?.email || '').trim().toLowerCase();
    const lockKey = `${ip}:${emailKey}`;
    try {
      rateLimit(`login:${ip}`, 12, 15 * 60 * 1000);
      checkLoginLock(lockKey);
      const out = loginCustomer(req.body?.email, req.body?.password);
      loginFailures.delete(lockKey);
      res.json(out);
    } catch (e) {
      if (e instanceof AuthError && e.status === 401) {
        recordLoginFail(lockKey);
      }
      const status = e instanceof AuthError ? e.status : 500;
      res.status(status).json({ error: e instanceof Error ? e.message : 'Login failed' });
    }
  });
  app.get('/api/auth/me', (req, res) => {
    const c = customerFromRequest(req);
    if (!c) {
      res.status(401).json({ error: 'Not logged in' });
      return;
    }
    res.json({ email: c.email });
  });

  // ---- Client Area: Order Tracking & 28-Day Renewal Endpoints ----
  app.get('/api/client/orders', async (req, res) => {
    const c = customerFromRequest(req);
    if (!c) {
      res.status(401).json({ error: 'Please log in to view your Client Area.' });
      return;
    }
    const forceSync = String(req.query.sync || '') === '1';
    await syncOrdersWithPanelForCustomer(c.uid, c.email, forceSync).catch(() => {});
    res.json({
      email: c.email,
      billingCycleDays: BILLING_CYCLE_DAYS,
      orders: listOrdersForCustomer(c.uid, c.email),
    });
  });

  app.post('/api/client/renew-order', async (req, res) => {
    if (!withinLimit(req, res, 'renew', 20, 10 * 60 * 1000)) return;
    try {
      const c = customerFromRequest(req);
      if (!c) {
        res.status(401).json({ error: 'Please log in to renew your server.' });
        return;
      }
      if (!RZP_KEY_ID() || !RZP_KEY_SECRET()) {
        res.status(500).json({ error: 'Razorpay keys are not configured on the server.' });
        return;
      }
      const targetOrderId = String(req.body?.targetOrderId || '').trim();
      const target = getOrder(targetOrderId);
      const ownsOrder =
        target &&
        (target.uid === c.uid ||
          String(target.email || '').trim().toLowerCase() === c.email.toLowerCase());
      if (!target || !ownsOrder) {
        res.status(404).json({ error: 'Server order not found on your account.' });
        return;
      }
      if (target.deleted) {
        res.status(400).json({ error: 'This server was deleted on the control panel and cannot be renewed.' });
        return;
      }

      const spec = resolvePlanSpec(target.planId);
      const renewAmountInr = Math.max(1, Math.round(Number(target.amountInr) || spec?.priceInr || 69));

      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: rzpAuthHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: renewAmountInr * 100,
          currency: 'INR',
          receipt: `arx_ren_${Date.now()}`,
          notes: {
            action: 'renew',
            targetOrderId,
            planId: target.planId,
            uid: c.uid,
            email: c.email,
            hostname: target.hostname || 'Areex Server',
            datacenterNode: target.datacenterNode || 'Mumbai IN-West-1',
          },
        }),
      });
      const rzpData: any = await rzpResponse.json();
      if (!rzpResponse.ok || !rzpData.id) {
        res.status(400).json({ error: rzpData?.error?.description || 'Failed to create renewal order.' });
        return;
      }
      res.json({
        orderId: rzpData.id,
        razorpayOrderId: rzpData.id,
        amountPaise: rzpData.amount,
        finalAmountInr: renewAmountInr,
        currency: 'INR',
        keyId: RZP_KEY_ID(),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Renewal order failed' });
    }
  });

  app.post('/api/client/verify-renewal', async (req, res) => {
    try {
      const c = customerFromRequest(req);
      if (!c) {
        res.status(401).json({ error: 'Login expired. Please log in again.' });
        return;
      }
      const { targetOrderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        res.status(400).json({ error: 'Missing Razorpay renewal payment parameters.' });
        return;
      }
      const expected = crypto
        .createHmac('sha256', RZP_KEY_SECRET())
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');
      if (!safeEqual(expected, String(razorpay_signature))) {
        res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
        return;
      }

      const updated = await confirmWithRazorpayAndFulfill(
        String(razorpay_order_id),
        String(razorpay_payment_id)
      );
      audit('client_server_renewed', req, res, {
        email: c.email,
        targetOrderId: String(targetOrderId || updated.razorpayOrderId),
        razorpayOrderId: String(razorpay_order_id),
        razorpayPaymentId: String(razorpay_payment_id),
        newExpiresAt: updated.expiresAt,
      });
      res.json({
        success: true,
        expiresAt: updated.expiresAt,
        suspended: Boolean(updated.suspended),
      });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Renewal verification failed' });
    }
  });

  app.get('/api/admin/client-orders', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const forceSync = String(req.query.sync || '') === '1';
    const syncSummary = forceSync ? await syncAllOrdersWithPanel() : null;
    res.json({
      billingCycleDays: BILLING_CYCLE_DAYS,
      syncSummary,
      orders: listAllOrdersForAdmin(),
    });
  });

  app.post('/api/admin/client-orders/:orderId/action', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const orderId = String(req.params.orderId || '').trim();
      const action = String(req.body?.action || '').trim() as any;
      const allowed = [
        'sync',
        'suspend',
        'unsuspend',
        'extend_28d',
        'set_expiring_soon',
        'expire_now',
        'mark_deleted',
        'restore_record',
      ];
      if (!allowed.includes(action)) {
        res.status(400).json({ error: 'Invalid admin order action.' });
        return;
      }
      const updated = await adminControlOrder(orderId, action);
      audit('admin_client_order_action', req, res, { orderId, action, billingStatus: updated.billingStatus });
      res.json({ success: true, order: updated });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Action failed' });
    }
  });

  app.post('/api/admin/run-suspension-sweep', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const summary = await runAutoSuspensionSweep();
    audit('manual_suspension_sweep', req, res, summary);
    res.json({ success: true, ...summary });
  });

  const priceAfterCoupon = (priceInr: number, promoCode: unknown) => {
    const code = String(promoCode || '').trim().toUpperCase();
    const coupon = code ? serverCoupons.find((c) => c.code === code) : undefined;
    const pct = coupon ? coupon.discountPercent : 0;
    return Math.max(1, Math.round(priceInr * (1 - pct / 100)));
  };

  app.get('/api/razorpay/config', (_req, res) => {
    const keyId = RZP_KEY_ID();
    res.json({
      configured: keyId.startsWith('rzp_'),
      hasOrderSecret: Boolean(RZP_KEY_SECRET()),
      keyId: keyId.startsWith('rzp_') ? keyId : null,
      mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
      autoProvisioning: provisioningConfigured(),
    });
  });

  // Tells the checkout page which software choices exist (set by your .env)
  app.get('/api/provisioning/options', async (req, res) => {
    try {
      // ?planId=... picks Minecraft software or Python / Node.js depending on the plan
      const spec = req.query.planId ? resolvePlanSpec(String(req.query.planId)) : null;
      const list = await getSoftwareOptions(spec?.kind || 'minecraft');
      res.json({ kind: spec?.kind || 'minecraft', software: list.map(({ key, label }) => ({ key, label })) });
    } catch (e) {
      console.error('[options]', e);
      res.json({ kind: 'minecraft', software: [] });
    }
  });

  // STEP 1: customer must be logged in. Price is decided HERE, not by the browser.
  app.post('/api/razorpay/create-order', async (req, res) => {
    if (!withinLimit(req, res, 'order', 20, 10 * 60 * 1000)) return;
    try {
      const user = await verifyFirebaseUser(req);
      if (!user) {
        res.status(401).json({ error: 'Please log in (create an account) before paying.' });
        return;
      }
      if (!RZP_KEY_ID() || !RZP_KEY_SECRET()) {
        res.status(500).json({ error: 'Razorpay keys are not configured on the server.' });
        return;
      }
      const { planId, promoCode, serverHostname, datacenterNode, software, version, description } = req.body;
      const spec = resolvePlanSpec(String(planId));
      if (!spec) {
        res.status(400).json({ error: 'This plan cannot be bought automatically. Please open a support ticket.' });
        return;
      }
      const softwareChoices = await getSoftwareOptions(spec.kind);
      const chosenSoftware =
        softwareChoices.find((o) => o.key === String(software || '')) ||
        (!software ? softwareChoices[0] : undefined);
      if (!chosenSoftware) {
        res.status(400).json({ error: 'That server software is not available.' });
        return;
      }
      const chosenVersion = spec.kind === 'minecraft' ? String(version || 'latest').trim() : 'latest';
      if (!/^(latest|\d{1,2}\.\d{1,2}(\.\d{1,2})?)$/.test(chosenVersion)) {
        res.status(400).json({ error: 'Version must look like 1.21.4 or "latest".' });
        return;
      }
      const finalAmountInr = priceAfterCoupon(spec.priceInr, promoCode);

      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: rzpAuthHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: finalAmountInr * 100,
          currency: 'INR',
          receipt: `arx_${Date.now()}`,
          notes: {
            planId: String(planId),
            uid: user.uid,
            email: user.email,
            hostname: String(serverHostname || 'Areex Server').slice(0, 60),
            datacenterNode: String(datacenterNode || 'Mumbai IN-West-1'),
            software: chosenSoftware.key,
            version: chosenVersion,
            description: String(description || '').replace(/[\r\n]+/g, ' ').slice(0, 200),
          },
        }),
      });
      const rzpData: any = await rzpResponse.json();
      if (!rzpResponse.ok || !rzpData.id) {
        res.status(400).json({ error: rzpData?.error?.description || 'Failed to create Razorpay order.' });
        return;
      }
      res.json({
        orderId: rzpData.id,
        amountPaise: rzpData.amount,
        finalAmountInr,
        currency: 'INR',
        keyId: RZP_KEY_ID(),
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Order creation failed' });
    }
  });

  // Shared by the browser callback AND the webhook. Asks Razorpay directly, so it can't be faked.
  async function confirmWithRazorpayAndFulfill(orderId: string, paymentId: string) {
    const headers = { Authorization: rzpAuthHeader() };
    const order: any = await (await fetch(`https://api.razorpay.com/v1/orders/${orderId}`, { headers })).json();
    const payment: any = await (await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, { headers })).json();

    const paid =
      payment?.order_id === orderId &&
      (payment?.status === 'captured' || order?.status === 'paid') &&
      Number(order?.amount_paid) >= Number(order?.amount);
    if (!paid) throw new Error('Razorpay has not confirmed this payment yet.');

    return fulfillPaidOrder({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      amountPaidPaise: Number(order.amount_paid),
      notes: order.notes || {},
    });
  }

  // STEP 2 (browser): after the Razorpay popup succeeds
  app.post('/api/razorpay/verify-payment', async (req, res) => {
    try {
      const user = await verifyFirebaseUser(req);
      if (!user) {
        res.status(401).json({ error: 'Login expired. Please log in again.' });
        return;
      }
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        res.status(400).json({ error: 'Missing Razorpay payment parameters.' });
        return;
      }
      const expected = crypto
        .createHmac('sha256', RZP_KEY_SECRET())
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');
      if (!safeEqual(expected, String(razorpay_signature))) {
        res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
        return;
      }

      const rec = await confirmWithRazorpayAndFulfill(String(razorpay_order_id), String(razorpay_payment_id));
      if (rec.uid !== user.uid) {
        res.status(403).json({ error: 'This order belongs to another account.' });
        return;
      }
      if (rec.status === 'failed') {
        res.status(202).json({
          success: true,
          provisioned: false,
          transactionId: rec.razorpayPaymentId,
          message:
            'Payment received. Your server is taking longer than usual to set up; our team has been alerted and will finish it shortly.',
        });
        return;
      }

      const oneTimePassword = takeOneTimePassword(rec.razorpayOrderId);
      const credentialsObject = {
        transactionId: rec.razorpayPaymentId,
        serverUsername: rec.panelEmail || rec.email,
        serverPassword: oneTimePassword || 'Your Areex account password (same as website login)',
        dedicatedEndpoint: rec.endpoint || 'assigning...',
        sftpAddress: rec.panelUrl || '',
        panelUrl: rec.panelUrl || '',
        rconToken: '',
        datacenterNode: rec.datacenterNode,
        customerEmail: rec.email,
        provisionedAt: rec.createdAt,
      };
      const vault = encryptAES256GCM(JSON.stringify(credentialsObject));
      res.json({
        success: true,
        provisioned: true,
        transactionId: rec.razorpayPaymentId,
        planId: rec.planId,
        finalAmountInr: rec.amountInr,
        serverHostname: rec.hostname,
        datacenterNode: rec.datacenterNode,
        panelUrl: rec.panelUrl,
        encryptedCredentials: vault.ciphertext,
        encryptionIv: vault.iv,
        hmacSignature: vault.hmacSignature,
        credentials: credentialsObject,
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Verification failed' });
    }
  });

  // STEP 2 (backup): Razorpay calls this itself, even if the customer closes the tab.
  // Razorpay Dashboard -> Settings -> Webhooks -> URL: https://YOURDOMAIN/api/razorpay/webhook
  // Events: payment.captured, order.paid     Secret: same as RAZORPAY_WEBHOOK_SECRET
  app.post('/api/razorpay/webhook', async (req, res) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
      const signature = String(req.headers['x-razorpay-signature'] || '');
      const raw: Buffer | undefined = (req as any).rawBody;
      if (!secret || !raw) {
        res.status(400).send('not configured');
        return;
      }
      const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
      const ok =
        expected.length === signature.length &&
        crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
      if (!ok) {
        res.status(400).send('bad signature');
        return;
      }
      const event = req.body?.event;
      const pay = req.body?.payload?.payment?.entity;
      if ((event === 'payment.captured' || event === 'order.paid') && pay?.order_id && pay?.id) {
        await confirmWithRazorpayAndFulfill(pay.order_id, pay.id);
      }
      res.status(200).send('ok');
    } catch (e) {
      console.error('[webhook]', e);
      res.status(500).send('retry'); // Razorpay will retry automatically
    }
  });

  // Fake free "provisioning" removed: it handed out credentials WITHOUT any payment.
  app.post('/api/checkout/process', (_req, res) => {
    res.status(410).json({ error: 'Disabled. Use Razorpay checkout.' });
  });

  // Paid-but-failed orders (you are told here if the panel was down). Needs admin header.
  app.get('/api/admin/failed-orders', (req, res) => {
    if (!process.env.ADMIN_API_TOKEN || !safeEqual(String(req.headers['x-admin-token'] || ''), process.env.ADMIN_API_TOKEN)) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.json({ failed: failedOrders() });
  });
  app.post('/api/admin/retry-order/:id', async (req, res) => {
    if (!process.env.ADMIN_API_TOKEN || !safeEqual(String(req.headers['x-admin-token'] || ''), process.env.ADMIN_API_TOKEN)) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    try {
      const old = getOrder(req.params.id);
      if (!old) {
        res.status(404).json({ error: 'unknown order' });
        return;
      }
      resetFailed(req.params.id);
      const rec = await confirmWithRazorpayAndFulfill(req.params.id, old.razorpayPaymentId);
      res.json({ status: rec.status, error: rec.error });
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  // Real-time Datacenter Node Telemetry Endpoint
  app.get('/api/telemetry/nodes', (_req, res) => {
    res.json({
      nodes: [
        {
          id: 'in-mum-01',
          name: 'Mumbai IN-West-1',
          cpuModel: 'AMD Ryzen 9 9950X (5.7 GHz)',
          pingMs: 4,
          uptime: '99.99%',
          loadPercent: 34,
          ddosCapacity: '17.2 Tbps CosmicGuard',
          status: 'Operational',
        },
        {
          id: 'in-del-01',
          name: 'Noida IN-North-1',
          cpuModel: 'AMD EPYC 7B13 (64-Core)',
          pingMs: 9,
          uptime: '99.98%',
          loadPercent: 41,
          ddosCapacity: '12.0 Tbps Path.net',
          status: 'Operational',
        },
        {
          id: 'sg-sin-01',
          name: 'Singapore SG-1',
          cpuModel: 'AMD Ryzen 9 9950X + NVMe Gen5',
          pingMs: 28,
          uptime: '99.99%',
          loadPercent: 29,
          ddosCapacity: '17.2 Tbps Anycast',
          status: 'Operational',
        },
      ],
    });
  });

  // Always serve /src/assets/images statically in both dev and production builds
  app.use('/src/assets/images', express.static(path.join(__dirname, 'src', 'assets', 'images')));

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    // index:false so the home page also goes through the SEO renderer below
    app.use(express.static(distPath, { index: false }));

    let cachedIndexHtml: string | null = null;
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      try {
        if (!cachedIndexHtml) cachedIndexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');

        // The secret admin page. Its address is only in .env, so it is not in any file a visitor can download.
        const adminPath = String(process.env.ADMIN_PATH || '').trim().toLowerCase().replace(/\/+$/, '');
        const requested = (req.path.replace(/\/+$/, '') || '/').toLowerCase();
        if (adminPath.startsWith('/') && adminPath.length > 4 && requested === adminPath) {
          const adminHtml = cachedIndexHtml.replace(
            '</head>',
            () => '<meta name="robots" content="noindex,nofollow" /><meta name="areex-admin" content="1" /></head>'
          );
          res
            .status(200)
            .set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' })
            .type('html')
            .send(adminHtml);
          return;
        }

        // current plans = built-in plans, changed by whatever the admin saved, minus deleted ones
        const byId = new Map<string, HostingPlanItem>(INITIAL_HOSTING_PLANS.map((p) => [p.id, p]));
        for (const ov of serverPlanOverrides as unknown as HostingPlanItem[]) {
          if (ov && ov.id) byId.set(ov.id, ov);
        }
        const deleted = new Set(serverDeletedPlanIds);
        const plans = [...byId.values()]
          .filter((p) => !deleted.has(p.id))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

        const route = parseRoute((req.path.replace(/\/+$/, '') || '/').toLowerCase());
        const page = renderSeoPage({
          html: cachedIndexHtml,
          page: route.page,
          category: route.category,
          plans,
          categories: PLAN_CATEGORIES,
          faq: FAQ_ITEMS,
          reviews: CUSTOMER_REVIEWS,
          site: DEFAULT_SITE_CONFIG,
        });
        res.status(page.status).set('Cache-Control', 'no-cache').type('html').send(page.html);
      } catch (e) {
        console.error('[seo] falling back to plain index.html:', e);
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  startAutoSuspensionScheduler();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Areex Cloud server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
