import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILES } from '../shared/privacy.ts';
import {
  buildOutboundHeaders,
  isBlockedHost,
  shouldAllowCookie,
  stripIdentifyingHeaders,
  validateGatewayUrl,
} from './security.ts';
import { rewriteCssUrls, rewriteHtmlDocument } from './htmlRewriter.ts';
import { buildShimConfig, generateAntiFingerprintShim } from './shim.ts';
import { deduplicateProxies, parseProxyLine, rankProxies } from './proxyEngine.ts';

test('SSRF blocker rejects loopback, RFC1918 private networks, link-local metadata, and IPv6 local', () => {
  const blocked = [
    'localhost',
    '127.0.0.1',
    '127.0.1.5',
    '10.0.0.1',
    '172.16.5.20',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fc00::1',
    'fe80::1',
    'metadata.google.internal',
    'printer.local',
  ];
  for (const host of blocked) {
    assert.equal(isBlockedHost(host), true, `Expected ${host} to be blocked`);
  }

  assert.equal(isBlockedHost('example.com'), false);
  assert.equal(isBlockedHost('browserleaks.com'), false);
  assert.equal(isBlockedHost('93.184.216.34'), false);
});

test('validateGatewayUrl upgrades http when HTTPS-only is enabled and rejects internal hosts', () => {
  const res = validateGatewayUrl('http://example.com/path', true);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.url.protocol, 'https:');
  }

  const ssrf = validateGatewayUrl('http://169.254.169.254/latest/meta-data/', true);
  assert.equal(ssrf.ok, false);
  if (!ssrf.ok) {
    assert.equal(ssrf.status, 403);
  }
});

test('stripIdentifyingHeaders removes proxy and client hint headers; buildOutboundHeaders matches profile UA', () => {
  const stripped = stripIdentifyingHeaders({
    'x-forwarded-for': '203.0.113.5',
    via: '1.1 proxy',
    'x-real-ip': '203.0.113.5',
    'sec-ch-ua': '"HostBrowser";v="99"',
    accept: 'text/html',
  });
  assert.equal(stripped['x-forwarded-for'], undefined);
  assert.equal(stripped['via'], undefined);
  assert.equal(stripped['x-real-ip'], undefined);
  assert.equal(stripped['sec-ch-ua'], undefined);
  assert.equal(stripped['accept'], 'text/html');

  const profile = DEFAULT_PROFILES[1]; // Linux Research (Firefox/Linux, referrerTrimming: 'none')
  const headers = buildOutboundHeaders(
    profile,
    new URL('https://example.com/test'),
    'https://other.example/secret?token=123'
  );
  assert.ok(headers['User-Agent'].includes('Firefox/'));
  assert.equal(headers['DNT'], '1');
  assert.equal(headers['Sec-GPC'], '1');
  assert.equal(headers['Referer'], undefined);
  assert.equal(headers['X-Forwarded-For'], undefined);
});

test('third-party cookie blocking permits same registrable domain and blocks third-party trackers', () => {
  assert.equal(shouldAllowCookie('sub.example.com', 'www.example.com', true), true);
  assert.equal(shouldAllowCookie('tracker.adnet.io', 'www.example.com', true), false);
  assert.equal(shouldAllowCookie('tracker.adnet.io', 'www.example.com', false), true);
});

test('HTML rewriter injects anti-fingerprint shim BEFORE page scripts and rewrites links/assets', () => {
  const profile = DEFAULT_PROFILES[0];
  const target = new URL('https://example.com/articles/index.html');
  const shim = generateAntiFingerprintShim(
    buildShimConfig(profile, target.toString(), 'example.com', 'salt-1')
  );

  const rawHtml = `<!doctype html><html><head><title>Demo</title><script src="/app.js"></script><meta http-equiv="Content-Security-Policy" content="default-src 'self'"></head><body><a href="/next">Next</a><img src="logo.png" /></body></html>`;
  const rewritten = rewriteHtmlDocument(rawHtml, target, profile.id, shim);

  const shimIdx = rewritten.indexOf('data-ghostsurf-shim="true"');
  const appScriptIdx = rewritten.indexOf('app.js');
  assert.ok(shimIdx > -1, 'Shim script must be injected');
  assert.ok(shimIdx < appScriptIdx, 'Shim script must run BEFORE page scripts');
  assert.equal(rewritten.includes('Content-Security-Policy'), false);
  assert.ok(rewritten.includes('/gateway?url=https%3A%2F%2Fexample.com%2Fnext'));
  assert.ok(rewritten.includes('/gateway?url=https%3A%2F%2Fexample.com%2Farticles%2Flogo.png'));

  const css = rewriteCssUrls(
    'body { background: url("/img/bg.png"); }',
    target,
    profile.id,
    'example.com'
  );
  assert.ok(css.includes('/gateway?url=https%3A%2F%2Fexample.com%2Fimg%2Fbg.png'));
});

test('proxy parser, deduplicator, and ranker sort working Elite lowest-latency proxies first', () => {
  assert.equal(parseProxyLine('127.0.0.1:8080', 'http', 'Test'), null);
  assert.equal(parseProxyLine('192.168.1.5:3128', 'http', 'Test'), null);

  const p1 = parseProxyLine('198.51.100.1:8080', 'http', 'A')!;
  const p2 = parseProxyLine('198.51.100.1:8080', 'http', 'B')!;
  const p3 = parseProxyLine('socks5://203.0.113.20:1080', 'http', 'C')!;
  assert.equal(p3.protocol, 'socks5');

  const deduped = deduplicateProxies([p1, p2, p3]);
  assert.equal(deduped.length, 2);

  deduped[0].status = 'working';
  deduped[0].anonymity = 'Anonymous';
  deduped[0].latencyMs = 90;

  deduped[1].status = 'working';
  deduped[1].anonymity = 'Elite';
  deduped[1].latencyMs = 150;

  const ranked = rankProxies(deduped, new Set());
  assert.equal(ranked[0].anonymity, 'Elite');
});
