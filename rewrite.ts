import * as cheerio from 'cheerio';
import { normalizeUrl, type Tier } from './engine';
import { bridgeScript, detectorScript } from './client-scripts';
import { signImage } from './net';

const AD_SELECTORS = [
  'ins.adsbygoogle', '[id^="div-gpt-ad"]', '[id^="google_ads"]', '[data-ad-slot]', '[data-ad-unit]',
  '.ad', '.ads', '.advert', '.advertisement', '.ad-container', '.ad-wrapper', '.banner-ad', '.sponsored-ad',
].join(',');

const YOUTUBE_EMBED = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\/[\w-]+/;

const READER_CSS = `body{font:17px/1.6 system-ui,sans-serif;max-width:720px;margin:0 auto;padding:16px;color:#1f2937;background:#fff;overflow-wrap:anywhere}
a{color:#1a56db}table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border:1px solid #ddd;padding:4px 8px}`;

export function rewriteHtml(html: string, pageUrl: string, tier: Tier, nonce: string): string {
  const $ = cheerio.load(html);
  const base = (() => {
    try { return new URL($('base[href]').attr('href') ?? '', pageUrl).href; } catch { return pageUrl; }
  })();
  const abs = (v?: string): string | null => {
    if (!v) return null;
    try {
      const u = new URL(v.trim(), base);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.replace(/^http:/, 'https:') : null;
    } catch { return null; }
  };

  $('script,noscript,template,base,meta[http-equiv],object,embed,applet,frame,frameset,portal,animate,set').remove();
  $('link').filter((_, el) => ($(el).attr('rel') ?? '').toLowerCase() !== 'stylesheet').remove();
  $(AD_SELECTORS).not('html,body').remove();

  $('iframe').each((_, el) => {
    const src = abs($(el).attr('src') ?? $(el).attr('data-src'));
    if (tier === 'jewish_full' && src && YOUTUBE_EMBED.test(src)) {
      $(el).attr('src', src).removeAttr('data-src').attr('referrerpolicy', 'strict-origin-when-cross-origin');
    } else $(el).remove();
  });

  $('*').each((_, el) => {
    if (!('attribs' in el)) return;
    for (const name of Object.keys(el.attribs)) {
      if (/^on|^data-kb|^(srcdoc|ping|formaction|autofocus|target|nonce|integrity|crossorigin|background)$/i.test(name))
        $(el).removeAttr(name);
    }
  });

  // Every link goes back through the filter.
  $('a,area').each((_, el) => {
    const $el = $(el);
    const raw = $el.attr('href') ?? $el.attr('xlink:href');
    $el.removeAttr('xlink:href');
    if (raw?.startsWith('#')) { $el.attr('href', raw); return; }
    const target = abs(raw);
    if (target && normalizeUrl(target))
      $el.attr('href', `/api/proxy?url=${encodeURIComponent(target)}`).attr('data-kb', target);
    else $el.removeAttr('href');
  });

  $('form').each((_, el) => {
    const $f = $(el);
    const get = ($f.attr('method') ?? 'get').toLowerCase() === 'get';
    const action = abs($f.attr('action') || pageUrl);
    $f.removeAttr('action');
    if (get && action) $f.attr('data-kb-action', action);
    else $f.find('button,input[type=submit]').attr('disabled', 'disabled');
  });
  $('input[type=image],input[type=file]').remove();

  if (tier === 'text_only') {
    $('img,svg,video,audio,picture,source,canvas,style,link').remove();
    $('*').removeAttr('style').removeAttr('class').removeAttr('bgcolor');
  } else {
    if (tier === 'shopping_filtered') $('video,audio,svg,canvas').remove();
    else $('svg image,svg foreignObject').remove();
    $('picture source').remove();

    $('link[href]').each((_, el) => {
      const href = abs($(el).attr('href'));
      if (href) $(el).attr('href', href); else $(el).remove();
    });

    $('img').each((_, el) => {
      const $img = $(el);
      const lazy = $img.attr('data-src') ?? $img.attr('data-lazy-src') ?? $img.attr('data-original');
      const src = abs(lazy ?? $img.attr('src'));
      $img.removeAttr('srcset').removeAttr('sizes').removeAttr('data-src').removeAttr('data-srcset');
      if (!src) { $img.remove(); return; }
      if (tier === 'shopping_filtered') {
        const sig = signImage(src);
        if (!sig) { $img.remove(); return; }
        const style = ($img.attr('style') ?? '').replace(/(^|;)\s*(-webkit-)?filter\s*:[^;]*/gi, '');
        $img.attr('src', `/api/proxy?img=${encodeURIComponent(src)}&sig=${sig}`)
          .attr('style', `${style};filter: blur(22px) !important`)
          .attr('data-kb-img', '1');
      } else $img.attr('src', src);
    });

    $('video[src],audio[src],source[src],video[poster]').each((_, el) => {
      for (const a of ['src', 'poster']) {
        const v = abs($(el).attr(a));
        if (v) $(el).attr(a, v); else $(el).removeAttr(a);
      }
      $(el).removeAttr('autoplay');
    });
  }

  $('meta[charset],meta[name=viewport]').remove();
  $('head').prepend('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">');
  if (tier === 'text_only') $('head').append(`<style>${READER_CSS}</style>`);
  $('body').append(`<script nonce="${nonce}">${bridgeScript(pageUrl, tier)}</script>`);
  if (tier === 'shopping_filtered') $('body').append(`<script nonce="${nonce}">${detectorScript(nonce)}</script>`);
  return $.html();
}

/** Browser-enforced second layer: even if the rewriter misses a tag, it cannot load. */
export function pageCsp(tier: Tier | 'system', nonce: string): string {
  const d: Record<string, string> = {
    'default-src': "'none'",
    'script-src': `'nonce-${nonce}'`,
    'style-src': "'unsafe-inline'",
    'img-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': "'self'",
    sandbox: 'allow-scripts allow-same-origin allow-forms allow-presentation',
  };
  if (tier === 'jewish_full') {
    d['style-src'] = "'unsafe-inline' https:";
    d['img-src'] = 'https: data:';
    d['font-src'] = 'https: data:';
    d['media-src'] = 'https:';
    d['frame-src'] = 'https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://youtube-nocookie.com';
  }
  if (tier === 'shopping_filtered') {
    d['style-src'] = "'unsafe-inline' https:";
    d['img-src'] = "'self'";
    d['font-src'] = 'https: data:';
    d['script-src'] = `'nonce-${nonce}' https://cdn.jsdelivr.net 'wasm-unsafe-eval'`;
    d['connect-src'] = 'https://cdn.jsdelivr.net';
  }
  return Object.entries(d).map(([k, v]) => `${k} ${v}`).join('; ');
}
