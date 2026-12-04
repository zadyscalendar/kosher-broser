import Parser from 'rss-parser';
import { evaluate, findBlockedWord } from '@/lib/engine';
import { decodeHtml, readLimited, safeFetch } from '@/lib/net';
import { getRules } from '@/lib/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const clean = (s = '') => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export async function GET() {
  try {
    const rules = await getRules();
    const parser = new Parser();
    const feeds = Object.entries(rules.rssCategories).flatMap(([category, list]) => list.map((f) => ({ ...f, category })));

    const settled = await Promise.allSettled(
      feeds.map(async (feed) => {
        // The feed address comes from your own rules file, so it is trusted.
        const { res } = await safeFetch(feed.url, () => true, 'application/rss+xml,application/xml,text/xml,*/*');
        if (!res.ok) throw new Error(String(res.status));
        const xml = decodeHtml(await readLimited(res, 3_000_000), res.headers.get('content-type') ?? '');
        const parsed = await parser.parseString(xml);
        return parsed.items.slice(0, 12).flatMap((item) => {
          const title = clean(item.title);
          const summary = clean(item.contentSnippet || item.content).slice(0, 200);
          const v = evaluate(item.link ?? '', rules);
          if (!title || !v.allowed || findBlockedWord(`${title} ${summary}`, rules.blockedWords)) return [];
          return [{ title, summary, link: v.url, source: feed.name, category: feed.category, date: item.isoDate ?? '' }];
        });
      }),
    );

    const items = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      .sort((a, b) => b.date.localeCompare(a.date));
    const failed = feeds.filter((_, i) => settled[i].status === 'rejected').map((f) => f.name);
    return Response.json(
      { categories: Object.keys(rules.rssCategories), items, failed },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch {
    return Response.json({ categories: [], items: [], failed: [], error: 'News unavailable' }, { status: 503 });
  }
}
