import { bridgeScript } from './client-scripts';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

export function screen(title: string, body: string, url: string, nonce: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:48px 20px;text-align:center;color:#1f2937;background:#fff}
.card{max-width:420px;margin:0 auto;border:1px solid #e5e7eb;border-radius:20px;padding:28px}p{overflow-wrap:anywhere;color:#4b5563}</style></head>
<body><div class="card">${body}</div><script nonce="${nonce}">${bridgeScript(url, 'system')}</script></body></html>`;
}

export const blockedScreen = (url: string, reason: string, nonce: string) =>
  screen('Blocked', `<div style="font-size:48px">⛔</div><h1>Blocked</h1><p>${esc(reason)}</p><p dir="ltr">${esc(url)}</p>`, url, nonce);

export const bankScreen = (url: string, nonce: string) =>
  screen('Verified Bank Portal', `<div style="font-size:48px">🔒</div><h1>Verified Bank Portal</h1><p dir="ltr">${esc(new URL(url).hostname)}</p>
<p><a href="${esc(url)}" data-kb-bank="${esc(url)}" rel="noopener noreferrer">Open secure site</a></p>`, url, nonce);

export function pdfScreen(url: string, nonce: string): string {
  const V = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build';
  const raw = `/api/proxy?raw=1&url=${encodeURIComponent(url)}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PDF</title><style>body{margin:0;background:#525659;font-family:system-ui}canvas{display:block;width:100%;max-width:900px;margin:8px auto;background:#fff}#s{color:#fff;text-align:center;padding:24px}</style></head>
<body oncontextmenu="return false"><div id="s">Loading PDF…</div>
<script nonce="${nonce}">${bridgeScript(url, 'pdf')}</script>
<script type="module" nonce="${nonce}">
const s=document.getElementById('s');
try{
  const pdfjs=await import('${V}/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='${V}/pdf.worker.min.mjs';
  const doc=await pdfjs.getDocument({url:${JSON.stringify(raw)},isEvalSupported:false}).promise;
  const pages=Math.min(doc.numPages,60);
  for(let n=1;n<=pages;n++){
    const page=await doc.getPage(n),vp=page.getViewport({scale:1.6}),c=document.createElement('canvas');
    c.width=vp.width;c.height=vp.height;document.body.appendChild(c);
    await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;
  }
  s.textContent=doc.numPages>pages?'Showing the first '+pages+' pages':'';
}catch(e){s.textContent='This PDF could not be displayed.'}
</script></body></html>`;
}

export const pdfCsp = (nonce: string) =>
  `default-src 'none'; script-src 'nonce-${nonce}' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; worker-src blob: https://cdn.jsdelivr.net; connect-src 'self' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src blob: data:; font-src data: blob:; frame-ancestors 'self'; sandbox allow-scripts allow-same-origin`;
