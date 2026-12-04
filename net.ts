import { createHmac, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { normalizeUrl } from './engine';

export const UA =
  'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

const privateNets = new BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) privateNets.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const)
  privateNets.addSubnet(ip, bits, 'ipv6');

async function assertPublic(host: string) {
  const addresses = await lookup(host, { all: true });
  if (addresses.some((a) => privateNets.check(a.address, isIPv6(a.address) ? 'ipv6' : 'ipv4')))
    throw new Error('Address is not public');
}

export class BlockedRedirect extends Error {
  constructor(public url: string) { super('Redirect not allowed'); }
}

/** fetch that re-checks every redirect hop against the caller's rules. */
export async function safeFetch(start: string, allow: (url: string) => boolean, accept = 'text/html,*/*') {
  let url = start;
  for (let hop = 0; hop < 6; hop++) {
    const u = normalizeUrl(url);
    if (!u || !allow(u.href)) throw new BlockedRedirect(url);
    await assertPublic(u.hostname);
    const res = await fetch(u, {
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
      headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'en-US,en;q=0.9,he;q=0.8,yi;q=0.7' },
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, u).href;
      continue;
    }
    return { res, url: u.href };
  }
  throw new Error('Too many redirects');
}

export async function readLimited(res: Response, max: number): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error('Page is too large to filter');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export function decodeHtml(bytes: Uint8Array, contentType: string): string {
  const head = Buffer.from(bytes.slice(0, 2048)).toString('latin1');
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const secret = () => process.env.PROXY_SECRET || process.env.GITHUB_TOKEN || '';

export function signImage(url: string): string {
  return secret() ? createHmac('sha256', secret()).update(url).digest('base64url') : '';
}

export function verifyImage(url: string, sig: string): boolean {
  const expected = signImage(url);
  return !!expected && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}
