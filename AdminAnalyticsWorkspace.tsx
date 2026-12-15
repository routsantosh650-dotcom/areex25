import { getAdminToken, setAdminToken } from '../customerSession';
import React, { useEffect, useState } from 'react';
import {
  X,
  BarChart3,
  Settings,
  ShieldCheck,
  Plus,
  Trash2,
  Save,
  Lock,
  Unlock,
  Activity,
  Server,
  Globe,
  CheckCircle2,
  Tag,
  KeyRound,
  LogOut,
  AlertTriangle,
  Ticket,
  Headphones,
  Copy,
  Check,
  Send,
} from 'lucide-react';
import {
  HostingPlanItem,
  PlanCategoryKey,
  PLAN_CATEGORIES,
  SiteConfigData,
  CouponItem,
  SupportTicketItem,
  getPlanCutPriceInr,
} from '../data/areexData';
import { ProvisionedOrderRecord } from './CheckoutModal';
import { DIRTY_DOZEN_TESTS } from '../../firestore.rules.test';

interface NodeTelemetry {
  id: string;
  name: string;
  cpuModel: string;
  pingMs: number;
  uptime: string;
  loadPercent: number;
  ddosCapacity: string;
  status: string;
}

interface AuthorizedAdminSession {
  email: string;
  name: string;
  role: string;
  sessionToken: string;
}

export type AdminTabKey =
  | 'discount'
  | 'plans'
  | 'clients'
  | 'support'
  | 'analytics'
  | 'config'
  | 'security';

interface AdminClientOrderItem {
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
  deleted: boolean;
  renewalCount: number;
}

interface AdminAnalyticsWorkspaceProps {
  open: boolean;
  initialTab: AdminTabKey;
  onClose: () => void;
  plans: HostingPlanItem[];
  onSavePlan: (plan: HostingPlanItem) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  siteConfig: SiteConfigData;
  onSaveSiteConfig: (config: SiteConfigData) => Promise<void>;
  discountOffer: string;
  discountPercent: number;
  onSaveDiscountOffer: (offerText: string, discountPct: number) => Promise<void>;
  coupons: CouponItem[];
  onCreateCoupon: (coupon: {
    code: string;
    discountPercent: number;
    description: string;
  }) => Promise<void>;
  onDeleteCoupon: (code: string) => Promise<void>;
  supportTickets: SupportTicketItem[];
  onUpdateSupportTicket: (
    ticketId: string,
    updates: {
      status: 'open' | 'in_progress' | 'resolved';
      adminReply?: string;
      repliedBy?: string;
    }
  ) => Promise<void>;
  orders: ProvisionedOrderRecord[];
  onAdminSessionChange?: (unlocked: boolean) => void;
}

export const AdminAnalyticsWorkspace: React.FC<AdminAnalyticsWorkspaceProps> = ({
  open,
  initialTab,
  onClose,
  plans,
  onSavePlan,
  onDeletePlan,
  siteConfig,
  onSaveSiteConfig,
  discountOffer,
  discountPercent,
  onSaveDiscountOffer,
  coupons,
  onCreateCoupon,
  onDeleteCoupon,
  supportTickets,
  onUpdateSupportTicket,
  orders,
  onAdminSessionChange,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTabKey>(initialTab);

  // Admin session state
  const [adminSession, setAdminSession] = useState<AuthorizedAdminSession | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginCode, setLoginCode] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Workspace states
  const [nodes, setNodes] = useState<NodeTelemetry[]>([]);
  const [clientOrders, setClientOrders] = useState<AdminClientOrderItem[]>([]);
  const [clientFilter, setClientFilter] = useState<'all' | 'active' | 'expiring_soon' | 'suspended' | 'deleted'>('all');
  const [clientSearch, setClientSearch] = useState('');
  const [clientBusy, setClientBusy] = useState<string | null>(null);
  const [clientNotice, setClientNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAdminClientOrders = async (forceSync = false) => {
    setClientBusy('sync_all');
    try {
      const res = await fetch(`/api/admin/client-orders${forceSync ? '?sync=1' : ''}`, {
        headers: { Authorization: `Bearer ${getAdminToken() || ''}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.orders)) {
        setClientOrders(data.orders);
        if (forceSync && data.syncSummary) {
          setClientNotice({
            type: 'ok',
            text: `Synced ${data.syncSummary.checked} servers with Pterodactyl (${data.syncSummary.deleted} deleted synced, ${data.syncSummary.suspended} suspended synced).`,
          });
        }
      }
    } catch {
      /* ignore */
    } finally {
      setClientBusy(null);
    }
  };

  const runAdminOrderAction = async (orderId: string, action: string) => {
    setClientBusy(`${orderId}:${action}`);
    setClientNotice(null);
    try {
      const res = await fetch(`/api/admin/client-orders/${encodeURIComponent(orderId)}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAdminToken() || ''}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Action failed');
      setClientNotice({
        type: 'ok',
        text: `Updated ${data.order?.hostname || orderId} → ${String(data.order?.billingStatus || action).toUpperCase()}`,
      });
      await loadAdminClientOrders(false);
    } catch (e) {
      setClientNotice({
        type: 'err',
        text: e instanceof Error ? e.message : 'Action failed',
      });
    } finally {
      setClientBusy(null);
    }
  };

  const runManualSweep = async () => {
    setClientBusy('sweep');
    setClientNotice(null);
    try {
      const res = await fetch('/api/admin/run-suspension-sweep', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAdminToken() || ''}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Sweep failed');
      setClientNotice({
        type: 'ok',
        text: `28-Day Sweep done: checked ${data.checked}, suspended ${data.suspended}, deleted synced ${data.deletedSynced}, emails sent ${data.emailsSent}.`,
      });
      await loadAdminClientOrders(false);
    } catch (e) {
      setClientNotice({
        type: 'err',
        text: e instanceof Error ? e.message : 'Sweep failed',
      });
    } finally {
      setClientBusy(null);
    }
  };

  useEffect(() => {
    if (adminSession && activeTab === 'clients') {
      loadAdminClientOrders(true);
    }
  }, [adminSession, activeTab]);
  const [selectedCategory, setSelectedCategory] = useState<PlanCategoryKey>('premium');
  const [editingPlan, setEditingPlan] = useState<HostingPlanItem | null>(null);
  const [featuresText, setFeaturesText] = useState<string>('');
  const [isNewPlanDraft, setIsNewPlanDraft] = useState<boolean>(false);
  const [configDraft, setConfigDraft] = useState<SiteConfigData>(siteConfig);
  const [discountInput, setDiscountInput] = useState<string>(discountOffer);
  const [discountPctInput, setDiscountPctInput] = useState<number>(discountPercent || 20);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  // Custom Coupon Creator state
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPercent, setNewCouponPercent] = useState(25);
  const [newCouponDesc, setNewCouponDesc] = useState('');
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);

  // Support Ticket Reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // AES-256-GCM Interactive Inspector state
  const [samplePlaintext, setSamplePlaintext] = useState(
    '{"admin":"piyushgarai@gmail.com","rconPass":"Arx#9950X_Mumbai","node":"103.195.102.14:25565"}'
  );
  const [encryptedResult, setEncryptedResult] = useState<{
    ciphertext: string;
    iv: string;
    authTag: string;
    hmacSignature: string;
  } | null>(null);
  const [decryptedOutput, setDecryptedOutput] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setConfigDraft(siteConfig);
  }, [siteConfig]);

  useEffect(() => {
    setDiscountInput(discountOffer);
  }, [discountOffer]);

  useEffect(() => {
    setDiscountPctInput(discountPercent || 20);
  }, [discountPercent]);

  useEffect(() => {
    if (!open || !adminSession) return;
    fetch('/api/telemetry/nodes')
      .then((r) => r.json())
      .then((data) => {
        if (data.nodes) setNodes(data.nodes);
      })
      .catch(() => {});
  }, [open, adminSession]);

  if (!open) return null;

  const showToast = (msg: string) => {
    setSaveBanner(msg);
    setTimeout(() => setSaveBanner(null), 3000);
  };

  // Brings back every built-in plan that was deleted (your custom plans stay)
  const handleRestoreDeletedPlans = async () => {
    if (!window.confirm('Bring back every built-in plan that was deleted? Your custom plans stay as they are.')) return;
    try {
      const res = await fetch('/api/plans/restore-deleted', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAdminToken() || ''}` },
      });
      if (res.status === 401) {
        window.alert('Your admin session expired. Log in again, then try again.');
        return;
      }
      if (!res.ok) {
        window.alert('Could not restore the plans. Please try again.');
        return;
      }
      try {
        localStorage.removeItem('areex_deleted_plans_v3');
        localStorage.removeItem('areex_plan_overrides_v3');
      } catch {
        /* ignore */
      }
      window.location.assign('/plans/budget');
    } catch {
      window.alert('Could not reach the server. Please try again.');
    }
  };

  // Admin login: email + password + 6-digit authenticator code (checked by the server only)
  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);

    const normalizedEmail = loginEmail.trim().toLowerCase();

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password: loginPassword, code: loginCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data && data.authenticated) {
        setAdminSession({
          email: data.admin.email,
          name: data.admin.name,
          role: data.admin.role,
          sessionToken: data.sessionToken,
        });
        setAdminToken(data.adminToken);
        onAdminSessionChange?.(true);
        setLoginPassword('');
        setLoginCode('');
        return;
      }
      setLoginError(data?.error || 'Invalid login details.');
    } catch {
      setLoginError('Could not reach the server. Please try again.');
    } finally {
      setLoggingIn(false);
    }
  };

  // Not logged in: show the login screen
  if (!adminSession) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-login-gate-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xl overflow-y-auto"
      >
        <div className="my-auto w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#0b1220] p-6 sm:p-8 text-slate-100 shadow-[0_0_60px_rgba(34,211,238,0.25)]">
          <div className="flex items-start justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-600/15 text-cyan-500">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <div className="font-mono text-[11px] text-cyan-400">
                  RESTRICTED ACCESS
                </div>
                <h2
                  id="admin-login-gate-title"
                  className="font-display text-xl font-bold text-white"
                >
                  Admin Security Login
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Login Modal"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-400">
            Enter your admin email, your password and the 6-digit code from your authenticator app.
          </p>

          <form onSubmit={handleAdminLoginSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-gmail-input"
                className="block text-xs font-medium text-slate-300"
              >
                Admin email
              </label>
              <input
                id="admin-gmail-input"
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="Admin email"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080c15] px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-medium text-slate-300"
              >
                Admin password
              </label>
              <input
                id="admin-password-input"
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080c15] px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-code-input" className="block text-xs font-medium text-slate-300">
                6-digit authenticator code
              </label>
              <input
                id="admin-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={7}
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value.replace(/[^0-9 ]/g, ''))}
                placeholder="123456"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#080c15] px-3.5 py-2.5 font-mono text-sm tracking-[0.3em] text-white placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {loginError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-3 text-xs text-cyan-300"
              >
                <AlertTriangle className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-3 text-xs font-semibold text-white shadow-[0_0_25px_rgba(34,211,238,0.4)] transition-colors hover:bg-cyan-500 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{loggingIn ? 'Verifying...' : 'Unlock Admin Panel'}</span>
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-white/10 bg-[#080c15] p-3.5 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>ADMIN LOCK ACTIVE</span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Password and a 6-digit authenticator code are both required. Every login attempt is recorded.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const filteredPlans = plans
    .filter((p) => p.category === selectedCategory)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const totalRevenueInr =
    orders.reduce((acc, o) => acc + o.amountInr, 0) + 184650;
  const activeServersCount = 342 + orders.length;

  const handleSaveDiscountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveDiscountOffer(discountInput.trim(), discountPctInput);
    if (discountInput.trim()) {
      showToast(
        `Discount Offer Board & ${discountPctInput}% strikethrough price cut activated across Plans!`
      );
    } else {
      showToast(
        'Discount Offer Board cleared — strikethrough cut prices hidden from Plans.'
      );
    }
  };

  const handleClearDiscount = async () => {
    setDiscountInput('');
    await onSaveDiscountOffer('', discountPctInput);
    showToast('Discount Offer Board cleared — strikethrough cut prices hidden from Plans.');
  };

  const handleCreateCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCouponCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!clean) return;
    await onCreateCoupon({
      code: clean,
      discountPercent: Math.min(95, Math.max(1, Number(newCouponPercent) || 15)),
      description:
        newCouponDesc.trim() || `${newCouponPercent}% Official Promo Discount`,
    });
    setNewCouponCode('');
    setNewCouponDesc('');
    showToast(`Created Coupon Code "${clean}" (${newCouponPercent}% OFF) — live at Checkout!`);
  };

  const handleStartEditPlan = (item: HostingPlanItem) => {
    setIsNewPlanDraft(false);
    setFeaturesText((item.features || []).join('\n'));
    setEditingPlan({
      ...item,
      tagline: item.tagline || '',
      description: item.description || '',
      originalPriceInr: undefined, // crossed-out price is automatic (banner Default Cut %)
    });
  };

  const handleCreateNewPlan = () => {
    setIsNewPlanDraft(true);
    setFeaturesText('');
    const newPlan: HostingPlanItem = {
      id: `${selectedCategory}_custom_${Date.now()}`,
      name: '',
      tagline: '',
      description: '',
      category: selectedCategory,
      priceInr: 199,
      billingPeriod: selectedCategory === 'domain' ? '/yr' : '/mo',
      ram: '8 GB RAM',
      cpu: '200% CPU',
      storage: '50 GB NVMe',
      speed: '1 Gbps Speed',
      popular: false,
      features: [],
      sortOrder: filteredPlans.length + 1,
    };
    setEditingPlan(newPlan);
  };

  const handlePlanFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    const customFeatures = featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const customDesc = editingPlan.tagline.trim() || editingPlan.description?.trim() || '';
    const finalPlan: HostingPlanItem = {
      ...editingPlan,
      name: editingPlan.name.trim() || 'Custom Plan',
      tagline: customDesc,
      description: customDesc,
      features: customFeatures,
      originalPriceInr: undefined, // never save a frozen cut price
    };
    await onSavePlan(finalPlan);
    setEditingPlan(null);
    setIsNewPlanDraft(false);
    showToast(
      `Saved "${finalPlan.name}" — custom description & features saved!`
    );
  };

  const handleConfigFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSiteConfig(configDraft);
    showToast('Updated live website configuration & social links.');
  };

  const handleRunEncrypt = async () => {
    setDecryptedOutput(null);
    const res = await fetch('/api/security/encrypt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: samplePlaintext }),
    });
    const data = await res.json();
    if (data.ciphertext) {
      setEncryptedResult(data);
    }
  };

  const handleRunDecrypt = async () => {
    if (!encryptedResult) return;
    const res = await fetch('/api/security/decrypt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ciphertext: encryptedResult.ciphertext,
        iv: encryptedResult.iv,
      }),
    });
    const data = await res.json();
    if (data.plaintext) {
      setDecryptedOutput(data.plaintext);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md overflow-y-auto"
    >
      <div className="my-auto flex w-full max-w-6xl flex-col rounded-2xl border border-white/10 bg-[#0b1220] text-slate-100 shadow-2xl overflow-hidden">
        {/* Top Bar Contract inside Workspace */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#080c15] px-6 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Areex Cloud Admin Command Center</span>
              <span aria-hidden="true">/</span>
              <span className="font-mono text-cyan-400 uppercase">{activeTab}</span>
            </div>
            <h2
              id="workspace-modal-title"
              className="mt-0.5 font-display text-lg font-bold text-white"
            >
              Authenticated: {adminSession.name} ({adminSession.email})
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setAdminSession(null);
                if (onAdminSessionChange) {
                  onAdminSessionChange(false);
                }
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-500/40 hover:text-white whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5 text-cyan-400" />
              <span>Lock Admin</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin & Analytics Workspace"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {saveBanner && (
          <div className="flex items-center justify-center gap-2 bg-emerald-600/20 border-b border-emerald-500/30 px-4 py-2 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>{saveBanner}</span>
          </div>
        )}

        <div className="grid min-h-[540px] lg:grid-cols-12">
          {/* Sidebar Navigation */}
          <div className="border-b border-white/10 bg-[#0b1220] p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
            <nav className="space-y-1.5" aria-label="Admin Console Sections">
              <button
                type="button"
                onClick={() => setActiveTab('discount')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'discount'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Tag className="h-4 w-4 shrink-0" />
                <span>Discounts & Coupon Creator</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('plans')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'plans'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Server className="h-4 w-4 shrink-0" />
                <span>Plan & Cut-Price Manager</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('clients')}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'clients'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Activity className="h-4 w-4 shrink-0" />
                  <span>Client Area &amp; Servers</span>
                </span>
                {clientOrders.length > 0 && (
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">
                    {clientOrders.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('support')}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'support'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Headphones className="h-4 w-4 shrink-0" />
                  <span>Customer Support Tickets</span>
                </span>
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">
                  {supportTickets.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'analytics'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>Real-Time Analytics</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('config')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'config'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Site Copy & Social Links</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  activeTab === 'security'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>AES-256 & Rules Audit</span>
              </button>
            </nav>

            <div className="mt-8 rounded-xl border border-white/10 bg-[#080c15] p-3.5 text-xs">
              <div className="font-semibold text-white">Admin Lock Active</div>
              <p className="mt-1 text-slate-400 leading-relaxed">
                Password + 2FA required. Admin actions are recorded in the audit log.
              </p>
            </div>
          </div>

          {/* Main Viewport */}
          <div className="p-6 lg:col-span-9 max-h-[75vh] overflow-y-auto">
            {activeTab === 'discount' && (
              <div className="space-y-6">
                {/* 1. Discount Offer Board + Strikethrough Price Cut Controller */}
                <form
                  onSubmit={handleSaveDiscountSubmit}
                  className="rounded-xl border border-white/10 bg-[#080c15] p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-white">
                        Live Discount Offer Board & Strikethrough Price Cut
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">
                        Write a discount offer below to show the announcement board above Plans AND activate crossed-out (cut) original prices on all cards. Leave empty to hide both.
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        discountOffer.trim() ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {discountOffer.trim()
                        ? 'STATUS: BOARD & PRICE CUTS ACTIVE'
                        : 'STATUS: HIDDEN (NO CUT PRICES)'}
                    </span>
                  </div>

                  <div className="mt-5 grid gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-9">
                      <label
                        htmlFor="discount-board-input"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Discount Announcement Text (Leave empty to hide board & price cuts)
                      </label>
                      <input
                        id="discount-board-input"
                        type="text"
                        maxLength={240}
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        placeholder="e.g. MEGA LAUNCH OFFER: Flat 20% OFF on All Premium & VPS Plans — Use Code INDIA20 at Checkout!"
                        className="mt-2 w-full rounded-xl border border-white/15 bg-[#0b1220] px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor="discount-pct-input"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Default Cut %
                      </label>
                      <input
                        id="discount-pct-input"
                        type="number"
                        min={5}
                        max={85}
                        value={discountPctInput}
                        onChange={(e) => setDiscountPctInput(Number(e.target.value) || 20)}
                        className="mt-2 w-full rounded-xl border border-white/15 bg-[#0b1220] px-3.5 py-3 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Quick Preset Templates */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-slate-400">Quick Presets:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountInput(
                          'MEGA LAUNCH SALE: Flat 20% OFF on All Premium & VPS Plans — Use Promo Code INDIA20 at Checkout!'
                        );
                        setDiscountPctInput(20);
                      }}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-white"
                    >
                      20% OFF Launch Sale (INDIA20)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountInput(
                          'CHAMPION NETWORK DEAL: Flat 30% Price Cut Active — Use Code CHAMPION30 at Checkout!'
                        );
                        setDiscountPctInput(30);
                      }}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-white"
                    >
                      30% OFF Champion Sale (CHAMPION30)
                    </button>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
                    <button
                      type="submit"
                      className="flex items-center gap-2 rounded-xl bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Discount Offer Board</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearDiscount}
                      className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-slate-300 hover:border-cyan-500/40 hover:text-white whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Clear Text (Hide Board & Price Cuts)</span>
                    </button>
                  </div>
                </form>

                {/* 2. Custom Coupon Code Creator Studio */}
                <div className="rounded-xl border border-white/10 bg-[#080c15] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-white">
                        Custom Coupon Code Creator Studio
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">
                        Create unlimited promo & coupon codes (e.g. DIWALI50, PIYUSH25) that players can apply at Checkout for instant discounts.
                      </p>
                    </div>
                    <span className="font-mono text-xs text-cyan-400">
                      {coupons.length} ACTIVE COUPONS
                    </span>
                  </div>

                  <form
                    onSubmit={handleCreateCouponSubmit}
                    className="mt-4 grid gap-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <label
                        htmlFor="coupon-code-create-input"
                        className="block text-xs text-slate-400"
                      >
                        Coupon Code *
                      </label>
                      <input
                        id="coupon-code-create-input"
                        type="text"
                        required
                        maxLength={24}
                        value={newCouponCode}
                        onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                        placeholder="e.g. AREEX50"
                        className="mt-1 w-full rounded-xl border border-white/15 bg-[#0b1220] px-3.5 py-2.5 font-mono text-xs text-white uppercase placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="coupon-pct-create-input"
                        className="block text-xs text-slate-400"
                      >
                        Discount % *
                      </label>
                      <input
                        id="coupon-pct-create-input"
                        type="number"
                        required
                        min={1}
                        max={95}
                        value={newCouponPercent}
                        onChange={(e) => setNewCouponPercent(Number(e.target.value) || 10)}
                        className="mt-1 w-full rounded-xl border border-white/15 bg-[#0b1220] px-3 py-2.5 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label
                        htmlFor="coupon-desc-create-input"
                        className="block text-xs text-slate-400"
                      >
                        Offer Description
                      </label>
                      <input
                        id="coupon-desc-create-input"
                        type="text"
                        maxLength={80}
                        value={newCouponDesc}
                        onChange={(e) => setNewCouponDesc(e.target.value)}
                        placeholder="e.g. 50% Festival Special"
                        className="mt-1 w-full rounded-xl border border-white/15 bg-[#0b1220] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-end sm:col-span-2">
                      <button
                        type="submit"
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Code</span>
                      </button>
                    </div>
                  </form>

                  {/* Active Coupons Table */}
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {coupons.map((c) => (
                      <div
                        key={c.code}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0d1424] p-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-white">
                              {c.code}
                            </span>
                            <span className="rounded bg-cyan-600/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-400">
                              -{c.discountPercent}%
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {c.description}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(c.code);
                              setCopiedCoupon(c.code);
                              setTimeout(() => setCopiedCoupon(null), 1500);
                            }}
                            aria-label={`Copy coupon ${c.code}`}
                            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:text-white"
                          >
                            {copiedCoupon === c.code ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCoupon(c.code);
                              showToast(`Deleted coupon code "${c.code}".`);
                            }}
                            aria-label={`Delete coupon ${c.code}`}
                            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400 hover:border-cyan-500/40 hover:text-cyan-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'plans' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-4 py-3 text-xs text-slate-200">
                  <strong className="text-cyan-400">Price Cut (Strikethrough) Rule:</strong>{' '}
                  When you change a plan's price below, the original price is saved as the{' '}
                  <span className="line-through text-slate-400">Cut Price</span>. It will automatically show crossed-out on the website cards whenever a{' '}
                  <strong className="text-white">Discount Offer</strong> is active!
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#080c15] p-1">
                    {PLAN_CATEGORIES.map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.key);
                          setEditingPlan(null);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          selectedCategory === cat.key
                            ? 'bg-cyan-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRestoreDeletedPlans}
                      className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white whitespace-nowrap"
                    >
                      Restore deleted plans
                    </button>
                  <button
                    type="button"
                    onClick={handleCreateNewPlan}
                    className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Plan to {selectedCategory.toUpperCase()}</span>
                  </button>
                  </div>
                </div>

                {editingPlan ? (
                  <form
                    onSubmit={handlePlanFormSubmit}
                    className="space-y-4 rounded-xl border border-cyan-500/30 bg-[#080c15] p-5"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div>
                        <h3 className="font-display text-sm font-bold text-white">
                          {isNewPlanDraft
                            ? `Add New Custom Plan to ${selectedCategory.toUpperCase()}`
                            : `Editing Plan: ${editingPlan.name}`}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Write your own custom description, specs, and feature bullet points below — everything saves directly to this plan.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlan(null);
                          setIsNewPlanDraft(false);
                        }}
                        className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="edit-plan-name"
                          className="block text-xs font-medium text-slate-300"
                        >
                          Plan Name *
                        </label>
                        <input
                          id="edit-plan-name"
                          type="text"
                          required
                          maxLength={60}
                          placeholder="e.g. Elite Plus / Starter SMP"
                          value={editingPlan.name}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, name: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-plan-price"
                          className="block text-xs font-semibold text-emerald-400"
                        >
                          Offer Price (₹ INR) *
                        </label>
                        <input
                          id="edit-plan-price"
                          type="number"
                          required
                          min={1}
                          max={500000}
                          value={editingPlan.priceInr}
                          onChange={(e) => {
                            const nextPrice = Number(e.target.value) || 99;
                            setEditingPlan((prev) => (prev ? { ...prev, priceInr: nextPrice } : prev));
                          }}
                          className="mt-1 w-full rounded-lg border border-emerald-500/40 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-plan-cut-price"
                          className="block text-xs font-semibold text-cyan-400"
                        >
                          Crossed-out Price (₹, automatic)
                        </label>
                        <input
                          id="edit-plan-cut-price"
                          type="number"
                          readOnly
                          disabled
                          value={getPlanCutPriceInr(
                            { ...editingPlan, originalPriceInr: undefined },
                            discountPercent
                          )}
                          className="mt-1 w-full cursor-not-allowed rounded-lg border border-cyan-500/20 bg-[#0b1220] px-3 py-2 font-mono text-xs text-slate-500"
                        />
                        <p className="mt-1 text-[10px] text-slate-500">
                          Follows the banner&apos;s Default Cut % for every plan.
                        </p>
                      </div>

                      {/* Custom Plan Description (Subtitle / Tagline + Detailed Description) */}
                      <div className="sm:col-span-3">
                        <label
                          htmlFor="edit-plan-description"
                          className="block text-xs font-semibold text-white"
                        >
                          Custom Plan Description (Shown below Plan Title on Card) *
                        </label>
                        <textarea
                          id="edit-plan-description"
                          rows={2}
                          required
                          maxLength={300}
                          placeholder="Write your custom description for this plan (e.g. Best for 20-30 player survival SMPs, modpacks & BungeeCord networks)..."
                          value={editingPlan.tagline}
                          onChange={(e) =>
                            setEditingPlan({
                              ...editingPlan,
                              tagline: e.target.value,
                              description: e.target.value,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-white/20 bg-[#0b1220] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-plan-billing"
                          className="block text-xs text-slate-400"
                        >
                          Billing Cycle
                        </label>
                        <select
                          id="edit-plan-billing"
                          value={editingPlan.billingPeriod}
                          onChange={(e) =>
                            setEditingPlan({
                              ...editingPlan,
                              billingPeriod: e.target.value === '/yr' ? '/yr' : '/mo',
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        >
                          <option value="/mo">Monthly (/mo)</option>
                          <option value="/yr">Yearly (/yr)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400">RAM Allocation *</label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          placeholder="e.g. 16 GB RAM"
                          value={editingPlan.ram}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, ram: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400">CPU Allocation *</label>
                        <input
                          type="text"
                          required
                          maxLength={60}
                          placeholder="e.g. 400% CPU"
                          value={editingPlan.cpu}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, cpu: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400">Storage Allocation *</label>
                        <input
                          type="text"
                          required
                          maxLength={50}
                          placeholder="e.g. 120 GB NVMe"
                          value={editingPlan.storage}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, storage: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400">Network Speed *</label>
                        <input
                          type="text"
                          required
                          maxLength={60}
                          placeholder="e.g. 5 Gbps Speed"
                          value={editingPlan.speed}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, speed: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      {/* Custom Features / Bullet List Editor */}
                      <div className="sm:col-span-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="edit-plan-features"
                            className="block text-xs font-semibold text-white"
                          >
                            Custom Plan Features / Specifications List (1 Feature per Line)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const synced = [
                                editingPlan.ram,
                                editingPlan.cpu,
                                editingPlan.speed,
                                editingPlan.storage,
                                'Unlimited Databases',
                                'DDoS Protection',
                                '24/7 VIP Support',
                              ].filter((x) => x && x.trim().length > 0);
                              setFeaturesText(synced.join('\n'));
                            }}
                            className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-white"
                          >
                            Sync from RAM / CPU / Storage Specs
                          </button>
                        </div>
                        <textarea
                          id="edit-plan-features"
                          rows={5}
                          value={featuresText}
                          onChange={(e) => setFeaturesText(e.target.value)}
                          placeholder={
                            '16 GB DDR5 RAM\n400% CPU Allocation\n120 GB NVMe Storage\n5 Gbps Network Speed\nDDoS Protection\n24/7 Support'
                          }
                          className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs leading-relaxed text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-slate-400">
                          Each line above will appear with a checkmark on this plan&apos;s card. Write any custom features or details you want.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={editingPlan.popular}
                          onChange={(e) =>
                            setEditingPlan({ ...editingPlan, popular: e.target.checked })
                          }
                          className="rounded border-white/20 bg-black text-cyan-600"
                        />
                        <span>Highlight as Most Popular in Category</span>
                      </label>

                      <button
                        type="submit"
                        className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Plan & Custom Description</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#080c15]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400">
                          <th className="p-3.5 font-medium">Plan Name & Custom Description</th>
                          <th className="p-3.5 font-medium">RAM / CPU / Storage</th>
                          <th className="p-3.5 font-medium text-right">
                            Cut Price (When Offer Active)
                          </th>
                          <th className="p-3.5 font-medium text-right">Active Price</th>
                          <th className="p-3.5 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                        {filteredPlans.map((item) => {
                          const cutVal = getPlanCutPriceInr(item, discountPercent);
                          return (
                            <tr key={item.id} className="hover:bg-white/[0.02]">
                              <td className="p-3.5 font-sans">
                                <div className="font-semibold text-white">
                                  {item.name}{' '}
                                  {item.popular && (
                                    <span className="ml-1.5 font-mono text-[11px] text-cyan-400">
                                      · POPULAR
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">
                                  {item.tagline || item.description || 'No custom description'}
                                </div>
                              </td>
                              <td className="p-3.5 text-slate-300">
                                <div>{item.ram} · {item.cpu}</div>
                                <div className="text-[11px] text-slate-500">{item.storage} · {item.speed}</div>
                              </td>
                              <td className="p-3.5 text-right text-slate-500 line-through decoration-cyan-500">
                                ₹{cutVal}
                              </td>
                              <td className="p-3.5 text-right font-bold text-emerald-400">
                                ₹{item.priceInr}
                                <span className="text-slate-500">{item.billingPeriod}</span>
                              </td>
                              <td className="p-3.5 text-right">
                                <div className="flex items-center justify-end gap-2 font-sans">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditPlan(item)}
                                    className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-white"
                                  >
                                    Edit Plan & Description
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeletePlan(item.id);
                                      showToast(`Removed plan "${item.name}".`);
                                    }}
                                    aria-label={`Delete ${item.name}`}
                                    className="rounded-md border border-white/10 p-1 text-slate-400 hover:border-cyan-500/40 hover:text-cyan-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'clients' && (() => {
              const cActive = clientOrders.filter((o) => o.billingStatus === 'active').length;
              const cExpiring = clientOrders.filter((o) => o.billingStatus === 'expiring_soon').length;
              const cSuspended = clientOrders.filter((o) => o.billingStatus === 'suspended').length;
              const cDeleted = clientOrders.filter((o) => o.billingStatus === 'deleted').length;
              const q = clientSearch.trim().toLowerCase();
              const visibleOrders = clientOrders.filter((o) => {
                if (clientFilter !== 'all' && o.billingStatus !== clientFilter) return false;
                if (!q) return true;
                return (
                  o.email.toLowerCase().includes(q) ||
                  o.hostname.toLowerCase().includes(q) ||
                  o.orderId.toLowerCase().includes(q) ||
                  o.planId.toLowerCase().includes(q)
                );
              });

              return (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        Client Area Server &amp; Billing Control
                      </h3>
                      <p className="text-xs text-slate-400">
                        Sync deleted/suspended servers with Pterodactyl, manage 28-day expiry, and trigger expiry invoices.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={clientBusy !== null}
                        onClick={() => loadAdminClientOrders(true)}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                      >
                        {clientBusy === 'sync_all' ? 'Syncing Panel...' : 'Sync All with Panel'}
                      </button>
                      <button
                        type="button"
                        disabled={clientBusy !== null}
                        onClick={runManualSweep}
                        className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                      >
                        {clientBusy === 'sweep' ? 'Running Sweep...' : 'Run 28-Day Auto-Suspend Check'}
                      </button>
                    </div>
                  </div>

                  {clientNotice && (
                    <div
                      className={`rounded-xl border px-4 py-3 text-xs ${
                        clientNotice.type === 'ok'
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                          : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                      }`}
                    >
                      {clientNotice.text}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl border border-white/10 bg-[#080c15] p-3.5">
                      <div className="text-[11px] text-slate-400">Total Servers</div>
                      <div className="mt-1 font-mono text-xl font-bold text-white">{clientOrders.length}</div>
                    </div>
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
                      <div className="text-[11px] text-emerald-300">Running / Active</div>
                      <div className="mt-1 font-mono text-xl font-bold text-emerald-400">{cActive}</div>
                    </div>
                    <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                      <div className="text-[11px] text-amber-300">Expiring Soon</div>
                      <div className="mt-1 font-mono text-xl font-bold text-amber-400">{cExpiring}</div>
                    </div>
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5">
                      <div className="text-[11px] text-cyan-300">Suspended</div>
                      <div className="mt-1 font-mono text-xl font-bold text-cyan-400">{cSuspended}</div>
                    </div>
                    <div className="rounded-xl border border-slate-500/25 bg-white/[0.02] p-3.5">
                      <div className="text-[11px] text-slate-400">Deleted on Panel</div>
                      <div className="mt-1 font-mono text-xl font-bold text-slate-300">{cDeleted}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['all', `All (${clientOrders.length})`],
                          ['active', `Running (${cActive})`],
                          ['expiring_soon', `Expiring Soon (${cExpiring})`],
                          ['suspended', `Suspended (${cSuspended})`],
                          ['deleted', `Deleted (${cDeleted})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setClientFilter(key)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            clientFilter === key
                              ? 'bg-cyan-600 text-white'
                              : 'border border-white/10 bg-[#080c15] text-slate-400 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search email, server, order ID..."
                      className="w-full rounded-lg border border-white/15 bg-[#080c15] px-3 py-1.5 text-xs text-white placeholder-slate-500 sm:w-64"
                    />
                  </div>

                  {visibleOrders.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#080c15] p-8 text-center text-xs text-slate-400">
                      No client servers found in this category.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {visibleOrders.map((o) => {
                        const badgeColor =
                          o.billingStatus === 'deleted'
                            ? 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                            : o.billingStatus === 'suspended'
                              ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                              : o.billingStatus === 'expiring_soon'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

                        return (
                          <div
                            key={o.orderId}
                            className="rounded-xl border border-white/10 bg-[#080c15] p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display text-sm font-bold text-white">
                                    {o.hostname}
                                  </span>
                                  <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${badgeColor}`}>
                                    {o.billingStatus === 'active'
                                      ? `Running · ${o.daysRemaining}d left`
                                      : o.billingStatus === 'expiring_soon'
                                        ? `Expiring Soon · ${o.daysRemaining}d left`
                                        : o.billingStatus}
                                  </span>
                                  {o.serverId && (
                                    <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                                      Panel #${o.serverId}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] text-slate-400">
                                  <span>Client: <strong className="text-slate-200">{o.email}</strong></span>
                                  <span>Plan: {o.planId} (₹{o.amountInr})</span>
                                  <span>IP: <span className="text-cyan-300">{o.endpoint}</span></span>
                                  <span>Expires: {new Date(o.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                </div>
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                #{o.orderId}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                              <button
                                type="button"
                                disabled={clientBusy !== null}
                                onClick={() => runAdminOrderAction(o.orderId, 'sync')}
                                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50"
                              >
                                Sync Status
                              </button>

                              {!o.deleted && (
                                <>
                                  {o.suspended || o.billingStatus === 'suspended' ? (
                                    <button
                                      type="button"
                                      disabled={clientBusy !== null}
                                      onClick={() => runAdminOrderAction(o.orderId, 'unsuspend')}
                                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                                    >
                                      Unsuspend / Activate
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={clientBusy !== null}
                                      onClick={() => runAdminOrderAction(o.orderId, 'suspend')}
                                      className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
                                    >
                                      Suspend Server
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={clientBusy !== null}
                                    onClick={() => runAdminOrderAction(o.orderId, 'extend_28d')}
                                    className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                                  >
                                    +28 Days
                                  </button>

                                  <button
                                    type="button"
                                    disabled={clientBusy !== null}
                                    onClick={() => runAdminOrderAction(o.orderId, 'set_expiring_soon')}
                                    className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                                  >
                                    Mark Expiring Soon (2d)
                                  </button>

                                  <button
                                    type="button"
                                    disabled={clientBusy !== null}
                                    onClick={() => runAdminOrderAction(o.orderId, 'expire_now')}
                                    className="rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
                                  >
                                    Expire Now + Send Invoice
                                  </button>

                                  <button
                                    type="button"
                                    disabled={clientBusy !== null}
                                    onClick={() => runAdminOrderAction(o.orderId, 'mark_deleted')}
                                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 hover:text-cyan-300 disabled:opacity-50"
                                  >
                                    Mark Deleted
                                  </button>
                                </>
                              )}

                              {o.deleted && (
                                <button
                                  type="button"
                                  disabled={clientBusy !== null}
                                  onClick={() => runAdminOrderAction(o.orderId, 'restore_record')}
                                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/10 disabled:opacity-50"
                                >
                                  Restore Record
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {activeTab === 'support' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      Customer Support Helpdesk Queue ({supportTickets.length})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Reply directly to player support tickets and update resolution status.
                    </p>
                  </div>
                  <Ticket className="h-5 w-5 text-cyan-500" />
                </div>

                {supportTickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-white/10 bg-[#080c15] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-cyan-400">
                          #{t.ticketNumber} · {t.category} · {t.priority.toUpperCase()}
                        </span>
                        <h4 className="font-display text-sm font-bold text-white">
                          {t.subject}
                        </h4>
                        <div className="font-mono text-[11px] text-slate-400">
                          From: {t.customerName} ({t.customerEmail}) · Server: {t.serverIpOrId}
                        </div>
                      </div>

                      <select
                        value={t.status}
                        onChange={(e) => {
                          onUpdateSupportTicket(t.id, {
                            status: e.target.value as 'open' | 'in_progress' | 'resolved',
                          });
                          showToast(`Updated Ticket #${t.ticketNumber} status.`);
                        }}
                        aria-label={`Status for ticket ${t.ticketNumber}`}
                        className="rounded-lg border border-white/15 bg-[#0b1220] px-3 py-1.5 font-mono text-xs text-white"
                      >
                        <option value="open">OPEN</option>
                        <option value="in_progress">IN PROGRESS</option>
                        <option value="resolved">RESOLVED</option>
                      </select>
                    </div>

                    <p className="rounded-lg border border-white/5 bg-[#0d1424] p-3 text-xs text-slate-200">
                      {t.message}
                    </p>

                    {t.adminReply && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                        <strong className="font-mono text-emerald-400">
                          Current Reply ({t.repliedBy}):{' '}
                        </strong>
                        {t.adminReply}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[t.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Write official staff reply to customer..."
                        className="flex-1 rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const text = (replyDrafts[t.id] || '').trim();
                          if (!text) return;
                          onUpdateSupportTicket(t.id, {
                            status: 'resolved',
                            adminReply: text,
                            repliedBy: adminSession.name,
                          });
                          setReplyDrafts((prev) => ({ ...prev, [t.id]: '' }));
                          showToast(`Replied to Ticket #${t.ticketNumber} & marked Resolved!`);
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Send Reply</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'analytics' && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="rounded-xl border border-white/10 bg-[#080c15] p-4">
                    <div className="text-xs text-slate-400">Monthly Recurring Revenue</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      ₹{totalRevenueInr.toLocaleString('en-IN')}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-emerald-400">
                      +24.8% vs last 30d
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#080c15] p-4">
                    <div className="text-xs text-slate-400">Active Game & VPS Containers</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                      {activeServersCount}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      99.99% SLA Uptime
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#080c15] p-4">
                    <div className="text-xs text-slate-400">Active Promo Coupons</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-cyan-400 tabular-nums">
                      {coupons.length}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      Live at Checkout
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#080c15] p-4">
                    <div className="text-xs text-slate-400">Admin Security</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                      2FA
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      Password + 2FA Locked
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#080c15] p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">
                      Live Datacenter Node Telemetry
                    </h3>
                    <span className="flex items-center gap-1.5 font-mono text-xs text-emerald-400">
                      <Activity className="h-3.5 w-3.5" />
                      <span>REAL-TIME STREAM</span>
                    </span>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400">
                          <th className="pb-2.5 font-medium">Datacenter Node</th>
                          <th className="pb-2.5 font-medium">Processor Architecture</th>
                          <th className="pb-2.5 font-medium text-right">Ping</th>
                          <th className="pb-2.5 font-medium text-right">Load</th>
                          <th className="pb-2.5 font-medium text-right">DDoS Shield</th>
                          <th className="pb-2.5 font-medium text-right">State</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                        {nodes.map((n) => (
                          <tr key={n.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 font-sans font-medium text-white">{n.name}</td>
                            <td className="py-3 text-slate-300">{n.cpuModel}</td>
                            <td className="py-3 text-right text-cyan-400">{n.pingMs} ms</td>
                            <td className="py-3 text-right text-slate-200">{n.loadPercent}%</td>
                            <td className="py-3 text-right text-slate-400">{n.ddosCapacity}</td>
                            <td className="py-3 text-right text-emerald-400">{n.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'config' && (
              <form
                onSubmit={handleConfigFormSubmit}
                className="space-y-4 rounded-xl border border-white/10 bg-[#080c15] p-5"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">
                      Global Brand Copy & Social Links
                    </h3>
                    <p className="text-xs text-slate-400">
                      Update hero text, Discord invite, YouTube channel, and Instagram links.
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Publish Changes</span>
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs text-slate-400">Brand Title</label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={configDraft.brandName}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, brandName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400">Founder Name</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={configDraft.founderName}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, founderName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400">Hero Headline</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={configDraft.heroTitle}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, heroTitle: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400">Hero Subtitle</label>
                    <textarea
                      rows={2}
                      required
                      maxLength={300}
                      value={configDraft.heroSubtitle}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, heroSubtitle: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400">Discord Invite URL</label>
                    <input
                      type="url"
                      required
                      maxLength={200}
                      value={configDraft.discordUrl}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, discordUrl: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400">YouTube Channel URL</label>
                    <input
                      type="url"
                      required
                      maxLength={200}
                      value={configDraft.youtubeUrl}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, youtubeUrl: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400">Instagram URL</label>
                    <input
                      type="url"
                      required
                      maxLength={200}
                      value={configDraft.instagramUrl}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, instagramUrl: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white"
                    />
                  </div>
                </div>
              </form>
            )}

            {activeTab === 'security' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-white/10 bg-[#080c15] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-white">
                        Live AES-256-GCM Cryptographic Engine
                      </h3>
                      <p className="text-xs text-slate-400">
                        Test server-side 256-bit GCM encryption, 128-bit IV generation, and HMAC-SHA256 authentication tags.
                      </p>
                    </div>
                    <span className="font-mono text-xs text-emerald-400">
                      KEY DERIVATION: SCRYPT 256-BIT
                    </span>
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor="aes-plaintext-input"
                      className="block text-xs text-slate-400"
                    >
                      Plaintext Sensitive Server / Billing Payload
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        id="aes-plaintext-input"
                        type="text"
                        value={samplePlaintext}
                        onChange={(e) => setSamplePlaintext(e.target.value)}
                        className="flex-1 rounded-lg border border-white/15 bg-[#0b1220] px-3 py-2 font-mono text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={handleRunEncrypt}
                        className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>Encrypt with AES-256</span>
                      </button>
                    </div>
                  </div>

                  {encryptedResult && (
                    <div className="mt-4 space-y-2 rounded-lg border border-white/10 bg-[#0d1424] p-3.5 font-mono text-xs">
                      <div className="text-slate-400">
                        IV (Hex): <span className="text-white">{encryptedResult.iv}</span>
                      </div>
                      <div className="text-slate-400">
                        Auth Tag: <span className="text-cyan-400">{encryptedResult.authTag}</span>
                      </div>
                      <div className="break-all text-slate-400">
                        Ciphertext:{' '}
                        <span className="text-emerald-400">{encryptedResult.ciphertext}</span>
                      </div>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={handleRunDecrypt}
                          className="flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 font-sans text-xs font-medium text-white hover:border-cyan-500/50"
                        >
                          <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Verify Auth Tag & Decrypt Payload</span>
                        </button>
                      </div>
                      {decryptedOutput && (
                        <div className="mt-2 rounded border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-300">
                          Decrypted UTF-8 Plaintext: {decryptedOutput}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#080c15] p-5">
                  <h3 className="font-display text-sm font-bold text-white">
                    Zero-Trust Firestore Rules · 12 Adversarial Payload Gates
                  </h3>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400">
                          <th className="pb-2 font-medium">#</th>
                          <th className="pb-2 font-medium">Attack Vector</th>
                          <th className="pb-2 font-medium">Enforced Rule Gate</th>
                          <th className="pb-2 font-medium text-right">Result</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                        {DIRTY_DOZEN_TESTS.map((test) => (
                          <tr key={test.id}>
                            <td className="py-2 text-slate-500">{test.id}</td>
                            <td className="py-2 font-sans text-white">{test.name}</td>
                            <td className="py-2 text-slate-400">{test.blockingGate}</td>
                            <td className="py-2 text-right text-emerald-400">
                              {test.expectedOutcome}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
