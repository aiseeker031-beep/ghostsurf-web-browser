import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  Check,
  Plus,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import type { ProxyEngineStatus, ProxyEntry, ProxyProtocol } from '../shared/types.ts';

interface ProxiesViewProps {
  proxyStatus: ProxyEngineStatus | null;
  onRefresh: () => Promise<void>;
  onSelectProxy: (proxyId: string) => Promise<void>;
  onToggleDirectMode: (enabled: boolean) => Promise<void>;
  onToggleBlacklist: (proxyId: string) => Promise<void>;
  onAddCustomProxy: (
    protocol: ProxyProtocol,
    ip: string,
    port: number
  ) => Promise<{ ok: boolean; error?: string }>;
}

type SortKey = 'ip' | 'port' | 'protocol' | 'country' | 'latencyMs' | 'anonymity' | 'lastChecked';

function formatCheckedTime(iso: string | null): string {
  if (!iso) return 'Pending';
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

export const ProxiesView: React.FC<ProxiesViewProps> = ({
  proxyStatus,
  onRefresh,
  onSelectProxy,
  onToggleDirectMode,
  onToggleBlacklist,
  onAddCustomProxy,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [protocolFilter, setProtocolFilter] = useState<'all' | 'http' | 'socks4' | 'socks5'>('all');
  const [statusFilter, setStatusFilter] = useState<'working' | 'all' | 'blacklisted'>('working');
  const [sortKey, setSortKey] = useState<SortKey>('latencyMs');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [customProtocol, setCustomProtocol] = useState<ProxyProtocol>('http');
  const [customIp, setCustomIp] = useState('');
  const [customPort, setCustomPort] = useState('8080');
  const [customError, setCustomError] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const workingCount = useMemo(
    () => (proxyStatus?.proxies || []).filter((p) => p.status === 'working' && !p.blacklisted).length,
    [proxyStatus]
  );

  const filteredProxies = useMemo(() => {
    const all = proxyStatus?.proxies || [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = all.filter((p) => {
      if (statusFilter === 'working' && (p.status !== 'working' || p.blacklisted)) return false;
      if (statusFilter === 'blacklisted' && !p.blacklisted) return false;
      if (protocolFilter === 'http' && p.protocol !== 'http' && p.protocol !== 'https') return false;
      if (protocolFilter === 'socks4' && p.protocol !== 'socks4') return false;
      if (protocolFilter === 'socks5' && p.protocol !== 'socks5') return false;
      if (q) {
        const hay = `${p.ip}:${p.port} ${p.country} ${p.protocol} ${p.source} ${p.anonymity}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'latencyMs') {
        const av = a.latencyMs ?? Number.MAX_SAFE_INTEGER;
        const bv = b.latencyMs ?? Number.MAX_SAFE_INTEGER;
        return (av - bv) * mult;
      }
      if (sortKey === 'port') return (a.port - b.port) * mult;
      const av = String(a[sortKey] || '');
      const bv = String(b[sortKey] || '');
      return av.localeCompare(bv) * mult;
    });
  }, [proxyStatus, searchQuery, protocolFilter, statusFilter, sortKey, sortDir]);

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const portNum = Number(customPort);
    if (!customIp.trim() || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setCustomError('Enter a valid public IPv4 address and port (1–65535).');
      return;
    }
    setAddingCustom(true);
    try {
      const res = await onAddCustomProxy(customProtocol, customIp.trim(), portNum);
      if (!res.ok) {
        setCustomError(res.error || 'Could not add proxy.');
      } else {
        setCustomIp('');
      }
    } finally {
      setAddingCustom(false);
    }
  };

  const isDirectMode = !proxyStatus || proxyStatus.mode === 'direct' || !proxyStatus.activeProxy;
  const activeId = proxyStatus?.activeProxy?.id || null;

  return (
    <main className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header & Primary Controls */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[#F8FAFC]">Upstream Proxy Engine</h1>
            <p className="text-xs text-[#8B96A9] max-w-2xl leading-relaxed">
              Aggregates free HTTP, HTTPS, SOCKS4, and SOCKS5 relays from public open-source lists
              (GeoNode, ProxyScrape, TheSpeedX, monosans, proxifly), validates HTTPS CONNECT and anonymity
              concurrently, and auto-fails over on upstream errors.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleDirectMode(!isDirectMode)}
              className={`h-9 px-3.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                isDirectMode
                  ? 'bg-amber-400/15 border-amber-400/45 text-amber-200 hover:bg-amber-400/20'
                  : 'bg-[#12161F] border-[#252C3D] text-[#CBD5E1] hover:border-[#3A4660]'
              }`}
            >
              {isDirectMode ? 'Switch to Auto Proxy' : 'Use Direct Mode'}
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={proxyStatus?.isScanning}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-teal-400 text-[#071013] text-xs font-semibold hover:bg-teal-300 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${proxyStatus?.isScanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{proxyStatus?.isScanning ? 'Validating...' : 'Refresh & Rank'}</span>
            </button>
          </div>
        </div>

        {/* Exit IP & Live Scan Summary Strip (Flat 1px Surface) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-[#12161F] border border-[#1E2534] space-y-1">
            <div className="text-xs text-[#8B96A9]">Current Exit IP</div>
            <div className="text-base font-mono font-semibold tabular-nums text-[#F8FAFC]">
              {proxyStatus?.exitIp || 'Detecting...'}
            </div>
            <div className="text-xs text-[#64748B]">
              {isDirectMode ? 'Direct host connection' : `Country: ${proxyStatus?.exitCountry || 'Unknown'}`}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#12161F] border border-[#1E2534] space-y-1">
            <div className="text-xs text-[#8B96A9]">Host Machine IP</div>
            <div className="text-base font-mono font-semibold tabular-nums text-[#CBD5E1]">
              {proxyStatus?.hostIp || 'Detecting...'}
            </div>
            <div className="text-xs text-[#64748B]">
              Used to reject transparent leaking relays
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#12161F] border border-[#1E2534] space-y-1">
            <div className="text-xs text-[#8B96A9]">Verified Working Relays</div>
            <div className="text-base font-mono font-semibold tabular-nums text-teal-400">
              {workingCount}
            </div>
            <div className="text-xs text-[#64748B] font-mono tabular-nums">
              {proxyStatus?.isScanning
                ? `Testing ${proxyStatus.scanProgress.tested}/${proxyStatus.scanProgress.totalCandidates}`
                : `${proxyStatus?.proxies.length || 0} indexed · ${proxyStatus?.failoverCount || 0} failovers`}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#12161F] border border-[#1E2534] space-y-1">
            <div className="text-xs text-[#8B96A9]">Active Route</div>
            <div className="text-sm font-mono font-semibold text-[#F8FAFC] truncate">
              {proxyStatus?.activeProxy
                ? `${proxyStatus.activeProxy.protocol.toUpperCase()} ${proxyStatus.activeProxy.ip}:${proxyStatus.activeProxy.port}`
                : 'Direct Mode'}
            </div>
            <div className="text-xs text-[#64748B] font-mono tabular-nums">
              {proxyStatus?.activeProxy?.latencyMs
                ? `${proxyStatus.activeProxy.latencyMs} ms · ${proxyStatus.activeProxy.anonymity}`
                : 'No proxy latency'}
            </div>
          </div>
        </section>

        {/* Honest Untrusted Free Proxy Notice */}
        <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-[#12161F] border border-[#252C3D] text-xs text-[#94A3B8]">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-[#E2E8F0] font-medium">Trust boundary:</strong> Free public proxies are
            operated by unknown third parties. They hide your IP from destination sites, but the proxy operator
            can still log connection timestamps and destination domains (SNI/CONNECT). Keep HTTPS-Only enabled
            and avoid entering sensitive credentials through public relays.
          </p>
        </div>

        {/* Add Custom Proxy Bar */}
        <form
          onSubmit={handleAddCustom}
          className="flex flex-wrap items-end gap-2.5 p-4 rounded-xl bg-[#12161F] border border-[#1E2534]"
        >
          <div className="w-32">
            <label htmlFor="custom-proxy-proto" className="block text-xs text-[#94A3B8] mb-1">
              Protocol
            </label>
            <select
              id="custom-proxy-proto"
              value={customProtocol}
              onChange={(e) => setCustomProtocol(e.target.value as ProxyProtocol)}
              className="w-full h-9 px-2.5 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0]"
            >
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
              <option value="socks5">SOCKS5</option>
              <option value="socks4">SOCKS4</option>
            </select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label htmlFor="custom-proxy-ip" className="block text-xs text-[#94A3B8] mb-1">
              Custom Proxy IP
            </label>
            <input
              id="custom-proxy-ip"
              type="text"
              value={customIp}
              onChange={(e) => setCustomIp(e.target.value)}
              placeholder="e.g. 203.0.113.10"
              className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0] placeholder:text-[#64748B]"
            />
          </div>
          <div className="w-28">
            <label htmlFor="custom-proxy-port" className="block text-xs text-[#94A3B8] mb-1">
              Port
            </label>
            <input
              id="custom-proxy-port"
              type="number"
              min={1}
              max={65535}
              value={customPort}
              onChange={(e) => setCustomPort(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
            />
          </div>
          <button
            type="submit"
            disabled={addingCustom}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-[#1C2333] border border-[#2E384D] text-xs font-medium text-[#F1F5F9] hover:border-teal-400/50 disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{addingCustom ? 'Testing...' : 'Add & Test Proxy'}</span>
          </button>
          {customError && (
            <p role="alert" className="w-full text-xs text-rose-400">
              {customError}
            </p>
          )}
        </form>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Filter proxies by IP, country, or source"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter IP, country, source..."
              className="w-full h-9 pl-8 pr-3 rounded-md bg-[#12161F] border border-[#252C3D] text-xs text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-teal-400/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#12161F] border border-[#1E2534]">
              {(
                [
                  ['working', `Working (${workingCount})`],
                  ['all', 'All Candidates'],
                  ['blacklisted', 'Blacklisted'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`h-7 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === val
                      ? 'bg-[#1E2738] text-[#F8FAFC]'
                      : 'text-[#8B96A9] hover:text-[#CBD5E1]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#12161F] border border-[#1E2534]">
              {(
                [
                  ['all', 'All Protocols'],
                  ['http', 'HTTP/S'],
                  ['socks5', 'SOCKS5'],
                  ['socks4', 'SOCKS4'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setProtocolFilter(val)}
                  className={`h-7 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    protocolFilter === val
                      ? 'bg-[#1E2738] text-[#F8FAFC]'
                      : 'text-[#8B96A9] hover:text-[#CBD5E1]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sortable Proxy Table */}
        <div className="rounded-xl bg-[#12161F] border border-[#1E2534] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E2534] bg-[#0E121A] text-xs font-medium text-[#8B96A9]">
                  {(
                    [
                      ['ip', 'IP Address'],
                      ['port', 'Port'],
                      ['protocol', 'Protocol'],
                      ['country', 'Country'],
                      ['latencyMs', 'Latency'],
                      ['anonymity', 'Anonymity'],
                      ['lastChecked', 'Last Checked'],
                    ] as Array<[SortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1 hover:text-[#F8FAFC] transition-colors"
                      >
                        <span>{label}</span>
                        <ArrowUpDown
                          className={`w-3 h-3 ${sortKey === key ? 'text-teal-400' : 'text-[#475569]'}`}
                          aria-hidden="true"
                        />
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A202E] text-xs">
                {proxyStatus?.isScanning && filteredProxies.length === 0 ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="h-11">
                      <td colSpan={8} className="px-4 py-2.5">
                        <div className="h-4 w-full rounded bg-[#1A202E] animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredProxies.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center space-y-2">
                      <div className="text-sm font-medium text-[#CBD5E1]">
                        {statusFilter === 'working'
                          ? 'No verified working proxies match this filter yet.'
                          : 'No proxies match your current filters.'}
                      </div>
                      <p className="text-xs text-[#64748B]">
                        Free public relays fluctuate frequently. Switch to &quot;All Candidates&quot; to inspect
                        fetched candidates, click &quot;Refresh &amp; Rank&quot;, or add your own custom proxy above.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredProxies.map((proxy: ProxyEntry) => {
                    const isActive = proxy.id === activeId;
                    return (
                      <tr
                        key={proxy.id}
                        className={`h-11 transition-colors ${
                          isActive
                            ? 'bg-teal-950/25'
                            : 'hover:bg-[#161B26]'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[#F1F5F9] whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>{proxy.ip}</span>
                            {isActive && (
                              <span className="text-[11px] font-sans font-semibold text-teal-400">
                                Active
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[#CBD5E1]">
                          {proxy.port}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#94A3B8] uppercase">
                          {proxy.protocol}
                        </td>
                        <td className="px-4 py-2.5 text-[#CBD5E1]">{proxy.country}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[#E2E8F0]">
                          {proxy.latencyMs !== null ? `${proxy.latencyMs} ms` : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={
                              proxy.anonymity === 'Elite'
                                ? 'text-teal-400 font-medium'
                                : proxy.anonymity === 'Anonymous'
                                  ? 'text-sky-400 font-medium'
                                  : proxy.anonymity === 'Transparent'
                                    ? 'text-rose-400'
                                    : 'text-[#64748B]'
                            }
                          >
                            {proxy.anonymity}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[#8B96A9] whitespace-nowrap">
                          {formatCheckedTime(proxy.lastChecked)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {!proxy.blacklisted && (
                              <button
                                type="button"
                                onClick={() => void onSelectProxy(proxy.id)}
                                disabled={isActive}
                                aria-label={`Select proxy ${proxy.ip}:${proxy.port}`}
                                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-medium transition-colors ${
                                  isActive
                                    ? 'bg-teal-400/15 text-teal-300 cursor-default'
                                    : 'bg-[#1C2333] text-[#E2E8F0] hover:bg-teal-400 hover:text-[#071013]'
                                }`}
                              >
                                {isActive ? (
                                  <>
                                    <Check className="w-3 h-3" aria-hidden="true" />
                                    <span>Selected</span>
                                  </>
                                ) : (
                                  <span>Use</span>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onToggleBlacklist(proxy.id)}
                              aria-label={
                                proxy.blacklisted
                                  ? `Unblock proxy ${proxy.ip}:${proxy.port}`
                                  : `Blacklist proxy ${proxy.ip}:${proxy.port}`
                              }
                              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#181D29] text-[#94A3B8] hover:text-rose-300 hover:bg-rose-950/40 transition-colors"
                            >
                              <Ban className="w-3 h-3" aria-hidden="true" />
                              <span>{proxy.blacklisted ? 'Unblock' : 'Block'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Source Health Footer */}
        {proxyStatus && proxyStatus.sourceHealth.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold text-[#94A3B8] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              <span>Public Source Status</span>
            </h2>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#8B96A9]">
              {proxyStatus.sourceHealth.map((s) => (
                <span key={s.name} className="font-mono tabular-nums">
                  <span className={s.ok ? 'text-teal-400' : 'text-rose-400'}>
                    {s.ok ? 'OK' : 'ERR'}
                  </span>{' '}
                  {s.name} ({s.count})
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
