import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BrowserTab,
  InternalRoute,
  PrivacyProfile,
  PrivacySettings,
  ProxyEngineStatus,
  ProxyProtocol,
  UserAgentPresetId,
} from './shared/types.ts';
import {
  calculateProtectionScore,
  createDefaultSettings,
  normalizeTargetUrl,
} from './shared/privacy.ts';
import {
  loadActiveProfileId,
  loadStoredProfiles,
  saveActiveProfileId,
  saveStoredProfiles,
} from './utils/storage.ts';
import { BrowserChrome } from './components/BrowserChrome.tsx';
import { StatusBar } from './components/StatusBar.tsx';
import { HomeView } from './components/HomeView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { ProxiesView } from './components/ProxiesView.tsx';
import { LeakTestView } from './components/LeakTestView.tsx';
import { WebViewport } from './components/WebViewport.tsx';

function routeTitle(route: InternalRoute): string {
  switch (route) {
    case 'home':
      return 'New Tab';
    case 'settings':
      return 'Settings & Profiles';
    case 'proxies':
      return 'Proxy Engine';
    case 'leak-test':
      return 'Leak Test';
  }
}

function createInternalTab(route: InternalRoute = 'home'): BrowserTab {
  const title = routeTitle(route);
  return {
    id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    kind: 'internal',
    internalRoute: route,
    url: `ghostsurf://${route}`,
    loading: false,
    history: [{ kind: 'internal', internalRoute: route, title }],
    historyIndex: 0,
    reloadNonce: 0,
  };
}

export default function App() {
  const [profiles, setProfiles] = useState<PrivacyProfile[]>(() => loadStoredProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadActiveProfileId(loadStoredProfiles())
  );

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createInternalTab('home')]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [proxyStatus, setProxyStatus] = useState<ProxyEngineStatus | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const protectionScore = useMemo(
    () => calculateProtectionScore(activeProfile.settings, proxyStatus),
    [activeProfile.settings, proxyStatus]
  );

  // Persist profiles to localStorage & sync with backend gateway
  useEffect(() => {
    saveStoredProfiles(profiles);
    void fetch('/api/profiles/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profiles }),
    }).catch(() => {
      // Gateway sync will retry on next update
    });
  }, [profiles]);

  useEffect(() => {
    saveActiveProfileId(activeProfile.id);
  }, [activeProfile.id]);

  // Poll proxy engine status (faster while scanning on progressive startup, calmer once ready)
  const fetchProxyStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/proxies/status');
      if (resp.ok) {
        const data = (await resp.json()) as ProxyEngineStatus;
        setProxyStatus(data);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void fetchProxyStatus();
  }, [fetchProxyStatus]);

  useEffect(() => {
    const intervalMs = proxyStatus?.isScanning ? 2500 : 12000;
    const id = window.setInterval(() => {
      void fetchProxyStatus();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [proxyStatus?.isScanning, fetchProxyStatus]);

  // Listen to postMessage metadata & navigation intents from sandboxed gateway iframes
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'ghostsurf:page-meta') {
        const nextTitle = typeof event.data.title === 'string' ? event.data.title.trim() : '';
        const nextUrl = typeof event.data.url === 'string' ? event.data.url : '';
        if (!nextTitle && !nextUrl) return;
        setTabs((prev) =>
          prev.map((tab) => {
            if (tab.id !== activeTabId || tab.kind !== 'web') return tab;
            return {
              ...tab,
              title: nextTitle ? nextTitle.slice(0, 60) : tab.title,
              url: nextUrl || tab.url,
              loading: false,
            };
          })
        );
      } else if (event.data.type === 'ghostsurf:nav-intent' && typeof event.data.url === 'string') {
        const target = event.data.url;
        setTabs((prev) =>
          prev.map((tab) => {
            if (tab.id !== activeTabId || tab.kind !== 'web') return tab;
            let hostTitle = target;
            try {
              hostTitle = new URL(target).hostname;
            } catch {
              // ignore
            }
            const nextHistory = [
              ...tab.history.slice(0, tab.historyIndex + 1),
              { kind: 'web' as const, url: target, title: hostTitle },
            ];
            return {
              ...tab,
              url: target,
              title: hostTitle,
              loading: true,
              history: nextHistory,
              historyIndex: nextHistory.length - 1,
            };
          })
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTabId]);

  const handleNewTab = useCallback((route: InternalRoute = 'home') => {
    const tab = createInternalTab(route);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    setUrlError(null);
  }, []);

  const handleCloseTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        if (prev.length === 1) {
          const fresh = createInternalTab('home');
          setActiveTabId(fresh.id);
          return [fresh];
        }
        const idx = prev.findIndex((t) => t.id === tabId);
        const next = prev.filter((t) => t.id !== tabId);
        if (tabId === activeTabId) {
          const fallback = next[Math.max(0, idx - 1)] || next[0];
          setActiveTabId(fallback.id);
        }
        return next;
      });
    },
    [activeTabId]
  );

  const handleNavigateInternal = useCallback(
    (route: InternalRoute) => {
      setUrlError(null);
      const title = routeTitle(route);
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          const nextHistory = [
            ...tab.history.slice(0, tab.historyIndex + 1),
            { kind: 'internal' as const, internalRoute: route, title },
          ];
          return {
            ...tab,
            kind: 'internal',
            internalRoute: route,
            url: `ghostsurf://${route}`,
            title,
            loading: false,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );
    },
    [activeTabId]
  );

  const handleNavigateUrl = useCallback(
    (rawInput: string, openInNewTab = false) => {
      const normalized = normalizeTargetUrl(rawInput, activeProfile.settings.httpsOnly);
      if (!normalized.ok) {
        setUrlError(normalized.error);
        return;
      }
      setUrlError(null);
      const url = normalized.url;
      let hostTitle = url;
      try {
        hostTitle = new URL(url).hostname;
      } catch {
        // ignore
      }

      if (openInNewTab) {
        const newTab: BrowserTab = {
          id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: hostTitle,
          kind: 'web',
          url,
          loading: true,
          history: [{ kind: 'web', url, title: hostTitle }],
          historyIndex: 0,
          reloadNonce: 0,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        return;
      }

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          const nextHistory = [
            ...tab.history.slice(0, tab.historyIndex + 1),
            { kind: 'web' as const, url, title: hostTitle },
          ];
          return {
            ...tab,
            kind: 'web',
            internalRoute: undefined,
            url,
            title: hostTitle,
            loading: true,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        })
      );
    },
    [activeTabId, activeProfile.settings.httpsOnly]
  );

  const handleBack = useCallback(() => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTabId || tab.historyIndex <= 0) return tab;
        const nextIdx = tab.historyIndex - 1;
        const entry = tab.history[nextIdx];
        return {
          ...tab,
          kind: entry.kind,
          internalRoute: entry.internalRoute,
          url: entry.kind === 'web' ? entry.url || '' : `ghostsurf://${entry.internalRoute || 'home'}`,
          title: entry.title,
          loading: entry.kind === 'web',
          historyIndex: nextIdx,
        };
      })
    );
  }, [activeTabId]);

  const handleForward = useCallback(() => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTabId || tab.historyIndex >= tab.history.length - 1) return tab;
        const nextIdx = tab.historyIndex + 1;
        const entry = tab.history[nextIdx];
        return {
          ...tab,
          kind: entry.kind,
          internalRoute: entry.internalRoute,
          url: entry.kind === 'web' ? entry.url || '' : `ghostsurf://${entry.internalRoute || 'home'}`,
          title: entry.title,
          loading: entry.kind === 'web',
          historyIndex: nextIdx,
        };
      })
    );
  }, [activeTabId]);

  const handleReload = useCallback(() => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTabId) return tab;
        return {
          ...tab,
          loading: tab.kind === 'web',
          reloadNonce: tab.reloadNonce + 1,
        };
      })
    );
  }, [activeTabId]);

  // Keyboard shortcuts: Ctrl+L (focus address bar), Ctrl+T (new tab), Ctrl+W (close tab), Alt+Left/Right
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if (mod && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleNewTab('home');
      } else if (mod && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        handleCloseTab(activeTabId);
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId, handleNewTab, handleCloseTab, handleBack, handleForward]);

  // Profile handlers
  const handleUpdateSettings = useCallback(
    (nextSettings: PrivacySettings) => {
      setProfiles((prev) =>
        prev.map((p) => (p.id === activeProfile.id ? { ...p, settings: nextSettings } : p))
      );
    },
    [activeProfile.id]
  );

  const handleCreateProfile = useCallback(
    (name: string, preset: Exclude<UserAgentPresetId, 'custom'>) => {
      const created: PrivacyProfile = {
        id: `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: `Custom ${preset} profile`,
        seed: `gs-${Math.random().toString(36).slice(2, 12)}`,
        createdAt: new Date().toISOString(),
        settings: createDefaultSettings(preset),
      };
      setProfiles((prev) => [...prev, created]);
      setActiveProfileId(created.id);
    },
    []
  );

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      setProfiles((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((p) => p.id !== profileId);
        if (profileId === activeProfileId) {
          setActiveProfileId(next[0].id);
        }
        return next;
      });
    },
    [activeProfileId]
  );

  const handleImportProfiles = useCallback((imported: PrivacyProfile[]) => {
    setProfiles((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const item of imported) {
        map.set(item.id, item);
      }
      return Array.from(map.values());
    });
    if (imported[0]) {
      setActiveProfileId(imported[0].id);
    }
  }, []);

  const handleRotateSession = useCallback(async (profileId: string) => {
    await fetch(`/api/profiles/${encodeURIComponent(profileId)}/rotate-session`, {
      method: 'POST',
    });
  }, []);

  const handleClearCookies = useCallback(async (profileId: string) => {
    await fetch(`/api/profiles/${encodeURIComponent(profileId)}/clear-cookies`, {
      method: 'POST',
    });
  }, []);

  // Proxy engine handlers
  const handleRefreshProxies = useCallback(async () => {
    const resp = await fetch('/api/proxies/refresh', { method: 'POST' });
    if (resp.ok) {
      const data = (await resp.json()) as { status?: ProxyEngineStatus };
      if (data.status) setProxyStatus(data.status);
    }
  }, []);

  const handleSelectProxy = useCallback(async (proxyId: string) => {
    const resp = await fetch('/api/proxies/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proxyId }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { status?: ProxyEngineStatus };
      if (data.status) setProxyStatus(data.status);
    }
  }, []);

  const handleToggleDirectMode = useCallback(async (enabled: boolean) => {
    const resp = await fetch('/api/proxies/direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { status?: ProxyEngineStatus };
      if (data.status) setProxyStatus(data.status);
    }
  }, []);

  const handleToggleBlacklist = useCallback(async (proxyId: string) => {
    const resp = await fetch('/api/proxies/blacklist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proxyId }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { status?: ProxyEngineStatus };
      if (data.status) setProxyStatus(data.status);
    }
  }, []);

  const handleAddCustomProxy = useCallback(
    async (protocol: ProxyProtocol, ip: string, port: number) => {
      const resp = await fetch('/api/proxies/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ protocol, ip, port }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        status?: ProxyEngineStatus;
      };
      if (data.status) setProxyStatus(data.status);
      return { ok: Boolean(resp.ok && data.ok), error: data.error };
    },
    []
  );

  const handleWebLoadComplete = useCallback((tabId: string) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, loading: false } : t)));
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#0B0E14] text-[#E6EDF3]">
      <BrowserChrome
        tabs={tabs}
        activeTab={activeTab}
        profiles={profiles}
        activeProfile={activeProfile}
        proxyStatus={proxyStatus}
        addressInputRef={addressInputRef}
        urlError={urlError}
        onSelectTab={setActiveTabId}
        onNewTab={handleNewTab}
        onCloseTab={handleCloseTab}
        onBack={handleBack}
        onForward={handleForward}
        onReload={handleReload}
        onNavigateUrl={(raw) => handleNavigateUrl(raw, false)}
        onNavigateInternal={handleNavigateInternal}
        onSwitchProfile={setActiveProfileId}
      />

      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab.kind === 'web' ? (
          <WebViewport
            tab={activeTab}
            profileId={activeProfile.id}
            onLoadComplete={handleWebLoadComplete}
          />
        ) : activeTab.internalRoute === 'settings' ? (
          <SettingsView
            profiles={profiles}
            activeProfile={activeProfile}
            onSelectProfile={setActiveProfileId}
            onUpdateSettings={handleUpdateSettings}
            onCreateProfile={handleCreateProfile}
            onDeleteProfile={handleDeleteProfile}
            onImportProfiles={handleImportProfiles}
            onRotateSession={handleRotateSession}
            onClearCookies={handleClearCookies}
          />
        ) : activeTab.internalRoute === 'proxies' ? (
          <ProxiesView
            proxyStatus={proxyStatus}
            onRefresh={handleRefreshProxies}
            onSelectProxy={handleSelectProxy}
            onToggleDirectMode={handleToggleDirectMode}
            onToggleBlacklist={handleToggleBlacklist}
            onAddCustomProxy={handleAddCustomProxy}
          />
        ) : activeTab.internalRoute === 'leak-test' ? (
          <LeakTestView
            activeProfile={activeProfile}
            proxyStatus={proxyStatus}
            onOpenExternalUrl={(url) => handleNavigateUrl(url, true)}
            onRotateSession={handleRotateSession}
          />
        ) : (
          <HomeView
            activeProfile={activeProfile}
            proxyStatus={proxyStatus}
            protectionScore={protectionScore}
            onNavigateUrl={(url) => handleNavigateUrl(url, false)}
            onNavigateInternal={handleNavigateInternal}
          />
        )}
      </div>

      <StatusBar
        activeProfile={activeProfile}
        proxyStatus={proxyStatus}
        protectionScore={protectionScore}
        onNavigateInternal={handleNavigateInternal}
      />
    </div>
  );
}
