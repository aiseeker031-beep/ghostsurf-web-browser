import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignConsistentSettings,
  calculateProtectionScore,
  checkFingerprintConsistency,
  createDefaultSettings,
  normalizeTargetUrl,
  resolveEffectiveUserAgent,
  UA_PRESETS,
  validateProfileImport,
} from './privacy.ts';

test('presets resolve matching User-Agent and produce zero consistency warnings', () => {
  for (const presetId of ['chrome-win', 'firefox-linux', 'safari-mac'] as const) {
    const settings = createDefaultSettings(presetId);
    assert.equal(resolveEffectiveUserAgent(settings), UA_PRESETS[presetId].userAgent);
    const issues = checkFingerprintConsistency(settings);
    assert.equal(issues.length, 0, `Preset ${presetId} should have no consistency warnings`);
  }
});

test('consistency checker catches mismatched UA/platform and locale/timezone and auto-aligns them', () => {
  const settings = createDefaultSettings('safari-mac');
  settings.platform = 'Win32';
  settings.language = 'ja-JP';
  settings.timezone = 'America/New_York';

  const issues = checkFingerprintConsistency(settings);
  assert.ok(issues.some((i) => i.id === 'ua-platform-mismatch'));
  assert.ok(issues.some((i) => i.id === 'lang-tz-jp'));

  const aligned = alignConsistentSettings(settings);
  assert.equal(aligned.platform, 'MacIntel');
  assert.equal(checkFingerprintConsistency(aligned).length, 0);
});

test('protection score reflects Direct Mode vs Proxied Mode and toggled protections', () => {
  const settings = createDefaultSettings('chrome-win');
  const directScore = calculateProtectionScore(settings, { mode: 'direct', activeProxy: null });
  const proxiedScore = calculateProtectionScore(settings, {
    mode: 'proxy',
    activeProxy: {
      id: 'http://198.51.100.10:8080',
      ip: '198.51.100.10',
      port: 8080,
      protocol: 'http',
      country: 'DE',
      latencyMs: 120,
      anonymity: 'Elite',
      source: 'Test',
      status: 'working',
      lastChecked: new Date().toISOString(),
    },
  });

  assert.equal(proxiedScore.score, 100);
  assert.equal(proxiedScore.grade, 'Hardened');
  assert.ok(directScore.score < proxiedScore.score);
  assert.ok(directScore.warnings.some((w) => w.includes('Direct Mode')));

  settings.webrtcProtection = false;
  settings.canvasProtection = false;
  settings.audioProtection = false;
  settings.gps.mode = 'off';
  const weakened = calculateProtectionScore(settings, { mode: 'direct', activeProxy: null });
  assert.ok(weakened.score < 50);
  assert.equal(weakened.grade, 'Exposed');
});

test('normalizeTargetUrl upgrades http to https in HTTPS-only mode and blocks dangerous schemes', () => {
  const upgraded = normalizeTargetUrl('http://example.com/test', true);
  assert.equal(upgraded.ok, true);
  if (upgraded.ok) {
    assert.equal(upgraded.url, 'https://example.com/test');
  }

  const allowedHttp = normalizeTargetUrl('http://example.com/test', false);
  assert.equal(allowedHttp.ok, true);
  if (allowedHttp.ok) {
    assert.equal(allowedHttp.url, 'http://example.com/test');
  }

  const search = normalizeTargetUrl('privacy browser test', true);
  assert.equal(search.ok, true);
  if (search.ok) {
    assert.ok(search.url.startsWith('https://html.duckduckgo.com/html/?q='));
  }

  const xss = normalizeTargetUrl('javascript:alert(1)', true);
  assert.equal(xss.ok, false);
});

test('validateProfileImport rejects malformed input and sanitizes valid profile JSON', () => {
  assert.equal(validateProfileImport(null).ok, false);
  assert.equal(validateProfileImport({ name: '' }).ok, false);

  const valid = validateProfileImport({
    name: 'Research Profile',
    settings: {
      userAgentPreset: 'firefox-linux',
      webrtcProtection: true,
      gps: { mode: 'spoof', latitude: 47.3769, longitude: 8.5417, accuracy: 20 },
    },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.profiles.length, 1);
    assert.equal(valid.profiles[0].name, 'Research Profile');
    assert.equal(valid.profiles[0].settings.gps.mode, 'spoof');
  }
});
