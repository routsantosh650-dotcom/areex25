import React, { useEffect, useState } from 'react';
import {
  Star,
  MessageCircle,
  Activity,
  Users,
  Cpu,
  Gauge,
  ShieldCheck,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import { CUSTOMER_REVIEWS, REVIEW_AVERAGE, REVIEW_COUNT } from '../data/reviews';
import { ZoomImage } from './ZoomImage';

interface ReviewsPageProps {
  discordUrl: string;
}

type ReviewsTab = 'reviews' | 'performance';

const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const Stars: React.FC<{ rating: number; size?: string }> = ({ rating, size = 'h-4 w-4' }) => (
  <div className="flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star key={n} className={`${size} ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`} />
    ))}
  </div>
);

export const ReviewsPage: React.FC<ReviewsPageProps> = ({ discordUrl }) => {
  const [activeTab, setActiveTab] = useState<ReviewsTab>(() =>
    typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('performance')
      ? 'performance'
      : 'reviews'
  );

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash.toLowerCase().includes('performance')) {
        setActiveTab('performance');
      }
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const switchTab = (tab: ReviewsTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const targetHash = tab === 'performance' ? '#performance' : '';
      window.history.replaceState({}, '', `/reviews${targetHash}`);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-20">
      {/* Header */}
      <div className="text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-600/10 px-3.5 py-1 font-mono text-[11px] font-semibold text-cyan-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>VERIFIED REVIEWS & LIVE BENCHMARKS</span>
        </div>
        <h1 className="mt-4 font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
          Trusted by Server Owners. Proven Under Load.
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-xs sm:text-sm text-slate-400">
          Read verified community reviews from our Discord or switch to the Performance Testing &amp; Player List tab to
          inspect real 100+ player stress tests and live SMP player rosters.
        </p>

        {/* Segmented Tab Switcher */}
        <div className="mx-auto mt-8 inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0d1424] p-1.5 shadow-xl">
          <button
            type="button"
            onClick={() => switchTab('reviews')}
            className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'reviews'
                ? 'bg-gradient-to-r from-violet-600 to-cyan-500 text-white shadow-[0_0_24px_rgba(34,211,238,0.4)]'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Star className="h-4 w-4" />
            <span>Customer Reviews ({REVIEW_COUNT})</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('performance')}
            className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'performance'
                ? 'bg-gradient-to-r from-cyan-600 to-cyan-500 text-white shadow-[0_0_24px_rgba(6,182,212,0.4)]'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>Performance Testing &amp; Player List</span>
          </button>
        </div>
      </div>

      {/* TAB 1: CUSTOMER REVIEWS */}
      {activeTab === 'reviews' && (
        <div className="mt-10">
          {/* Rating Summary Card */}
          <div className="glass-v2-card mx-auto flex max-w-xl flex-col items-center justify-between gap-4 rounded-2xl px-7 py-5 sm:flex-row">
            <div className="flex items-center gap-4">
              <div className="font-display text-4xl sm:text-5xl font-extrabold text-white">
                {REVIEW_AVERAGE.toFixed(1)}
              </div>
              <div className="flex flex-col items-start gap-1">
                <Stars rating={Math.round(REVIEW_AVERAGE)} size="h-5 w-5" />
                <div className="text-xs text-slate-400">
                  Based on <span className="font-semibold text-slate-200">{REVIEW_COUNT} verified reviews</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => switchTab('performance')}
              className="btn-v2-secondary px-4 py-2 text-xs"
            >
              <Activity className="h-3.5 w-3.5 text-cyan-400" />
              <span>See 103-Player Proof</span>
            </button>
          </div>

          {/* Masonry Review Cards */}
          <div className="mt-10 columns-1 gap-5 md:columns-2 lg:columns-3 [&>*]:mb-5">
            {CUSTOMER_REVIEWS.map((rev) => (
              <article
                key={rev.id}
                className="glass-v2-card break-inside-avoid rounded-2xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-500/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <Stars rating={rev.rating} />
                  {rev.planTag && (
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                      {rev.planTag}
                    </span>
                  )}
                </div>
                <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-200">{rev.text}</p>
                <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600/30 to-cyan-900/20 font-mono text-xs font-bold uppercase text-cyan-300 border border-cyan-500/25">
                    {rev.name.slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">{rev.name}</span>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {formatDate(rev.date)} · Verified Discord Review
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-v2-secondary px-5 py-3 text-xs sm:text-sm"
            >
              <MessageCircle className="h-4 w-4 text-cyan-400" />
              <span>Read More Reviews on Discord</span>
            </a>
            <a href="/plans" className="btn-v2-primary px-6 py-3 text-xs sm:text-sm">
              <Zap className="h-4 w-4" />
              <span>Deploy Your Server Now</span>
            </a>
          </div>
        </div>
      )}

      {/* TAB 2: PERFORMANCE TESTING & PLAYER LIST */}
      {activeTab === 'performance' && (
        <div className="mt-10">
          {/* Key Benchmark Metrics */}
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Users, big: '103', label: 'Concurrent Stress-Test Players', accent: 'text-cyan-400' },
              { icon: Gauge, big: '20.0', label: 'Locked TPS (1m / 5m / 15m)', accent: 'text-emerald-400' },
              { icon: Cpu, big: '339%', label: 'CPU Load out of 600% Headroom', accent: 'text-cyan-400' },
              { icon: Activity, big: '60', label: 'Live Network Players (Void MC)', accent: 'text-amber-400' },
            ].map((stat) => (
              <div key={stat.label} className="glass-v2-card rounded-2xl p-5 text-center">
                <stat.icon className={`mx-auto h-5 w-5 ${stat.accent}`} />
                <div className={`mt-2 font-display text-3xl font-extrabold ${stat.accent}`}>{stat.big}</div>
                <div className="mt-1 text-xs text-slate-300">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Stress Test & Live Player List Evidence Grid */}
          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
            <figure className="glass-v2-card rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white">103-Player Stress Test (Console)</span>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  20.0 TPS LOCKED
                </span>
              </div>
              <ZoomImage
                src="/img/proof/stress-test-console.webp"
                alt="Server console during a stress test showing 103 online players, 20.0 TPS and 339% CPU of 600%"
                width={1184}
                height={518}
              />
              <figcaption className="mt-3 text-xs leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-200">Console telemetry under full load.</span> 103 players
                connected simultaneously, TPS steady at 20.0 across 1m/5m/15m averages, CPU at 339% of 600%, RAM at
                9.84 GiB.
              </figcaption>
            </figure>

            <figure className="glass-v2-card rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white">103-Player Tab List (In-Game View)</span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                  0ms LOCAL PING
                </span>
              </div>
              <ZoomImage
                src="/img/proof/stress-test-ingame.webp"
                alt="In-game player list during the stress test showing 103 connected players, 0 ms ping and server TPS 20.0"
                width={1521}
                height={788}
              />
              <figcaption className="mt-3 text-xs leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-200">In-game player tab list during stress test.</span> All
                103 simulated players active in survival world with HUD confirming Server TPS 20.0.
              </figcaption>
            </figure>

            <figure className="glass-v2-card rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white">Live Player List — Void MC Lifesteal</span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                  57 / 60 REAL PLAYERS
                </span>
              </div>
              <ZoomImage
                src="/img/proof/players-60.webp"
                alt="Lifesteal SMP player list with 57 players online and 60 across the network on an Elite Plan"
                width={1241}
                height={760}
              />
              <figcaption className="mt-3 text-xs leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-200">Real community player list on an Elite Plan.</span> 57
                real players fighting on Lifesteal (60 across the network) with green connection bars on our India node.
              </figcaption>
            </figure>

            <figure className="glass-v2-card rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white">Panel v2 Player Manager &amp; Diagnostics</span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                  LIVE PLAYER TOOLS
                </span>
              </div>
              <ZoomImage
                src="/img/panel/panel-players.webp"
                alt="Areex Cloud v2 panel Players Manager showing Whitelist, Operators, Banned IPs and 28-day player activity history"
                width={1024}
                height={534}
              />
              <figcaption className="mt-3 text-xs leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-200">Built-in Player List &amp; 28-Day Activity Tracker.</span>{' '}
                Inspect online players, manage Operators/Whitelist/Bans, and record 5-minute player count history right
                inside the new panel.
              </figcaption>
            </figure>
          </div>

          <div className="mt-10 text-center">
            <a href="/plans" className="btn-v2-primary px-7 py-3.5 text-xs sm:text-sm">
              <Zap className="h-4 w-4" />
              <span>Test This Performance on Your Own Server</span>
            </a>
          </div>
        </div>
      )}
    </section>
  );
};
