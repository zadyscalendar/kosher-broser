'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Entry =
  | { kind: 'home' }
  | { kind: 'search'; q: string }
  | { kind: 'page'; src: string; url: string; title?: string; tier?: string; state: 'checking' | 'ok' | 'bank' | 'blocked'; reason?: string };
interface Tab { id: string; history: Entry[]; index: number; reload: number }
type Lang = 'en' | 'yi';

const T = {
  en: {
    placeholder: 'Search or type an address', home: 'New tab', zmanim: 'Zmanim', zip: 'ZIP', news: 'News', all: 'All',
    loading: 'Loading…', none: 'No approved results.', hidden: 'results hidden by the filter', tabs: 'Tabs', newTab: 'New tab',
    admin: 'Admin', pin: 'Admin PIN', unlock: 'Unlock', test: 'Test a URL', refresh: 'Refresh rules from GitHub', close: 'Close',
    bank: 'Verified Bank Portal', open: 'Open secure site', blocked: 'Blocked', failed: 'Feeds that did not load:',
    back: 'Back', forward: 'Forward', reload: 'Reload',
  },
  yi: {
    placeholder: 'זוכט אדער שרייבט אן אדרעס', home: 'נייער טאב', zmanim: 'זמנים', zip: 'ZIP', news: 'נייעס', all: 'אלעס',
    loading: 'עס לאדנט…', none: 'קיין ערלויבטע רעזולטאטן.', hidden: 'רעזולטאטן באהאלטן דורכן פילטער', tabs: 'טאבס', newTab: 'נייער טאב',
    admin: 'פארוואלטער', pin: 'פארוואלטער PIN', unlock: 'עפענען', test: 'פרובירט אן אדרעס', refresh: 'באנייען די כללים פון GitHub', close: 'פארמאכן',
    bank: 'באשטעטיגטער באנק טויער', open: 'עפענט דעם זיכערן זייטל', blocked: 'בלאקירט', failed: 'נייעס קוואלן וואס האבן נישט געלאדנט:',
    back: 'צוריק', forward: 'פאראויס', reload: 'נאכאמאל לאדן',
  },
};
type Strings = typeof T.en;

const BADGE: Record<string, [string, string]> = {
  jewish_full: ['Torah Full', 'תורה פול'],
  shopping_filtered: ['Shopping AI-Safe', 'איינקויפן געפילטערט'],
  text_only: ['Text Only', 'נאר טעקסט'],
  banking_untouchable: ['Bank Verified', 'באנק באשטעטיגט'],
};
const CATEGORY_YI: Record<string, string> = {
  'Jewish News': 'אידישע נייעס', Community: 'קהילה', 'Eretz Yisroel': 'ארץ ישראל', Diamonds: 'דימאנטן',
  'Gold & Commodities': 'גאלד און סחורה', 'Bitcoin & Crypto': 'ביטקוין און קריפטא', 'Tax & Real Estate': 'טעקס און ריעל עסטעיט',
};
const BOOKMARKS = [
  ['YWN', 'theyeshivaworld.com'], ['Matzav', 'matzav.com'], ['Sefaria', 'sefaria.org'], ['Chabad', 'chabad.org'],
  ['Amazon', 'amazon.com'], ['B&H', 'bhphotovideo.com'], ['Wikipedia', 'wikipedia.org'], ['Chase', 'chase.com'],
];

const uid = () => Math.random().toString(36).slice(2, 10);
const newTab = (): Tab => ({ id: uid(), history: [{ kind: 'home' }], index: 0, reload: 0 });
const current = (t: Tab) => t.history[t.index];
const looksLikeUrl = (s: string) => !/\s/.test(s) && (/^https?:\/\//i.test(s) || /^[^/]+\.[a-z֐-׿]{2,}(\/.*)?$/i.test(s));
const store = {
  get<V>(key: string, fallback: V): V {
    try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as V) : fallback; } catch { return fallback; }
  },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

export default function Browser() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState('');
  const [lang, setLang] = useState<Lang>('en');
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState<'none' | 'tabs' | 'admin'>('none');
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const started = useRef(false);
  const t = T[lang];

  const active = tabs.find((x) => x.id === activeId);
  const entry = active ? current(active) : undefined;

  const update = useCallback((id: string, fn: (tab: Tab) => Tab) => setTabs((all) => all.map((x) => (x.id === id ? fn(x) : x))), []);

  const patchPage = useCallback((tabId: string, src: string, patch: Partial<Extract<Entry, { kind: 'page' }>>) => {
    update(tabId, (tab) => ({
      ...tab,
      history: tab.history.map((e, i) => (i === tab.index && e.kind === 'page' && e.src === src ? { ...e, ...patch } : e)),
    }));
  }, [update]);

  const check = useCallback(async (tabId: string, src: string) => {
    try {
      const v = await (await fetch(`/api/proxy?check=1&url=${encodeURIComponent(src)}`, { cache: 'no-store' })).json();
      patchPage(tabId, src, v.allowed
        ? { url: v.url, tier: v.tier, state: v.tier === 'banking_untouchable' ? 'bank' : 'ok' }
        : { url: v.url, state: 'blocked', reason: v.reason });
    } catch {
      patchPage(tabId, src, { state: 'blocked', reason: 'Could not reach the filter' });
    }
  }, [patchPage]);

  const go = useCallback((tabId: string, next: Entry) => {
    update(tabId, (tab) => {
      const history = [...tab.history.slice(0, tab.index + 1), next].slice(-30);
      return { ...tab, history, index: history.length - 1 };
    });
    window.history.pushState({ kb: true }, '');
    if (next.kind === 'page') check(tabId, next.src);
  }, [update, check]);

  const navigate = useCallback((tabId: string, input: string) => {
    const s = input.trim();
    if (!s) return;
    go(tabId, looksLikeUrl(s) ? { kind: 'page', src: s, url: s, state: 'checking' } : { kind: 'search', q: s });
  }, [go]);

  const step = useCallback((tabId: string, delta: number) => {
    update(tabId, (tab) => ({ ...tab, index: Math.max(0, Math.min(tab.history.length - 1, tab.index + delta)) }));
  }, [update]);

  // First load: restore tabs, then open any link Android or the share sheet sent us.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    setLang(store.get<Lang>('kb-lang', 'en'));

    const saved = store.get<Tab[]>('kb-tabs', []);
    const list = saved.length ? saved : [newTab()];
    let id = store.get<string>('kb-active', list[0].id);
    if (!list.some((x) => x.id === id)) id = list[0].id;

    const p = new URLSearchParams(window.location.search);
    const shared = [p.get('url'), p.get('text'), p.get('title')].filter(Boolean) as string[];
    const link = shared.map((s) => s.match(/https?:\/\/[^\s<>"]+/i)?.[0]).find(Boolean) ?? p.get('url') ?? p.get('text');
    let incoming: Tab | null = null;
    if (link) {
      incoming = newTab();
      incoming.history = [{ kind: 'home' }, looksLikeUrl(link) ? { kind: 'page', src: link, url: link, state: 'checking' } : { kind: 'search', q: link }];
      incoming.index = 1;
      window.history.replaceState(null, '', '/');
    }
    const all = incoming ? [...list.slice(-7), incoming] : list;
    setTabs(all);
    setActiveId(incoming?.id ?? id);
    // Re-check every restored page: rules may have changed since it was saved.
    all.forEach((tab) => { const e = current(tab); if (e.kind === 'page') check(tab.id, e.src); });
  }, [check]);

  useEffect(() => {
    if (!tabs.length) return;
    store.set('kb-tabs', tabs);
    store.set('kb-active', activeId);
  }, [tabs, activeId]);

  useEffect(() => {
    store.set('kb-lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'yi' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    setText(!entry || entry.kind === 'home' ? '' : entry.kind === 'search' ? entry.q : entry.url);
  }, [activeId, entry?.kind, entry && 'url' in entry ? entry.url : '', entry && 'q' in entry ? entry.q : '']); // eslint-disable-line react-hooks/exhaustive-deps

  // Android hardware Back goes back inside the active tab.
  useEffect(() => {
    const onPop = () => step(activeId, -1);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activeId, step]);

  // Messages from filtered pages.
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const tabId = [...frames.current].find(([, f]) => f.contentWindow === ev.source)?.[0];
      if (!tabId) return;
      if (ev.data?.type === 'kb:navigate' && typeof ev.data.url === 'string') {
        go(tabId, { kind: 'page', src: ev.data.url, url: ev.data.url, state: 'checking' });
      }
      if (ev.data?.type === 'kb:loaded') {
        update(tabId, (tab) => ({
          ...tab,
          history: tab.history.map((e, i) => (i === tab.index && e.kind === 'page'
            ? { ...e, url: String(ev.data.url), title: String(ev.data.title), tier: BADGE[ev.data.tier] ? ev.data.tier : e.tier } : e)),
        }));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [go, update]);

  if (!active || !entry) return <div className="wrap muted">{t.loading}</div>;

  const label = (e: Entry) => (e.kind === 'home' ? t.home : e.kind === 'search' ? e.q : e.title || e.url);
  const badge = entry.kind === 'page'
    ? entry.state === 'blocked' ? t.blocked : BADGE[entry.tier ?? '']?.[lang === 'en' ? 0 : 1]
    : '';
  const addTab = () => { const n = newTab(); setTabs((a) => [...a, n].slice(-8)); setActiveId(n.id); setSheet('none'); };
  const closeTab = (id: string) => {
    frames.current.delete(id);
    const rest = tabs.filter((x) => x.id !== id);
    const next = rest.length ? rest : [newTab()];
    setTabs(next);
    if (id === activeId) setActiveId(next[next.length - 1].id);
  };

  return (
    <div className="app">
      <header className="top">
        <form className="omni" onSubmit={(e) => { e.preventDefault(); navigate(active.id, text); (document.activeElement as HTMLElement)?.blur(); }}>
          {badge && <span className={`badge ${entry.kind === 'page' && entry.state === 'blocked' ? 'blocked' : ''}`}>{badge}</span>}
          <input value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()}
            placeholder={t.placeholder} aria-label={t.placeholder} dir="auto" enterKeyHint="go" autoCapitalize="none" autoCorrect="off" />
        </form>
        <button className="chip" onClick={() => setLang(lang === 'en' ? 'yi' : 'en')}>{lang === 'en' ? 'ייִדיש' : 'EN'}</button>
      </header>

      <main className="main">
        {tabs.map((tab) => {
          const e = current(tab);
          return (
            <div className="pane" key={tab.id} hidden={tab.id !== activeId}>
              {e.kind === 'home' && <Home t={t} lang={lang} open={(s) => navigate(tab.id, s)} />}
              {e.kind === 'search' && <Results key={`${e.q}:${tab.reload}`} q={e.q} t={t} lang={lang} open={(s) => navigate(tab.id, s)} />}
              {e.kind === 'page' && e.state === 'checking' && <div className="wrap muted">{t.loading}</div>}
              {e.kind === 'page' && e.state === 'blocked' && (
                <div className="wrap" style={{ textAlign: 'center' }}>
                  <h2>⛔ {t.blocked}</h2><p className="muted">{e.reason}</p><p className="muted" dir="ltr">{e.url}</p>
                </div>
              )}
              {e.kind === 'page' && e.state === 'bank' && (
                <div className="wrap" style={{ textAlign: 'center' }}>
                  <h2>🔒 {t.bank}</h2><p dir="ltr">{new URL(e.url).hostname}</p>
                  <a className="primary" href={e.url} target="_blank" rel="noopener noreferrer">{t.open}</a>
                </div>
              )}
              {e.kind === 'page' && e.state === 'ok' && (
                <iframe
                  key={`${tab.index}:${tab.reload}:${e.src}`}
                  ref={(f) => { if (f) frames.current.set(tab.id, f); }}
                  src={`/api/proxy?url=${encodeURIComponent(e.src)}`}
                  title={e.title || e.url}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
                  allow="fullscreen"
                />
              )}
            </div>
          );
        })}
      </main>

      <nav className="nav">
        <button aria-label={t.back} disabled={active.index === 0} onClick={() => step(active.id, -1)}>{lang === 'yi' ? '→' : '←'}</button>
        <button aria-label={t.forward} disabled={active.index >= active.history.length - 1} onClick={() => step(active.id, 1)}>{lang === 'yi' ? '←' : '→'}</button>
        <button aria-label={t.reload} onClick={() => { update(active.id, (x) => ({ ...x, reload: x.reload + 1 })); if (entry.kind === 'page') check(active.id, entry.src); }}>↻</button>
        <button aria-label={t.home} onClick={() => go(active.id, { kind: 'home' })}>⌂</button>
        <button aria-label={t.tabs} onClick={() => setSheet('tabs')}>▢ <small>{tabs.length}</small></button>
        <button aria-label={t.admin} onClick={() => setSheet('admin')}>⚙</button>
      </nav>

      {sheet !== 'none' && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setSheet('none')}>
          <div className="sheet" role="dialog" aria-modal="true">
            {sheet === 'tabs' ? (
              <>
                <h2>{t.tabs}</h2>
                {tabs.map((tab) => (
                  <div key={tab.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button className="card" style={{ flex: 1, borderColor: tab.id === activeId ? 'var(--blue)' : undefined }}
                      onClick={() => { setActiveId(tab.id); setSheet('none'); }}>
                      <p dir="auto">{label(current(tab))}</p>
                    </button>
                    <button aria-label={t.close} onClick={() => closeTab(tab.id)}>✕</button>
                  </div>
                ))}
                <button className="primary" onClick={addTab}>＋ {t.newTab}</button>
              </>
            ) : <Admin t={t} />}
            <button onClick={() => setSheet('none')}>{t.close}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Home({ t, lang, open }: { t: Strings; lang: Lang; open: (s: string) => void }) {
  const [q, setQ] = useState('');
  return (
    <div className="wrap">
      <div className="hero">
        <h1>Kosher Browser</h1>
        <form onSubmit={(e) => { e.preventDefault(); open(q); }}>
          <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.placeholder} aria-label={t.placeholder} dir="auto" enterKeyHint="search" />
        </form>
      </div>
      <Zmanim t={t} lang={lang} />
      <div className="marks">
        {BOOKMARKS.map(([name, url]) => (
          <button className="mark" key={url} onClick={() => open(url)}><span>{name[0]}</span>{name}</button>
        ))}
      </div>
      <News t={t} lang={lang} open={open} />
    </div>
  );
}

const ZMANIM: [string, string, string][] = [
  ['alotHaShachar', 'Alos', 'עלות השחר'], ['misheyakir', 'Misheyakir', 'משיכיר'], ['sunrise', 'Netz', 'נץ'],
  ['sofZmanShmaMGA', 'Shema (MGA)', 'ק״ש מג״א'], ['sofZmanShma', 'Shema (GRA)', 'ק״ש גר״א'], ['sofZmanTfilla', 'Tefillah', 'סוף זמן תפלה'],
  ['chatzot', 'Chatzos', 'חצות'], ['minchaGedola', 'Mincha Gedola', 'מנחה גדולה'], ['plagHaMincha', 'Plag', 'פלג המנחה'],
  ['sunset', 'Shkiah', 'שקיעה'], ['tzeit7083deg', 'Tzeis', 'צאת הכוכבים'], ['tzeit72min', 'Tzeis 72', 'צאת ר״ת'],
];

function Zmanim({ t, lang }: { t: Strings; lang: Lang }) {
  const [zip, setZip] = useState('11219');
  const [draft, setDraft] = useState('11219');
  const [data, setData] = useState<{ place: string; times: Record<string, string>; tz?: string } | null | 'error'>(null);

  useEffect(() => { const z = store.get('kb-zip', '11219'); setZip(z); setDraft(z); }, []);
  useEffect(() => {
    let live = true;
    setData(null);
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    fetch(`https://www.hebcal.com/zmanim?cfg=json&zip=${zip}&date=${date}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => live && setData({ place: j.location?.title ?? zip, times: j.times, tz: j.location?.tzid }))
      .catch(() => live && setData('error'));
    return () => { live = false; };
  }, [zip]);

  return (
    <section className="zman">
      <form onSubmit={(e) => { e.preventDefault(); if (/^\d{5}$/.test(draft)) { store.set('kb-zip', draft); setZip(draft); } }}>
        <b>{t.zmanim}</b>{' '}
        <label className="muted">{t.zip} <input value={draft} onChange={(e) => setDraft(e.target.value)} inputMode="numeric" maxLength={5} /></label>
        <button type="submit" aria-label="OK">✓</button>
      </form>
      {data === null && <div className="muted">{t.loading}</div>}
      {data === 'error' && <div className="muted">Zmanim unavailable. Check the ZIP code.</div>}
      {data && data !== 'error' && (
        <>
          <div className="muted" dir="ltr">{data.place}</div>
          <div className="times">
            {ZMANIM.filter(([k]) => data.times[k]).map(([k, en, yi]) => (
              <div key={k}>{lang === 'en' ? en : yi}
                <b dir="ltr">{new Date(data.times[k]).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: data.tz })}</b>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

interface Item { title: string; summary: string; link: string; source: string; category: string; date: string }

function News({ t, lang, open }: { t: Strings; lang: Lang; open: (s: string) => void }) {
  const [data, setData] = useState<{ categories: string[]; items: Item[]; failed: string[] } | null>(null);
  const [cat, setCat] = useState('All');
  useEffect(() => {
    fetch('/api/rss').then((r) => r.json()).then(setData).catch(() => setData({ categories: [], items: [], failed: [] }));
  }, []);
  if (!data) return <p className="muted">{t.loading}</p>;
  const items = data.items.filter((i) => cat === 'All' || i.category === cat).slice(0, 60);
  return (
    <section>
      <h2>{t.news}</h2>
      <div className="chips">
        {['All', ...data.categories].map((c) => (
          <button key={c} className={`chip ${c === cat ? 'on' : ''}`} onClick={() => setCat(c)}>
            {lang === 'en' ? c : c === 'All' ? t.all : CATEGORY_YI[c] ?? c}
          </button>
        ))}
      </div>
      {items.map((i) => (
        <button className="card" key={i.link} onClick={() => open(i.link)} dir="auto">
          <h3>{i.title}</h3>
          <p>{i.source}{i.date && ` · ${new Date(i.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}</p>
        </button>
      ))}
      {data.failed.length > 0 && <p className="muted">{t.failed} {data.failed.join(', ')}</p>}
    </section>
  );
}

function Results({ q, t, lang, open }: { q: string; t: Strings; lang: Lang; open: (s: string) => void }) {
  const [data, setData] = useState<{ results: { title: string; url: string; snippet: string; tier: string }[]; hidden?: number; blocked?: string; error?: string } | null>(null);
  useEffect(() => {
    fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.json()).then(setData)
      .catch(() => setData({ results: [], error: 'Search is unavailable' }));
  }, [q]);
  if (!data) return <div className="wrap muted">{t.loading}</div>;
  const message = data.blocked || data.error || (data.results.length ? '' : t.none);
  return (
    <div className="wrap">
      {message && <p>{message}</p>}
      {data.results.map((r) => (
        <button className="card" key={r.url} onClick={() => open(r.url)} dir="auto">
          <p dir="ltr">{new URL(r.url).hostname} · {BADGE[r.tier]?.[lang === 'en' ? 0 : 1]}</p>
          <h3>{r.title}</h3><p>{r.snippet}</p>
        </button>
      ))}
      {!!data.hidden && <p className="muted">{data.hidden} {t.hidden}</p>}
    </div>
  );
}

function Admin({ t }: { t: Strings }) {
  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [url, setUrl] = useState('');
  const [out, setOut] = useState('');

  const call = async (action: 'verify' | 'refresh') => {
    setOut(t.loading);
    try {
      const j = await (await fetch('/api/rules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, action }) })).json();
      if (j.ok) { setUnlocked(true); setOut(`${j.source}: ${j.sites} sites`); } else setOut(j.error);
    } catch { setOut('Failed'); }
  };
  const test = async () => {
    try {
      const v = await (await fetch(`/api/proxy?check=1&url=${encodeURIComponent(url)}`)).json();
      setOut(v.allowed ? `ALLOWED · ${v.tier}\n${v.url}` : `BLOCKED · ${v.reason}\n${v.url}`);
    } catch { setOut('Failed'); }
  };

  if (!unlocked) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); call('verify'); }}>
        <h2>{t.admin}</h2>
        <input className="field" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder={t.pin} aria-label={t.pin} />
        <button className="primary" type="submit">{t.unlock}</button>
        <p className="muted">{out}</p>
      </form>
    );
  }
  return (
    <div>
      <h2>{t.admin}</h2>
      <form onSubmit={(e) => { e.preventDefault(); test(); }}>
        <input className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t.test} aria-label={t.test} dir="ltr" />
        <button className="primary" type="submit">{t.test}</button>
      </form>
      <button className="chip" onClick={() => call('refresh')}>{t.refresh}</button>
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} dir="ltr">{out}</pre>
      <div dir="ltr">
        <h3>Set as default browser</h3>
        <p className="muted">Settings → Apps → Default apps → Browser app → Kosher.</p>
        <h3>App pinning</h3>
        <p className="muted">Settings → Security (or Security &amp; privacy → More) → App pinning → On, and require the screen lock to unpin. Open Recents, tap this app&apos;s icon, choose Pin. Whoever knows the screen lock can unpin.</p>
        <h3>Full lock-down (MDM)</h3>
        <p className="muted">Enrol the phone in an MDM that has kiosk mode. Allow this app and Chrome (this app runs on Chrome), hide Chrome&apos;s icon, block other browsers and installing apps.</p>
      </div>
    </div>
  );
}
