import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sendOrderInvoiceEmail } from './mailer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORDERS_FILE = path.join(__dirname, '.areex-orders.json');

export type PlanKind = 'minecraft' | 'bot';
export interface PlanSpec {
  priceInr: number;
  ramMb: number;
  cpuPercent: number;
  diskMb: number;
  kind?: PlanKind;
}

const GB = 1024;
export const PLAN_SPECS: Record<string, PlanSpec> = {
  budget_pro: { priceInr: 69, ramMb: 4 * GB, cpuPercent: 150, diskMb: 25 * GB },
  budget_max: { priceInr: 129, ramMb: 8 * GB, cpuPercent: 250, diskMb: 50 * GB },
  budget_titan: { priceInr: 199, ramMb: 12 * GB, cpuPercent: 350, diskMb: 80 * GB },
  budget_sudopodia: { priceInr: 279, ramMb: 16 * GB, cpuPercent: 500, diskMb: 120 * GB },
  budget_infinity: { priceInr: 349, ramMb: 24 * GB, cpuPercent: 650, diskMb: 160 * GB },
  budget_omega: { priceInr: 449, ramMb: 32 * GB, cpuPercent: 800, diskMb: 200 * GB },
  premium_elite: { priceInr: 399, ramMb: 24 * GB, cpuPercent: 700, diskMb: 350 * GB },
  premium_elite_plus: { priceInr: 499, ramMb: 32 * GB, cpuPercent: 800, diskMb: 500 * GB },
  premium_enterprise: { priceInr: 649, ramMb: 48 * GB, cpuPercent: 1200, diskMb: 750 * GB },
  premium_enterprise_plus: { priceInr: 799, ramMb: 64 * GB, cpuPercent: 1600, diskMb: 1024 * GB },
  premium_titan: { priceInr: 1299, ramMb: 128 * GB, cpuPercent: 3200, diskMb: 2048 * GB },
  premium_titan_max: { priceInr: 2499, ramMb: 256 * GB, cpuPercent: 6400, diskMb: 4096 * GB },
  exclusive_core: { priceInr: 1499, ramMb: 64 * GB, cpuPercent: 1600, diskMb: 1024 * GB },
  exclusive_matrix: { priceInr: 2799, ramMb: 128 * GB, cpuPercent: 3200, diskMb: 2048 * GB },
  exclusive_apex: { priceInr: 4999, ramMb: 256 * GB, cpuPercent: 6400, diskMb: 4096 * GB },
};

const BOT_SPECS: Record<string, PlanSpec> = {
  bot_starter: { priceInr: 29, ramMb: 1 * GB, cpuPercent: 100, diskMb: 5 * GB, kind: 'bot' },
  bot_pro: { priceInr: 59, ramMb: 2 * GB, cpuPercent: 200, diskMb: 15 * GB, kind: 'bot' },
  bot_cluster: { priceInr: 119, ramMb: 4 * GB, cpuPercent: 400, diskMb: 35 * GB, kind: 'bot' },
};

let customPlansSource: () => any[] = () => [];
let deletedPlansSource: () => string[] = () => [];
export function setPlanSource(plans: () => any[], deleted: () => string[]) {
  customPlansSource = plans;
  deletedPlansSource = deleted;
}

function parseSizeToMb(text: unknown): number {
  const m = String(text || '').match(/([\d.]+)\s*(tb|gb|mb)/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  return Math.round(n * (unit === 'tb' ? 1024 * 1024 : unit === 'gb' ? 1024 : 1));
}
function parseCpuPercent(text: unknown): number {
  const t = String(text || '');
  const pct = t.match(/([\d.]+)\s*%/);
  if (pct) return Math.round(parseFloat(pct[1]));
  const cores = t.match(/([\d.]+)\s*(v?cpu|cores?|threads?)/i);
  if (cores) return Math.round(parseFloat(cores[1]) * 100);
  return 0;
}

export function resolvePlanSpec(planId: string): (PlanSpec & { kind: PlanKind }) | null {
  const id = String(planId || '');
  const adminOverride = customPlansSource().find((p) => p && p.id === id && p.adminVerified === true);
  const overridePrice =
    adminOverride && Number(adminOverride.priceInr) >= 1 && Number(adminOverride.priceInr) <= 500000
      ? Math.round(Number(adminOverride.priceInr))
      : null;
  if (PLAN_SPECS[id]) return { ...PLAN_SPECS[id], priceInr: overridePrice ?? PLAN_SPECS[id].priceInr, kind: 'minecraft' };
  if (BOT_SPECS[id]) return { ...BOT_SPECS[id], priceInr: overridePrice ?? BOT_SPECS[id].priceInr, kind: 'bot' };
  if (deletedPlansSource().includes(id)) return null;

  const plan = customPlansSource().find((p) => p && p.id === id);
  if (!plan || plan.adminVerified !== true) return null;
  const category = String(plan.category || '');
  const kind: PlanKind | null =
    category === 'bot' ? 'bot' : ['budget', 'premium', 'exclusive'].includes(category) ? 'minecraft' : null;
  if (!kind) return null;

  const priceInr = Math.round(Number(plan.priceInr));
  const ramMb = parseSizeToMb(plan.ram);
  const diskMb = parseSizeToMb(plan.storage);
  const cpuPercent = parseCpuPercent(plan.cpu);
  const sane =
    priceInr >= 1 &&
    priceInr <= 500000 &&
    ramMb >= 256 &&
    ramMb <= 512 * GB &&
    diskMb >= 1024 &&
    diskMb <= 8 * 1024 * GB &&
    cpuPercent >= 25 &&
    cpuPercent <= 12800;
  if (!sane) return null;
  return { priceInr, ramMb, cpuPercent, diskMb, kind };
}

const cfg = () => ({
  url: (process.env.PTERO_URL || '').replace(/\/+$/, ''),
  apiKey: process.env.PTERO_APP_API_KEY || '',
  nestId: Number(process.env.PTERO_NEST_ID || 0),
  eggId: Number(process.env.PTERO_EGG_ID || 0),
  locations: {
    'Mumbai IN-West-1': Number(process.env.PTERO_LOCATION_MUMBAI || 0),
    'Noida IN-North-1': Number(process.env.PTERO_LOCATION_NOIDA || 0),
    'Singapore SG-1': Number(process.env.PTERO_LOCATION_SINGAPORE || 0),
  } as Record<string, number>,
});

export interface SoftwareOption {
  key: string;
  label: string;
  eggId: number;
  nestId: number;
}
interface PanelEgg {
  id: number;
  nestId: number;
  name: string;
}

let eggCache: { at: number; eggs: PanelEgg[] } | null = null;
async function listPanelEggs(): Promise<PanelEgg[]> {
  if (eggCache && Date.now() - eggCache.at < 5 * 60 * 1000) return eggCache.eggs;
  const eggs: PanelEgg[] = [];
  try {
    const data = await ptero('GET', '/eggs?per_page=100');
    for (const egg of data?.data || []) {
      const a = egg.attributes || {};
      eggs.push({ id: Number(a.id), nestId: Number(a.nest || 1), name: String(a.name || '') });
    }
  } catch (e: any) {
    if (e?.status !== 404) throw e;
    const data = await ptero('GET', '/nests?include=eggs&per_page=100');
    for (const nest of data?.data || []) {
      for (const egg of nest.attributes?.relationships?.eggs?.data || []) {
        eggs.push({ id: Number(egg.attributes.id), nestId: Number(nest.attributes.id), name: String(egg.attributes.name) });
      }
    }
  }
  eggCache = { at: Date.now(), eggs };
  return eggs;
}

function pickEgg(eggs: PanelEgg[], envId: number, test: RegExp): PanelEgg | undefined {
  if (envId > 0) {
    const forced = eggs.find((e) => e.id === envId);
    if (forced) return forced;
  }
  const matches = eggs.filter((e) => test.test(e.name));
  return matches.find((e) => /generic/i.test(e.name)) || matches[0];
}

export async function getSoftwareOptions(kind: PlanKind = 'minecraft'): Promise<SoftwareOption[]> {
  const e = process.env;
  const c = cfg();

  if (kind === 'bot') {
    const eggs = await listPanelEggs();
    const out: SoftwareOption[] = [];
    const py = pickEgg(eggs, Number(e.PTERO_EGG_PYTHON || 0), /python/i);
    const node = pickEgg(eggs, Number(e.PTERO_EGG_NODEJS || 0), /node/i);
    if (py) out.push({ key: 'python', label: 'Python', eggId: py.id, nestId: py.nestId });
    if (node) out.push({ key: 'nodejs', label: 'Node.js', eggId: node.id, nestId: node.nestId });
    return out;
  }

  const fromEnv: { key: string; label: string; eggId: number }[] = [
    { key: 'paper', label: 'Paper (recommended)', eggId: Number(e.PTERO_EGG_ID || 0) },
    { key: 'purpur', label: 'Purpur', eggId: Number(e.PTERO_EGG_PURPUR || 0) },
    { key: 'vanilla', label: 'Vanilla', eggId: Number(e.PTERO_EGG_VANILLA || 0) },
    { key: 'fabric', label: 'Fabric', eggId: Number(e.PTERO_EGG_FABRIC || 0) },
    { key: 'forge', label: 'Forge', eggId: Number(e.PTERO_EGG_FORGE || 0) },
  ];
  const out: SoftwareOption[] = fromEnv
    .filter((o) => o.eggId > 0)
    .map((o) => ({ ...o, nestId: c.nestId }));

  if (e.PTERO_AUTODETECT_MC_EGGS !== 'false' && c.url && c.apiKey) {
    try {
      const eggs = await listPanelEggs();
      for (const egg of eggs) {
        if (out.some((o) => o.eggId === egg.id)) continue;
        if (/python|node\.?js|discord|bot/i.test(egg.name)) continue;
        out.push({ key: `egg_${egg.id}`, label: egg.name, eggId: egg.id, nestId: egg.nestId });
      }
    } catch {
      /* panel unreachable */
    }
  }
  return out;
}

export function provisioningConfigured(): boolean {
  const c = cfg();
  return Boolean(c.url && c.apiKey && c.eggId);
}

async function ptero(method: string, endpoint: string, body?: unknown) {
  const c = cfg();
  const res = await fetch(`${c.url}/api/application${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${c.apiKey}`,
      Accept: 'Application/vnd.pterodactyl.v1+json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* non-json */
  }
  if (!res.ok) {
    const detail = data?.errors?.[0]?.detail || text.slice(0, 200);
    const err: any = new Error(`Pterodactyl ${method} ${endpoint} failed (${res.status}): ${detail}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const BILLING_CYCLE_DAYS = 28;
export const BILLING_CYCLE_MS = BILLING_CYCLE_DAYS * 24 * 60 * 60 * 1000;

export interface OrderRenewalEntry {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountInr: number;
  renewedAt: string;
  newExpiresAt: string;
}

export interface OrderRecord {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  status: 'processing' | 'fulfilled' | 'failed';
  planId: string;
  uid: string;
  email: string;
  hostname: string;
  datacenterNode: string;
  amountInr: number;
  panelUrl?: string;
  panelEmail?: string;
  panelPassword?: string;
  serverId?: number;
  serverIdentifier?: string;
  endpoint?: string;
  error?: string;
  createdAt: string;
  billingCycleDays?: number;
  expiresAt?: string;
  suspended?: boolean;
  suspendedAt?: string;
  deleted?: boolean;
  deletedAt?: string;
  lastRenewedAt?: string;
  renewalCount?: number;
  renewals?: OrderRenewalEntry[];
  reminderEmailSentCycle?: number;
  expiryEmailSentCycle?: number;
}

let orders: Record<string, OrderRecord> = {};
try {
  if (fs.existsSync(ORDERS_FILE)) orders = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
} catch {
  orders = {};
}
const saveOrders = () => {
  try {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
  } catch {
    /* read-only host */
  }
};

export const getOrder = (razorpayOrderId: string) => orders[razorpayOrderId];

function cleanUsername(email: string) {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'user';
  return `${base}${crypto.randomInt(100, 999)}`;
}

async function findPanelUser(email: string) {
  const found = await ptero('GET', `/users?filter[email]=${encodeURIComponent(email)}`);
  return found?.data?.find((u: any) => u.attributes.email.toLowerCase() === email.toLowerCase());
}

export async function createPanelUserForSignup(email: string, password: string) {
  if (!provisioningConfigured()) return { status: 'skipped' as const };
  if (await findPanelUser(email)) return { status: 'exists' as const };
  const created = await ptero('POST', '/users', {
    email,
    username: cleanUsername(email),
    first_name: 'Areex',
    last_name: 'Customer',
    password,
  });
  return { status: 'created' as const, id: created.attributes.id as number };
}

async function getOrCreatePanelUser(email: string) {
  const existing = await findPanelUser(email);
  if (existing) return { id: existing.attributes.id as number, password: null as string | null };

  const password = crypto.randomBytes(12).toString('base64url');
  const created = await ptero('POST', '/users', {
    email,
    username: cleanUsername(email),
    first_name: 'Areex',
    last_name: 'Customer',
    password,
  });
  return { id: created.attributes.id as number, password: password as string | null };
}

async function createMinecraftServer(opts: {
  panelUserId: number;
  spec: PlanSpec;
  kind: PlanKind;
  name: string;
  description: string;
  eggId: number;
  nestId: number;
  version: string;
  locationId: number;
}) {
  let egg: any;
  try {
    egg = await ptero('GET', `/eggs/${opts.eggId}?include=variables`);
  } catch (e: any) {
    if (e?.status !== 404 || !opts.nestId) throw e;
    egg = await ptero('GET', `/nests/${opts.nestId}/eggs/${opts.eggId}?include=variables`);
  }
  const a = egg.attributes;
  const dockerImage =
    (opts.kind === 'minecraft' && process.env.PTERO_DOCKER_IMAGE) ||
    Object.values(a.docker_images || {})[0] ||
    a.docker_image;
  const environment: Record<string, string> = {};
  for (const v of a.relationships?.variables?.data || []) {
    environment[v.attributes.env_variable] = String(v.attributes.default_value ?? '');
  }
  if (opts.kind === 'minecraft') {
    for (const key of ['MINECRAFT_VERSION', 'VANILLA_VERSION', 'MC_VERSION']) {
      if (key in environment) environment[key] = opts.version;
    }
  }

  return ptero('POST', '/servers', {
    name: opts.name.slice(0, 60),
    description: opts.description.slice(0, 200),
    user: opts.panelUserId,
    egg: opts.eggId,
    docker_image: dockerImage,
    startup: a.startup,
    environment,
    limits: {
      memory: opts.spec.ramMb,
      swap: 0,
      disk: opts.spec.diskMb,
      io: 500,
      cpu: opts.spec.cpuPercent,
    },
    feature_limits: { databases: 2, backups: 3, allocations: 1 },
    deploy: { locations: [opts.locationId], dedicated_ip: false, port_range: [] },
    start_on_completion: opts.kind === 'minecraft',
  });
}

export async function suspendPanelServer(serverId: number): Promise<void> {
  if (!provisioningConfigured() || !serverId) return;
  await ptero('POST', `/servers/${serverId}/suspend`);
}

export async function unsuspendPanelServer(serverId: number): Promise<void> {
  if (!provisioningConfigured() || !serverId) return;
  await ptero('POST', `/servers/${serverId}/unsuspend`);
}

export async function syncSingleOrderWithPanel(o: OrderRecord): Promise<boolean> {
  if (!provisioningConfigured() || o.status !== 'fulfilled' || !o.serverId || o.deleted) {
    return false;
  }
  try {
    const res = await ptero('GET', `/servers/${o.serverId}?include=allocations`);
    const attrs = res?.attributes;
    if (!attrs) return false;
    let changed = false;

    const panelSuspended = Boolean(attrs.suspended);
    if (panelSuspended !== Boolean(o.suspended)) {
      o.suspended = panelSuspended;
      o.suspendedAt = panelSuspended ? (o.suspendedAt || new Date().toISOString()) : undefined;
      changed = true;
    }

    if (!o.endpoint || o.endpoint === 'Assigning...') {
      const alloc = attrs.relationships?.allocations?.data?.[0]?.attributes;
      if (alloc) {
        o.endpoint = `${alloc.alias || alloc.ip}:${alloc.port}`;
        changed = true;
      }
    }
    return changed;
  } catch (e: any) {
    if (e?.status === 404) {
      o.deleted = true;
      o.deletedAt = new Date().toISOString();
      o.suspended = false;
      console.log(`[panel-sync] Server #${o.serverId} (order ${o.razorpayOrderId}) deleted on panel -> marked deleted.`);
      return true;
    }
    return false;
  }
}

const customerSyncTimestamps = new Map<string, number>();

export async function syncOrdersWithPanelForCustomer(uid: string, email?: string, force = false): Promise<void> {
  if (!provisioningConfigured()) return;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cacheKey = `${uid}:${cleanEmail}`;
  const now = Date.now();
  if (!force && now - (customerSyncTimestamps.get(cacheKey) || 0) < 15_000) {
    return;
  }
  customerSyncTimestamps.set(cacheKey, now);

  let dirty = false;
  for (const o of Object.values(orders)) {
    const matchesUid = uid && o.uid === uid;
    const matchesEmail = cleanEmail && String(o.email || '').trim().toLowerCase() === cleanEmail;
    if (!matchesUid && !matchesEmail) continue;
    if (await syncSingleOrderWithPanel(o)) dirty = true;
  }
  if (dirty) saveOrders();
}

export async function syncAllOrdersWithPanel(): Promise<{ checked: number; deleted: number; suspended: number }> {
  let checked = 0;
  let deleted = 0;
  let suspended = 0;
  let dirty = false;

  for (const o of Object.values(orders)) {
    if (o.status !== 'fulfilled' || !o.serverId || o.deleted) continue;
    checked++;
    const wasDeleted = Boolean(o.deleted);
    const wasSuspended = Boolean(o.suspended);
    const changed = await syncSingleOrderWithPanel(o);
    if (changed) {
      dirty = true;
      if (!wasDeleted && o.deleted) deleted++;
      if (!wasSuspended && o.suspended) suspended++;
    }
  }
  if (dirty) saveOrders();
  return { checked, deleted, suspended };
}

export async function renewPaidOrder(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaidPaise: number;
  targetOrderId: string;
}): Promise<OrderRecord> {
  const target = orders[input.targetOrderId];
  if (!target) throw new Error('Original server order not found for renewal.');

  if (target.renewals?.some((r) => r.razorpayOrderId === input.razorpayOrderId)) {
    return target;
  }

  const nowMs = Date.now();
  const baseMs = target.expiresAt ? Math.max(nowMs, new Date(target.expiresAt).getTime()) : nowMs;
  const newExpiresAt = new Date(baseMs + BILLING_CYCLE_MS).toISOString();

  if (target.suspended && target.serverId && !target.deleted) {
    try {
      await unsuspendPanelServer(target.serverId);
    } catch (e) {
      console.error('[renewal] unsuspend failed for server', target.serverId, e);
    }
  }

  target.billingCycleDays = BILLING_CYCLE_DAYS;
  target.expiresAt = newExpiresAt;
  target.suspended = false;
  target.suspendedAt = undefined;
  target.lastRenewedAt = new Date(nowMs).toISOString();
  target.renewalCount = (target.renewalCount || 0) + 1;
  target.renewals = [
    ...(target.renewals || []),
    {
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      amountInr: Math.round(input.amountPaidPaise / 100),
      renewedAt: target.lastRenewedAt,
      newExpiresAt,
    },
  ];
  saveOrders();

  sendOrderInvoiceEmail({
    to: target.email,
    kind: 'renewal',
    isRenewal: true,
    orderId: input.razorpayOrderId,
    paymentId: input.razorpayPaymentId,
    planId: target.planId,
    hostname: target.hostname,
    datacenterNode: target.datacenterNode,
    amountInr: Math.round(input.amountPaidPaise / 100),
    endpoint: target.endpoint,
    panelUrl: target.panelUrl || cfg().url || 'https://panel.areexcloud.site',
    expiresAt: newExpiresAt,
  }).catch((err) => console.error('[mailer] Renewal email failed:', err));

  return target;
}

export async function fulfillPaidOrder(input: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountPaidPaise: number;
  notes: Record<string, string>;
}): Promise<OrderRecord> {
  const { razorpayOrderId, razorpayPaymentId, amountPaidPaise, notes } = input;

  if (notes.action === 'renew' && notes.targetOrderId) {
    return renewPaidOrder({
      razorpayOrderId,
      razorpayPaymentId,
      amountPaidPaise,
      targetOrderId: notes.targetOrderId,
    });
  }

  const prior = orders[razorpayOrderId];
  if (prior && (prior.status === 'fulfilled' || prior.status === 'processing')) return prior;

  const spec = resolvePlanSpec(notes.planId);
  if (!spec) throw new Error(`Plan "${notes.planId}" cannot be auto-deployed (check its price, RAM, CPU and storage values).`);

  const record: OrderRecord = {
    razorpayOrderId,
    razorpayPaymentId,
    status: 'processing',
    planId: notes.planId,
    uid: notes.uid,
    email: notes.email,
    hostname: notes.hostname,
    datacenterNode: notes.datacenterNode,
    amountInr: Math.round(amountPaidPaise / 100),
    createdAt: new Date().toISOString(),
  };
  orders[razorpayOrderId] = record;
  saveOrders();

  try {
    if (!provisioningConfigured()) throw new Error('Pterodactyl is not configured in .env');
    const c = cfg();
    const locationId = c.locations[notes.datacenterNode] || Object.values(c.locations).find(Boolean);
    if (!locationId) throw new Error('No Pterodactyl location id configured for this datacenter');

    const options = await getSoftwareOptions(spec.kind);
    const chosen = options.find((o) => o.key === notes.software) || options[0];
    if (!chosen) {
      throw new Error(
        spec.kind === 'bot'
          ? 'No Python / Node.js egg found on the panel. Import them into a nest first.'
          : 'No Minecraft egg available.'
      );
    }

    const user = await getOrCreatePanelUser(notes.email);
    const created = await createMinecraftServer({
      panelUserId: user.id,
      spec,
      kind: spec.kind,
      name: notes.hostname || `Areex ${notes.planId}`,
      description: notes.description || '',
      eggId: chosen.eggId,
      nestId: chosen.nestId,
      version: notes.version || 'latest',
      locationId,
    });

    const attrs = created.attributes;
    let endpoint = '';
    try {
      const full = await ptero('GET', `/servers/${attrs.id}?include=allocations`);
      const alloc = full.attributes.relationships?.allocations?.data?.[0]?.attributes;
      if (alloc) endpoint = `${alloc.alias || alloc.ip}:${alloc.port}`;
    } catch {
      /* not critical */
    }

    record.status = 'fulfilled';
    record.serverId = attrs.id;
    record.serverIdentifier = attrs.identifier;
    record.endpoint = endpoint;
    record.panelUrl = c.url;
    record.panelEmail = notes.email;
    record.panelPassword = user.password || undefined;
    record.billingCycleDays = BILLING_CYCLE_DAYS;
    record.expiresAt = new Date(Date.now() + BILLING_CYCLE_MS).toISOString();
    record.suspended = false;
    record.deleted = false;
    record.renewalCount = 0;

    sendOrderInvoiceEmail({
      to: notes.email,
      kind: 'purchase',
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      planId: notes.planId,
      hostname: record.hostname,
      datacenterNode: record.datacenterNode,
      amountInr: record.amountInr,
      endpoint: record.endpoint,
      panelUrl: record.panelUrl,
      panelPassword: user.password || undefined,
      expiresAt: record.expiresAt,
    }).catch((err) => console.error('[mailer] Purchase invoice email failed:', err));
  } catch (e) {
    record.status = 'failed';
    record.error = e instanceof Error ? e.message : String(e);
    console.error('[provisioning] FAILED for order', razorpayOrderId, record.error);
  }
  saveOrders();
  return record;
}

export function takeOneTimePassword(razorpayOrderId: string): string | undefined {
  const o = orders[razorpayOrderId];
  if (!o?.panelPassword) return undefined;
  const pw = o.panelPassword;
  delete o.panelPassword;
  saveOrders();
  return pw;
}

export const failedOrders = () => Object.values(orders).filter((o) => o.status === 'failed');
export function resetFailed(razorpayOrderId: string) {
  if (orders[razorpayOrderId]?.status === 'failed') {
    delete orders[razorpayOrderId];
    saveOrders();
  }
}

export interface ClientOrderView {
  orderId: string;
  paymentId: string;
  planId: string;
  email: string;
  hostname: string;
  datacenterNode: string;
  amountInr: number;
  status: 'processing' | 'fulfilled' | 'failed';
  billingStatus: 'active' | 'expiring_soon' | 'suspended' | 'deleted' | 'processing' | 'failed';
  endpoint: string;
  panelUrl: string;
  serverId?: number;
  serverIdentifier?: string;
  createdAt: string;
  expiresAt: string;
  billingCycleDays: number;
  daysRemaining: number;
  suspended: boolean;
  suspendedAt?: string;
  deleted: boolean;
  deletedAt?: string;
  lastRenewedAt?: string;
  renewalCount: number;
}

function buildOrderView(o: OrderRecord, now: number): { view: ClientOrderView; dirty: boolean } {
  let dirty = false;
  if (o.status === 'fulfilled' && !o.expiresAt) {
    const createdMs = new Date(o.createdAt || now).getTime() || now;
    o.expiresAt = new Date(createdMs + BILLING_CYCLE_MS).toISOString();
    o.billingCycleDays = BILLING_CYCLE_DAYS;
    dirty = true;
  }

  const expiresMs = o.expiresAt
    ? new Date(o.expiresAt).getTime()
    : (new Date(o.createdAt || now).getTime() || now) + BILLING_CYCLE_MS;
  const daysRemaining = Math.max(0, Math.ceil((expiresMs - now) / (24 * 60 * 60 * 1000)));

  let billingStatus: ClientOrderView['billingStatus'] = 'active';
  if (o.deleted) billingStatus = 'deleted';
  else if (o.status === 'failed') billingStatus = 'failed';
  else if (o.status === 'processing') billingStatus = 'processing';
  else if (o.suspended || now > expiresMs) billingStatus = 'suspended';
  else if (daysRemaining <= 5) billingStatus = 'expiring_soon';

  return {
    dirty,
    view: {
      orderId: o.razorpayOrderId,
      paymentId: o.razorpayPaymentId,
      planId: o.planId,
      email: o.email,
      hostname: o.hostname || 'Areex Server',
      datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
      amountInr: o.amountInr,
      status: o.status,
      billingStatus,
      endpoint: o.endpoint || 'Assigning...',
      panelUrl: o.panelUrl || cfg().url || 'https://panel.areexcloud.site',
      serverId: o.serverId,
      serverIdentifier: o.serverIdentifier,
      createdAt: o.createdAt,
      expiresAt: new Date(expiresMs).toISOString(),
      billingCycleDays: o.billingCycleDays || BILLING_CYCLE_DAYS,
      daysRemaining,
      suspended: Boolean(o.suspended),
      suspendedAt: o.suspendedAt,
      deleted: Boolean(o.deleted),
      deletedAt: o.deletedAt,
      lastRenewedAt: o.lastRenewedAt,
      renewalCount: o.renewalCount || 0,
    },
  };
}

export function listOrdersForCustomer(uid: string, email?: string): ClientOrderView[] {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const now = Date.now();
  const out: ClientOrderView[] = [];
  let dirty = false;

  for (const o of Object.values(orders)) {
    const matchesUid = uid && o.uid === uid;
    const matchesEmail = cleanEmail && String(o.email || '').trim().toLowerCase() === cleanEmail;
    if (!matchesUid && !matchesEmail) continue;

    const built = buildOrderView(o, now);
    if (built.dirty) dirty = true;
    out.push(built.view);
  }

  if (dirty) saveOrders();
  return out.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function listAllOrdersForAdmin(): ClientOrderView[] {
  const now = Date.now();
  const out: ClientOrderView[] = [];
  let dirty = false;

  for (const o of Object.values(orders)) {
    const built = buildOrderView(o, now);
    if (built.dirty) dirty = true;
    out.push(built.view);
  }
  if (dirty) saveOrders();
  return out.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export type AdminOrderAction =
  | 'sync'
  | 'suspend'
  | 'unsuspend'
  | 'extend_28d'
  | 'set_expiring_soon'
  | 'expire_now'
  | 'mark_deleted'
  | 'restore_record';

export async function adminControlOrder(orderId: string, action: AdminOrderAction): Promise<ClientOrderView> {
  const o = orders[orderId];
  if (!o) throw new Error('Order not found.');
  const now = Date.now();
  const panelUrl = o.panelUrl || cfg().url || 'https://panel.areexcloud.site';

  if (action === 'sync') {
    await syncSingleOrderWithPanel(o);
  } else if (action === 'suspend') {
    if (o.serverId && !o.deleted) {
      await suspendPanelServer(o.serverId);
    }
    o.suspended = true;
    o.suspendedAt = new Date(now).toISOString();
    sendOrderInvoiceEmail({
      to: o.email,
      kind: 'expired',
      orderId: o.razorpayOrderId,
      paymentId: o.razorpayPaymentId,
      planId: o.planId,
      hostname: o.hostname || 'Areex Server',
      datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
      amountInr: o.amountInr,
      endpoint: o.endpoint,
      panelUrl,
      expiresAt: o.expiresAt || new Date(now).toISOString(),
    }).catch((err) => console.error('[mailer] Admin suspend invoice email failed:', err));
  } else if (action === 'unsuspend') {
    if (o.serverId && !o.deleted) {
      await unsuspendPanelServer(o.serverId);
    }
    o.suspended = false;
    o.suspendedAt = undefined;
    if (!o.expiresAt || new Date(o.expiresAt).getTime() <= now) {
      o.expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
    }
  } else if (action === 'extend_28d') {
    if (o.suspended && o.serverId && !o.deleted) {
      await unsuspendPanelServer(o.serverId);
    }
    const baseMs = o.expiresAt ? Math.max(now, new Date(o.expiresAt).getTime()) : now;
    o.expiresAt = new Date(baseMs + BILLING_CYCLE_MS).toISOString();
    o.billingCycleDays = BILLING_CYCLE_DAYS;
    o.suspended = false;
    o.suspendedAt = undefined;
    o.lastRenewedAt = new Date(now).toISOString();
    o.renewalCount = (o.renewalCount || 0) + 1;
    sendOrderInvoiceEmail({
      to: o.email,
      kind: 'renewal',
      isRenewal: true,
      orderId: o.razorpayOrderId,
      paymentId: `admin_ext_${Date.now()}`,
      planId: o.planId,
      hostname: o.hostname || 'Areex Server',
      datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
      amountInr: o.amountInr,
      endpoint: o.endpoint,
      panelUrl,
      expiresAt: o.expiresAt,
    }).catch((err) => console.error('[mailer] Admin extend invoice email failed:', err));
  } else if (action === 'set_expiring_soon') {
    if (o.suspended && o.serverId && !o.deleted) {
      await unsuspendPanelServer(o.serverId);
    }
    o.suspended = false;
    o.suspendedAt = undefined;
    o.expiresAt = new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString();
    sendOrderInvoiceEmail({
      to: o.email,
      kind: 'expiring_soon',
      orderId: o.razorpayOrderId,
      paymentId: o.razorpayPaymentId,
      planId: o.planId,
      hostname: o.hostname || 'Areex Server',
      datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
      amountInr: o.amountInr,
      endpoint: o.endpoint,
      panelUrl,
      expiresAt: o.expiresAt,
    }).catch((err) => console.error('[mailer] Expiring-soon email failed:', err));
  } else if (action === 'expire_now') {
    o.expiresAt = new Date(now - 60_000).toISOString();
    o.suspended = false;
    o.expiryEmailSentCycle = -1;
    saveOrders();
    await runAutoSuspensionSweep();
  } else if (action === 'mark_deleted') {
    o.deleted = true;
    o.deletedAt = new Date(now).toISOString();
    o.suspended = false;
  } else if (action === 'restore_record') {
    o.deleted = false;
    o.deletedAt = undefined;
  }

  saveOrders();
  return buildOrderView(o, Date.now()).view;
}

export async function runAutoSuspensionSweep(): Promise<{
  checked: number;
  suspended: number;
  deletedSynced: number;
  emailsSent: number;
}> {
  const syncRes = await syncAllOrdersWithPanel();
  const now = Date.now();
  let checked = 0;
  let suspendedCount = 0;
  let emailsSent = 0;
  let dirty = false;

  for (const o of Object.values(orders)) {
    if (o.status !== 'fulfilled' || !o.serverId || o.deleted) continue;
    checked++;

    if (!o.expiresAt) {
      const createdMs = new Date(o.createdAt || now).getTime() || now;
      o.expiresAt = new Date(createdMs + BILLING_CYCLE_MS).toISOString();
      o.billingCycleDays = BILLING_CYCLE_DAYS;
      dirty = true;
    }

    const expiresMs = new Date(o.expiresAt).getTime();
    const daysRemaining = Math.ceil((expiresMs - now) / (24 * 60 * 60 * 1000));
    const cycleNum = o.renewalCount || 0;
    const panelUrl = o.panelUrl || cfg().url || 'https://panel.areexcloud.site';

    if (!o.suspended && daysRemaining > 0 && daysRemaining <= 3 && o.reminderEmailSentCycle !== cycleNum) {
      o.reminderEmailSentCycle = cycleNum;
      dirty = true;
      emailsSent++;
      sendOrderInvoiceEmail({
        to: o.email,
        kind: 'expiring_soon',
        orderId: o.razorpayOrderId,
        paymentId: o.razorpayPaymentId,
        planId: o.planId,
        hostname: o.hostname || 'Areex Server',
        datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
        amountInr: o.amountInr,
        endpoint: o.endpoint,
        panelUrl,
        expiresAt: o.expiresAt,
      }).catch((err) => console.error('[mailer] 3-day reminder email failed:', err));
    }

    if (!o.suspended && now > expiresMs) {
      try {
        await suspendPanelServer(o.serverId);
        o.suspended = true;
        o.suspendedAt = new Date(now).toISOString();
        dirty = true;
        suspendedCount++;
        console.log(`[auto-suspend] Suspended expired server #${o.serverId} (order ${o.razorpayOrderId})`);

        if (o.expiryEmailSentCycle !== cycleNum) {
          o.expiryEmailSentCycle = cycleNum;
          emailsSent++;
          sendOrderInvoiceEmail({
            to: o.email,
            kind: 'expired',
            orderId: o.razorpayOrderId,
            paymentId: o.razorpayPaymentId,
            planId: o.planId,
            hostname: o.hostname || 'Areex Server',
            datacenterNode: o.datacenterNode || 'Mumbai IN-West-1',
            amountInr: o.amountInr,
            endpoint: o.endpoint,
            panelUrl,
            expiresAt: o.expiresAt,
          }).catch((err) => console.error('[mailer] Expiry invoice email failed:', err));
        }
      } catch (e) {
        console.error(`[auto-suspend] Failed to suspend server #${o.serverId}:`, e instanceof Error ? e.message : e);
      }
    }
  }

  if (dirty) saveOrders();
  return { checked, suspended: suspendedCount, deletedSynced: syncRes.deleted, emailsSent };
}

let suspensionTimer: ReturnType<typeof setInterval> | null = null;
export function startAutoSuspensionScheduler() {
  if (suspensionTimer) return;
  setTimeout(() => {
    runAutoSuspensionSweep().catch(() => {});
  }, 15_000);
  suspensionTimer = setInterval(() => {
    runAutoSuspensionSweep().catch(() => {});
  }, 15 * 60 * 1000);
}
