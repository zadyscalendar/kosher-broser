import { randomBytes } from 'node:crypto';
import * as cheerio from 'cheerio';
import { evaluate, findBlockedWord, type Rules } from '@/lib/engine';
import { BlockedRedirect, decodeHtml, readLimited, safeFetch, verifyImage } from '@/lib/net';
import { pageCsp, rewriteHtml } from '@/lib/rewrite';
import { getRules } from '@/lib/rules';
import { bankScreen, blockedScreen, esc, pdfCsp, pdfScreen, screen } from '@/lib/screens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function html(body: string, csp: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': csp,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function image(url: string, sig: string) {
  if (!verifyImage(url, sig)) return new Response(null, { status: 403 });
  try {
    const { res } = await safeFetch(url, () => true, 'image/avif,image/webp,image/*');
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !/^image\/(jpeg|png|webp|gif|avif)/i.test(type)) return new Response(null, { status: 404 });
    const bytes = await readLimited(res, 4_000_000);
    return new Response(bytes as BodyInit, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const img = params.get('img');
  if (img) return image(img, params.get('sig') ?? '');

  const nonce = randomBytes(16).toString('base64');
  const system = pageCsp('system', nonce);
  const input = params.get('url') ?? '';

  let rules: Rules;
  try {
    rules = await getRules();
  } catch {
    if (params.has('check')) return Response.json({ allowed: false, url: input, reason: 'Filter rules unavailable' }, { status: 503 });
    return html(blockedScreen(input, 'Filter rules could not be loaded, so everything is blocked', nonce), system, 503);
  }

  const verdict = evaluate(input, rules);
  if (params.has('check')) return Response.json(verdict, { headers: { 'Cache-Control': 'no-store' } });
  if (!verdict.allowed) return html(blockedScreen(verdict.url, verdict.reason, nonce), system, 403);
  if (verdict.tier === 'banking_untouchable') return html(bankScreen(verdict.url, nonce), system);

  try {
    const { res, url } = await safeFetch(verdict.url, (next) => {
      const v = evaluate(next, rules);
      return v.allowed && v.tier !== 'banking_untouchable';
    });
    const final = evaluate(url, rules);
    if (!final.allowed) return html(blockedScreen(url, final.reason, nonce), system, 403);
    const { tier, scanText } = final;
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    const isPdf = type.includes('application/pdf') ||
      (type.includes('octet-stream') && new URL(url).pathname.toLowerCase().endsWith('.pdf'));

    if (!res.ok) {
      return html(screen('Unavailable', `<h1>Site unavailable</h1><p>The site answered with error ${res.status}. Some sites refuse requests from servers.</p>`, url, nonce), system, 502);
    }

    if (isPdf) {
      // PDF text cannot be scanned here, so unlisted sites may not serve PDFs.
      if (scanText) return html(blockedScreen(url, 'PDFs are allowed only from approved sites', nonce), system, 403);
      if (params.has('raw')) {
        // Streamed, so large files are not cut off by the function response limit.
        return new Response(res.body, {
          headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      await res.body?.cancel();
      return html(pdfScreen(url, nonce), pdfCsp(nonce));
    }

    if (!/text\/html|application\/xhtml|text\/plain/.test(type)) {
      await res.body?.cancel();
      return html(blockedScreen(url, 'This file type cannot be opened or downloaded', nonce), system, 415);
    }

    let source = decodeHtml(await readLimited(res, 4_000_000), type);
    if (type.includes('text/plain')) source = `<html><head><title>Text</title></head><body><pre style="white-space:pre-wrap">${esc(source)}</pre></body></html>`;

    if (scanText) {
      const $ = cheerio.load(source);
      $('script,style,noscript').remove();
      const word = findBlockedWord($.root().text(), rules.blockedWords);
      if (word) return html(blockedScreen(url, `Page contains a blocked word: "${word}"`, nonce), system, 403);
    }

    return html(rewriteHtml(source, url, tier, nonce), pageCsp(tier, nonce));
  } catch (err) {
    if (err instanceof BlockedRedirect) {
      const v = evaluate(err.url, rules);
      if (v.allowed && v.tier === 'banking_untouchable') return html(bankScreen(v.url, nonce), system);
      return html(blockedScreen(err.url, 'The site redirected to an address that is not approved', nonce), system, 403);
    }
    return html(screen('Error', '<h1>Could not load page</h1><p>The site did not respond, refused the request, or the page is too large.</p>', verdict.url, nonce), system, 502);
  }
}
