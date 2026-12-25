import React from 'react';
import { Loader2 } from 'lucide-react';
import type { BrowserTab } from '../shared/types.ts';

interface WebViewportProps {
  tab: BrowserTab;
  profileId: string;
  onLoadComplete: (tabId: string) => void;
}

export const WebViewport: React.FC<WebViewportProps> = ({
  tab,
  profileId,
  onLoadComplete,
}) => {
  const gatewaySrc = `/gateway?url=${encodeURIComponent(tab.url)}&profile=${encodeURIComponent(
    profileId
  )}&r=${tab.reloadNonce}`;

  return (
    <main className="relative h-full w-full bg-[#0B0E14] flex flex-col">
      {tab.loading && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-4 py-1.5 bg-[#12161F]/95 border-b border-teal-400/30 text-xs text-teal-200"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" aria-hidden="true" />
          <span className="truncate font-mono">Routing through GhostSurf gateway: {tab.url}</span>
        </div>
      )}

      <iframe
        key={`${tab.id}-${profileId}-${tab.url}-${tab.reloadNonce}`}
        src={gatewaySrc}
        title={tab.title || tab.url}
        sandbox="allow-scripts allow-forms allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        onLoad={() => onLoadComplete(tab.id)}
        className="w-full h-full flex-1 border-0 bg-white"
        data-testid="proxied-web-iframe"
      />
    </main>
  );
};
