import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import express from 'express';
import { CookieJar } from 'tough-cookie';
import type { PrivacyProfile, ProxyProtocol } from '../shared/types.ts';
import { DEFAULT_PROFILES, validateProfileImport } from '../shared/privacy.ts';
import {
  buildOutboundHeaders,
  escapeInlineScriptJson,
  shouldAllowCookie,
  validateGatewayUrl,
} from './security.ts';
import { buildShimConfig, generateAntiFingerprintShim } from './shim.ts';
import { rewriteCssUrls, rewriteHtmlDocument } from './htmlRewriter.ts';
import { createAgentForProxy, ProxyEngine } from './proxyEngine.ts';

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const GATEWAY_TIMEOUT_MS = 14000;

interface UpstreamResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  finalUrl: URL;
}

function decompressBody(buffer: Buffer, encoding?: string): Buffer {
  const enc = (encoding || '').toLowerCase().trim();
  try {
    if (enc === 'gzip' || enc === 'x-gzip') {
      return zlib.gunzipSync(buffer);
    }
    if (enc === 'deflate') {
      return zlib.inflateSync(buffer);
    }
    if (enc === 'br') {
      return zlib.brotliDecompressSync(buffer);
    }
  } catch {
    // Return raw buffer if upstream mislabeled encoding
  }
  return buffer;
}

export function createGatewayRouter(proxyEngine: ProxyEngine): express.Router {
  const router = express.Router();

  const profiles = new Map<string, PrivacyProfile>();
  const cookieJars = new Map<string, CookieJar>();
  const sessionSalts = new Map<string, string>();

  for (const p of DEFAULT_PROFILES) {
    profiles.set(p.id, p);
    cookieJars.set(p.id, new CookieJar());
    sessionSalts.set(p.id, crypto.randomBytes(8).toString('hex'));
  }

  function getProfile(profileId?: string): PrivacyProfile {
    if (profileId && profiles.has(profileId)) {
      return profiles.get(profileId)!;
    }
    return profiles.values().next().value || DEFAULT_PROFILES[0];
  }

  function getCookieJar(profileId: string): CookieJar {
    let jar = cookieJars.get(profileId);
    if (!jar) {
      jar = new CookieJar();
      cookieJars.set(profileId, jar);
    }
    return jar;
  }

  function getSessionSalt(profileId: string): string {
    let salt = sessionSalts.get(profileId);
    if (!salt) {
      salt = crypto.randomBytes(8).toString('hex');
      sessionSalts.set(profileId, salt);
    }
    return salt;
  }

  async function fetchUpstream(
    targetUrl: URL,
    method: string,
    profile: PrivacyProfile,
    topSiteHost: string,
    refererUrl: string | null,
    acceptHeader: string | undefined,
    bodyBuffer: Buffer | undefined,
    contentType: string | undefined,
    attempt = 0
  ): Promise<UpstreamResponse> {
    let currentUrl = targetUrl;
    let currentMethod = method;
    let currentBody = bodyBuffer;
    const jar = getCookieJar(profile.id);

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const activeProxy = proxyEngine.getActiveProxy();
      const isHttps = currentUrl.protocol === 'https:';
      const client = isHttps ? https : http;
      const agent = activeProxy
        ? createAgentForProxy(activeProxy, isHttps ? 'https:' : 'http:')
        : undefined;

      const headers = buildOutboundHeaders(profile, currentUrl, refererUrl, acceptHeader);

      if (shouldAllowCookie(currentUrl.hostname, topSiteHost, profile.settings.blockThirdPartyCookies)) {
        const cookieStr = await jar.getCookieString(currentUrl.toString());
        if (cookieStr) {
          headers['Cookie'] = cookieStr;
        }
      }

      if (currentBody && currentBody.length > 0 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        headers['Content-Length'] = String(currentBody.length);
        if (contentType) {
          headers['Content-Type'] = contentType;
        }
      }

      try {
        const rawResp = await new Promise<{
          statusCode: number;
          headers: http.IncomingHttpHeaders;
          body: Buffer;
        }>((resolve, reject) => {
          const req = client.request(
            currentUrl,
            {
              method: currentMethod,
              headers,
              agent,
              timeout: GATEWAY_TIMEOUT_MS,
            },
            (res) => {
              const chunks: Buffer[] = [];
              let size = 0;
              res.on('data', (chunk: Buffer) => {
                size += chunk.length;
                if (size > MAX_RESPONSE_BYTES) {
                  req.destroy(new Error('Upstream response exceeded 12 MB safety limit'));
                  return;
                }
                chunks.push(chunk);
              });
              res.on('end', () => {
                resolve({
                  statusCode: res.statusCode || 502,
                  headers: res.headers,
                  body: Buffer.concat(chunks),
                });
              });
              res.on('error', reject);
            }
          );

          const timer = setTimeout(() => {
            req.destroy(new Error('Upstream request timed out'));
          }, GATEWAY_TIMEOUT_MS);

          req.on('close', () => clearTimeout(timer));
          req.on('timeout', () => req.destroy(new Error('Upstream request timed out')));
          req.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });

          if (currentBody && currentBody.length > 0 && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
            req.write(currentBody);
          }
          req.end();
        });

        // Persist Set-Cookie into the profile's isolated cookie jar
        const setCookies = rawResp.headers['set-cookie'];
        if (
          setCookies &&
          shouldAllowCookie(currentUrl.hostname, topSiteHost, profile.settings.blockThirdPartyCookies)
        ) {
          const list = Array.isArray(setCookies) ? setCookies : [setCookies];
          for (const rawCookie of list) {
            try {
              await jar.setCookie(rawCookie, currentUrl.toString());
            } catch {
              // Ignore malformed cookies
            }
          }
        }

        // Follow redirects inside the gateway while re-validating every destination (anti-SSRF)
        if (
          rawResp.statusCode >= 300 &&
          rawResp.statusCode < 400 &&
          typeof rawResp.headers.location === 'string' &&
          hop < MAX_REDIRECTS
        ) {
          let nextUrlStr: string;
          try {
            nextUrlStr = new URL(rawResp.headers.location, currentUrl).toString();
          } catch {
            return { ...rawResp, finalUrl: currentUrl };
          }
          const validatedNext = validateGatewayUrl(nextUrlStr, profile.settings.httpsOnly);
          if (!validatedNext.ok) {
            throw new Error(validatedNext.error);
          }
          currentUrl = validatedNext.url;
          if (rawResp.statusCode === 301 || rawResp.statusCode === 302 || rawResp.statusCode === 303) {
            currentMethod = 'GET';
            currentBody = undefined;
          }
          continue;
        }

        return { ...rawResp, finalUrl: currentUrl };
      } catch (err) {
        // Automatic proxy failover on connection failure
        if (activeProxy && attempt < 2) {
          proxyEngine.failoverFrom(activeProxy.id);
          return fetchUpstream(
            currentUrl,
            currentMethod,
            profile,
            topSiteHost,
            refererUrl,
            acceptHeader,
            currentBody,
            contentType,
            attempt + 1
          );
        }
        throw err;
      }
    }

    throw new Error('Too many redirects');
  }

  // --- Profile Sync & Cookie Isolation API ---
  router.get('/api/profiles', (_req, res) => {
    res.json({ profiles: Array.from(profiles.values()) });
  });

  router.put('/api/profiles/sync', express.json({ limit: '512kb' }), (req, res) => {
    const validated = validateProfileImport(req.body?.profiles ?? req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const incomingIds = new Set(validated.profiles.map((p) => p.id));
    for (const existingId of Array.from(profiles.keys())) {
      if (!incomingIds.has(existingId)) {
        profiles.delete(existingId);
        cookieJars.delete(existingId);
        sessionSalts.delete(existingId);
      }
    }

    for (const p of validated.profiles) {
      profiles.set(p.id, p);
      if (!cookieJars.has(p.id)) {
        cookieJars.set(p.id, new CookieJar());
      }
      if (!sessionSalts.has(p.id)) {
        sessionSalts.set(p.id, crypto.randomBytes(8).toString('hex'));
      }
    }

    res.json({ ok: true, count: profiles.size });
  });

  router.post('/api/profiles/:id/rotate-session', (req, res) => {
    const id = req.params.id;
    sessionSalts.set(id, crypto.randomBytes(8).toString('hex'));
    cookieJars.set(id, new CookieJar());
    res.json({ ok: true, profileId: id });
  });

  router.post('/api/profiles/:id/clear-cookies', (req, res) => {
    const id = req.params.id;
    cookieJars.set(id, new CookieJar());
    res.json({ ok: true, profileId: id });
  });

  // --- Proxy Engine API ---
  router.get('/api/proxies/status', (_req, res) => {
    res.json(proxyEngine.getStatus());
  });

  router.post('/api/proxies/refresh', (_req, res) => {
    void proxyEngine.refreshAll();
    res.json({ ok: true, status: proxyEngine.getStatus() });
  });

  router.post('/api/proxies/select', express.json(), (req, res) => {
    const proxyId = typeof req.body?.proxyId === 'string' ? req.body.proxyId : '';
    if (!proxyId) {
      res.status(400).json({ error: 'proxyId is required.' });
      return;
    }
    const result = proxyEngine.selectProxy(proxyId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, status: proxyEngine.getStatus() });
  });

  router.post('/api/proxies/direct', express.json(), (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    proxyEngine.setDirectMode(enabled);
    res.json({ ok: true, status: proxyEngine.getStatus() });
  });

  router.post('/api/proxies/blacklist', express.json(), (req, res) => {
    const proxyId = typeof req.body?.proxyId === 'string' ? req.body.proxyId : '';
    if (!proxyId) {
      res.status(400).json({ error: 'proxyId is required.' });
      return;
    }
    const result = proxyEngine.toggleBlacklist(proxyId);
    res.json({ ok: true, ...result, status: proxyEngine.getStatus() });
  });

  router.post('/api/proxies/custom', express.json(), async (req, res) => {
    const protocol = req.body?.protocol as ProxyProtocol;
    const ip = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
    const port = Number(req.body?.port);
    if (!['http', 'https', 'socks4', 'socks5'].includes(protocol)) {
      res.status(400).json({ error: 'Protocol must be http, https, socks4, or socks5.' });
      return;
    }
    const result = await proxyEngine.addCustomProxy(protocol, ip, port);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, proxy: result.proxy, status: proxyEngine.getStatus() });
  });

  // --- Built-In Leak Test Probe (served through exact same anti-fingerprint shim + outbound headers) ---
  router.get('/gateway-probe', (req, res) => {
    const profileId = typeof req.query.profile === 'string' ? req.query.profile : undefined;
    const profile = getProfile(profileId);
    const sessionSalt = getSessionSalt(profile.id);
    const probeUrl = new URL('https://probe.ghostsurf.local/leak-test');
    const outboundHeaders = buildOutboundHeaders(profile, probeUrl, 'https://ghostsurf.local/start');
    const proxyStatus = proxyEngine.getStatus();

    const shimConfig = buildShimConfig(profile, probeUrl.toString(), 'ghostsurf.local', sessionSalt);
    const shimScript = generateAntiFingerprintShim(shimConfig);

    const serverMeta = {
      profileId: profile.id,
      profileName: profile.name,
      serverHeaders: {
        userAgent: outboundHeaders['User-Agent'] || '',
        acceptLanguage: outboundHeaders['Accept-Language'] || '',
        dnt: outboundHeaders['DNT'] || null,
        secGpc: outboundHeaders['Sec-GPC'] || null,
        referer: outboundHeaders['Referer'] || null,
        xForwardedFor: outboundHeaders['X-Forwarded-For'] || null,
        via: outboundHeaders['Via'] || null,
      },
      network: {
        mode: proxyStatus.mode,
        hostIp: proxyStatus.hostIp,
        exitIp: proxyStatus.exitIp,
        exitCountry: proxyStatus.exitCountry,
        proxyLabel: proxyStatus.activeProxy
          ? `${proxyStatus.activeProxy.protocol.toUpperCase()} ${proxyStatus.activeProxy.ip}:${proxyStatus.activeProxy.port}`
          : null,
        ipMasked: Boolean(
          proxyStatus.mode === 'proxy' &&
            proxyStatus.activeProxy &&
            proxyStatus.exitIp &&
            proxyStatus.exitIp !== proxyStatus.hostIp
        ),
      },
    };

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>GhostSurf Leak Probe</title>
<script data-ghostsurf-shim="true">${shimScript}</script>
</head>
<body style="background:#0B0E14;color:#9CA3AF;font-family:monospace;font-size:12px;padding:12px;">
Running sandboxed fingerprint & leak probes...
<script>
(async function() {
  var SERVER_META = ${escapeInlineScriptJson(serverMeta)};

  async function sha256Hex(str) {
    try {
      var data = new TextEncoder().encode(str);
      var hashBuffer = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer)).map(function(b){ return b.toString(16).padStart(2, '0'); }).join('').slice(0, 16);
    } catch (_) {
      var h = 2166136261;
      for (var i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    }
  }

  // 1. Canvas hash
  var canvasHash = 'unavailable';
  try {
    var c = document.createElement('canvas');
    c.width = 280;
    c.height = 60;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#141B2D';
    ctx.fillRect(0, 0, 280, 60);
    ctx.textBaseline = 'top';
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#2DD4BF';
    ctx.fillText('GhostSurf Canvas Probe 0123456789', 8, 10);
    ctx.fillStyle = 'rgba(245,158,11,0.75)';
    ctx.beginPath();
    ctx.arc(230, 32, 18, 0, Math.PI * 2);
    ctx.fill();
    var dataUrl = c.toDataURL();
    canvasHash = await sha256Hex(dataUrl);
  } catch (e) {
    canvasHash = 'error';
  }

  // 2. Audio hash
  var audioHash = 'unavailable';
  try {
    var AudioCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (AudioCtx) {
      var oac = new AudioCtx(1, 4096, 44100);
      var osc = oac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1000, 0);
      var comp = oac.createDynamicsCompressor();
      osc.connect(comp);
      comp.connect(oac.destination);
      osc.start(0);
      var rendered = await oac.startRendering();
      var samples = rendered.getChannelData(0);
      var sliceStr = '';
      for (var i = 0; i < Math.min(256, samples.length); i++) {
        sliceStr += samples[i].toFixed(7) + ',';
      }
      audioHash = await sha256Hex(sliceStr);
    }
  } catch (e) {
    audioHash = 'blocked';
  }

  // 3. WebRTC ICE leak probe
  var webrtcCandidates = [];
  var webrtcBlocked = Boolean(window.RTCPeerConnection && window.RTCPeerConnection.__ghostsurfBlocked);
  try {
    if (window.RTCPeerConnection) {
      await new Promise(function(resolve) {
        var done = false;
        var finish = function() { if (!done) { done = true; resolve(); } };
        setTimeout(finish, 450);
        try {
          var pc = new RTCPeerConnection({ iceServers: [] });
          pc.createDataChannel('probe');
          pc.onicecandidate = function(ev) {
            if (!ev || !ev.candidate) { finish(); return; }
            var cand = ev.candidate.candidate || '';
            if (cand) webrtcCandidates.push(cand);
          };
          pc.createOffer().then(function(offer){ return pc.setLocalDescription(offer); }).catch(finish);
        } catch (_) {
          webrtcBlocked = true;
          finish();
        }
      });
    } else {
      webrtcBlocked = true;
    }
  } catch (_) {
    webrtcBlocked = true;
  }

  // 4. Geolocation probe
  var geolocationStatus = 'Unavailable';
  var geolocationCoords = undefined;
  try {
    if (navigator.geolocation) {
      await new Promise(function(resolve) {
        var done = false;
        var timer = setTimeout(function() {
          if (!done) { done = true; geolocationStatus = 'Prompt / Blocked by browser'; resolve(); }
        }, 400);
        navigator.geolocation.getCurrentPosition(
          function(pos) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            geolocationStatus = 'Spoofed / Provided';
            geolocationCoords = {
              lat: Number(pos.coords.latitude.toFixed(4)),
              lng: Number(pos.coords.longitude.toFixed(4)),
              accuracy: Math.round(pos.coords.accuracy)
            };
            resolve();
          },
          function(err) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            geolocationStatus = 'Denied (' + (err.message || 'PERMISSION_DENIED') + ')';
            resolve();
          },
          { timeout: 350 }
        );
      });
    }
  } catch (_) {
    geolocationStatus = 'Denied';
  }

  var tz = 'unknown';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) {}

  var report = {
    timestamp: new Date().toISOString(),
    profileId: SERVER_META.profileId,
    profileName: SERVER_META.profileName,
    serverHeaders: SERVER_META.serverHeaders,
    clientFingerprint: {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      languages: Array.from(navigator.languages || []),
      timezone: tz,
      timezoneOffset: new Date().getTimezoneOffset(),
      screen: window.screen.width + 'x' + window.screen.height,
      dnt: navigator.doNotTrack || null,
      gpc: typeof navigator.globalPrivacyControl === 'boolean' ? navigator.globalPrivacyControl : null,
      canvasHash: canvasHash,
      audioHash: audioHash,
      webrtcCandidates: webrtcCandidates,
      webrtcBlocked: webrtcBlocked,
      geolocationStatus: geolocationStatus,
      geolocationCoords: geolocationCoords
    },
    network: SERVER_META.network,
    uaConsistent: navigator.userAgent === SERVER_META.serverHeaders.userAgent
  };

  window.parent.postMessage({ type: 'ghostsurf:leak-report', report: report }, '*');
})();
</script>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  });

  // --- Main HTTP/HTTPS Gateway Handler ---
  const handleGatewayRequest = async (req: express.Request, res: express.Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');

    // Support GET forms rewritten with __gs_url hidden input
    let rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    let profileId = typeof req.query.profile === 'string' ? req.query.profile : undefined;
    let topSite = typeof req.query.site === 'string' ? req.query.site : '';

    if (!rawUrl && typeof req.query.__gs_url === 'string') {
      try {
        const formUrl = new URL(req.query.__gs_url);
        for (const [k, v] of Object.entries(req.query)) {
          if (k.startsWith('__gs_')) continue;
          if (typeof v === 'string') formUrl.searchParams.set(k, v);
        }
        rawUrl = formUrl.toString();
        if (typeof req.query.__gs_profile === 'string') profileId = req.query.__gs_profile;
        if (typeof req.query.__gs_site === 'string') topSite = req.query.__gs_site;
      } catch {
        // handled by validator below
      }
    }

    const profile = getProfile(profileId);
    const validated = validateGatewayUrl(rawUrl, profile.settings.httpsOnly);
    if (!validated.ok) {
      res.status(validated.status).type('text/html; charset=utf-8').send(
        renderGatewayErrorPage('Blocked Request', validated.error, rawUrl)
      );
      return;
    }

    const targetUrl = validated.url;
    const effectiveTopSite = topSite || targetUrl.hostname;

    let bodyBuffer: Buffer | undefined;
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      bodyBuffer = await new Promise<Buffer>((resolve) => {
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', () => resolve(Buffer.alloc(0)));
      });
    }

    try {
      const upstream = await fetchUpstream(
        targetUrl,
        req.method,
        profile,
        effectiveTopSite,
        typeof req.headers.referer === 'string' ? req.headers.referer : null,
        typeof req.headers.accept === 'string' ? req.headers.accept : undefined,
        bodyBuffer,
        typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined
      );

      const contentType = String(upstream.headers['content-type'] || 'application/octet-stream');
      const contentEncoding =
        typeof upstream.headers['content-encoding'] === 'string'
          ? upstream.headers['content-encoding']
          : undefined;
      const decoded = decompressBody(upstream.body, contentEncoding);

      res.status(upstream.statusCode);
      res.setHeader('X-GhostSurf-Final-URL', upstream.finalUrl.toString());

      if (contentType.toLowerCase().includes('text/html') || contentType.toLowerCase().includes('application/xhtml+xml')) {
        const sessionSalt = getSessionSalt(profile.id);
        const shimConfig = buildShimConfig(
          profile,
          upstream.finalUrl.toString(),
          effectiveTopSite,
          sessionSalt
        );
        const shimScript = generateAntiFingerprintShim(shimConfig);
        const rewritten = rewriteHtmlDocument(
          decoded.toString('utf8'),
          upstream.finalUrl,
          profile.id,
          shimScript
        );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(rewritten);
        return;
      }

      if (contentType.toLowerCase().includes('text/css')) {
        const rewrittenCss = rewriteCssUrls(
          decoded.toString('utf8'),
          upstream.finalUrl,
          profile.id,
          effectiveTopSite
        );
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.send(rewrittenCss);
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.send(decoded);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach destination site.';
      res.status(502).type('text/html; charset=utf-8').send(
        renderGatewayErrorPage(
          'Gateway Connection Error',
          message,
          targetUrl.toString()
        )
      );
    }
  };

  router.all('/gateway', handleGatewayRequest);

  return router;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGatewayErrorPage(title: string, message: string, url: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)} — GhostSurf</title>
<style>
  body { margin:0; background:#0B0E14; color:#E6EDF3; font-family:system-ui,-apple-system,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { max-width:560px; width:100%; background:#12161F; border:1px solid #252C3D; border-radius:12px; padding:28px; }
  h1 { margin:0 0 8px; font-size:20px; font-weight:600; color:#F8FAFC; }
  p { margin:0 0 14px; font-size:14px; line-height:1.6; color:#9CA3AF; }
  code { display:block; background:#0B0E14; border:1px solid #1F2636; border-radius:8px; padding:10px 12px; font-size:12px; color:#2DD4BF; word-break:break-all; margin-bottom:16px; }
  .hint { font-size:13px; color:#F59E0B; }
</style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <code>${escapeHtml(url)}</code>
    <p class="hint">Tip: Free upstream proxies can drop connections or block certain sites. Switch to another proxy in the Proxies panel, or enable Direct Mode to test without an upstream proxy.</p>
  </div>
</body>
</html>`;
}
