import * as cheerio from 'cheerio';

export function buildGatewayHref(
  rawUrl: string,
  baseUrl: URL,
  profileId: string,
  topSiteHost: string
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('#') ||
    /^javascript:/i.test(trimmed) ||
    /^mailto:/i.test(trimmed) ||
    /^tel:/i.test(trimmed) ||
    /^data:/i.test(trimmed) ||
    /^blob:/i.test(trimmed) ||
    trimmed.startsWith('/gateway?')
  ) {
    return null;
  }

  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return `/gateway?url=${encodeURIComponent(resolved.toString())}&profile=${encodeURIComponent(
      profileId
    )}&site=${encodeURIComponent(topSiteHost)}`;
  } catch {
    return null;
  }
}

export function rewriteCssUrls(
  cssText: string,
  baseUrl: URL,
  profileId: string,
  topSiteHost: string
): string {
  return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote, rawUrl) => {
    const rewritten = buildGatewayHref(rawUrl, baseUrl, profileId, topSiteHost);
    if (!rewritten) return match;
    return `url(${quote || '"'}${rewritten}${quote || '"'})`;
  });
}

function rewriteSrcset(
  srcset: string,
  baseUrl: URL,
  profileId: string,
  topSiteHost: string
): string {
  return srcset
    .split(',')
    .map((entry) => {
      const parts = entry.trim().split(/\s+/);
      if (parts.length === 0 || !parts[0]) return entry;
      const rewritten = buildGatewayHref(parts[0], baseUrl, profileId, topSiteHost);
      if (!rewritten) return entry;
      return [rewritten, ...parts.slice(1)].join(' ');
    })
    .join(', ');
}

export function rewriteHtmlDocument(
  html: string,
  targetUrl: URL,
  profileId: string,
  shimScript: string
): string {
  const $ = cheerio.load(html);
  const topSiteHost = targetUrl.hostname;

  // Strip restrictive CSP or frame-blocking meta tags so the shim and iframe work
  $('meta[http-equiv]').each((_, el) => {
    const eq = ($(el).attr('http-equiv') || '').toLowerCase();
    if (eq === 'content-security-policy' || eq === 'x-frame-options' || eq === 'refresh') {
      $(el).remove();
    }
  });

  // Remove <base> tags after using them to resolve links
  const baseHref = $('base[href]').first().attr('href');
  let effectiveBase = targetUrl;
  if (baseHref) {
    try {
      effectiveBase = new URL(baseHref, targetUrl);
    } catch {
      effectiveBase = targetUrl;
    }
    $('base').remove();
  }

  // Strip subresource integrity hashes because proxied scripts/styles may be rewritten
  $('[integrity]').removeAttr('integrity');

  // Rewrite links
  $('a[href], area[href]').each((_, el) => {
    const raw = $(el).attr('href');
    if (!raw) return;
    const rewritten = buildGatewayHref(raw, effectiveBase, profileId, topSiteHost);
    if (rewritten) {
      try {
        const absolute = new URL(raw, effectiveBase).toString();
        $(el).attr('data-gs-href', absolute);
      } catch {
        // ignore
      }
      $(el).attr('href', rewritten);
      // Keep navigation inside the sandboxed browser iframe rather than escaping to _top/_blank
      const target = ($(el).attr('target') || '').toLowerCase();
      if (target === '_blank' || target === '_top' || target === '_parent') {
        $(el).attr('target', '_self');
      }
    }
  });

  // Rewrite forms
  $('form').each((_, el) => {
    const rawAction = $(el).attr('action') || targetUrl.toString();
    const rewritten = buildGatewayHref(rawAction, effectiveBase, profileId, topSiteHost);
    if (rewritten) {
      $(el).attr('action', rewritten);
    }
    const method = ($(el).attr('method') || 'get').toLowerCase();
    if (method === 'get') {
      // For GET forms, browser strips query string from action unless hidden fields are present.
      // Convert action into /gateway with hidden __gs_url, __gs_profile, __gs_site params!
      try {
        const resolvedAction = new URL(rawAction, effectiveBase).toString();
        $(el).attr('action', '/gateway');
        $(el).prepend(
          `<input type="hidden" name="__gs_url" value="${resolvedAction.replace(/"/g, '&quot;')}" />` +
            `<input type="hidden" name="__gs_profile" value="${profileId.replace(/"/g, '&quot;')}" />` +
            `<input type="hidden" name="__gs_site" value="${topSiteHost.replace(/"/g, '&quot;')}" />`
        );
      } catch {
        // ignore
      }
    }
  });

  // Rewrite resource attributes
  const attrPairs: Array<[string, string]> = [
    ['img[src]', 'src'],
    ['script[src]', 'src'],
    ['iframe[src]', 'src'],
    ['source[src]', 'src'],
    ['video[src]', 'src'],
    ['video[poster]', 'poster'],
    ['audio[src]', 'src'],
    ['embed[src]', 'src'],
    ['link[href]', 'href'],
  ];

  for (const [selector, attr] of attrPairs) {
    $(selector).each((_, el) => {
      const raw = $(el).attr(attr);
      if (!raw) return;
      const rewritten = buildGatewayHref(raw, effectiveBase, profileId, topSiteHost);
      if (rewritten) {
        $(el).attr(attr, rewritten);
      }
    });
  }

  // Rewrite srcset attributes
  $('[srcset]').each((_, el) => {
    const raw = $(el).attr('srcset');
    if (!raw) return;
    $(el).attr('srcset', rewriteSrcset(raw, effectiveBase, profileId, topSiteHost));
  });

  // Rewrite inline style blocks and style attributes
  $('style').each((_, el) => {
    const css = $(el).html();
    if (css) {
      $(el).html(rewriteCssUrls(css, effectiveBase, profileId, topSiteHost));
    }
  });

  $('[style]').each((_, el) => {
    const style = $(el).attr('style');
    if (style && style.includes('url(')) {
      $(el).attr('style', rewriteCssUrls(style, effectiveBase, profileId, topSiteHost));
    }
  });

  // Inject the anti-fingerprinting shim as the VERY FIRST script inside <head>
  const shimTag = `<script data-ghostsurf-shim="true">${shimScript}</script>`;
  if ($('head').length > 0) {
    $('head').prepend(shimTag);
  } else if ($('html').length > 0) {
    $('html').prepend(`<head>${shimTag}</head>`);
  } else {
    return `<!doctype html><html><head>${shimTag}</head><body>${$.html()}</body></html>`;
  }

  return $.html();
}
