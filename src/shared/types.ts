export type UserAgentPresetId = 'chrome-win' | 'firefox-linux' | 'safari-mac' | 'custom';

export type GpsMode = 'off' | 'deny' | 'spoof';

export type ReferrerPolicyMode = 'full' | 'origin' | 'none';

export type ProxyProtocol = 'http' | 'https' | 'socks4' | 'socks5';

export type AnonymityLevel = 'Elite' | 'Anonymous' | 'Transparent' | 'Unknown';

export interface UserAgentPreset {
  id: Exclude<UserAgentPresetId, 'custom'>;
  label: string;
  userAgent: string;
  platform: string;
  vendor: string;
  osFamily: 'windows' | 'linux' | 'macos';
  browserFamily: 'chrome' | 'firefox' | 'safari';
  secChUa?: string;
  secChUaPlatform?: string;
  recommendedTimezone: string;
  recommendedLanguage: string;
  recommendedScreen: { width: number; height: number };
}

export interface GpsConfig {
  mode: GpsMode;
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface ScreenConfig {
  enabled: boolean;
  width: number;
  height: number;
}

export interface PrivacySettings {
  userAgentPreset: UserAgentPresetId;
  customUserAgent: string;
  platform: string;
  webrtcProtection: boolean;
  canvasProtection: boolean;
  audioProtection: boolean;
  gps: GpsConfig;
  timezoneSpoofing: boolean;
  timezone: string;
  languageSpoofing: boolean;
  language: string;
  screen: ScreenConfig;
  referrerTrimming: ReferrerPolicyMode;
  sendDnt: boolean;
  sendGpc: boolean;
  blockThirdPartyCookies: boolean;
  httpsOnly: boolean;
}

export interface PrivacyProfile {
  id: string;
  name: string;
  description: string;
  seed: string;
  createdAt: string;
  settings: PrivacySettings;
}

export interface ConsistencyIssue {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
}

export interface ProtectionScoreBreakdown {
  score: number;
  grade: 'Hardened' | 'Moderate' | 'Exposed';
  activeCount: number;
  totalCount: number;
  warnings: string[];
}

export interface ProxyEntry {
  id: string;
  ip: string;
  port: number;
  protocol: ProxyProtocol;
  country: string;
  latencyMs: number | null;
  anonymity: AnonymityLevel;
  source: string;
  status: 'untested' | 'working' | 'dead';
  lastChecked: string | null;
  exitIp?: string;
  blacklisted?: boolean;
  custom?: boolean;
}

export interface ProxyEngineStatus {
  mode: 'proxy' | 'direct';
  activeProxy: ProxyEntry | null;
  hostIp: string | null;
  exitIp: string | null;
  exitCountry: string | null;
  isScanning: boolean;
  scanProgress: {
    phase: 'idle' | 'fetching' | 'validating' | 'ready';
    sourcesLoaded: number;
    sourcesTotal: number;
    tested: number;
    totalCandidates: number;
    workingFound: number;
  };
  lastRefresh: string | null;
  failoverCount: number;
  proxies: ProxyEntry[];
  blacklist: string[];
  sourceHealth: Array<{ name: string; ok: boolean; count: number; error?: string }>;
}

export type InternalRoute = 'home' | 'settings' | 'proxies' | 'leak-test';

export interface TabHistoryEntry {
  kind: 'internal' | 'web';
  internalRoute?: InternalRoute;
  url?: string;
  title: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  kind: 'internal' | 'web';
  internalRoute?: InternalRoute;
  url: string;
  loading: boolean;
  history: TabHistoryEntry[];
  historyIndex: number;
  reloadNonce: number;
  error?: string;
}

export interface LeakTestReport {
  timestamp: string;
  profileId: string;
  profileName: string;
  serverHeaders: {
    userAgent: string;
    acceptLanguage: string;
    dnt: string | null;
    secGpc: string | null;
    referer: string | null;
    xForwardedFor: string | null;
    via: string | null;
  };
  clientFingerprint: {
    userAgent: string;
    platform: string;
    language: string;
    languages: string[];
    timezone: string;
    timezoneOffset: number;
    screen: string;
    dnt: string | null;
    gpc: boolean | null;
    canvasHash: string;
    audioHash: string;
    webrtcCandidates: string[];
    webrtcBlocked: boolean;
    geolocationStatus: string;
    geolocationCoords?: { lat: number; lng: number; accuracy: number };
  };
  network: {
    mode: 'proxy' | 'direct';
    hostIp: string | null;
    exitIp: string | null;
    exitCountry: string | null;
    proxyLabel: string | null;
    ipMasked: boolean;
  };
  uaConsistent: boolean;
}
