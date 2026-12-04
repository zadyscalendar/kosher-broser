import { createHash, timingSafeEqual } from 'node:crypto';
import { getRules } from '@/lib/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The PIN is never sent to the browser.
const publicView = ({ adminPin: _pin, ...rest }: Awaited<ReturnType<typeof getRules>>) => rest;
const digest = (s: string) => createHash('sha256').update(s).digest();

export async function GET() {
  try {
    return Response.json(publicView(await getRules()), {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' },
    });
  } catch {
    return Response.json({ error: 'Rules unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    let rules = await getRules();
    const pin = process.env.ADMIN_PIN || rules.adminPin;
    if (!pin || !timingSafeEqual(digest(String(body.pin ?? '')), digest(pin))) {
      await new Promise((r) => setTimeout(r, 1500)); // slows guessing
      return Response.json({ error: 'Wrong PIN' }, { status: 401 });
    }
    if (body.action === 'refresh') rules = await getRules(true);
    return Response.json({
      ok: true,
      source: process.env.GITHUB_RULES_RAW_URL ? 'GitHub' : 'bundled file',
      sites: Object.values(rules.tiers).flat().length,
    });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : 'Failed' }, { status: 502 });
  }
}
