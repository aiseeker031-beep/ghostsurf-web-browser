import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import type {
  AnonymityLevel,
  ProxyEngineStatus,
  ProxyEntry,
  ProxyProtocol,
} from '../shared/types.ts';
import { isBlockedHost } from './security.ts';

const CACHE_FILE = path.join(os.tmpdir(), 'ghostsurf-proxy-cache.json');
const VALIDATION_TIMEOUT_MS = 5000;
const VALIDATION_CONCURRENCY = 64;
const MAX_CANDIDATES_PER_SCAN = 220;
const REVALIDATE_INTERVAL_MS = 4 * 60 * 1000;

interface ProxySourceSpec {
  name: string;
  url: string;
  protocol: ProxyProtocol | 'mixed';
  format: 'lines' | 'geonode';
}

const PUBLIC_PROXY_SOURCES: ProxySourceSpec[] = [
  {
    name: 'GeoNode API',
    url: 'https://proxylist.geonode.com/api/proxy-list?limit=100&page=1&sort_by=lastChecked&sort_type=desc',
    protocol: 'mixed',
    format: 'geonode',
  },
  {
    name: 'ProxyScrape HTTP',
    url: 'https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=5000&country=all&ssl=all&anonymity=elite,anonymous',
    protocol: 'http',
    format: 'lines',
  },
  {
    name: 'ProxyScrape SOCKS5',
    url: 'https://api.proxyscrape.com/v2/?request=displayproxies&protocol=socks5&timeout=5000&country=all',
    protocol: 'socks5',
    format: 'lines',
  },
  {
    name: 'TheSpeedX HTTP',
    url: 'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt',
    protocol: 'http',
    format: 'lines',
  },
  {
    name: 'TheSpeedX SOCKS5',
    url: 'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt',
    protocol: 'socks5',
    format: 'lines',
  },
  {
    name: 'TheSpeedX SOCKS4',
    url: 'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks4.txt',
    protocol: 'socks4',
    format: 'lines',
  },
  {
    name: 'monosans HTTP',
    url: 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
    protocol: 'http',
    format: 'lines',
  },
  {
    name: 'monosans SOCKS5',
    url: 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/socks5.txt',
    protocol: 'socks5',
    format: 'lines',
  },
  {
    name: 'proxifly All',
    url: 'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/http/data.txt',
    protocol: 'http',
    format: 'lines',
  },
];

export function makeProxyId(protocol: ProxyProtocol, ip: string, port: number): string {
  return `${protocol}://${ip}:${port}`;
}

export function parseProxyLine(
  line: string,
  defaultProtocol: ProxyProtocol,
  source: string
): ProxyEntry | null {
  const cleaned = line.trim();
  if (!cleaned || cleaned.startsWith('#')) return null;

  let protocol: ProxyProtocol = defaultProtocol;
  let rest = cleaned;
  const protoMatch = cleaned.match(/^(https?|socks4|socks5):\/\/(.+)$/i);
  if (protoMatch) {
    const p = protoMatch[1].toLowerCase();
    if (p === 'http' || p === 'https' || p === 'socks4' || p === 'socks5') {
      protocol = p;
    }
    rest = protoMatch[2];
  }

  // Strip trailing comments or whitespace
  const hostPort = rest.split(/\s+/)[0];
  const lastColon = hostPort.lastIndexOf(':');
  if (lastColon <= 0) return null;

  const ip = hostPort.slice(0, lastColon).trim();
  const port = Number(hostPort.slice(lastColon + 1).trim());

  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return null;
  const octets = ip.split('.').map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return null;
  if (isBlockedHost(ip)) return null;

  return {
    id: makeProxyId(protocol, ip, port),
    ip,
    port,
    protocol,
    country: 'Unknown',
    latencyMs: null,
    anonymity: 'Unknown',
    source,
    status: 'untested',
    lastChecked: null,
  };
}

export function deduplicateProxies(entries: ProxyEntry[]): ProxyEntry[] {
  const byKey = new Map<string, ProxyEntry>();
  for (const entry of entries) {
    const key = `${entry.ip}:${entry.port}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, entry);
    } else {
      // Preserve known country or working status if already discovered
      if (existing.country === 'Unknown' && entry.country !== 'Unknown') {
        existing.country = entry.country;
      }
      if (existing.status !== 'working' && entry.status === 'working') {
        byKey.set(key, entry);
      }
    }
  }
  return Array.from(byKey.values());
}

export function rankProxies(proxies: ProxyEntry[], blacklist: Set<string>): ProxyEntry[] {
  const anonymityWeight: Record<AnonymityLevel, number> = {
    Elite: 3,
    Anonymous: 2,
    Unknown: 1,
    Transparent: 0,
  };
  const statusWeight: Record<ProxyEntry['status'], number> = {
    working: 2,
    untested: 1,
    dead: 0,
  };

  return [...proxies].sort((a, b) => {
    const aBlack = blacklist.has(a.id) ? 1 : 0;
    const bBlack = blacklist.has(b.id) ? 1 : 0;
    if (aBlack !== bBlack) return aBlack - bBlack;

    if (statusWeight[a.status] !== statusWeight[b.status]) {
      return statusWeight[b.status] - statusWeight[a.status];
    }

    if (a.status === 'working' && b.status === 'working') {
      if (anonymityWeight[a.anonymity] !== anonymityWeight[b.anonymity]) {
        return anonymityWeight[b.anonymity] - anonymityWeight[a.anonymity];
      }
      const aLat = a.latencyMs ?? Number.MAX_SAFE_INTEGER;
      const bLat = b.latencyMs ?? Number.MAX_SAFE_INTEGER;
      return aLat - bLat;
    }

    return a.id.localeCompare(b.id);
  });
}

export function createAgentForProxy(
  proxy: ProxyEntry,
  targetProtocol: 'http:' | 'https:'
): http.Agent {
  const proxyUrl = `${proxy.protocol}://${proxy.ip}:${proxy.port}`;
  if (proxy.protocol === 'socks4' || proxy.protocol === 'socks5') {
    return new SocksProxyAgent(proxyUrl, { timeout: VALIDATION_TIMEOUT_MS });
  }
  if (targetProtocol === 'https:') {
    return new HttpsProxyAgent(proxyUrl, { timeout: VALIDATION_TIMEOUT_MS });
  }
  return new HttpProxyAgent(proxyUrl, { timeout: VALIDATION_TIMEOUT_MS });
}

function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(
      parsed,
      {
        method: 'GET',
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'GhostSurf-ProxyFetcher/1.0',
          Accept: 'text/plain,application/json,*/*',
        },
      },
      (res) => {
        if ((res.statusCode || 500) >= 400) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > 4 * 1024 * 1024) {
            req.destroy(new Error('Source payload too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('Timeout')));
    req.on('error', reject);
    req.end();
  });
}

function requestThroughProxy(
  targetUrl: string,
  proxy: ProxyEntry,
  timeoutMs: number
): Promise<{ statusCode: number; body: string; latencyMs: number }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const agent = createAgentForProxy(proxy, isHttps ? 'https:' : 'http:');
    const client = isHttps ? https : http;
    const started = Date.now();

    const req = client.request(
      parsed,
      {
        method: 'GET',
        agent,
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
          Accept: 'application/json,text/plain,*/*',
          Connection: 'close',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 256 * 1024) {
            req.destroy(new Error('Echo response too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
            latencyMs: Math.max(1, Date.now() - started),
          });
        });
        res.on('error', reject);
      }
    );

    const timer = setTimeout(() => {
      req.destroy(new Error('Proxy validation timeout'));
    }, timeoutMs);

    req.on('close', () => clearTimeout(timer));
    req.on('timeout', () => req.destroy(new Error('Proxy validation timeout')));
    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}

export class ProxyEngine {
  private proxies = new Map<string, ProxyEntry>();
  private geoCache = new Map<string, string>();
  private blacklist = new Set<string>();
  private mode: 'proxy' | 'direct' = 'proxy';
  private userForcedDirect = false;
  private manualProxyId: string | null = null;
  private activeProxyId: string | null = null;
  private hostIp: string | null = null;
  private isScanning = false;
  private lastRefresh: string | null = null;
  private failoverCount = 0;
  private sourceHealth: ProxyEngineStatus['sourceHealth'] = [];
  private scanProgress: ProxyEngineStatus['scanProgress'] = {
    phase: 'idle',
    sourcesLoaded: 0,
    sourcesTotal: PUBLIC_PROXY_SOURCES.length,
    tested: 0,
    totalCandidates: 0,
    workingFound: 0,
  };
  private timer: NodeJS.Timeout | null = null;

  constructor() {
    this.loadCache();
  }

  public start(): void {
    // Non-blocking progressive startup: kick off detection & aggregation asynchronously
    void this.detectHostIp().then(() => this.refreshAll());
    if (!this.timer) {
      this.timer = setInterval(() => {
        void this.revalidateWorking();
      }, REVALIDATE_INTERVAL_MS);
      this.timer.unref?.();
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private loadCache(): void {
    try {
      if (!fs.existsSync(CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) as {
        proxies?: ProxyEntry[];
        blacklist?: string[];
      };
      if (Array.isArray(raw.blacklist)) {
        for (const id of raw.blacklist) {
          if (typeof id === 'string') this.blacklist.add(id);
        }
      }
      if (Array.isArray(raw.proxies)) {
        for (const p of raw.proxies) {
          if (p && p.id && p.ip && p.port && !isBlockedHost(p.ip)) {
            this.proxies.set(p.id, { ...p, status: 'untested' });
          }
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  private saveCache(): void {
    try {
      const working = Array.from(this.proxies.values())
        .filter((p) => p.status === 'working' || p.custom)
        .slice(0, 100);
      fs.writeFileSync(
        CACHE_FILE,
        JSON.stringify(
          {
            savedAt: new Date().toISOString(),
            proxies: working,
            blacklist: Array.from(this.blacklist),
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {
      // Non-fatal
    }
  }

  public async detectHostIp(): Promise<string | null> {
    const endpoints = [
      'https://api.ipify.org?format=json',
      'https://httpbin.org/ip',
      'https://icanhazip.com',
    ];
    for (const ep of endpoints) {
      try {
        const text = await fetchTextWithTimeout(ep, 4000);
        if (text.trim().startsWith('{')) {
          const parsed = JSON.parse(text) as { ip?: string; origin?: string };
          const ip = (parsed.ip || parsed.origin || '').split(',')[0].trim();
          if (ip) {
            this.hostIp = ip;
            return ip;
          }
        } else {
          const ip = text.trim().split(/\s+/)[0];
          if (/^[\d.a-f:]+$/i.test(ip)) {
            this.hostIp = ip;
            return ip;
          }
        }
      } catch {
        // try next
      }
    }
    return this.hostIp;
  }

  public async refreshAll(): Promise<void> {
    if (this.isScanning) return;
    this.isScanning = true;
    this.sourceHealth = [];
    this.scanProgress = {
      phase: 'fetching',
      sourcesLoaded: 0,
      sourcesTotal: PUBLIC_PROXY_SOURCES.length,
      tested: 0,
      totalCandidates: 0,
      workingFound: 0,
    };

    try {
      if (!this.hostIp) {
        await this.detectHostIp();
      }

      const gathered: ProxyEntry[] = [];
      // Preserve custom & cached proxies first
      for (const existing of this.proxies.values()) {
        if (existing.custom || existing.status === 'working') {
          gathered.push(existing);
        }
      }

      // Fetch all public sources concurrently with graceful failure isolation
      await Promise.all(
        PUBLIC_PROXY_SOURCES.map(async (source) => {
          try {
            const raw = await fetchTextWithTimeout(source.url, 6500);
            let parsedEntries: ProxyEntry[] = [];
            if (source.format === 'geonode') {
              const json = JSON.parse(raw) as {
                data?: Array<{
                  ip?: string;
                  port?: string | number;
                  protocols?: string[];
                  country?: string;
                }>;
              };
              if (Array.isArray(json.data)) {
                for (const row of json.data) {
                  if (!row.ip || !row.port || isBlockedHost(row.ip)) continue;
                  const portNum = Number(row.port);
                  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) continue;
                  const rawProto = (row.protocols?.[0] || 'http').toLowerCase();
                  const protocol: ProxyProtocol =
                    rawProto === 'socks5' || rawProto === 'socks4' || rawProto === 'https'
                      ? rawProto
                      : 'http';
                  parsedEntries.push({
                    id: makeProxyId(protocol, row.ip, portNum),
                    ip: row.ip,
                    port: portNum,
                    protocol,
                    country: (row.country || 'Unknown').toUpperCase(),
                    latencyMs: null,
                    anonymity: 'Unknown',
                    source: source.name,
                    status: 'untested',
                    lastChecked: null,
                  });
                }
              }
            } else {
              const lines = raw.split(/\r?\n/);
              const proto = source.protocol === 'mixed' ? 'http' : source.protocol;
              // Sample up to 60 lines evenly across large GitHub lists so all sources get fair representation
              const step = Math.max(1, Math.floor(lines.length / 60));
              for (let i = 0; i < lines.length && parsedEntries.length < 60; i += step) {
                const entry = parseProxyLine(lines[i], proto, source.name);
                if (entry) parsedEntries.push(entry);
              }
            }

            gathered.push(...parsedEntries);
            this.sourceHealth.push({
              name: source.name,
              ok: true,
              count: parsedEntries.length,
            });
          } catch (err) {
            this.sourceHealth.push({
              name: source.name,
              ok: false,
              count: 0,
              error: err instanceof Error ? err.message : 'Fetch failed',
            });
          } finally {
            this.scanProgress.sourcesLoaded += 1;
          }
        })
      );

      const deduped = deduplicateProxies(gathered).filter((p) => !this.blacklist.has(p.id));
      const candidates = deduped.slice(0, MAX_CANDIDATES_PER_SCAN);

      // Register candidates immediately so table shows progress
      for (const c of candidates) {
        if (!this.proxies.has(c.id)) {
          this.proxies.set(c.id, c);
        }
      }

      this.scanProgress.phase = 'validating';
      this.scanProgress.totalCandidates = candidates.length;
      this.scanProgress.tested = 0;
      this.scanProgress.workingFound = 0;

      await this.validateBatch(candidates);

      this.lastRefresh = new Date().toISOString();
      this.scanProgress.phase = 'ready';
      this.autoSelectBest();
      this.saveCache();
    } finally {
      this.isScanning = false;
    }
  }

  private async revalidateWorking(): Promise<void> {
    if (this.isScanning) return;
    const working = Array.from(this.proxies.values()).filter(
      (p) => !this.blacklist.has(p.id) && (p.status === 'working' || p.custom)
    );
    if (working.length === 0) {
      await this.refreshAll();
      return;
    }
    this.isScanning = true;
    try {
      await this.validateBatch(working.slice(0, 60));
      this.lastRefresh = new Date().toISOString();
      this.autoSelectBest();
      this.saveCache();
    } finally {
      this.isScanning = false;
    }
  }

  private async validateBatch(candidates: ProxyEntry[]): Promise<void> {
    let cursor = 0;
    const workerCount = Math.min(VALIDATION_CONCURRENCY, Math.max(1, candidates.length));

    const worker = async () => {
      while (cursor < candidates.length) {
        const idx = cursor++;
        const candidate = candidates[idx];
        const checked = await this.validateSingleProxy(candidate);
        this.proxies.set(checked.id, checked);
        this.scanProgress.tested += 1;
        if (checked.status === 'working') {
          this.scanProgress.workingFound += 1;
          // Auto-promote first verified proxy immediately for progressive startup!
          if (!this.userForcedDirect && !this.activeProxyId) {
            this.activeProxyId = checked.id;
            this.mode = 'proxy';
          }
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  public async validateSingleProxy(proxy: ProxyEntry): Promise<ProxyEntry> {
    const now = new Date().toISOString();
    // Test HTTPS CONNECT + header echoing via neutral endpoint (httpbin.org/get),
    // verifying both TLS tunnel capability and anonymity (rejecting transparent leaks).
    try {
      const resp = await requestThroughProxy(
        'https://httpbin.org/get',
        proxy,
        VALIDATION_TIMEOUT_MS
      );

      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        return { ...proxy, status: 'dead', latencyMs: null, lastChecked: now };
      }

      const parsed = JSON.parse(resp.body) as {
        origin?: string;
        headers?: Record<string, string>;
      };

      const originRaw = (parsed.origin || '').trim();
      const headers = parsed.headers || {};
      const headerKeysLower = Object.keys(headers).map((k) => k.toLowerCase());
      const headerValuesJoined = Object.values(headers).join(' ');

      // Reject transparent proxies that leak the host machine's real IP
      if (
        this.hostIp &&
        (originRaw.includes(this.hostIp) || headerValuesJoined.includes(this.hostIp))
      ) {
        return {
          ...proxy,
          status: 'dead',
          anonymity: 'Transparent',
          latencyMs: resp.latencyMs,
          lastChecked: now,
        };
      }

      const hasProxyHeader =
        headerKeysLower.includes('via') ||
        headerKeysLower.includes('x-forwarded-for') ||
        headerKeysLower.includes('forwarded') ||
        headerKeysLower.includes('proxy-connection');

      const anonymity: AnonymityLevel = hasProxyHeader ? 'Anonymous' : 'Elite';
      const exitIp = originRaw.split(',')[0].trim() || proxy.ip;
      let country = proxy.country;
      if (!country || country === 'Unknown') {
        country = await this.lookupCountry(exitIp);
      }

      return {
        ...proxy,
        country,
        status: 'working',
        anonymity,
        latencyMs: resp.latencyMs,
        exitIp,
        lastChecked: now,
      };
    } catch {
      return {
        ...proxy,
        status: 'dead',
        latencyMs: null,
        lastChecked: now,
      };
    }
  }

  private async lookupCountry(ip: string): Promise<string> {
    if (!ip || isBlockedHost(ip)) return 'Unknown';
    const cached = this.geoCache.get(ip);
    if (cached) return cached;
    try {
      const raw = await fetchTextWithTimeout(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode`,
        2500
      );
      const json = JSON.parse(raw) as { status?: string; countryCode?: string };
      if (json.status === 'success' && typeof json.countryCode === 'string' && json.countryCode) {
        const code = json.countryCode.toUpperCase();
        this.geoCache.set(ip, code);
        return code;
      }
    } catch {
      // ignore geo lookup failure
    }
    return 'Unknown';
  }

  private autoSelectBest(): void {
    if (this.userForcedDirect) {
      this.mode = 'direct';
      return;
    }

    if (this.manualProxyId) {
      const manual = this.proxies.get(this.manualProxyId);
      if (manual && manual.status === 'working' && !this.blacklist.has(manual.id)) {
        this.activeProxyId = manual.id;
        this.mode = 'proxy';
        return;
      }
    }

    const ranked = rankProxies(Array.from(this.proxies.values()), this.blacklist);
    const best = ranked.find((p) => p.status === 'working' && !this.blacklist.has(p.id));
    if (best) {
      this.activeProxyId = best.id;
      this.mode = 'proxy';
    } else {
      this.activeProxyId = null;
      this.mode = 'direct';
    }
  }

  public getActiveProxy(): ProxyEntry | null {
    if (this.mode === 'direct' || !this.activeProxyId) return null;
    const p = this.proxies.get(this.activeProxyId);
    if (!p || this.blacklist.has(p.id)) return null;
    return p;
  }

  public selectProxy(proxyId: string): { ok: boolean; error?: string } {
    const p = this.proxies.get(proxyId);
    if (!p) return { ok: false, error: 'Proxy not found.' };
    if (this.blacklist.has(proxyId)) return { ok: false, error: 'Proxy is blacklisted.' };
    this.userForcedDirect = false;
    this.manualProxyId = proxyId;
    this.activeProxyId = proxyId;
    this.mode = 'proxy';
    return { ok: true };
  }

  public setDirectMode(enabled: boolean): void {
    this.userForcedDirect = enabled;
    if (enabled) {
      this.mode = 'direct';
      this.activeProxyId = null;
    } else {
      this.autoSelectBest();
    }
  }

  public toggleBlacklist(proxyId: string): { blacklisted: boolean } {
    if (this.blacklist.has(proxyId)) {
      this.blacklist.delete(proxyId);
      const entry = this.proxies.get(proxyId);
      if (entry) entry.blacklisted = false;
      this.saveCache();
      return { blacklisted: false };
    }
    this.blacklist.add(proxyId);
    const entry = this.proxies.get(proxyId);
    if (entry) entry.blacklisted = true;
    if (this.activeProxyId === proxyId) {
      this.manualProxyId = null;
      this.autoSelectBest();
    }
    this.saveCache();
    return { blacklisted: true };
  }

  public async addCustomProxy(
    protocol: ProxyProtocol,
    ip: string,
    port: number
  ): Promise<{ ok: true; proxy: ProxyEntry } | { ok: false; error: string }> {
    const parsed = parseProxyLine(`${protocol}://${ip}:${port}`, protocol, 'Custom');
    if (!parsed) {
      return {
        ok: false,
        error: 'Invalid or private proxy address. Provide a public IPv4 address and port (1–65535).',
      };
    }
    parsed.custom = true;
    const checked = await this.validateSingleProxy(parsed);
    this.proxies.set(checked.id, checked);
    if (checked.status === 'working') {
      this.userForcedDirect = false;
      this.manualProxyId = checked.id;
      this.activeProxyId = checked.id;
      this.mode = 'proxy';
    }
    this.saveCache();
    return { ok: true, proxy: checked };
  }

  public failoverFrom(failedProxyId: string): ProxyEntry | null {
    const failed = this.proxies.get(failedProxyId);
    if (failed) {
      failed.status = 'dead';
      failed.latencyMs = null;
      failed.lastChecked = new Date().toISOString();
    }
    this.failoverCount += 1;
    if (this.manualProxyId === failedProxyId) {
      this.manualProxyId = null;
    }
    this.autoSelectBest();
    return this.getActiveProxy();
  }

  public getStatus(): ProxyEngineStatus {
    const ranked = rankProxies(Array.from(this.proxies.values()), this.blacklist).map((p) => ({
      ...p,
      blacklisted: this.blacklist.has(p.id),
    }));
    const activeProxy = this.getActiveProxy();
    const exitIp = activeProxy ? activeProxy.exitIp || activeProxy.ip : this.hostIp;
    const exitCountry = activeProxy ? activeProxy.country : 'Direct (Host)';

    return {
      mode: activeProxy ? 'proxy' : 'direct',
      activeProxy,
      hostIp: this.hostIp,
      exitIp,
      exitCountry,
      isScanning: this.isScanning,
      scanProgress: { ...this.scanProgress },
      lastRefresh: this.lastRefresh,
      failoverCount: this.failoverCount,
      proxies: ranked.slice(0, 150),
      blacklist: Array.from(this.blacklist),
      sourceHealth: [...this.sourceHealth],
    };
  }
}
