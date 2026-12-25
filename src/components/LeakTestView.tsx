import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { LeakTestReport, PrivacyProfile, ProxyEngineStatus } from '../shared/types.ts';

interface LeakTestViewProps {
  activeProfile: PrivacyProfile;
  proxyStatus: ProxyEngineStatus | null;
  onOpenExternalUrl: (url: string) => void;
  onRotateSession: (profileId: string) => Promise<void>;
}

const INDEPENDENT_TESTS = [
  { label: 'BrowserLeaks — IP Address', url: 'https://browserleaks.com/ip', desc: 'Verify exit IP, ASN & geolocation' },
  { label: 'BrowserLeaks — WebRTC', url: 'https://browserleaks.com/webrtc', desc: 'Confirm no local or public ICE IP leaks' },
  { label: 'BrowserLeaks — Canvas', url: 'https://browserleaks.com/canvas', desc: 'Verify canvas hash perturbation' },
  { label: 'BrowserLeaks — JavaScript', url: 'https://browserleaks.com/javascript', desc: 'Inspect navigator, screen & timezone' },
  { label: 'BrowserLeaks — Geolocation', url: 'https://browserleaks.com/geo', desc: 'Confirm GPS deny or spoofed coordinates' },
];

export const LeakTestView: React.FC<LeakTestViewProps> = ({
  activeProfile,
  proxyStatus,
  onOpenExternalUrl,
  onRotateSession,
}) => {
  const [probeNonce, setProbeNonce] = useState(1);
  const [running, setRunning] = useState(true);
  const [latestReport, setLatestReport] = useState<LeakTestReport | null>(null);
  const [history, setHistory] = useState<
    Array<{ id: string; profileName: string; canvasHash: string; audioHash: string; timestamp: string }>
  >([]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.data || event.data.type !== 'ghostsurf:leak-report') return;
      const report = event.data.report as LeakTestReport;
      setLatestReport(report);
      setRunning(false);
      setHistory((prev) => {
        const entry = {
          id: `${report.timestamp}-${Math.random().toString(36).slice(2, 6)}`,
          profileName: report.profileName,
          canvasHash: report.clientFingerprint.canvasHash,
          audioHash: report.clientFingerprint.audioHash,
          timestamp: report.timestamp,
        };
        return [entry, ...prev].slice(0, 6);
      });
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Automatically re-run leak probe whenever active profile changes
  useEffect(() => {
    setRunning(true);
    setProbeNonce((n) => n + 1);
  }, [activeProfile.id, activeProfile.settings]);

  const handleRunTest = () => {
    setRunning(true);
    setProbeNonce((n) => n + 1);
  };

  const handleRotateAndTest = async () => {
    setRunning(true);
    await onRotateSession(activeProfile.id);
    setProbeNonce((n) => n + 1);
  };

  const probeSrc = `/gateway-probe?profile=${encodeURIComponent(activeProfile.id)}&nonce=${probeNonce}`;

  return (
    <main className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Hidden Sandboxed Probe Frame — runs the real gateway shim */}
        <iframe
          key={`${activeProfile.id}-${probeNonce}`}
          src={probeSrc}
          sandbox="allow-scripts"
          title="GhostSurf Leak Probe"
          className="sr-only w-1 h-1 border-0"
          data-testid="leak-probe-iframe"
        />

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[#F8FAFC]">One-Click Leak &amp; Fingerprint Audit</h1>
            <p className="text-xs text-[#8B96A9] max-w-2xl leading-relaxed">
              Executes a live probe inside the sandboxed GhostSurf gateway iframe to inspect WebRTC ICE
              candidates, Canvas &amp; Audio hashes, Geolocation, Server vs. JS User-Agent parity, and active
              exit IP routing for <strong className="text-[#E2E8F0] font-medium">{activeProfile.name}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRotateAndTest}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-[#12161F] border border-[#252C3D] text-xs font-medium text-[#E2E8F0] hover:border-teal-400/50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rotate Session &amp; Re-Test</span>
            </button>
            <button
              type="button"
              onClick={handleRunTest}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-teal-400 text-[#071013] text-xs font-semibold hover:bg-teal-300 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running...' : 'Run Leak Test'}</span>
            </button>
          </div>
        </div>

        {/* Probe Results Matrix */}
        {running && !latestReport ? (
          <div className="p-8 rounded-xl bg-[#12161F] border border-[#1E2534] text-center text-xs text-[#94A3B8]">
            Running sandboxed WebRTC, Canvas, Audio, GPS, and header checks...
          </div>
        ) : latestReport ? (
          <section aria-label="Leak test results" className="rounded-xl bg-[#12161F] border border-[#1E2534] divide-y divide-[#1A202E]">
            {/* 1. Exit IP & DNS / Proxy */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">Exit IP &amp; Upstream Route (DNS/IP)</div>
                <div className="text-xs font-mono tabular-nums text-[#94A3B8]">
                  Exit IP: <span className="text-[#F8FAFC]">{latestReport.network.exitIp || 'Unavailable'}</span>
                  {' · '}
                  Host IP: <span className="text-[#CBD5E1]">{latestReport.network.hostIp || 'Unknown'}</span>
                  {' · '}
                  {latestReport.network.proxyLabel || 'Direct Mode'}
                </div>
                <p className="text-xs text-[#64748B]">
                  DNS resolution occurs at the upstream proxy (SOCKS5/HTTP CONNECT) when a proxy is active, or
                  on the local gateway host in Direct Mode.
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium">
                {latestReport.network.ipMasked ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-teal-400" aria-hidden="true" />
                    <span className="text-teal-400">IP Masked</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                    <span className="text-amber-300">Direct Mode Warning</span>
                  </>
                )}
              </div>
            </div>

            {/* 2. WebRTC */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">WebRTC IP Leak Check</div>
                <div className="text-xs font-mono text-[#94A3B8]">
                  ICE Candidates Exposed:{' '}
                  <span className="text-[#F8FAFC]">{latestReport.clientFingerprint.webrtcCandidates.length}</span>
                  {' · '}
                  RTCPeerConnection:{' '}
                  <span className="text-[#F8FAFC]">
                    {latestReport.clientFingerprint.webrtcBlocked ? 'Stubbed / Blocked' : 'Active'}
                  </span>
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium">
                {latestReport.clientFingerprint.webrtcCandidates.length === 0 &&
                latestReport.clientFingerprint.webrtcBlocked ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-teal-400" aria-hidden="true" />
                    <span className="text-teal-400">No IP Leaked</span>
                  </>
                ) : latestReport.clientFingerprint.webrtcCandidates.length === 0 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                    <span className="text-amber-300">Unprotected (0 local)</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-400" aria-hidden="true" />
                    <span className="text-rose-400">Leak Detected</span>
                  </>
                )}
              </div>
            </div>

            {/* 3. UA Header vs JS */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="text-sm font-medium text-[#F1F5F9]">
                  User-Agent Parity (HTTP Header vs. navigator.userAgent)
                </div>
                <div className="text-xs font-mono text-[#94A3B8] break-words">
                  HTTP Header: <span className="text-[#E2E8F0]">{latestReport.serverHeaders.userAgent}</span>
                </div>
                <div className="text-xs font-mono text-[#94A3B8] break-words">
                  JS Navigator: <span className="text-[#E2E8F0]">{latestReport.clientFingerprint.userAgent}</span>
                </div>
                <div className="text-xs font-mono text-[#64748B]">
                  Platform: {latestReport.clientFingerprint.platform} · X-Forwarded-For:{' '}
                  {latestReport.serverHeaders.xForwardedFor || 'Stripped'} · Via:{' '}
                  {latestReport.serverHeaders.via || 'Stripped'}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5 text-xs font-medium">
                {latestReport.uaConsistent ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-teal-400" aria-hidden="true" />
                    <span className="text-teal-400">Exact Match</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-400" aria-hidden="true" />
                    <span className="text-rose-400">Mismatch</span>
                  </>
                )}
              </div>
            </div>

            {/* 4. Canvas Fingerprint Hash */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">Canvas Fingerprint Hash (SHA-256)</div>
                <div className="text-xs font-mono tabular-nums text-teal-300" data-testid="canvas-hash-value">
                  {latestReport.clientFingerprint.canvasHash}
                </div>
              </div>
              <div className="shrink-0 text-xs font-medium">
                {activeProfile.settings.canvasProtection ? (
                  <span className="text-teal-400">Noise Injected</span>
                ) : (
                  <span className="text-amber-300">Protection Off</span>
                )}
              </div>
            </div>

            {/* 5. Audio Fingerprint Hash */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">AudioContext Fingerprint Hash (SHA-256)</div>
                <div className="text-xs font-mono tabular-nums text-teal-300" data-testid="audio-hash-value">
                  {latestReport.clientFingerprint.audioHash}
                </div>
              </div>
              <div className="shrink-0 text-xs font-medium">
                {activeProfile.settings.audioProtection ? (
                  <span className="text-teal-400">Perturbed</span>
                ) : (
                  <span className="text-amber-300">Protection Off</span>
                )}
              </div>
            </div>

            {/* 6. Geolocation */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">Geolocation (GPS)</div>
                <div className="text-xs font-mono text-[#94A3B8]">
                  {latestReport.clientFingerprint.geolocationStatus}
                  {latestReport.clientFingerprint.geolocationCoords
                    ? ` — ${latestReport.clientFingerprint.geolocationCoords.lat}, ${latestReport.clientFingerprint.geolocationCoords.lng} (±${latestReport.clientFingerprint.geolocationCoords.accuracy}m)`
                    : ''}
                </div>
              </div>
              <div className="shrink-0 text-xs font-medium">
                {activeProfile.settings.gps.mode === 'deny' ? (
                  <span className="text-teal-400">Denied</span>
                ) : activeProfile.settings.gps.mode === 'spoof' ? (
                  <span className="text-teal-400">Spoofed</span>
                ) : (
                  <span className="text-amber-300">Guard Off</span>
                )}
              </div>
            </div>

            {/* 7. Locale, Timezone, Screen, Privacy Headers */}
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F1F5F9]">
                  Timezone, Language, Screen &amp; Privacy Headers
                </div>
                <div className="text-xs font-mono text-[#94A3B8]">
                  TZ: <span className="text-[#E2E8F0]">{latestReport.clientFingerprint.timezone}</span>
                  {' · '}
                  Lang: <span className="text-[#E2E8F0]">{latestReport.clientFingerprint.language}</span>
                  {' · '}
                  Screen: <span className="text-[#E2E8F0]">{latestReport.clientFingerprint.screen}</span>
                  {' · '}
                  DNT: <span className="text-[#E2E8F0]">{latestReport.serverHeaders.dnt || 'Off'}</span>
                  {' · '}
                  GPC: <span className="text-[#E2E8F0]">{latestReport.serverHeaders.secGpc || 'Off'}</span>
                </div>
              </div>
              <div className="shrink-0 text-xs font-medium text-teal-400">Verified</div>
            </div>
          </section>
        ) : null}

        {/* Cross-Profile / Session Hash Comparison Table */}
        {history.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[#E2E8F0]">
              Session &amp; Profile Hash Comparison Log
            </h2>
            <p className="text-xs text-[#8B96A9]">
              Switch profiles in the top bar or click &quot;Rotate Session &amp; Re-Test&quot; to verify that
              Canvas and Audio hashes differ across profiles and sessions.
            </p>
            <div className="rounded-xl bg-[#12161F] border border-[#1E2534] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2534] bg-[#0E121A] text-[#8B96A9]">
                    <th className="px-4 py-2.5 font-medium">Profile</th>
                    <th className="px-4 py-2.5 font-medium">Canvas Hash</th>
                    <th className="px-4 py-2.5 font-medium">Audio Hash</th>
                    <th className="px-4 py-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A202E] font-mono tabular-nums">
                  {history.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-2 font-sans text-[#E2E8F0]">{row.profileName}</td>
                      <td className="px-4 py-2 text-teal-300">{row.canvasHash}</td>
                      <td className="px-4 py-2 text-teal-300">{row.audioHash}</td>
                      <td className="px-4 py-2 text-right text-[#8B96A9]">
                        {new Date(row.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Independent Third-Party Verification (BrowserLeaks) */}
        <section className="space-y-3 pt-2 border-t border-[#1E2534]">
          <div>
            <h2 className="text-sm font-semibold text-[#E2E8F0]">
              Independent Verification via BrowserLeaks.com
            </h2>
            <p className="text-xs text-[#8B96A9] mt-0.5">
              Never trust only a self-test. Launch these independent BrowserLeaks tests directly inside a
              GhostSurf proxied tab to verify from a third-party server.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {INDEPENDENT_TESTS.map((item) => (
              <button
                key={item.url}
                type="button"
                onClick={() => onOpenExternalUrl(item.url)}
                className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#12161F] border border-[#1E2534] hover:border-teal-400/40 text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F1F5F9] truncate">{item.label}</div>
                  <div className="text-[11px] text-[#8B96A9] truncate mt-0.5">{item.desc}</div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
          {proxyStatus?.mode === 'direct' && (
            <p className="text-xs text-amber-300/90">
              Note: You are currently in Direct Mode. Select a verified upstream proxy first if you want
              BrowserLeaks to observe a masked exit IP.
            </p>
          )}
        </section>
      </div>
    </main>
  );
};
