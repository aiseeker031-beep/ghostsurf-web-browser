import React from 'react';
import type {
  InternalRoute,
  PrivacyProfile,
  ProtectionScoreBreakdown,
  ProxyEngineStatus,
} from '../shared/types.ts';

interface StatusBarProps {
  activeProfile: PrivacyProfile;
  proxyStatus: ProxyEngineStatus | null;
  protectionScore: ProtectionScoreBreakdown;
  onNavigateInternal: (route: InternalRoute) => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  activeProfile,
  proxyStatus,
  protectionScore,
  onNavigateInternal,
}) => {
  const isProxied = Boolean(
    proxyStatus && proxyStatus.mode === 'proxy' && proxyStatus.activeProxy
  );
  const exitIpText = proxyStatus?.exitIp || (proxyStatus?.isScanning ? 'Detecting...' : 'Unavailable');
  const exitCountryText = isProxied
    ? proxyStatus?.activeProxy?.country || 'Unknown'
    : 'Direct (Host)';
  const latencyText =
    isProxied && proxyStatus?.activeProxy?.latencyMs !== null && proxyStatus?.activeProxy?.latencyMs !== undefined
      ? `${proxyStatus.activeProxy.latencyMs} ms`
      : isProxied
        ? '—'
        : 'Direct';

  const scoreColor =
    protectionScore.score >= 80
      ? 'text-teal-400'
      : protectionScore.score >= 50
        ? 'text-amber-400'
        : 'text-rose-400';

  return (
    <footer
      aria-label="Browser status bar"
      className="shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-1.5 bg-[#0B0E14] border-t border-[#1E2534] text-xs text-[#94A3B8]"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <button
          type="button"
          onClick={() => onNavigateInternal('settings')}
          className="hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
        >
          Profile: <span className="text-[#E2E8F0] font-medium">{activeProfile.name}</span>
        </button>

        <span aria-hidden="true" className="text-[#334155]">
          ·
        </span>

        <button
          type="button"
          onClick={() => onNavigateInternal('proxies')}
          className="hover:text-[#F1F5F9] transition-colors whitespace-nowrap font-mono tabular-nums"
        >
          Exit IP:{' '}
          <span className={isProxied ? 'text-teal-300' : 'text-amber-300'}>
            {exitIpText}
          </span>{' '}
          <span className="font-sans text-[#8B96A9]">({exitCountryText})</span>
        </button>

        <span aria-hidden="true" className="text-[#334155]">
          ·
        </span>

        <span className="whitespace-nowrap font-mono tabular-nums">
          Latency:{' '}
          <span className="text-[#E2E8F0]">{latencyText}</span>
        </span>
      </div>

      <div className="flex items-center gap-x-3 whitespace-nowrap">
        <span className="hidden md:inline text-[#64748B]">
          Privacy-hardened browsing (not Tor-grade anonymity)
        </span>
        <span aria-hidden="true" className="hidden md:inline text-[#334155]">
          ·
        </span>
        <button
          type="button"
          onClick={() => onNavigateInternal('leak-test')}
          className="hover:text-[#F1F5F9] transition-colors font-mono tabular-nums"
        >
          Protection:{' '}
          <span className={`font-semibold ${scoreColor}`}>
            {protectionScore.score}/100
          </span>{' '}
          <span className="font-sans text-[#94A3B8]">({protectionScore.grade})</span>
        </button>
      </div>
    </footer>
  );
};
