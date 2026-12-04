import bundled from '@/filter-config.json';
import type { Rules } from './engine';

let cache: { rules: Rules; at: number } | null = null;
const TTL = 60_000;

function validate(x: any): Rules {
  const strings = (a: unknown) => Array.isArray(a) && a.every((s) => typeof s === 'string');
  const tiers = ['jewish_full', 'shopping_filtered', 'text_only', 'banking_untouchable'];
  if (
    typeof x?.strictWhitelistMode !== 'boolean' ||
    !tiers.every((t) => strings(x.tiers?.[t])) ||
    !strings(x.whitelistExceptions) || !strings(x.blockedWords) || !strings(x.blockedDomains)
  ) throw new Error('filter-config.json has the wrong shape');
  return { ...x, adminPin: String(x.adminPin ?? ''), rssCategories: x.rssCategories ?? {} } as Rules;
}

/**
 * Remote rules, refreshed every 60s. If GitHub fails, the last good copy is used.
 * With no good copy at all this throws, so every request is refused (fail closed).
 * The bundled file is used only when GITHUB_RULES_RAW_URL is not set.
 */
export async function getRules(force = false): Promise<Rules> {
  const url = process.env.GITHUB_RULES_RAW_URL;
  if (!url) return validate(bundled);
  if (!force && cache && Date.now() - cache.at < TTL) return cache.rules;
  try {
    const target = new URL(url);
    if (force) target.searchParams.set('t', String(Date.now()));
    const headers: Record<string, string> = {};
    if (process.env.GITHUB_TOKEN && target.hostname === 'raw.githubusercontent.com')
      headers.Authorization = `token ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(target, { headers, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    cache = { rules: validate(await res.json()), at: Date.now() };
    return cache.rules;
  } catch (err) {
    if (cache && !force) return cache.rules;
    throw err;
  }
}
