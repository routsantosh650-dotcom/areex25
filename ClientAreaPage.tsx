import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Server,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Zap,
  LogOut,
  Mail,
  Lock,
  CreditCard,
  LayoutDashboard,
  ShoppingBag,
  FileText,
  User,
  Terminal,
  MessageSquare,
  Globe,
  Plus,
  Menu,
  X,
  ArrowRight,
  Cpu,
  Bot,
  HardDrive,
} from 'lucide-react';
import { PANEL_URL } from '../config';
import {
  clearSession,
  getToken,
  setSession,
  useCustomer,
} from '../customerSession';
import type { HostingPlanItem } from '../data/areexData';
import { AreexLogo } from './AreexLogo';

interface ClientOrder {
  orderId: string;
  paymentId: string;
  planId: string;
  hostname: string;
  datacenterNode: string;
  amountInr: number;
  status: 'processing' | 'fulfilled' | 'failed';
  billingStatus: 'active' | 'expiring_soon' | 'suspended' | 'deleted' | 'processing' | 'failed';
  endpoint: string;
  panelUrl: string;
  serverIdentifier?: string;
  createdAt: string;
  expiresAt: string;
  billingCycleDays: number;
  daysRemaining: number;
  suspended: boolean;
  suspendedAt?: string;
  deleted?: boolean;
  deletedAt?: string;
  lastRenewedAt?: string;
  renewalCount: number;
}

interface ClientAreaPageProps {
  plans: HostingPlanItem[];
  onOpenSupport: () => void;
}

type NavSection = 'dashboard' | 'order' | 'services' | 'invoices' | 'account';

const DISCORD_URL = 'https://discord.gg/pV25HWmZwZ';

const fmtDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const loadRazorpayScript = (): Promise<boolean> =>
  new Promise((resolve) => {
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

export const ClientAreaPage: React.FC<ClientAreaPageProps> = ({ plans, onOpenSupport }) => {
  const customer = useCustomer();

  // Auth state
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Portal state
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'expiring_soon' | 'suspended' | 'deleted'>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<ClientOrder | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renewingOrderId, setRenewingOrderId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fetchOrders = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const res = await fetch('/api/client/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load orders.');
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch (e) {
      setOrdersError(e instanceof Error ? e.message : 'Failed to load orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (customer) {
      fetchOrders();
    }
  }, [customer, fetchOrders]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Please enter both your email and password.');
      return;
    }
    if (authMode === 'signup') {
      if (password.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirm) {
        setAuthError('Passwords do not match.');
        return;
      }
    }
    setAuthBusy(true);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }
      if (data.token && data.email) {
        setSession(data.token, data.email);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCopy = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleRenew = async (order: ClientOrder) => {
    const token = getToken();
    if (!token) return;
    setRenewingOrderId(order.orderId);
    setBannerMsg(null);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Could not load Razorpay checkout script.');

      const res = await fetch('/api/client/renew-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetOrderId: order.orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not start renewal checkout.');

      const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
      const rzp = new RazorpayCtor({
        key: data.keyId,
        amount: data.amountPaise,
        currency: 'INR',
        name: 'Areex Cloud',
        description: `28-Day Renewal — ${order.hostname || order.planId}`,
        order_id: data.razorpayOrderId || data.orderId,
        prefill: { email: customer?.email || '' },
        theme: { color: '#22d3ee' },
        handler: async (response: Record<string, string>) => {
          try {
            const verifyRes = await fetch('/api/client/verify-renewal', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                targetOrderId: order.orderId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const vData = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok) throw new Error(vData.error || 'Renewal verification failed.');
            setBannerMsg({
              type: 'ok',
              text: `Server ${order.hostname || order.orderId} renewed for +28 days and unsuspended!`,
            });
            fetchOrders();
          } catch (ve) {
            setBannerMsg({
              type: 'err',
              text: ve instanceof Error ? ve.message : 'Verification failed.',
            });
          } finally {
            setRenewingOrderId(null);
          }
        },
        modal: {
          ondismiss: () => setRenewingOrderId(null),
        },
      });
      rzp.open();
    } catch (e) {
      setBannerMsg({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed to initiate renewal.',
      });
      setRenewingOrderId(null);
    }
  };

  const stats = useMemo(() => {
    const active = orders.filter((o) => !o.deleted && o.billingStatus === 'active').length;
    const dueSoon = orders.filter((o) => !o.deleted && o.billingStatus === 'expiring_soon').length;
    const suspended = orders.filter((o) => !o.deleted && (o.billingStatus === 'suspended' || o.suspended)).length;
    const deleted = orders.filter((o) => o.deleted || o.billingStatus === 'deleted').length;
    const totalSpent = orders.reduce((acc, o) => acc + (Number(o.amountInr) || 0), 0);
    return { active, dueSoon, suspended, deleted, totalSpent };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (filterTab === 'all') return orders;
    if (filterTab === 'deleted') return orders.filter((o) => o.deleted || o.billingStatus === 'deleted');
    if (filterTab === 'suspended') return orders.filter((o) => !o.deleted && (o.suspended || o.billingStatus === 'suspended'));
    return orders.filter((o) => !o.deleted && o.billingStatus === filterTab);
  }, [orders, filterTab]);

  const urgentOrder = useMemo(
    () => orders.find((o) => !o.deleted && (o.suspended || o.billingStatus === 'suspended' || o.billingStatus === 'expiring_soon')),
    [orders]
  );

  const displayName = useMemo(() => {
    if (!customer?.email) return 'Client';
    const base = customer.email.split('@')[0] || 'Client';
    return base.charAt(0).toUpperCase() + base.slice(1);
  }, [customer]);

  const initials = displayName.slice(0, 2).toUpperCase();

  const planNameFor = (planId: string) =>
    plans.find((p) => p.id === planId)?.name || planId;

  // =========================================================================
  // LOGGED-OUT VIEW: Sleek Obsidian Glass Auth Portal
  // =========================================================================
  if (!customer) {
    return (
      <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-4 py-16">
        <a
          href="/"
          className="mb-8 flex items-center gap-3 text-white transition-opacity hover:opacity-90"
        >
          <AreexLogo size="md" />
          <div>
            <div className="font-display text-xl font-bold tracking-tight">Areex Cloud</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-cyan-400/90">
              Client Area
            </div>
          </div>
        </a>

        <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#0b1220]/90 p-7 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">
                {authMode === 'login' ? 'Welcome back' : 'Create account'}
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                {authMode === 'login'
                  ? 'Sign in to manage servers, invoices & 28-day renewals.'
                  : 'Create your Areex Cloud account — synced with Panel v2.'}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                authMode === 'login'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                authMode === 'signup'
                  ? 'bg-white text-black shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Create account
            </button>
          </div>

          {authError && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-3 text-xs text-cyan-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-white/12 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-cyan-400/70"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  required
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-white/12 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-cyan-400/70"
                />
              </div>
            </div>

            {authMode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/12 bg-black/50 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-cyan-400/70"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="btn-v2-primary mt-2 w-full py-3 text-sm disabled:opacity-60"
            >
              {authBusy ? 'Authenticating...' : authMode === 'login' ? 'Sign in to Client Area' : 'Create Areex Account'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Rate-limited &amp; encrypted
            </span>
            <a href="/" className="text-slate-300 hover:text-white">
              ← Back to website
            </a>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // LOGGED-IN VIEW: DreamNodes-Grade App Dashboard Shell
  // =========================================================================
  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'order', label: 'Order new', icon: <ShoppingBag className="h-4 w-4" /> },
    { id: 'services', label: 'My services', icon: <Server className="h-4 w-4" /> },
    { id: 'invoices', label: 'Invoices', icon: <FileText className="h-4 w-4" /> },
    { id: 'account', label: 'Account', icon: <User className="h-4 w-4" /> },
  ];

  const sectionTitle: Record<NavSection, string> = {
    dashboard: 'Dashboard',
    order: 'Order New Server',
    services: 'My Services',
    invoices: 'Invoices & Billing',
    account: 'Account & Security',
  };

  const renderStatusBadge = (o: ClientOrder) => {
    if (o.deleted || o.billingStatus === 'deleted') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-500/35 bg-slate-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
          Deleted on Panel
        </span>
      );
    }
    if (o.suspended || o.billingStatus === 'suspended') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
          <AlertTriangle className="h-3 w-3" /> Suspended
        </span>
      );
    }
    if (o.billingStatus === 'expiring_soon') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
          <Clock className="h-3 w-3" /> Due in {o.daysRemaining}d
        </span>
      );
    }
    if (o.billingStatus === 'active') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
          <CheckCircle2 className="h-3 w-3" /> Active · {o.daysRemaining}d left
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
        {o.status}
      </span>
    );
  };

  return (
    <div className="relative z-10 flex min-h-screen w-full text-slate-100">
      {/* Mobile sidebar backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Left Sidebar (DreamNodes-inspired) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/10 bg-[#080c15]/95 backdrop-blur-2xl transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <a href="/" className="flex items-center gap-2.5">
            <AreexLogo size="sm" />
            <div>
              <div className="font-display text-sm font-bold tracking-tight text-white">
                Areex Cloud
              </div>
              <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-cyan-400">
                Client Area
              </div>
            </div>
          </a>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <div className="mb-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Client Area
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all ${
                    active
                      ? 'border border-cyan-500/30 bg-cyan-500/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className={active ? 'text-cyan-400' : 'text-slate-500'}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mb-2 mt-7 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Quick Links
          </div>
          <div className="space-y-1">
            <a
              href={PANEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <span className="flex items-center gap-3">
                <Terminal className="h-4 w-4 text-slate-500" />
                Game panel
              </span>
              <ExternalLink className="h-3 w-3 opacity-50" />
            </a>
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <span className="flex items-center gap-3">
                <MessageSquare className="h-4 w-4 text-slate-500" />
                Discord support
              </span>
              <ExternalLink className="h-3 w-3 opacity-50" />
            </a>
            <a
              href="/"
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <span className="flex items-center gap-3">
                <Globe className="h-4 w-4 text-slate-500" />
                Main website
              </span>
              <ExternalLink className="h-3 w-3 opacity-50" />
            </a>
          </div>
        </div>

        {/* Bottom User Profile Card */}
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 font-mono text-xs font-bold text-white">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">{displayName}</div>
                <div className="truncate text-[10px] text-slate-400">{customer.email}</div>
              </div>
            </div>
            <button
              type="button"
              title="Sign out"
              onClick={() => clearSession()}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-cyan-500/15 hover:text-cyan-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Command Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/10 bg-[#080c15]/85 px-4 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h2 className="font-display text-sm font-bold text-white sm:text-base">
              {sectionTitle[section]}
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => fetchOrders()}
              disabled={loadingOrders}
              title="Refresh servers"
              className="btn-v2-secondary px-3 py-2 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <a
              href={PANEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-v2-secondary hidden px-3.5 py-2 text-xs sm:inline-flex"
            >
              <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              <span>Game panel</span>
            </a>
            <a href="/plans" className="btn-v2-primary px-3.5 py-2 text-xs">
              <Plus className="h-3.5 w-3.5" />
              <span>New order</span>
            </a>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-8">
          {/* Status feedback banner */}
          {bannerMsg && (
            <div
              className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
                bannerMsg.type === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'
                  : 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200'
              }`}
            >
              <span>{bannerMsg.text}</span>
              <button type="button" onClick={() => setBannerMsg(null)} className="ml-4 opacity-70 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {ordersError && (
            <div className="mb-5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-200">
              {ordersError}
            </div>
          )}

          {/* ================= DASHBOARD VIEW ================= */}
          {section === 'dashboard' && (
            <div className="space-y-6">
              {/* Top Alert Banner (when an order is suspended or due soon) */}
              {urgentOrder && (
                <div
                  className={`flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 text-xs sm:flex-row sm:items-center ${
                    urgentOrder.suspended || urgentOrder.billingStatus === 'suspended'
                      ? 'border-cyan-500/40 bg-cyan-500/12 text-cyan-100'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        urgentOrder.suspended || urgentOrder.billingStatus === 'suspended'
                          ? 'text-cyan-400'
                          : 'text-amber-400'
                      }`}
                    />
                    <span>
                      <strong>{urgentOrder.hostname || urgentOrder.orderId}</strong>{' '}
                      {urgentOrder.suspended || urgentOrder.billingStatus === 'suspended'
                        ? `is suspended (28-day cycle expired). Pay ₹${urgentOrder.amountInr} via Razorpay to renew +28 days & unsuspend instantly.`
                        : `expires in ${urgentOrder.daysRemaining} day(s). Renew for ₹${urgentOrder.amountInr} now to prevent auto-suspension.`}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={renewingOrderId === urgentOrder.orderId}
                    onClick={() => handleRenew(urgentOrder)}
                    className="btn-v2-primary shrink-0 px-3.5 py-2 text-xs disabled:opacity-60"
                  >
                    {renewingOrderId === urgentOrder.orderId
                      ? 'Opening Razorpay...'
                      : urgentOrder.suspended || urgentOrder.billingStatus === 'suspended'
                        ? `Pay ₹${urgentOrder.amountInr} & Unsuspend`
                        : `Renew ₹${urgentOrder.amountInr} (+28d)`}
                  </button>
                </div>
              )}

              {/* Greeting Row */}
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {getGreeting()}, <span className="text-cyan-400">{displayName}</span>
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    Here&apos;s what&apos;s running on your Areex Cloud account right now.
                  </p>
                </div>
                <a href="/plans" className="btn-v2-primary px-4 py-2.5 text-xs">
                  <Plus className="h-4 w-4" />
                  Order a server
                </a>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-4 backdrop-blur-xl">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                      <Server className="h-3.5 w-3.5" />
                    </span>
                    Active services
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold text-white">{stats.active}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{orders.length} total</div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-4 backdrop-blur-xl">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                      <Clock className="h-3.5 w-3.5" />
                    </span>
                    Due in 7 days
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold text-white">{stats.dueSoon}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {stats.dueSoon > 0 ? 'Renew soon' : 'Nothing due'}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-4 backdrop-blur-xl">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                    Suspended
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold text-white">{stats.suspended}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {stats.suspended > 0 ? 'Action needed' : 'All healthy'}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-4 backdrop-blur-xl">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                      <CreditCard className="h-3.5 w-3.5" />
                    </span>
                    Total spent
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold text-white">
                    ₹{stats.totalSpent.toLocaleString('en-IN')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{orders.length} orders</div>
                </div>
              </div>

              {/* 2-Column Main Grid */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left: Your Services */}
                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-5 backdrop-blur-xl lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-white">Your services</h3>
                    <button
                      type="button"
                      onClick={() => setSection('services')}
                      className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                    >
                      View all →
                    </button>
                  </div>

                  {orders.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/25 px-6 py-12 text-center">
                      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-cyan-400">
                        <Server className="h-5 w-5" />
                      </div>
                      <p className="text-xs font-medium text-slate-300">
                        No services yet. Pick a plan to get started.
                      </p>
                      <a href="/plans" className="btn-v2-secondary mt-4 px-4 py-2 text-xs">
                        Browse plans
                      </a>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {orders.slice(0, 4).map((o) => (
                        <div
                          key={o.orderId}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-white/8 bg-black/35 p-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-white">
                                {o.hostname || planNameFor(o.planId)}
                              </span>
                              {renderStatusBadge(o)}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
                              <span>{planNameFor(o.planId)}</span>
                              {o.endpoint && (
                                <button
                                  type="button"
                                  onClick={() => handleCopy(o.orderId, o.endpoint)}
                                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                                >
                                  {o.endpoint}
                                  {copiedId === o.orderId ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {o.deleted || o.billingStatus === 'deleted' ? (
                              <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-slate-400">
                                Removed
                              </span>
                            ) : (
                              <>
                                <a
                                  href={o.panelUrl || PANEL_URL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-v2-secondary px-3 py-1.5 text-[11px]"
                                >
                                  Panel
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                                <button
                                  type="button"
                                  disabled={renewingOrderId === o.orderId}
                                  onClick={() => handleRenew(o)}
                                  className="btn-v2-primary px-3 py-1.5 text-[11px] disabled:opacity-60"
                                >
                                  {renewingOrderId === o.orderId ? '...' : o.suspended || o.billingStatus === 'suspended' ? `Pay ₹${o.amountInr} & Unsuspend` : `Renew ₹${o.amountInr}`}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: Quick Actions + Recent Invoices */}
                <div className="space-y-5 lg:col-span-5">
                  <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-5 backdrop-blur-xl">
                    <h3 className="mb-4 font-display text-sm font-bold text-white">Quick actions</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <a
                        href={PANEL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-white/8 bg-black/35 p-3.5 transition-colors hover:border-cyan-500/40 hover:bg-white/[0.04]"
                      >
                        <Terminal className="h-4 w-4 text-cyan-400" />
                        <div className="mt-2 text-xs font-semibold text-white">Game panel</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">Console, files, backups</div>
                      </a>
                      <a
                        href="/plans/budget"
                        className="rounded-xl border border-white/8 bg-black/35 p-3.5 transition-colors hover:border-cyan-500/40 hover:bg-white/[0.04]"
                      >
                        <Zap className="h-4 w-4 text-cyan-400" />
                        <div className="mt-2 text-xs font-semibold text-white">New game server</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">Minecraft, Modpacks</div>
                      </a>
                      <a
                        href="/plans/vps"
                        className="rounded-xl border border-white/8 bg-black/35 p-3.5 transition-colors hover:border-cyan-500/40 hover:bg-white/[0.04]"
                      >
                        <HardDrive className="h-4 w-4 text-blue-400" />
                        <div className="mt-2 text-xs font-semibold text-white">Deploy a VPS</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">India &amp; Singapore</div>
                      </a>
                      <button
                        type="button"
                        onClick={onOpenSupport}
                        className="rounded-xl border border-white/8 bg-black/35 p-3.5 text-left transition-colors hover:border-cyan-500/40 hover:bg-white/[0.04]"
                      >
                        <MessageSquare className="h-4 w-4 text-emerald-400" />
                        <div className="mt-2 text-xs font-semibold text-white">Get support</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">Live chat &amp; Discord</div>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-5 backdrop-blur-xl">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-white">Recent invoices</h3>
                      <button
                        type="button"
                        onClick={() => setSection('invoices')}
                        className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                      >
                        All →
                      </button>
                    </div>
                    {orders.length === 0 ? (
                      <p className="text-xs text-slate-500">No invoices generated yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {orders.slice(0, 3).map((o) => (
                          <div
                            key={o.orderId}
                            className="flex items-center justify-between rounded-xl border border-white/8 bg-black/35 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-xs font-semibold text-white">
                                #{o.orderId.slice(-8)}
                              </div>
                              <div className="truncate text-[10px] text-slate-400">
                                {planNameFor(o.planId)} · {fmtDate(o.createdAt)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-xs font-bold text-white">
                                ₹{o.amountInr}
                              </span>
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Paid
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= ORDER NEW VIEW ================= */}
          {section === 'order' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  title: 'Budget Minecraft',
                  price: 'From ₹69/mo',
                  desc: '4 GB–32 GB RAM, NVMe SSD, Mumbai & Noida nodes, Panel v2 included.',
                  href: '/plans/budget',
                  icon: <Zap className="h-5 w-5 text-cyan-400" />,
                },
                {
                  title: 'Premium Minecraft',
                  price: 'From ₹399/mo',
                  desc: 'High-player SMPs & heavy modpacks with up to 10 Gbps network.',
                  href: '/plans/premium',
                  icon: <Server className="h-5 w-5 text-cyan-400" />,
                },
                {
                  title: 'Exclusive Ryzen 9 9950X',
                  price: 'From ₹1,499/mo',
                  desc: 'Pinned 5.7 GHz threads & DDR5 RAM for 100+ player networks.',
                  href: '/plans/exclusive',
                  icon: <Cpu className="h-5 w-5 text-amber-400" />,
                },
                {
                  title: 'Discord Bot Hosting',
                  price: 'From ₹29/mo',
                  desc: '24/7 Python & Node.js bots with auto-restart and instant deploy.',
                  href: '/plans/bot',
                  icon: <Bot className="h-5 w-5 text-purple-400" />,
                },
                {
                  title: 'KVM VPS Hosting',
                  price: 'From ₹149/mo',
                  desc: 'Full root SSH access on AMD EPYC nodes in India & Singapore.',
                  href: '/plans/vps',
                  icon: <HardDrive className="h-5 w-5 text-blue-400" />,
                },
                {
                  title: 'Domains & DNS',
                  price: 'From ₹449/yr',
                  desc: '.in, .com, and .gg domains with automatic Minecraft SRV records.',
                  href: '/plans/domain',
                  icon: <Globe className="h-5 w-5 text-emerald-400" />,
                },
              ].map((card) => (
                <a
                  key={card.title}
                  href={card.href}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0d1424]/85 p-5 backdrop-blur-xl transition-all hover:border-cyan-500/40 hover:-translate-y-0.5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                        {card.icon}
                      </div>
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {card.price}
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-base font-bold text-white">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{card.desc}</p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-white group-hover:text-cyan-300">
                    Configure &amp; deploy <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </a>
              ))}
            </div>
          )}

          {/* ================= MY SERVICES VIEW ================= */}
          {section === 'services' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'active', 'expiring_soon', 'suspended', 'deleted'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterTab(tab)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                      filterTab === tab
                        ? 'bg-white text-black'
                        : 'border border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab === 'all'
                      ? `All (${orders.length})`
                      : tab === 'active'
                        ? `Active (${stats.active})`
                        : tab === 'expiring_soon'
                          ? `Due Soon (${stats.dueSoon})`
                          : tab === 'suspended'
                            ? `Suspended (${stats.suspended})`
                            : `Deleted (${stats.deleted})`}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/85 p-10 text-center text-xs text-slate-400">
                  No services match this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((o) => (
                    <div
                      key={o.orderId}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d1424]/85 p-5 backdrop-blur-xl sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-base font-bold text-white">
                            {o.hostname || planNameFor(o.planId)}
                          </span>
                          {renderStatusBadge(o)}
                        </div>
                        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-400">
                          <span>Plan: {planNameFor(o.planId)}</span>
                          <span>Node: {o.datacenterNode || 'India'}</span>
                          <span>Renews: {fmtDate(o.expiresAt)}</span>
                        </div>
                        {o.endpoint && (
                          <button
                            type="button"
                            onClick={() => handleCopy(o.orderId, o.endpoint)}
                            className="inline-flex items-center gap-1.5 font-mono text-xs text-cyan-300 hover:text-cyan-200"
                          >
                            IP: {o.endpoint}
                            {copiedId === o.orderId ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        {o.deleted || o.billingStatus === 'deleted' ? (
                          <span className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-400">
                            Deleted on Control Panel
                          </span>
                        ) : (
                          <>
                            <a
                              href={o.panelUrl || PANEL_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-v2-secondary px-4 py-2 text-xs"
                            >
                              Open Panel
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={renewingOrderId === o.orderId}
                              onClick={() => handleRenew(o)}
                              className="btn-v2-primary px-4 py-2 text-xs disabled:opacity-60"
                            >
                              {renewingOrderId === o.orderId ? 'Opening Razorpay...' : o.suspended || o.billingStatus === 'suspended' ? `Pay ₹${o.amountInr} & Unsuspend (+28d)` : `Renew ₹${o.amountInr} (+28d)`}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= INVOICES VIEW ================= */}
          {section === 'invoices' && (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d1424]/85 backdrop-blur-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 bg-white/[0.03] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5">Order ID</th>
                      <th className="px-5 py-3.5">Service</th>
                      <th className="px-5 py-3.5">Created</th>
                      <th className="px-5 py-3.5">Expires</th>
                      <th className="px-5 py-3.5">Amount</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {orders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                          No invoices found.
                        </td>
                      </tr>
                    ) : (
                      orders.map((o) => (
                        <tr key={o.orderId} className="hover:bg-white/[0.02]">
                          <td className="px-5 py-3.5 font-mono text-white">#{o.orderId.slice(-10)}</td>
                          <td className="px-5 py-3.5 text-slate-300">{planNameFor(o.planId)}</td>
                          <td className="px-5 py-3.5 text-slate-400">{fmtDate(o.createdAt)}</td>
                          <td className="px-5 py-3.5 text-slate-400">{fmtDate(o.expiresAt)}</td>
                          <td className="px-5 py-3.5 font-mono font-bold text-white">₹{o.amountInr}</td>
                          <td className="px-5 py-3.5">{renderStatusBadge(o)}</td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(o)}
                              className="btn-v2-secondary px-3 py-1 text-[11px]"
                            >
                              View Invoice
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= ACCOUNT VIEW ================= */}
          {section === 'account' && (
            <div className="max-w-xl rounded-2xl border border-white/10 bg-[#0d1424]/85 p-6 backdrop-blur-xl">
              <h3 className="font-display text-base font-bold text-white">Account &amp; Security</h3>
              <p className="mt-1 text-xs text-slate-400">
                Your Areex Cloud account is automatically linked with Panel v2 and Razorpay billing.
              </p>
              <div className="mt-5 space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/35 px-4 py-3">
                  <span className="text-slate-400">Account Email</span>
                  <span className="font-mono font-semibold text-white">{customer.email}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/35 px-4 py-3">
                  <span className="text-slate-400">Login Protection</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" /> Rate-Limited + Brute-Force Lockout
                  </span>
                </div>
              </div>
              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => clearSession()}
                  className="btn-v2-secondary px-4 py-2 text-xs text-cyan-300 hover:border-cyan-500/50"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
      {selectedInvoice && (
        <div
          onClick={() => setSelectedInvoice(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0b1220] p-6 text-slate-100 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-purple-400">
                  Areex Cloud · Official Invoice
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-white">
                  Invoice #{selectedInvoice.orderId}
                </h3>
                <p className="font-mono text-[11px] text-slate-400">
                  Payment Ref: {selectedInvoice.paymentId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between border-b border-white/8 py-2">
                <span className="text-slate-400">Billed To</span>
                <span className="font-mono text-white">{customer.email}</span>
              </div>
              <div className="flex justify-between border-b border-white/8 py-2">
                <span className="text-slate-400">Server / Hostname</span>
                <span className="font-semibold text-white">{selectedInvoice.hostname}</span>
              </div>
              <div className="flex justify-between border-b border-white/8 py-2">
                <span className="text-slate-400">Plan &amp; Node</span>
                <span className="text-slate-200">{planNameFor(selectedInvoice.planId)} · {selectedInvoice.datacenterNode}</span>
              </div>
              <div className="flex justify-between border-b border-white/8 py-2">
                <span className="text-slate-400">Issued Date</span>
                <span className="text-slate-200">{fmtDate(selectedInvoice.createdAt)}</span>
              </div>
              <div className="flex justify-between border-b border-white/8 py-2">
                <span className="text-slate-400">28-Day Cycle Expiry</span>
                <span className="font-semibold text-amber-300">{fmtDate(selectedInvoice.expiresAt)}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Total Amount</span>
                <span className="font-mono text-base font-bold text-emerald-400">₹{selectedInvoice.amountInr} INR</span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-v2-secondary px-4 py-2 text-xs"
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="btn-v2-primary px-4 py-2 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
