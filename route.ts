import * as cheerio from 'cheerio';
import { evaluate, findBlockedWord } from '@/lib/engine';
import { decodeHtml, readLimited, safeFetch } from '@/lib/net';
import { getRules } from '@/lib/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function target(href: string): string | null {
  try {
    const u = new URL(href, 'https://duckduckgo.com');
    if (u.hostname.endsWith('duckduckgo.com')) return u.searchParams.get('uddg');
    return u.href;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 300);
  if (!q) return Response.json({ results: [] });
  try {
    const rules = await getRules();
    const word = findBlockedWord(q, rules.blockedWords);
    if (word) return Response.json({ blocked: `Search contains a blocked word: "${word}"`, results: [] });

    const { res } = await safeFetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kp=1`,
      (u) => new URL(u).hostname.endsWith('duckduckgo.com'),
    );
    const $ = cheerio.load(decodeHtml(await readLimited(res, 2_000_000), res.headers.get('content-type') ?? ''));
    if (res.status !== 200 || $('.anomaly-modal__title, #challenge-form').length)
      return Response.json({ error: 'DuckDuckGo is refusing searches from this server right now. Try again later.', results: [] }, { status: 502 });

    const results: { title: string; url: string; snippet: string; tier: string }[] = [];
    let hidden = 0;
    $('.result').not('.result--ad,.result--no-result').each((_, el) => {
      const a = $(el).find('a.result__a').first();
      const url = target(a.attr('href') ?? '');
      if (!url) return;
      const title = a.text().trim();
      const snippet = $(el).find('.result__snippet').text().trim();
      const v = evaluate(url, rules);
      if (!v.allowed || findBlockedWord(`${title} ${snippet}`, rules.blockedWords)) { hidden++; return; }
      results.push({ title, url: v.url, snippet, tier: v.tier });
    });
    return Response.json({ results, hidden }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Search is unavailable', results: [] }, { status: 502 });
  }
}
