# GhostSurf — Privacy-Hardened Web Browser App

GhostSurf is a locally hosted, two-part **privacy-hardened browsing** application built with React, Tailwind CSS, and a Node.js (Express) local proxy gateway. It masks your IP from destination websites via auto-ranked free upstream proxies and hardens against browser fingerprinting using a pre-injected JavaScript shim and server-side header/cookie isolation.

> **Honesty & Limits Notice:** GhostSurf provides **privacy-hardened browsing**, **not Tor-grade anonymity**. Free public proxies are untrusted third parties operated by unknown hosts: they can log connection metadata and observe destination domains (via HTTP `CONNECT` / TLS SNI) even on HTTPS traffic. Never enter banking credentials, passwords, or sensitive personal data through free public proxies. Intended strictly for legitimate privacy research and anti-tracking defense.

---

## Quick Start (One Command)

Requires Node.js 22+ (free, open-source stack with zero paid APIs or services):

```bash
npm install && npm start
```

For development mode:

```bash
npm run dev
```

Then open **`http://localhost:3000`** in your browser. Startup is progressive and non-blocking: the browser shell renders immediately while the proxy engine aggregates and validates free relays in the background.

---

## Architecture

A normal web page inside a browser tab cannot reroute the host browser's network stack or spoof its TLS/IP origin. GhostSurf solves this with a local two-part architecture:

```text
+-----------------------------------------------------------------------+
|  Frontend: GhostSurf Browser Chrome (React + Tailwind CSS)            |
|  - Tabs, Back/Forward/Reload, Address Bar, Shortcuts (Ctrl+L/T/W)     |
|  - Sandboxed <iframe> viewport (opaque origin, no allow-same-origin)  |
|  - Settings & Profiles (localStorage + synced to local gateway)       |
|  - Proxy Engine Panel, One-Click Leak Test, Status Bar                |
+-----------------------------------+-----------------------------------+
                                    |  /gateway?url=...&profile=...
                                    v
+-----------------------------------------------------------------------+
|  Backend: Local Node.js / Express Privacy Gateway (port 3000)         |
|  - SSRF guard (blocks localhost, RFC1918, link-local, metadata IPs)   |
|  - Strips X-Forwarded-For, Via, X-Real-IP, host Sec-CH-UA headers     |
|  - Enforces HTTPS-only (default), Referrer trimming, DNT & Sec-GPC    |
|  - Per-profile tough-cookie jars + third-party cookie blocking        |
|  - Cheerio HTML/CSS rewriter injects anti-fingerprint shim FIRST      |
+-----------------------------------+-----------------------------------+
                                    |  HTTP / HTTPS CONNECT / SOCKS4 / SOCKS5
                                    v
+-----------------------------------------------------------------------+
|  Free Proxy Engine (Background Aggregator + 64-Worker Validator)      |
|  - Sources: GeoNode, ProxyScrape, TheSpeedX, monosans, proxifly       |
|  - Rejects transparent proxies that echo the host machine IP          |
|  - Auto-ranks Elite/Anonymous + lowest latency; auto-failover         |
|  - Cached last-good list + background re-validation every 4 minutes   |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
                         [ Destination Website ]
```

---

## Features & Protections

Every protection is independently toggleable, persisted per profile, and paired with plain-language explanations in **Settings**:

1. **Custom User-Agent & Platform Consistency**: Presets (`Chrome / Windows`, `Firefox / Linux`, `Safari / macOS`) plus custom free-text UA. Applied identically to server-side HTTP headers and client-side `navigator.userAgent`, `navigator.platform`, and `navigator.userAgentData`, with live consistency warnings and one-click alignment.
2. **Isolated Custom Profiles**: Create, switch, delete, and export/import profiles as JSON. Each profile maintains its own deterministic fingerprint seed, session salt, and server-side cookie jar.
3. **WebRTC Protection**: Stubs `RTCPeerConnection` (and vendor-prefixed variants) to prevent local LAN or public IP leaks via ICE candidates.
4. **Canvas Fingerprint Noise**: Injects deterministic per-profile and per-session pixel noise into `toDataURL`, `toBlob`, and `getImageData`.
5. **Audio Fingerprint Perturbation**: Subtly perturbs `AudioBuffer.getChannelData`, `AnalyserNode`, and `OfflineAudioContext` outputs.
6. **GPS / Geolocation Guard**: Deny geolocation permission or spoof custom latitude, longitude, and accuracy coordinates.
7. **Locale, Timezone, Screen & Headers**: Spoof IANA timezone (`Intl.DateTimeFormat` + `Date.getTimezoneOffset`), `navigator.language` / `Accept-Language`, standardized screen dimensions, referrer trimming (`Strip All` / `Origin Only` / `Full`), `DNT: 1`, `Sec-GPC: 1`, HTTPS-only upgrades, and third-party cookie blocking.
8. **One-Click Leak Test**: Runs a sandboxed probe inside the real gateway shim to verify exit IP, WebRTC candidates, Canvas & Audio SHA-256 hashes (with cross-profile/session comparison log), Geolocation, and HTTP-vs-JS User-Agent parity, plus direct links to `browserleaks.com`.
9. **Direct Mode Warning**: Browsing without an upstream proxy remains available and displays a prominent warning banner so you always know when your host IP is exposed.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+L` / `Cmd+L` | Focus and select address bar |
| `Ctrl+T` / `Cmd+T` | Open a new tab |
| `Ctrl+W` / `Cmd+W` | Close the current tab |
| `Alt+Left` / `Alt+Right` | Navigate Back / Forward in active tab |

---

## Known Limitations

- **Not Tor-grade anonymity**: A single upstream proxy can correlate incoming and outgoing traffic and sees destination domains via `CONNECT` / SNI. For strong anonymity against network adversaries, use the Tor Browser.
- **Free proxy reliability**: Publicly listed proxies go offline frequently and vary in speed. GhostSurf automatically tests, ranks, caches, and fails over, and lets you add your own custom HTTP/HTTPS/SOCKS4/SOCKS5 relay.
- **Complex SPA compatibility**: Heavy single-page apps relying on Service Workers, WebSockets, strict same-origin storage, or dynamic script URL construction may partially break inside a rewritten sandboxed iframe.
- **Host browser TLS / DNS**: All page traffic goes through the local Node.js gateway, so the host browser only talks to `localhost:3000`. In Direct Mode, DNS resolution happens on the local host; with an active HTTP/SOCKS5 proxy, the upstream proxy resolves destination hostnames.

---

## Running Tests

```bash
npx tsx --test src/shared/privacy.test.ts src/server/gateway.test.ts
```

## Responsible Use

GhostSurf is built for legitimate personal privacy, tracker reduction, and fingerprint-resistance education. Do not use this tool for unauthorized access, scraping that violates terms of service, or any unlawful activity.
