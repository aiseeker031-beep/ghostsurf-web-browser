import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Globe,
  Lock,
  Plus,
  RotateCw,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  BrowserTab,
  InternalRoute,
  PrivacyProfile,
  ProxyEngineStatus,
} from '../shared/types.ts';

interface BrowserChromeProps {
  tabs: BrowserTab[];
  activeTab: BrowserTab;
  profiles: PrivacyProfile[];
  activeProfile: PrivacyProfile;
  proxyStatus: ProxyEngineStatus | null;
  addressInputRef: React.RefObject<HTMLInputElement | null>;
  urlError: string | null;
  onSelectTab: (tabId: string) => void;
  onNewTab: (route?: InternalRoute) => void;
  onCloseTab: (tabId: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onNavigateUrl: (rawInput: string) => void;
  onNavigateInternal: (route: InternalRoute) => void;
  onSwitchProfile: (profileId: string) => void;
}

function getDisplayAddress(tab: BrowserTab): string {
  if (tab.kind === 'internal') {
    return `ghostsurf://${tab.internalRoute || 'home'}`;
  }
  return tab.url;
}

export const BrowserChrome: React.FC<BrowserChromeProps> = ({
  tabs,
  activeTab,
  profiles,
  activeProfile,
  proxyStatus,
  addressInputRef,
  urlError,
  onSelectTab,
  onNewTab,
  onCloseTab,
  onBack,
  onForward,
  onReload,
  onNavigateUrl,
  onNavigateInternal,
  onSwitchProfile,
}) => {
  const [addressValue, setAddressValue] = useState(() => getDisplayAddress(activeTab));

  useEffect(() => {
    setAddressValue(getDisplayAddress(activeTab));
  }, [activeTab.id, activeTab.kind, activeTab.internalRoute, activeTab.url]);

  const canGoBack = activeTab.historyIndex > 0;
  const canGoForward = activeTab.historyIndex < activeTab.history.length - 1;
  const isDirectMode = !proxyStatus || proxyStatus.mode === 'direct' || !proxyStatus.activeProxy;
  const isHttps = activeTab.kind === 'web' && activeTab.url.startsWith('https://');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addressValue.trim();
    if (trimmed.startsWith('ghostsurf://')) {
      const target = trimmed.replace('ghostsurf://', '').toLowerCase();
      if (target === 'settings' || target === 'proxies' || target === 'leak-test' || target === 'home') {
        onNavigateInternal(target);
        return;
      }
    }
    onNavigateUrl(trimmed);
  };

  return (
    <header className="shrink-0 select-none bg-[#0B0E14] border-b border-[#1E2534]">
      {/* Row 1: Tab Strip + Profile Switcher */}
      <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-1.5 border-b border-[#1A202E]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onNavigateInternal('home')}
            className="flex items-center gap-2 pr-3 mr-1 border-r border-[#1E2534] text-[#F1F5F9] hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded"
            aria-label="GhostSurf Home"
          >
            <Shield className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
            <span className="font-semibold tracking-tight text-sm font-[var(--font-display)]">
              GhostSurf
            </span>
          </button>

          <div
            role="tablist"
            aria-label="Browser tabs"
            className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1 no-scrollbar"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab.id;
              return (
                <div
                  key={tab.id}
                  className={`group flex items-center gap-1.5 h-8 pl-3 pr-1.5 rounded-md border text-xs transition-colors max-w-[200px] min-w-[110px] shrink-0 ${
                    isActive
                      ? 'bg-[#161B26] border-[#2A3347] text-[#F8FAFC]'
                      : 'bg-transparent border-transparent text-[#8B96A9] hover:bg-[#12161F] hover:text-[#CBD5E1]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onSelectTab(tab.id)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left focus-visible:outline-none"
                  >
                    {tab.kind === 'web' ? (
                      <Globe className="w-3.5 h-3.5 text-teal-400/80 shrink-0" aria-hidden="true" />
                    ) : (
                      <Shield className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate font-medium">{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    aria-label={`Close tab ${tab.title}`}
                    className="p-0.5 rounded text-[#64748B] hover:text-[#F8FAFC] hover:bg-[#252C3D] transition-colors shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => onNewTab('home')}
              aria-label="New tab (Ctrl+T)"
              title="New tab (Ctrl+T)"
              className="flex items-center justify-center w-8 h-8 rounded-md text-[#8B96A9] hover:text-[#F8FAFC] hover:bg-[#161B26] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Profile quick switcher */}
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="chrome-profile-select" className="sr-only">
            Active Privacy Profile
          </label>
          <select
            id="chrome-profile-select"
            aria-label="Active Privacy Profile"
            value={activeProfile.id}
            onChange={(e) => onSwitchProfile(e.target.value)}
            className="h-8 bg-[#12161F] border border-[#252C3D] rounded-md px-2.5 text-xs font-medium text-[#E2E8F0] hover:border-[#364158] focus:outline-none focus:ring-2 focus:ring-teal-400/60 max-w-[170px]"
          >
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id} className="bg-[#12161F] text-[#E2E8F0]">
                {profile.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 2: Navigation Controls + Address Bar + Panel Actions */}
      <div className="flex items-center gap-2 px-3 py-2 bg-[#12161F]">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onBack}
            disabled={!canGoBack}
            aria-label="Back"
            title="Back (Alt+Left)"
            className="flex items-center justify-center w-8 h-8 rounded-md text-[#CBD5E1] hover:bg-[#1E2534] disabled:opacity-35 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onForward}
            disabled={!canGoForward}
            aria-label="Forward"
            title="Forward (Alt+Right)"
            className="flex items-center justify-center w-8 h-8 rounded-md text-[#CBD5E1] hover:bg-[#1E2534] disabled:opacity-35 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onReload}
            aria-label="Reload"
            title="Reload"
            className="flex items-center justify-center w-8 h-8 rounded-md text-[#CBD5E1] hover:bg-[#1E2534] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${activeTab.loading ? 'animate-spin text-teal-400' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Address Bar */}
        <form onSubmit={handleSubmit} className="flex-1 min-w-0">
          <div className="relative flex items-center">
            <span
              className="absolute left-3 flex items-center pointer-events-none"
              aria-hidden="true"
            >
              {activeTab.kind === 'internal' ? (
                <Shield className="w-3.5 h-3.5 text-teal-400" />
              ) : isHttps ? (
                <Lock className="w-3.5 h-3.5 text-teal-400" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              )}
            </span>
            <input
              ref={addressInputRef}
              type="text"
              aria-label="Address bar"
              value={addressValue}
              onChange={(e) => setAddressValue(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              placeholder="Enter URL or search via DuckDuckGo (Ctrl+L)..."
              className="w-full h-9 pl-9 pr-16 bg-[#0B0E14] border border-[#252C3D] focus:border-teal-400/70 rounded-md text-xs font-mono text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-teal-400/20 transition-colors"
            />
            <button
              type="submit"
              className="absolute right-1.5 px-2.5 h-6 rounded text-[11px] font-medium bg-[#1C2333] text-[#CBD5E1] hover:bg-teal-500 hover:text-[#071013] transition-colors whitespace-nowrap"
            >
              Go
            </button>
          </div>
          {urlError && (
            <p role="alert" className="mt-1 text-xs text-rose-400">
              {urlError}
            </p>
          )}
        </form>

        {/* Utility Panel Nav Buttons */}
        <nav aria-label="Browser tools" className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateInternal('leak-test')}
            className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
              activeTab.kind === 'internal' && activeTab.internalRoute === 'leak-test'
                ? 'bg-teal-400/15 text-teal-300 border border-teal-400/30'
                : 'text-[#CBD5E1] hover:bg-[#1E2534] border border-transparent'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Leak Test</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateInternal('proxies')}
            className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
              activeTab.kind === 'internal' && activeTab.internalRoute === 'proxies'
                ? 'bg-teal-400/15 text-teal-300 border border-teal-400/30'
                : 'text-[#CBD5E1] hover:bg-[#1E2534] border border-transparent'
            }`}
          >
            <Server className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Proxies</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateInternal('settings')}
            className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
              activeTab.kind === 'internal' && activeTab.internalRoute === 'settings'
                ? 'bg-teal-400/15 text-teal-300 border border-teal-400/30'
                : 'text-[#CBD5E1] hover:bg-[#1E2534] border border-transparent'
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </nav>
      </div>

      {/* Prominent Direct Mode Warning Banner */}
      {isDirectMode && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 bg-amber-950/45 border-t border-amber-500/30 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="truncate">
              <strong className="font-semibold text-amber-100">Direct Mode active:</strong>{' '}
              {proxyStatus?.isScanning
                ? `Testing free upstream proxies (${proxyStatus.scanProgress.tested}/${proxyStatus.scanProgress.totalCandidates} checked, ${proxyStatus.scanProgress.workingFound} working). Your real IP is currently visible.`
                : 'No upstream proxy is active. Fingerprint protections still run, but destination sites see your real IP.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateInternal('proxies')}
            className="text-amber-200 underline underline-offset-2 hover:text-white font-medium whitespace-nowrap shrink-0"
          >
            Manage proxies
          </button>
        </div>
      )}
    </header>
  );
};
