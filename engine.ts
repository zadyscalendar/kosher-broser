// The rule engine. No dependencies, so it can be tested on its own.
export type Tier = 'jewish_full' | 'shopping_filtered' | 'text_only' | 'banking_untouchable';

export interface Rules {
  strictWhitelistMode: boolean;
  adminPin: string;
  tiers: Record<Tier, string[]>;
  whitelistExceptions: string[];
  blockedWords: string[];
  blockedDomains: string[];
  rssCategories: Record<string, { name: string; url: string }[]>;
}

export type Verdict =
  | { allowed: true; url: string; tier: Tier; scanText: boolean }
  | { allowed: false; url: string; reason: string };

/** Accepts only ordinary public web addresses. http is upgraded to https. */
export function normalizeUrl(input: string): URL | null {
  let s = input.trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.protocol = 'https:';
    u.hostname = u.hostname.replace(/\.+$/, '');
    if (u.username || u.password || u.port) return null;
    const h = u.hostname;
    if (!h.includes('.') || h.startsWith('[') || /^[\d.]+$/.test(h)) return null;
    if (/\.(local|internal|localhost)$/.test(h)) return null;
    return u;
  } catch {
    return null;
  }
}

export function hostMatches(host: string, domain: string): boolean {
  const d = domain.toLowerCase().replace(/^www\./, '');
  const h = host.toLowerCase();
  return h === d || h.endsWith('.' + d);
}

/** Whole-word match that also works for Hebrew and Yiddish (plain \b is ASCII-only). */
export function findBlockedWord(text: string, words: string[]): string | null {
  const list = words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!list.length) return null;
  const m = new RegExp(`(?<![\\p{L}\\p{N}])(${list.join('|')})(?![\\p{L}\\p{N}])`, 'iu').exec(text);
  return m ? m[1].toLowerCase() : null;
}

function matchesException(u: URL, entry: string): boolean {
  const e = normalizeUrl(entry);
  if (!e || !hostMatches(u.hostname, e.hostname)) return false;
  const path = e.pathname.replace(/\/$/, '');
  return !path || u.pathname === path || u.pathname.startsWith(path + '/');
}

export function findTier(host: string, rules: Rules): Tier | null {
  // Banking first: a bank must never be proxied, even if listed twice.
  const order: Tier[] = ['banking_untouchable', 'text_only', 'shopping_filtered', 'jewish_full'];
  return order.find((t) => (rules.tiers[t] ?? []).some((d) => hostMatches(host, d))) ?? null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
}

/**
 * Priority: blockedDomains > whitelistExceptions > tiers > everything else.
 * Approved tier sites skip page-text scanning (almost every news footer says "Facebook"),
 * but a blocked word in the address path or search query still blocks.
 */
export function evaluate(input: string, rules: Rules): Verdict {
  const u = normalizeUrl(input);
  if (!u) return { allowed: false, url: input, reason: 'Not a valid web address' };
  const url = u.href;
  if (rules.blockedDomains.some((d) => hostMatches(u.hostname, d)))
    return { allowed: false, url, reason: 'This domain is on the blocked list' };

  const tier = findTier(u.hostname, rules);
  if (rules.whitelistExceptions.some((e) => matchesException(u, e)))
    return { allowed: true, url, tier: tier ?? 'text_only', scanText: false };

  const rest = safeDecode(u.pathname + u.search);
  if (tier) {
    const word = tier === 'banking_untouchable' ? null : findBlockedWord(rest, rules.blockedWords);
    return word
      ? { allowed: false, url, reason: `Blocked word in address: "${word}"` }
      : { allowed: true, url, tier, scanText: false };
  }
  if (rules.strictWhitelistMode) return { allowed: false, url, reason: 'This site is not on the approved list' };

  const word = findBlockedWord(`${u.hostname} ${rest}`, rules.blockedWords);
  return word
    ? { allowed: false, url, reason: `Blocked word: "${word}"` }
    : { allowed: true, url, tier: 'text_only', scanText: true };
}
