import type { PrivacyProfile } from '../shared/types.ts';
import {
  inferUaCharacteristics,
  resolveEffectiveUserAgent,
} from '../shared/privacy.ts';
import { escapeInlineScriptJson } from './security.ts';

export interface ShimRuntimeConfig {
  profileId: string;
  seed: string;
  sessionSalt: string;
  targetUrl: string;
  topSite: string;
  userAgent: string;
  platform: string;
  vendor: string;
  browserFamily: string;
  osFamily: string;
  webrtcProtection: boolean;
  canvasProtection: boolean;
  audioProtection: boolean;
  gps: {
    mode: 'off' | 'deny' | 'spoof';
    latitude: number;
    longitude: number;
    accuracy: number;
  };
  timezoneSpoofing: boolean;
  timezone: string;
  languageSpoofing: boolean;
  language: string;
  screen: {
    enabled: boolean;
    width: number;
    height: number;
  };
  sendDnt: boolean;
  sendGpc: boolean;
}

export function buildShimConfig(
  profile: PrivacyProfile,
  targetUrl: string,
  topSite: string,
  sessionSalt: string
): ShimRuntimeConfig {
  const { settings } = profile;
  const userAgent = resolveEffectiveUserAgent(settings);
  const inferred = inferUaCharacteristics(userAgent);

  return {
    profileId: profile.id,
    seed: profile.seed,
    sessionSalt,
    targetUrl,
    topSite,
    userAgent,
    platform: settings.platform || inferred.expectedPlatform,
    vendor: inferred.vendor,
    browserFamily: inferred.browserFamily,
    osFamily: inferred.osFamily,
    webrtcProtection: settings.webrtcProtection,
    canvasProtection: settings.canvasProtection,
    audioProtection: settings.audioProtection,
    gps: settings.gps,
    timezoneSpoofing: settings.timezoneSpoofing,
    timezone: settings.timezone,
    languageSpoofing: settings.languageSpoofing,
    language: settings.language,
    screen: settings.screen,
    sendDnt: settings.sendDnt,
    sendGpc: settings.sendGpc,
  };
}

/**
 * Generates an inline anti-fingerprinting shim script that MUST be injected
 * as the first <script> inside <head> BEFORE any page scripts execute.
 */
export function generateAntiFingerprintShim(config: ShimRuntimeConfig): string {
  const serialized = escapeInlineScriptJson(config);

  return `(function(){
  'use strict';
  if (window.__GHOSTSURF_SHIM_INSTALLED__) return;
  Object.defineProperty(window, '__GHOSTSURF_SHIM_INSTALLED__', { value: true, configurable: false });

  var CFG = ${serialized};

  // --- Deterministic PRNG (FNV-1a hash + Mulberry32) seeded by profile + session ---
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makePrng(seedStr) {
    var a = hashSeed(seedStr);
    return function() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var SESSION_SEED = CFG.seed + '::' + CFG.sessionSalt;

  function defineProp(obj, prop, getter) {
    try {
      Object.defineProperty(obj, prop, {
        get: getter,
        configurable: true,
        enumerable: true
      });
    } catch (_) {}
  }

  // --- 1. Navigator UA, Platform, Vendor, Language, DNT, GPC, Client Hints ---
  try {
    var navProto = Object.getPrototypeOf(navigator) || Navigator.prototype;
    defineProp(navProto, 'userAgent', function() { return CFG.userAgent; });
    defineProp(navProto, 'appVersion', function() {
      return CFG.userAgent.indexOf('Mozilla/') === 0 ? CFG.userAgent.slice(8) : CFG.userAgent;
    });
    defineProp(navProto, 'platform', function() { return CFG.platform; });
    defineProp(navProto, 'vendor', function() { return CFG.vendor; });

    if (CFG.languageSpoofing && CFG.language) {
      var primaryLang = CFG.language.split('-')[0] || 'en';
      var langs = primaryLang === CFG.language ? [CFG.language] : [CFG.language, primaryLang];
      defineProp(navProto, 'language', function() { return CFG.language; });
      defineProp(navProto, 'languages', function() { return Object.freeze(langs.slice()); });
    }

    if (CFG.sendDnt) {
      defineProp(navProto, 'doNotTrack', function() { return '1'; });
    }
    if (CFG.sendGpc) {
      defineProp(navProto, 'globalPrivacyControl', function() { return true; });
    }

    // Consistent Client Hints (navigator.userAgentData)
    var osName = CFG.osFamily === 'windows' ? 'Windows' : CFG.osFamily === 'macos' ? 'macOS' : 'Linux';
    if (CFG.browserFamily === 'chrome') {
      var brands = [
        { brand: 'Google Chrome', version: '131' },
        { brand: 'Chromium', version: '131' },
        { brand: 'Not_A Brand', version: '24' }
      ];
      var uaData = {
        brands: brands,
        mobile: false,
        platform: osName,
        getHighEntropyValues: function(hints) {
          var res = { brands: brands, mobile: false, platform: osName };
          if (Array.isArray(hints)) {
            if (hints.indexOf('platformVersion') !== -1) res.platformVersion = osName === 'Windows' ? '15.0.0' : '6.5.0';
            if (hints.indexOf('architecture') !== -1) res.architecture = 'x86';
            if (hints.indexOf('bitness') !== -1) res.bitness = '64';
            if (hints.indexOf('model') !== -1) res.model = '';
            if (hints.indexOf('uaFullVersion') !== -1) res.uaFullVersion = '131.0.6778.86';
            if (hints.indexOf('fullVersionList') !== -1) {
              res.fullVersionList = brands.map(function(b){ return { brand: b.brand, version: b.version + '.0.0.0' }; });
            }
          }
          return Promise.resolve(res);
        },
        toJSON: function() { return { brands: brands, mobile: false, platform: osName }; }
      };
      defineProp(navProto, 'userAgentData', function() { return uaData; });
    } else {
      // Firefox & Safari do not expose navigator.userAgentData
      defineProp(navProto, 'userAgentData', function() { return undefined; });
    }

    // Hardware fingerprint clamping (consistent common values)
    defineProp(navProto, 'hardwareConcurrency', function() { return 8; });
    if ('deviceMemory' in navProto) {
      defineProp(navProto, 'deviceMemory', function() { return CFG.browserFamily === 'chrome' ? 8 : undefined; });
    }
  } catch (_) {}

  // --- 2. WebRTC Leak Protection ---
  if (CFG.webrtcProtection) {
    try {
      var BlockedRTCPeerConnection = function() {
        var listeners = {};
        var pc = {
          iceGatheringState: 'complete',
          iceConnectionState: 'closed',
          signalingState: 'closed',
          connectionState: 'closed',
          localDescription: null,
          remoteDescription: null,
          onicecandidate: null,
          createDataChannel: function() {
            return { close: function(){}, send: function(){}, readyState: 'closed' };
          },
          createOffer: function() {
            return Promise.resolve({ type: 'offer', sdp: 'v=0\\r\\no=- 0 2 IN IP4 0.0.0.0\\r\\ns=-\\r\\nt=0 0\\r\\n' });
          },
          createAnswer: function() {
            return Promise.resolve({ type: 'answer', sdp: 'v=0\\r\\no=- 0 2 IN IP4 0.0.0.0\\r\\ns=-\\r\\nt=0 0\\r\\n' });
          },
          setLocalDescription: function(desc) {
            pc.localDescription = desc || null;
            setTimeout(function() {
              if (typeof pc.onicecandidate === 'function') {
                pc.onicecandidate({ candidate: null });
              }
              if (listeners.icecandidate) {
                listeners.icecandidate.forEach(function(fn){ fn({ candidate: null }); });
              }
            }, 10);
            return Promise.resolve();
          },
          setRemoteDescription: function() { return Promise.resolve(); },
          addIceCandidate: function() { return Promise.resolve(); },
          getStats: function() { return Promise.resolve(new Map()); },
          close: function() {},
          addEventListener: function(type, fn) {
            listeners[type] = listeners[type] || [];
            listeners[type].push(fn);
          },
          removeEventListener: function(type, fn) {
            if (!listeners[type]) return;
            listeners[type] = listeners[type].filter(function(f){ return f !== fn; });
          }
        };
        return pc;
      };
      BlockedRTCPeerConnection.__ghostsurfBlocked = true;

      ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection'].forEach(function(name) {
        try {
          Object.defineProperty(window, name, {
            value: BlockedRTCPeerConnection,
            configurable: true,
            writable: true
          });
        } catch (_) {}
      });

      if (navigator.mediaDevices) {
        try {
          navigator.mediaDevices.enumerateDevices = function() { return Promise.resolve([]); };
        } catch (_) {}
      }
    } catch (_) {}
  }

  // --- 3. Canvas Fingerprint Protection (Deterministic Per-Profile/Session Noise) ---
  if (CFG.canvasProtection) {
    try {
      var origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
      var origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      var origToBlob = HTMLCanvasElement.prototype.toBlob;

      function perturbImageData(imgData, salt) {
        if (!imgData || !imgData.data || imgData.data.length < 16) return imgData;
        var rng = makePrng(SESSION_SEED + '::canvas::' + salt + '::' + imgData.width + 'x' + imgData.height);
        var data = imgData.data;
        var stride = Math.max(4, Math.floor(data.length / 96) * 4);
        for (var i = 0; i < data.length - 4; i += stride) {
          // Only nudge visible pixels gently (+1 or -1) so visual appearance stays intact
          if (data[i + 3] > 0) {
            var delta = rng() > 0.5 ? 1 : -1;
            var channel = Math.floor(rng() * 3);
            var idx = i + channel;
            data[idx] = Math.max(0, Math.min(255, data[idx] + delta));
          }
        }
        return imgData;
      }

      CanvasRenderingContext2D.prototype.getImageData = function(sx, sy, sw, sh) {
        var result = origGetImageData.apply(this, arguments);
        return perturbImageData(result, 'gid');
      };

      function cloneWithNoise(canvas, salt) {
        var w = canvas.width;
        var h = canvas.height;
        if (!w || !h) return canvas;
        var clone = document.createElement('canvas');
        clone.width = w;
        clone.height = h;
        var ctx = clone.getContext('2d');
        if (!ctx) return canvas;
        ctx.drawImage(canvas, 0, 0);
        try {
          var img = origGetImageData.call(ctx, 0, 0, w, h);
          perturbImageData(img, salt);
          ctx.putImageData(img, 0, 0);
        } catch (_) {
          return canvas;
        }
        return clone;
      }

      HTMLCanvasElement.prototype.toDataURL = function() {
        var noisy = cloneWithNoise(this, 'url');
        return origToDataURL.apply(noisy, arguments);
      };

      HTMLCanvasElement.prototype.toBlob = function() {
        var noisy = cloneWithNoise(this, 'blob');
        return origToBlob.apply(noisy, arguments);
      };
    } catch (_) {}
  }

  // --- 4. Audio Fingerprint Protection (AudioBuffer / AnalyserNode / OfflineAudioContext) ---
  if (CFG.audioProtection) {
    try {
      var origGetChannelData = AudioBuffer.prototype.getChannelData;
      var perturbedBuffers = new WeakSet();

      AudioBuffer.prototype.getChannelData = function(channel) {
        var data = origGetChannelData.apply(this, arguments);
        if (!perturbedBuffers.has(this)) {
          perturbedBuffers.add(this);
          var rng = makePrng(SESSION_SEED + '::audio::' + this.length + '::' + channel);
          var step = Math.max(1, Math.floor(data.length / 256));
          for (var i = 0; i < data.length; i += step) {
            data[i] = data[i] + (rng() - 0.5) * 0.0001;
          }
        }
        return data;
      };

      if (window.AnalyserNode) {
        var origFloatFreq = AnalyserNode.prototype.getFloatFrequencyData;
        AnalyserNode.prototype.getFloatFrequencyData = function(arr) {
          origFloatFreq.apply(this, arguments);
          var rng = makePrng(SESSION_SEED + '::analyser-ff::' + arr.length);
          for (var i = 0; i < arr.length; i += 8) {
            arr[i] += (rng() - 0.5) * 0.05;
          }
        };
        var origByteFreq = AnalyserNode.prototype.getByteFrequencyData;
        AnalyserNode.prototype.getByteFrequencyData = function(arr) {
          origByteFreq.apply(this, arguments);
          var rng = makePrng(SESSION_SEED + '::analyser-bf::' + arr.length);
          for (var i = 0; i < arr.length; i += 16) {
            if (arr[i] > 1 && arr[i] < 254) {
              arr[i] += rng() > 0.5 ? 1 : -1;
            }
          }
        };
      }
    } catch (_) {}
  }

  // --- 5. Geolocation / GPS Guard (Deny or Spoof) ---
  if (CFG.gps && CFG.gps.mode !== 'off') {
    try {
      var geoMock = {
        getCurrentPosition: function(success, error) {
          if (CFG.gps.mode === 'deny') {
            if (typeof error === 'function') {
              setTimeout(function() {
                error({ code: 1, message: 'User denied Geolocation (GhostSurf Guard)', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
              }, 5);
            }
            return;
          }
          if (typeof success === 'function') {
            setTimeout(function() {
              success({
                coords: {
                  latitude: CFG.gps.latitude,
                  longitude: CFG.gps.longitude,
                  accuracy: CFG.gps.accuracy,
                  altitude: null,
                  altitudeAccuracy: null,
                  heading: null,
                  speed: null
                },
                timestamp: Date.now()
              });
            }, 5);
          }
        },
        watchPosition: function(success, error) {
          geoMock.getCurrentPosition(success, error);
          return 1;
        },
        clearWatch: function() {}
      };
      var navProtoGeo = Object.getPrototypeOf(navigator) || Navigator.prototype;
      defineProp(navProtoGeo, 'geolocation', function() { return geoMock; });
    } catch (_) {}
  }

  // --- 6. Timezone Spoofing ---
  if (CFG.timezoneSpoofing && CFG.timezone) {
    try {
      var origResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
      Intl.DateTimeFormat.prototype.resolvedOptions = function() {
        var opts = origResolvedOptions.apply(this, arguments);
        opts.timeZone = CFG.timezone;
        if (CFG.languageSpoofing && CFG.language) {
          opts.locale = CFG.language;
        }
        return opts;
      };

      // Compute real UTC offset for target IANA timezone dynamically
      function getOffsetMinutesForZone(date, tz) {
        try {
          var dtf = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            hour12: false,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          });
          var parts = dtf.formatToParts(date);
          var map = {};
          for (var i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
          var hour = map.hour === '24' ? '00' : map.hour;
          var asUtc = Date.UTC(
            Number(map.year),
            Number(map.month) - 1,
            Number(map.day),
            Number(hour),
            Number(map.minute),
            Number(map.second)
          );
          return Math.round((date.getTime() - asUtc) / 60000);
        } catch (_) {
          return 0;
        }
      }

      Date.prototype.getTimezoneOffset = function() {
        return getOffsetMinutesForZone(this, CFG.timezone);
      };
    } catch (_) {}
  }

  // --- 7. Screen Resolution Spoofing ---
  if (CFG.screen && CFG.screen.enabled) {
    try {
      var screenProto = Object.getPrototypeOf(window.screen) || Screen.prototype;
      var sw = CFG.screen.width;
      var sh = CFG.screen.height;
      defineProp(screenProto, 'width', function() { return sw; });
      defineProp(screenProto, 'height', function() { return sh; });
      defineProp(screenProto, 'availWidth', function() { return sw; });
      defineProp(screenProto, 'availHeight', function() { return Math.max(200, sh - 40); });
      defineProp(screenProto, 'colorDepth', function() { return 24; });
      defineProp(screenProto, 'pixelDepth', function() { return 24; });
      defineProp(window, 'devicePixelRatio', function() {
        return CFG.osFamily === 'macos' ? 2 : 1;
      });
    } catch (_) {}
  }

  // --- 8. Safe Virtualized Storage for Opaque Sandboxed Origin ---
  function installSafeStorage(name) {
    try {
      var _test = window[name];
      _test.getItem('__gs');
    } catch (_) {
      var store = Object.create(null);
      var mem = {
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        setItem: function(k, v) { store[String(k)] = String(v); },
        removeItem: function(k) { delete store[String(k)]; },
        clear: function() { store = Object.create(null); },
        key: function(i) { return Object.keys(store)[i] || null; },
        get length() { return Object.keys(store).length; }
      };
      try {
        Object.defineProperty(window, name, { value: mem, configurable: true });
      } catch (__) {}
    }
  }
  installSafeStorage('localStorage');
  installSafeStorage('sessionStorage');

  // --- 9. Keep Dynamic Fetch / XHR / Navigation Inside Gateway ---
  function wrapGatewayUrl(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    if (raw.indexOf('/gateway?') === 0 || raw.indexOf('/gateway-probe') === 0 || raw.indexOf('/api/') === 0) return raw;
    if (/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(raw)) return raw;
    try {
      var resolved = new URL(raw, CFG.targetUrl).toString();
      if (!/^https?:/i.test(resolved)) return raw;
      return '/gateway?url=' + encodeURIComponent(resolved) +
        '&profile=' + encodeURIComponent(CFG.profileId) +
        '&site=' + encodeURIComponent(CFG.topSite);
    } catch (_) {
      return raw;
    }
  }

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      if (typeof input === 'string') {
        return origFetch(wrapGatewayUrl(input), init);
      }
      if (input && typeof input.url === 'string') {
        var nextUrl = wrapGatewayUrl(input.url);
        if (nextUrl !== input.url) {
          return origFetch(new Request(nextUrl, input), init);
        }
      }
      return origFetch(input, init);
    };
  }

  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    var origXhrOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === 'string') {
        args[1] = wrapGatewayUrl(url);
      }
      return origXhrOpen.apply(this, args);
    };
  }

  // Notify parent browser chrome about page title and link clicks
  window.addEventListener('DOMContentLoaded', function() {
    try {
      window.parent.postMessage({
        type: 'ghostsurf:page-meta',
        title: document.title || CFG.targetUrl,
        url: CFG.targetUrl
      }, '*');
    } catch (_) {}
  });

  document.addEventListener('click', function(ev) {
    var el = ev.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el || !el.getAttribute) return;
    var rawTarget = el.getAttribute('data-gs-href');
    if (rawTarget) {
      try {
        window.parent.postMessage({
          type: 'ghostsurf:nav-intent',
          url: rawTarget
        }, '*');
      } catch (_) {}
    }
  }, true);
})();`;
}
