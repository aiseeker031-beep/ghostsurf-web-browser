import net from 'node:net';
import type { PrivacyProfile } from '../shared/types.ts';
import {
  getAcceptLanguageHeader,
  resolveEffectiveUserAgent,
  UA_PRESETS,
} from '../shared/privacy.ts';

const STRIPPED_HEADERS = new Set([
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'forwarded',
  'via',
  'x-client-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'x-originating-ip',
  'client-ip',
  'x-cluster-client-ip',
  'x-appengine-user-ip',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'sec-ch-ua-full-version',
  'sec-ch-ua-full-version-list',
  'sec-ch-ua-arch',
  'sec-ch-ua-model',
  'sec-ch-ua-bitness',
  'cookie',
  'host',
  'connection',
  'upgrade-insecure-requests',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [ipv4ToInt('0.0.0.0'), ipv4ToInt('0.255.255.255')], // "This" network
    [ipv4ToInt('10.0.0.0'), ipv4ToInt('10.255.255.255')], // RFC1918
    [ipv4ToInt('100.64.0.0'), ipv4ToInt('100.127.255.255')], // CGNAT
    [ipv4ToInt('127.0.0.0'), ipv4ToInt('127.255.255.255')], // Loopback
    [ipv4ToInt('169.254.0.0'), ipv4ToInt('169.254.255.255')], // Link-local / cloud metadata
    [ipv4ToInt('172.16.0.0'), ipv4ToInt('172.31.255.255')], // RFC1918
    [ipv4ToInt('192.168.0.0'), ipv4ToInt('192.168.255.255')], // RFC1918
    [ipv4ToInt('224.0.0.0'), ipv4ToInt('255.255.255.255')], // Multicast / reserved
  ];
  return ranges.some(([start, end]) => n >= start && n <= end);
}

function isPrivateOrBlockedIpv6(ip: string): boolean {
  const norm = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (norm === '::1' || norm === '::' || norm === '0:0:0:0:0:0:0:1') return true;
  if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // Unique local fc00::/7
  if (norm.startsWith('fe8') || norm.startsWith('fe9') || norm.startsWith('fea') || norm.startsWith('feb')) {
    return true; // Link-local fe80::/10
  }
  // IPv4-mapped IPv6 ::ffff:127.0.0.1
  const v4Match = norm.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Match) {
    return isPrivateOrBlockedIpv4(v4Match[1]);
  }
  return false;
}

export function isBlockedHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!clean) return true;

  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean === 'metadata.google.internal' ||
    clean === 'metadata'
  ) {
    return true;
  }

  const ipType = net.isIP(clean);
  if (ipType === 4) {
    return isPrivateOrBlockedIpv4(clean);
  }
  if (ipType === 6) {
    return isPrivateOrBlockedIpv6(clean);
  }

  return false;
}

export function validateGatewayUrl(
  rawUrl: string,
  httpsOnly: boolean
): { ok: true; url: URL } | { ok: false; error: string; status: number } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, error: 'Missing target URL parameter.', status: 400 };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Malformed target URL.', status: 400 };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: `Blocked unsupported protocol "${parsed.protocol}". Only http and https are allowed.`,
      status: 400,
    };
  }

  if (httpsOnly && parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
  }

  if (isBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: `Blocked private, loopback, or local-network destination "${parsed.hostname}".`,
      status: 403,
    };
  }

  return { ok: true, url: parsed };
}

export function stripIdentifyingHeaders(
  incoming: Record<string, string | string[] | undefined>
): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, val] of Object.entries(incoming)) {
    const lower = key.toLowerCase();
    if (STRIPPED_HEADERS.has(lower)) continue;
    if (typeof val === 'string') {
      cleaned[lower] = val;
    } else if (Array.isArray(val) && val.length > 0) {
      cleaned[lower] = val.join(', ');
    }
  }
  return cleaned;
}

export function buildOutboundHeaders(
  profile: PrivacyProfile,
  targetUrl: URL,
  refererUrl?: string | null,
  acceptHeader?: string
): Record<string, string> {
  const { settings } = profile;
  const ua = resolveEffectiveUserAgent(settings);
  const headers: Record<string, string> = {
    'User-Agent': ua,
    Accept:
      acceptHeader ||
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': settings.languageSpoofing
      ? getAcceptLanguageHeader(settings.language)
      : 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate',
  };

  // Match Sec-CH-UA headers ONLY for Chrome preset so headers remain internally consistent
  if (settings.userAgentPreset === 'chrome-win') {
    const preset = UA_PRESETS['chrome-win'];
    if (preset.secChUa) headers['Sec-CH-UA'] = preset.secChUa;
    headers['Sec-CH-UA-Mobile'] = '?0';
    if (preset.secChUaPlatform) headers['Sec-CH-UA-Platform'] = preset.secChUaPlatform;
  }

  if (settings.sendDnt) {
    headers['DNT'] = '1';
  }
  if (settings.sendGpc) {
    headers['Sec-GPC'] = '1';
  }

  if (refererUrl && settings.referrerTrimming !== 'none') {
    try {
      const refParsed = new URL(refererUrl);
      if (refParsed.protocol === 'http:' || refParsed.protocol === 'https:') {
        if (settings.referrerTrimming === 'origin') {
          headers['Referer'] = `${refParsed.origin}/`;
        } else {
          headers['Referer'] = refParsed.toString();
        }
      }
    } catch {
      // Omit invalid referer
    }
  }

  // Ensure Host is clean (derived from targetUrl)
  headers['Host'] = targetUrl.host;

  return headers;
}

export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(clean)) return clean;
  const parts = clean.split('.');
  if (parts.length <= 2) return clean;
  // Handle common two-level public suffixes (co.uk, com.au, org.uk, co.jp)
  const lastTwo = parts.slice(-2).join('.');
  const twoLevelSuffixes = new Set(['co.uk', 'org.uk', 'gov.uk', 'com.au', 'co.jp', 'co.nz', 'com.br']);
  if (twoLevelSuffixes.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function shouldAllowCookie(
  requestHost: string,
  topLevelSiteHost: string | null | undefined,
  blockThirdParty: boolean
): boolean {
  if (!blockThirdParty || !topLevelSiteHost) return true;
  return getRegistrableDomain(requestHost) === getRegistrableDomain(topLevelSiteHost);
}

export function escapeInlineScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
