import type {
  ConsistencyIssue,
  PrivacyProfile,
  PrivacySettings,
  ProtectionScoreBreakdown,
  ProxyEngineStatus,
  UserAgentPreset,
} from './types.ts';

export const UA_PRESETS: Record<UserAgentPreset['id'], UserAgentPreset> = {
  'chrome-win': {
    id: 'chrome-win',
    label: 'Chrome / Windows',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    platform: 'Win32',
    vendor: 'Google Inc.',
    osFamily: 'windows',
    browserFamily: 'chrome',
    secChUa: '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    secChUaPlatform: '"Windows"',
    recommendedTimezone: 'America/New_York',
    recommendedLanguage: 'en-US',
    recommendedScreen: { width: 1920, height: 1080 },
  },
  'firefox-linux': {
    id: 'firefox-linux',
    label: 'Firefox / Linux',
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    platform: 'Linux x86_64',
    vendor: '',
    osFamily: 'linux',
    browserFamily: 'firefox',
    recommendedTimezone: 'Europe/Berlin',
    recommendedLanguage: 'en-GB',
    recommendedScreen: { width: 1440, height: 900 },
  },
  'safari-mac': {
    id: 'safari-mac',
    label: 'Safari / macOS',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    platform: 'MacIntel',
    vendor: 'Apple Computer, Inc.',
    osFamily: 'macos',
    browserFamily: 'safari',
    recommendedTimezone: 'America/Los_Angeles',
    recommendedLanguage: 'en-US',
    recommendedScreen: { width: 1512, height: 982 },
  },
};

export const TIMEZONE_OPTIONS: Array<{ value: string; label: string; region: string }> = [
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)', region: 'global' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)', region: 'us' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT)', region: 'us' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)', region: 'us' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)', region: 'uk' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)', region: 'eu' },
  { value: 'Europe/Zurich', label: 'Europe/Zurich (CET/CEST)', region: 'eu' },
  { value: 'Europe/Amsterdam', label: 'Europe/Amsterdam (CET/CEST)', region: 'eu' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST)', region: 'jp' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT)', region: 'sg' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)', region: 'au' },
];

export const LANGUAGE_OPTIONS: Array<{ value: string; label: string; acceptHeader: string }> = [
  { value: 'en-US', label: 'English (United States) — en-US', acceptHeader: 'en-US,en;q=0.9' },
  { value: 'en-GB', label: 'English (United Kingdom) — en-GB', acceptHeader: 'en-GB,en;q=0.9' },
  { value: 'de-DE', label: 'German (Germany) — de-DE', acceptHeader: 'de-DE,de;q=0.9,en;q=0.8' },
  { value: 'fr-FR', label: 'French (France) — fr-FR', acceptHeader: 'fr-FR,fr;q=0.9,en;q=0.8' },
  { value: 'nl-NL', label: 'Dutch (Netherlands) — nl-NL', acceptHeader: 'nl-NL,nl;q=0.9,en;q=0.8' },
  { value: 'ja-JP', label: 'Japanese (Japan) — ja-JP', acceptHeader: 'ja-JP,ja;q=0.9,en;q=0.8' },
  { value: 'es-ES', label: 'Spanish (Spain) — es-ES', acceptHeader: 'es-ES,es;q=0.9,en;q=0.8' },
];

export const SCREEN_PRESETS = [
  { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
  { label: '1440 × 900 (Standard Laptop)', width: 1440, height: 900 },
  { label: '1512 × 982 (MacBook Pro 14)', width: 1512, height: 982 },
  { label: '1366 × 768 (Common Desktop)', width: 1366, height: 768 },
  { label: '1280 × 720 (Compact HD)', width: 1280, height: 720 },
];

export const GPS_PRESETS = [
  { label: 'Zurich, Switzerland', latitude: 47.3769, longitude: 8.5417, accuracy: 25 },
  { label: 'Reykjavik, Iceland', latitude: 64.1466, longitude: -21.9426, accuracy: 30 },
  { label: 'New York, USA', latitude: 40.7128, longitude: -74.006, accuracy: 20 },
  { label: 'Tokyo, Japan', latitude: 35.6762, longitude: 139.6503, accuracy: 25 },
  { label: 'Frankfurt, Germany', latitude: 50.1109, longitude: 8.6821, accuracy: 25 },
];

export function createDefaultSettings(
  presetId: UserAgentPreset['id'] = 'chrome-win'
): PrivacySettings {
  const preset = UA_PRESETS[presetId];
  return {
    userAgentPreset: presetId,
    customUserAgent: preset.userAgent,
    platform: preset.platform,
    webrtcProtection: true,
    canvasProtection: true,
    audioProtection: true,
    gps: {
      mode: 'deny',
      latitude: 47.3769,
      longitude: 8.5417,
      accuracy: 25,
    },
    timezoneSpoofing: true,
    timezone: preset.recommendedTimezone,
    languageSpoofing: true,
    language: preset.recommendedLanguage,
    screen: {
      enabled: true,
      width: preset.recommendedScreen.width,
      height: preset.recommendedScreen.height,
    },
    referrerTrimming: 'origin',
    sendDnt: true,
    sendGpc: true,
    blockThirdPartyCookies: true,
    httpsOnly: true,
  };
}

export const DEFAULT_PROFILES: PrivacyProfile[] = [
  {
    id: 'profile-standard-win',
    name: 'Standard Shield',
    description: 'Consistent Chrome on Windows profile with all fingerprint guards enabled.',
    seed: 'gs-win-8f3c91a4',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: createDefaultSettings('chrome-win'),
  },
  {
    id: 'profile-linux-research',
    name: 'Linux Research',
    description: 'Firefox on Linux with UTC-aligned European locale and spoofed Zurich coordinates.',
    seed: 'gs-lnx-4b7d22e9',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: {
      ...createDefaultSettings('firefox-linux'),
      gps: {
        mode: 'spoof',
        latitude: 47.3769,
        longitude: 8.5417,
        accuracy: 25,
      },
      referrerTrimming: 'none',
    },
  },
  {
    id: 'profile-mac-minimal',
    name: 'Safari macOS',
    description: 'Apple desktop fingerprint with strict cookie isolation and WebRTC blocking.',
    seed: 'gs-mac-1e9a55c2',
    createdAt: '2026-01-01T00:00:00.000Z',
    settings: createDefaultSettings('safari-mac'),
  },
];

export function resolveEffectiveUserAgent(settings: PrivacySettings): string {
  if (settings.userAgentPreset === 'custom') {
    const trimmed = settings.customUserAgent.trim();
    return trimmed || UA_PRESETS['chrome-win'].userAgent;
  }
  return UA_PRESETS[settings.userAgentPreset].userAgent;
}

export function inferUaCharacteristics(userAgent: string): {
  osFamily: 'windows' | 'linux' | 'macos' | 'unknown';
  browserFamily: 'chrome' | 'firefox' | 'safari' | 'unknown';
  expectedPlatform: string;
  vendor: string;
} {
  const ua = userAgent.toLowerCase();
  let osFamily: 'windows' | 'linux' | 'macos' | 'unknown' = 'unknown';
  let expectedPlatform = 'Win32';
  if (ua.includes('windows')) {
    osFamily = 'windows';
    expectedPlatform = 'Win32';
  } else if (ua.includes('macintosh') || ua.includes('mac os x')) {
    osFamily = 'macos';
    expectedPlatform = 'MacIntel';
  } else if (ua.includes('linux') || ua.includes('x11')) {
    osFamily = 'linux';
    expectedPlatform = 'Linux x86_64';
  }

  let browserFamily: 'chrome' | 'firefox' | 'safari' | 'unknown' = 'unknown';
  let vendor = '';
  if (ua.includes('firefox/')) {
    browserFamily = 'firefox';
    vendor = '';
  } else if (ua.includes('chrome/') || ua.includes('chromium/')) {
    browserFamily = 'chrome';
    vendor = 'Google Inc.';
  } else if (ua.includes('safari/') && !ua.includes('chrome/')) {
    browserFamily = 'safari';
    vendor = 'Apple Computer, Inc.';
  }

  return { osFamily, browserFamily, expectedPlatform, vendor };
}

export function checkFingerprintConsistency(settings: PrivacySettings): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  const effectiveUa = resolveEffectiveUserAgent(settings);
  const inferred = inferUaCharacteristics(effectiveUa);

  if (
    inferred.osFamily !== 'unknown' &&
    settings.platform &&
    settings.platform !== inferred.expectedPlatform
  ) {
    issues.push({
      id: 'ua-platform-mismatch',
      severity: 'warning',
      title: 'User-Agent and navigator.platform disagree',
      detail: `Your User-Agent indicates ${inferred.osFamily}, which normally reports platform "${inferred.expectedPlatform}", but platform is set to "${settings.platform}".`,
    });
  }

  if (inferred.browserFamily === 'safari' && inferred.osFamily !== 'macos') {
    issues.push({
      id: 'safari-non-macos',
      severity: 'warning',
      title: 'Safari User-Agent paired with non-macOS platform',
      detail: 'Desktop Safari only ships on macOS. Pairing Safari with another OS stands out immediately.',
    });
  }

  if (settings.timezoneSpoofing && settings.languageSpoofing) {
    const lang = settings.language;
    const tz = settings.timezone;
    if (lang === 'ja-JP' && !tz.startsWith('Asia/Tokyo')) {
      issues.push({
        id: 'lang-tz-jp',
        severity: 'warning',
        title: 'Japanese locale paired with non-Japan timezone',
        detail: `Language is set to ${lang} while timezone is ${tz}. Aligning them reduces fingerprint entropy.`,
      });
    } else if (lang === 'de-DE' && !tz.startsWith('Europe/')) {
      issues.push({
        id: 'lang-tz-de',
        severity: 'warning',
        title: 'German locale paired with non-European timezone',
        detail: `Language is set to ${lang} while timezone is ${tz}. Choose a Central European timezone such as Europe/Berlin.`,
      });
    } else if (lang === 'fr-FR' && !tz.startsWith('Europe/')) {
      issues.push({
        id: 'lang-tz-fr',
        severity: 'warning',
        title: 'French locale paired with non-European timezone',
        detail: `Language is set to ${lang} while timezone is ${tz}. Aligning locale and timezone avoids suspicious mismatches.`,
      });
    } else if (lang === 'nl-NL' && !tz.startsWith('Europe/')) {
      issues.push({
        id: 'lang-tz-nl',
        severity: 'warning',
        title: 'Dutch locale paired with non-European timezone',
        detail: `Language is set to ${lang} while timezone is ${tz}. Choose Europe/Amsterdam or Europe/Berlin.`,
      });
    }
  }

  if (settings.gps.mode === 'spoof' && settings.timezoneSpoofing) {
    const { longitude } = settings.gps;
    const tz = settings.timezone;
    if (tz.startsWith('America/') && longitude > -20) {
      issues.push({
        id: 'gps-tz-mismatch',
        severity: 'info',
        title: 'Spoofed GPS coordinates do not match timezone region',
        detail: `Timezone is ${tz}, but spoofed longitude (${longitude.toFixed(2)}) lies outside the Americas.`,
      });
    } else if (tz.startsWith('Europe/') && (longitude < -25 || longitude > 45)) {
      issues.push({
        id: 'gps-tz-mismatch',
        severity: 'info',
        title: 'Spoofed GPS coordinates do not match timezone region',
        detail: `Timezone is ${tz}, but spoofed longitude (${longitude.toFixed(2)}) lies outside Europe.`,
      });
    } else if (tz.startsWith('Asia/Tokyo') && (longitude < 120 || longitude > 155)) {
      issues.push({
        id: 'gps-tz-mismatch',
        severity: 'info',
        title: 'Spoofed GPS coordinates do not match timezone region',
        detail: `Timezone is ${tz}, but spoofed longitude (${longitude.toFixed(2)}) is far from Japan.`,
      });
    }
  }

  return issues;
}

export function alignConsistentSettings(settings: PrivacySettings): PrivacySettings {
  const effectiveUa = resolveEffectiveUserAgent(settings);
  const inferred = inferUaCharacteristics(effectiveUa);

  let timezone = settings.timezone;
  let language = settings.language;
  let screen = { ...settings.screen };

  if (settings.userAgentPreset !== 'custom') {
    const preset = UA_PRESETS[settings.userAgentPreset];
    timezone = preset.recommendedTimezone;
    language = preset.recommendedLanguage;
    screen = {
      ...screen,
      width: preset.recommendedScreen.width,
      height: preset.recommendedScreen.height,
    };
  } else {
    if (language === 'ja-JP') timezone = 'Asia/Tokyo';
    else if (language === 'de-DE') timezone = 'Europe/Berlin';
    else if (language === 'fr-FR') timezone = 'Europe/Berlin';
    else if (language === 'nl-NL') timezone = 'Europe/Amsterdam';
    else if (language === 'en-GB') timezone = 'Europe/London';
    else if (language === 'en-US' && !timezone.startsWith('America/')) {
      timezone = 'America/New_York';
    }
  }

  let gps = { ...settings.gps };
  if (gps.mode === 'spoof') {
    if (timezone.startsWith('America/')) {
      gps = { ...gps, latitude: 40.7128, longitude: -74.006, accuracy: 25 };
    } else if (timezone.startsWith('Europe/')) {
      gps = { ...gps, latitude: 47.3769, longitude: 8.5417, accuracy: 25 };
    } else if (timezone.startsWith('Asia/Tokyo')) {
      gps = { ...gps, latitude: 35.6762, longitude: 139.6503, accuracy: 25 };
    }
  }

  return {
    ...settings,
    platform: inferred.expectedPlatform,
    timezone,
    language,
    screen,
    gps,
  };
}

export function calculateProtectionScore(
  settings: PrivacySettings,
  proxyStatus?: Pick<ProxyEngineStatus, 'mode' | 'activeProxy'> | null
): ProtectionScoreBreakdown {
  const checks: Array<{ name: string; weight: number; active: boolean; warning?: string }> = [
    {
      name: 'Upstream Proxy IP Masking',
      weight: 22,
      active: Boolean(proxyStatus && proxyStatus.mode === 'proxy' && proxyStatus.activeProxy),
      warning: 'Direct Mode active — destination sites see your real IP',
    },
    {
      name: 'WebRTC IP Leak Guard',
      weight: 14,
      active: settings.webrtcProtection,
      warning: 'WebRTC enabled — local or public IP may leak through ICE candidates',
    },
    {
      name: 'Canvas Fingerprint Noise',
      weight: 12,
      active: settings.canvasProtection,
    },
    {
      name: 'Audio Fingerprint Noise',
      weight: 10,
      active: settings.audioProtection,
    },
    {
      name: 'Geolocation Protection',
      weight: 10,
      active: settings.gps.mode !== 'off',
      warning: 'GPS protection off — sites may request real coordinates',
    },
    {
      name: 'HTTPS-Only Gateway',
      weight: 8,
      active: settings.httpsOnly,
    },
    {
      name: 'Third-Party Cookie Blocking',
      weight: 8,
      active: settings.blockThirdPartyCookies,
    },
    {
      name: 'Timezone & Locale Alignment',
      weight: 6,
      active: settings.timezoneSpoofing && settings.languageSpoofing,
    },
    {
      name: 'Screen Resolution Spoofing',
      weight: 4,
      active: settings.screen.enabled,
    },
    {
      name: 'Referrer Trimming',
      weight: 3,
      active: settings.referrerTrimming !== 'full',
    },
    {
      name: 'DNT / GPC Privacy Headers',
      weight: 3,
      active: settings.sendDnt || settings.sendGpc,
    },
  ];

  const consistencyIssues = checkFingerprintConsistency(settings);
  const rawScore = checks.reduce((sum, item) => sum + (item.active ? item.weight : 0), 0);
  const consistencyPenalty = Math.min(12, consistencyIssues.filter((i) => i.severity === 'warning').length * 6);
  const score = Math.max(0, Math.min(100, rawScore - consistencyPenalty));

  const warnings: string[] = [];
  for (const c of checks) {
    if (!c.active && c.warning) warnings.push(c.warning);
  }
  for (const issue of consistencyIssues) {
    if (issue.severity === 'warning') warnings.push(issue.title);
  }

  const grade: ProtectionScoreBreakdown['grade'] =
    score >= 80 ? 'Hardened' : score >= 50 ? 'Moderate' : 'Exposed';

  return {
    score,
    grade,
    activeCount: checks.filter((c) => c.active).length,
    totalCount: checks.length,
    warnings,
  };
}

export function normalizeTargetUrl(
  rawInput: string,
  httpsOnly: boolean
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a URL or search query.' };
  }

  // Block dangerous schemes immediately
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return { ok: false, error: 'Blocked unsafe URL scheme. Only HTTP(S) web URLs are allowed.' };
  }

  let candidate = trimmed;

  // Treat whitespace or non-domain strings as a DuckDuckGo HTML search query
  const looksLikeUrl =
    /^https?:\/\//i.test(candidate) ||
    /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(candidate);

  if (!looksLikeUrl) {
    const encoded = encodeURIComponent(candidate);
    return { ok: true, url: `https://html.duckduckgo.com/html/?q=${encoded}` };
  }

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only HTTP and HTTPS protocols are supported.' };
    }
    if (httpsOnly && parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }
}

export function validateProfileImport(raw: unknown): { ok: true; profiles: PrivacyProfile[] } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Import file must contain a JSON profile object or array of profiles.' };
  }

  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length === 0) {
    return { ok: false, error: 'No profiles found in imported JSON.' };
  }

  const validated: PrivacyProfile[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each profile entry must be a JSON object.' };
    }
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name || name.length > 64) {
      return { ok: false, error: 'Profile name is required and must be 64 characters or fewer.' };
    }

    const base = createDefaultSettings('chrome-win');
    const incoming = (obj.settings && typeof obj.settings === 'object'
      ? obj.settings
      : {}) as Partial<PrivacySettings>;

    const preset =
      incoming.userAgentPreset === 'chrome-win' ||
      incoming.userAgentPreset === 'firefox-linux' ||
      incoming.userAgentPreset === 'safari-mac' ||
      incoming.userAgentPreset === 'custom'
        ? incoming.userAgentPreset
        : base.userAgentPreset;

    const mergedSettings: PrivacySettings = {
      ...base,
      userAgentPreset: preset,
      customUserAgent:
        typeof incoming.customUserAgent === 'string' && incoming.customUserAgent.trim()
          ? incoming.customUserAgent.trim().slice(0, 400)
          : preset !== 'custom'
            ? UA_PRESETS[preset].userAgent
            : base.customUserAgent,
      platform:
        typeof incoming.platform === 'string' && incoming.platform.trim()
          ? incoming.platform.trim().slice(0, 64)
          : preset !== 'custom'
            ? UA_PRESETS[preset].platform
            : base.platform,
      webrtcProtection:
        typeof incoming.webrtcProtection === 'boolean'
          ? incoming.webrtcProtection
          : base.webrtcProtection,
      canvasProtection:
        typeof incoming.canvasProtection === 'boolean'
          ? incoming.canvasProtection
          : base.canvasProtection,
      audioProtection:
        typeof incoming.audioProtection === 'boolean'
          ? incoming.audioProtection
          : base.audioProtection,
      gps: {
        mode:
          incoming.gps?.mode === 'off' ||
          incoming.gps?.mode === 'deny' ||
          incoming.gps?.mode === 'spoof'
            ? incoming.gps.mode
            : base.gps.mode,
        latitude:
          typeof incoming.gps?.latitude === 'number' &&
          Number.isFinite(incoming.gps.latitude) &&
          incoming.gps.latitude >= -90 &&
          incoming.gps.latitude <= 90
            ? incoming.gps.latitude
            : base.gps.latitude,
        longitude:
          typeof incoming.gps?.longitude === 'number' &&
          Number.isFinite(incoming.gps.longitude) &&
          incoming.gps.longitude >= -180 &&
          incoming.gps.longitude <= 180
            ? incoming.gps.longitude
            : base.gps.longitude,
        accuracy:
          typeof incoming.gps?.accuracy === 'number' &&
          Number.isFinite(incoming.gps.accuracy) &&
          incoming.gps.accuracy > 0
            ? Math.min(10000, incoming.gps.accuracy)
            : base.gps.accuracy,
      },
      timezoneSpoofing:
        typeof incoming.timezoneSpoofing === 'boolean'
          ? incoming.timezoneSpoofing
          : base.timezoneSpoofing,
      timezone:
        typeof incoming.timezone === 'string' && incoming.timezone.trim()
          ? incoming.timezone.trim().slice(0, 64)
          : base.timezone,
      languageSpoofing:
        typeof incoming.languageSpoofing === 'boolean'
          ? incoming.languageSpoofing
          : base.languageSpoofing,
      language:
        typeof incoming.language === 'string' && incoming.language.trim()
          ? incoming.language.trim().slice(0, 32)
          : base.language,
      screen: {
        enabled:
          typeof incoming.screen?.enabled === 'boolean'
            ? incoming.screen.enabled
            : base.screen.enabled,
        width:
          typeof incoming.screen?.width === 'number' &&
          incoming.screen.width >= 320 &&
          incoming.screen.width <= 7680
            ? Math.round(incoming.screen.width)
            : base.screen.width,
        height:
          typeof incoming.screen?.height === 'number' &&
          incoming.screen.height >= 240 &&
          incoming.screen.height <= 4320
            ? Math.round(incoming.screen.height)
            : base.screen.height,
      },
      referrerTrimming:
        incoming.referrerTrimming === 'full' ||
        incoming.referrerTrimming === 'origin' ||
        incoming.referrerTrimming === 'none'
          ? incoming.referrerTrimming
          : base.referrerTrimming,
      sendDnt: typeof incoming.sendDnt === 'boolean' ? incoming.sendDnt : base.sendDnt,
      sendGpc: typeof incoming.sendGpc === 'boolean' ? incoming.sendGpc : base.sendGpc,
      blockThirdPartyCookies:
        typeof incoming.blockThirdPartyCookies === 'boolean'
          ? incoming.blockThirdPartyCookies
          : base.blockThirdPartyCookies,
      httpsOnly: typeof incoming.httpsOnly === 'boolean' ? incoming.httpsOnly : base.httpsOnly,
    };

    const id =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(obj.id)
        ? obj.id
        : `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const seed =
      typeof obj.seed === 'string' && obj.seed.trim().length >= 4
        ? obj.seed.trim().slice(0, 64)
        : `gs-${Math.random().toString(36).slice(2, 12)}`;

    validated.push({
      id,
      name,
      description:
        typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '',
      seed,
      createdAt:
        typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
      settings: mergedSettings,
    });
  }

  return { ok: true, profiles: validated };
}

export function getAcceptLanguageHeader(language: string): string {
  const match = LANGUAGE_OPTIONS.find((item) => item.value.toLowerCase() === language.toLowerCase());
  if (match) return match.acceptHeader;
  const primary = language.split('-')[0] || 'en';
  return `${language},${primary};q=0.9`;
}
