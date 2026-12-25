import React, { useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Globe,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import type {
  InternalRoute,
  PrivacyProfile,
  ProtectionScoreBreakdown,
  ProxyEngineStatus,
} from '../shared/types.ts';
import { resolveEffectiveUserAgent } from '../shared/privacy.ts';

interface HomeViewProps {
  activeProfile: PrivacyProfile;
  proxyStatus: ProxyEngineStatus | null;
  protectionScore: ProtectionScoreBreakdown;
  onNavigateUrl: (url: string) => void;
  onNavigateInternal: (route: InternalRoute) => void;
}

const QUICK_SITES = [
  { label: 'DuckDuckGo HTML', url: 'https://html.duckduckgo.com/html/', desc: 'Lightweight private search' },
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page', desc: 'Encyclopedia via gateway' },
  { label: 'Example.com', url: 'https://example.com/', desc: 'Fast gateway connectivity check' },
  { label: 'BrowserLeaks IP', url: 'https://browserleaks.com/ip', desc: 'Independent IP verification' },
  { label: 'BrowserLeaks WebRTC', url: 'https://browserleaks.com/webrtc', desc: 'Independent WebRTC leak test' },
  { label: 'BrowserLeaks Canvas', url: 'https://browserleaks.com/canvas', desc: 'Independent canvas hash check' },
];

export const HomeView: React.FC<HomeViewProps> = ({
  activeProfile,
  proxyStatus,
  protectionScore,
  onNavigateUrl,
  onNavigateInternal,
}) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onNavigateUrl(query.trim());
    }
  };

  const isProxied = Boolean(proxyStatus && proxyStatus.mode === 'proxy' && proxyStatus.activeProxy);
  const effectiveUa = resolveEffectiveUserAgent(activeProfile.settings);

  return (
    <main className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-10">
      <div className="max-w-4xl mx-auto space-y-10">
        {/* Hero / Search Anchor */}
        <section className="space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-teal-400">
              Privacy-Hardened Browsing
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F8FAFC]">
              GhostSurf Local Gateway
            </h1>
            <p className="text-sm text-[#94A3B8] max-w-2xl leading-relaxed">
              Browse through an isolated local proxy gateway with pre-injected anti-fingerprinting guards,
              per-profile cookie jars, stripped identifying headers, and automatic free upstream proxy ranking.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-2xl">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search or enter website address"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search DuckDuckGo or enter any https:// address..."
                className="w-full h-11 pl-10 pr-4 bg-[#12161F] border border-[#252C3D] focus:border-teal-400/70 rounded-lg text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-teal-400/20"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-teal-400 text-[#071013] font-semibold text-sm hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
            >
              <span>Surf Privately</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Concise Active Session Summary Line (Unboxed Metadata) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8B96A9]">
            <span>
              Active profile: <strong className="text-[#E2E8F0] font-medium">{activeProfile.name}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Route:{' '}
              <strong className={isProxied ? 'text-teal-300 font-medium' : 'text-amber-300 font-medium'}>
                {isProxied
                  ? `${proxyStatus?.activeProxy?.protocol.toUpperCase()} ${proxyStatus?.activeProxy?.ip}:${proxyStatus?.activeProxy?.port}`
                  : 'Direct Mode (No Proxy)'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Protection score: <strong className="text-[#E2E8F0] font-medium">{protectionScore.score}/100</strong>
            </span>
          </div>
        </section>

        {/* Primary Tool Navigation (Single Elevation Surface, Clean Grid) */}
        <section aria-label="Core tools" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigateInternal('leak-test')}
            className="text-left p-5 rounded-xl bg-[#12161F] border border-[#1E2534] hover:border-teal-400/40 transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <div className="flex items-center justify-between">
              <ShieldAlert className="w-5 h-5 text-teal-400" aria-hidden="true" />
              <span className="text-xs text-[#64748B]">Verify</span>
            </div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">One-Click Leak Test</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Inspect WebRTC, canvas hash, audio hash, geolocation, exit IP, and UA header-to-JS parity live.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateInternal('proxies')}
            className="text-left p-5 rounded-xl bg-[#12161F] border border-[#1E2534] hover:border-teal-400/40 transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <div className="flex items-center justify-between">
              <Server className="w-5 h-5 text-teal-400" aria-hidden="true" />
              <span className="text-xs font-mono tabular-nums text-[#64748B]">
                {proxyStatus ? `${proxyStatus.proxies.filter((p) => p.status === 'working').length} working` : 'Scanning'}
              </span>
            </div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Proxy Engine</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Auto-ranked free HTTP, HTTPS, and SOCKS4/5 relays with anonymity filtering, manual override, and blacklist.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateInternal('settings')}
            className="text-left p-5 rounded-xl bg-[#12161F] border border-[#1E2534] hover:border-teal-400/40 transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <div className="flex items-center justify-between">
              <Settings className="w-5 h-5 text-teal-400" aria-hidden="true" />
              <span className="text-xs text-[#64748B]">{activeProfile.settings.userAgentPreset}</span>
            </div>
            <h2 className="text-base font-semibold text-[#F1F5F9]">Settings & Profiles</h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Toggle every fingerprint defense, align consistent OS/timezone presets, and export or isolate profiles.
            </p>
          </button>
        </section>

        {/* Quick Bookmarks */}
        <section aria-labelledby="quick-bookmarks-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="quick-bookmarks-heading" className="text-sm font-semibold text-[#E2E8F0]">
              Quick Gateway Launch
            </h2>
            <span className="text-xs text-[#64748B]">
              Shortcuts: Ctrl+L address · Ctrl+T new tab · Ctrl+W close tab
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {QUICK_SITES.map((site) => (
              <button
                key={site.url}
                type="button"
                onClick={() => onNavigateUrl(site.url)}
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#12161F] border border-[#1E2534] hover:border-[#334155] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F1F5F9] truncate">{site.label}</div>
                  <div className="text-xs text-[#8B96A9] truncate">{site.desc}</div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Active Identity Snapshot + Honest Limits Disclosure */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#1E2534]">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#E2E8F0] flex items-center gap-2">
              <Shield className="w-4 h-4 text-teal-400" aria-hidden="true" />
              <span>How Traffic Flows</span>
            </h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              A browser tab alone cannot alter your host browser&apos;s TLS stack or IP route. GhostSurf routes
              every page request through a local Node.js gateway:
            </p>
            <div className="font-mono text-xs text-teal-300 bg-[#12161F] border border-[#1E2534] rounded-lg px-3.5 py-2.5">
              Sandboxed Tab → Local Gateway → Upstream Proxy → Destination
            </div>
            <p className="text-xs text-[#8B96A9] leading-relaxed font-mono break-all">
              UA: {effectiveUa}
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#E2E8F0] flex items-center gap-2">
              <Globe className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Honest Limits &amp; Responsible Use</span>
            </h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              GhostSurf provides <strong className="text-[#E2E8F0] font-medium">privacy-hardened browsing</strong>—not
              Tor-grade anonymity. It reduces browser fingerprinting and masks your IP from destination websites,
              but free public proxies are untrusted third parties that can log connections and observe destination
              domains (via HTTP CONNECT / TLS SNI) even on HTTPS.
            </p>
            <p className="text-xs text-[#8B96A9] leading-relaxed">
              Never enter banking credentials, passwords, or sensitive personal data through free public proxies.
              Intended strictly for legitimate privacy protection, research, and anti-tracking defense.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
};
