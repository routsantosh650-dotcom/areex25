import React, { useState } from 'react';
import {
  ExternalLink,
  Zap,
  Terminal,
  Boxes,
  Package,
  Layers,
  Sparkles,
  Sliders,
  Users,
  Activity,
  Globe,
  Puzzle,
  GitBranch,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { PANEL_URL } from '../config';
import { ZoomImage } from './ZoomImage';

interface PanelViewItem {
  id: string;
  label: string;
  badge: string;
  title: string;
  description: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  highlights: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const PANEL_VIEWS: PanelViewItem[] = [
  {
    id: 'console',
    label: 'Live Console',
    badge: 'NEW V2 THEME',
    title: 'Real-Time ttyd Console & Telemetry',
    description:
      'Start, restart, or stop your server with instant response. Filter INFO/WARN/ERR logs, search with regex, and monitor live CPU, RAM, NVMe disk, and inbound/outbound network usage from one dark glass interface.',
    src: '/img/panel/panel-console.webp',
    alt: 'Areex Cloud v2 panel live console showing ttyd terminal, Start/Restart/Stop controls, CPU, memory, disk and network stats',
    width: 1024,
    height: 503,
    highlights: ['Instant ttyd live console', 'Regex & level log filters', 'Real-time CPU, RAM, Disk & Network'],
    icon: Terminal,
  },
  {
    id: 'mods',
    label: 'Mods',
    badge: 'MODRINTH',
    title: '1-Click Mod Browser & Auto-Detection',
    description:
      'Automatically detects your Minecraft version and loader (Forge, Fabric, NeoForge). Search Modrinth and install optimization and gameplay mods like FerriteCore, Cloth Config, VeinMiner, or Xaero’s Minimap in one click.',
    src: '/img/panel/panel-mods.webp',
    alt: 'Areex Cloud v2 panel Mods browser with Modrinth search, Forge 1.20.1 auto-detection and one-click Install buttons',
    width: 1023,
    height: 499,
    highlights: ['Auto-detects loader & version', 'Direct Modrinth integration', 'Version picker for every mod'],
    icon: Boxes,
  },
  {
    id: 'modpacks',
    label: 'Modpacks',
    badge: '1-CLICK DEPLOY',
    title: 'Full Modpacks Installed Automatically',
    description:
      'Deploy heavy modpacks like Cobblemon Official, COBBLEVERSE, Better MC, Pixelmon, or Zombie Invade 100 Days straight from the panel—no manual SFTP uploads or broken zip extractions.',
    src: '/img/panel/panel-modpacks.webp',
    alt: 'Areex Cloud v2 panel Modpacks installer showing Cobblemon, Cobbleverse, Better MC and Sodium Plus',
    width: 1024,
    height: 522,
    highlights: ['Cobblemon & Better MC ready', 'Filter by version & loader', 'Zero manual file uploads'],
    icon: Package,
  },
  {
    id: 'datapacks',
    label: 'Datapacks',
    badge: 'WORLD GEN',
    title: 'Built-In Datapacks Installer',
    description:
      'Supercharge vanilla and modded worlds with Terralith, Tectonic, Dungeons and Taverns, Incendium Legacy, and Cobblemon additions directly into your world folder.',
    src: '/img/panel/panel-datapacks.webp',
    alt: 'Areex Cloud v2 panel Datapacks browser featuring Terralith, Tectonic, Dungeons and Taverns and Incendium Legacy',
    width: 1024,
    height: 511,
    highlights: ['Installs straight to world folder', 'Terralith & Tectonic ready', '1-click version updates'],
    icon: Layers,
  },
  {
    id: 'resourcepacks',
    label: 'Resource Packs',
    badge: 'SERVER PACKS',
    title: 'Server Resource Pack Manager',
    description:
      'Browse and attach resource packs like Fresh Animations, Better Leaves, or custom SMP packs so players get the exact look and feel when they join.',
    src: '/img/panel/panel-resourcepacks.webp',
    alt: 'Areex Cloud v2 panel Resource Pack browser showing Fresh Animations and Motschen Better Leaves',
    width: 1024,
    height: 530,
    highlights: ['Browse curated Modrinth packs', 'Manage server resource pack URL', 'Clean version control'],
    icon: Sparkles,
  },
  {
    id: 'properties',
    label: 'Properties',
    badge: 'VISUAL EDITOR',
    title: 'Visual server.properties Editor',
    description:
      'Toggle PvP, Allow Flight, Nether, Command Blocks, Hardcore mode, Difficulty, MOTD, and Spawn Protection with clean switches—no syntax mistakes or digging through raw text files.',
    src: '/img/panel/panel-properties.webp',
    alt: 'Areex Cloud v2 panel visual server.properties editor with toggles for Allow Flight, Nether, PvP, MOTD and Difficulty',
    width: 1024,
    height: 531,
    highlights: ['Toggle switches for all settings', 'Instant search across properties', 'Switch to raw file mode anytime'],
    icon: Sliders,
  },
  {
    id: 'players',
    label: 'Players',
    badge: 'MODERATION',
    title: 'Live Player Manager & Activity Tracking',
    description:
      'Manage Online players, Operators, Whitelist, Banned users, and Banned IPs from a dedicated dashboard. Enable 28-day player activity history to track peak hours on your SMP.',
    src: '/img/panel/panel-players.webp',
    alt: 'Areex Cloud v2 panel Players Manager showing Whitelist toggle, Operators, Banned IPs and 28-day Player Activity graph',
    width: 1024,
    height: 534,
    highlights: ['One-click OP, Whitelist & Ban', 'Inspect player inventory & stats', '28-day hourly player activity'],
    icon: Users,
  },
  {
    id: 'diagnostics',
    label: 'Cardinal Review',
    badge: 'AUTO DIAGNOSTICS',
    title: 'Cardinal Review — Health & Crash Diagnostics',
    description:
      'Automatic health scoring and console crash analysis. Detects broken datapacks, mod conflicts, or memory bottlenecks and gives you a one-click "Show the fix" guide.',
    src: '/img/panel/panel-cardinal.webp',
    alt: 'Areex Cloud v2 panel Cardinal Review Lite showing server health score, confirmed console crash cause and Show the fix button',
    width: 1024,
    height: 525,
    highlights: ['Automated 0–100 health score', 'Pinpoints exact crash lines', 'Actionable fix recommendations'],
    icon: Activity,
  },
];

const EXTENSIONS = [
  { icon: Activity, name: 'Cardinal Review', text: 'Automatic lag, health, and console crash diagnostics with fix guides.' },
  { icon: Boxes, name: 'Mods & Modpacks', text: '1-click Modrinth installer for Mods, Modpacks, Datapacks, and Resource Packs.' },
  { icon: Sliders, name: 'Visual Properties', text: 'Edit server.properties with clean toggles instead of raw config files.' },
  { icon: Users, name: 'Player Manager', text: 'Control Whitelist, Operators, Bans, and 28-day player activity graphs.' },
  { icon: Globe, name: 'Subdomain & SFTP Import', text: 'Custom server addresses plus direct SFTP migration from old hosts.' },
  { icon: Layers, name: 'Version Switcher', text: 'Switch between Paper, Purpur, Forge, Fabric, and Bedrock effortlessly.' },
  { icon: Puzzle, name: 'Plugins Installer', text: 'Find, install, and update Spigot/Paper plugins without leaving the panel.' },
  { icon: GitBranch, name: 'Server Splitter', text: 'Divide your plan’s RAM and CPU across multiple sub-servers anytime.' },
];

const PANEL_FEATURES = [
  'Dark starry v2 glass theme with fast navigation',
  'Live ttyd console with regex & severity filters',
  'Real-time CPU, RAM, NVMe disk & network graphs',
  'Full web File Manager + SFTP Import tool',
  'Automated scheduled backups & MySQL databases',
  'Cardinal Review automated crash & lag analyzer',
  'Sub-users with granular role permissions',
  'Custom startup flags & Java version selector (Java 8–25)',
];

export const ShowcasePage: React.FC = () => {
  const [activeId, setActiveId] = useState<string>(PANEL_VIEWS[0].id);
  const activeView = PANEL_VIEWS.find((v) => v.id === activeId) ?? PANEL_VIEWS[0];
  const ActiveIcon = activeView.icon;

  return (
    <>
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-14 sm:py-20">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>UPDATED AREEX PANEL V2 THEME</span>
          </div>
          <h1 className="mt-4 font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
            Experience the Next-Gen Control Panel
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-xs sm:text-sm leading-relaxed text-slate-400">
            Every Areex Cloud server runs on our upgraded dark-glass control panel with 1-click Modrinth mods &
            modpacks, visual config editing, live player management, and automated crash diagnostics.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={PANEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-v2-primary px-6 py-3 text-xs sm:text-sm"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Open Live Panel</span>
            </a>
            <a
              href="/plans"
              className="btn-v2-secondary px-6 py-3 text-xs sm:text-sm"
            >
              <Zap className="h-4 w-4 text-cyan-400" />
              <span>Deploy a Server</span>
            </a>
          </div>
        </div>

        {/* DreamNodes-style Interactive Tab Switcher */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
          {PANEL_VIEWS.map((view) => {
            const Icon = view.icon;
            const isActive = view.id === activeView.id;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => setActiveId(view.id)}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600 to-cyan-500 text-white shadow-[0_0_24px_rgba(34,211,238,0.4)]'
                    : 'border border-white/10 bg-[#0d1424] text-slate-300 hover:border-cyan-400/40 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{view.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Spotlight Preview */}
        <div className="glass-v2-card mt-8 overflow-hidden rounded-3xl p-4 sm:p-6">
          <div className="flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
                <ActiveIcon className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-cyan-600/20 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-400">
                    {activeView.badge}
                  </span>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white">{activeView.title}</h2>
                </div>
                <p className="mt-1.5 max-w-3xl text-xs sm:text-sm leading-relaxed text-slate-300">
                  {activeView.description}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 md:justify-end">
              {activeView.highlights.map((h) => (
                <span
                  key={h}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200"
                >
                  <CheckCircle2 className="h-3 w-3 text-cyan-400 shrink-0" />
                  {h}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <ZoomImage
              key={activeView.id}
              src={activeView.src}
              alt={activeView.alt}
              width={activeView.width}
              height={activeView.height}
            />
            <p className="mt-2.5 text-center font-mono text-[11px] text-slate-500">
              Click or tap the screenshot to inspect in full resolution · Live Areex Panel v2
            </p>
          </div>
        </div>

        {/* Full Gallery Grid of All 8 New Panel Screens */}
        <div className="mt-14">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <div className="font-mono text-xs text-cyan-400">ALL PANEL SCREENS</div>
              <h3 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white">
                Explore Every Built-In Tool
              </h3>
            </div>
            <span className="hidden sm:inline-block font-mono text-xs text-slate-400">
              {PANEL_VIEWS.length} modules included free
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {PANEL_VIEWS.map((view) => (
              <figure
                key={view.id}
                className="glass-v2-card group overflow-hidden rounded-2xl p-4 transition-all hover:border-cyan-400/40"
              >
                <ZoomImage src={view.src} alt={view.alt} width={view.width} height={view.height} />
                <figcaption className="mt-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-white">{view.title}</span>
                    <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                      {view.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{view.description}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-white/10 bg-[#0b1220] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <div className="font-mono text-xs text-cyan-400">INCLUDED ON EVERY PLAN</div>
            <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Powerful Add-ons Built Right In
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-xs sm:text-sm text-slate-400">
              No paid plugin add-ons or hidden fees—every single tool below comes pre-installed on your panel.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EXTENSIONS.map((ext) => (
              <div
                key={ext.name}
                className="glass-v2-card flex flex-col gap-3 rounded-2xl p-5 transition-all hover:-translate-y-0.5 hover:border-cyan-500/50"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-600/15 text-cyan-400">
                  <ext.icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{ext.name}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{ext.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="glass-v2-card mx-auto mt-12 max-w-4xl rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-cyan-400" />
              <h3 className="font-display text-lg font-bold text-white">Standard in Every Areex Cloud Panel</h3>
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 text-xs text-slate-300 sm:grid-cols-2">
              {PANEL_FEATURES.map((f) => (
                <li key={f} className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                  {f}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-12 text-center">
            <p className="text-xs text-slate-400">
              Log in to the panel with the exact same email and password you create on Areex Cloud.
            </p>
            <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a href="/plans" className="btn-v2-primary px-6 py-3 text-xs sm:text-sm">
                <Zap className="h-4 w-4" />
                <span>Deploy Your Server</span>
              </a>
              <a
                href={PANEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-v2-secondary px-6 py-3 text-xs sm:text-sm"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Open the Panel</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
