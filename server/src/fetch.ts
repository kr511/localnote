import { HttpError } from './http.js';

// Wikimedia asks every client to send a descriptive User-Agent.
export const USER_AGENT = 'Kopfsache/0.3 (Allgemeinwissen-App fuer den Desktop)';

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_BYTES = 15 * 1024 * 1024;

export interface FetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** GET a URL as text. Network problems become friendly 503/504/502 errors with a `code`. */
export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const host = hostOf(url);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'de', ...opts.headers },
      redirect: 'follow',
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (e) {
    const name = (e as Error).name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new HttpError(504, `${host} antwortet gerade zu langsam. Versuch es gleich nochmal.`, 'timeout');
    }
    throw new HttpError(503, `Keine Verbindung zu ${host}. Bist du online?`, 'offline');
  }
  if (!res.ok) {
    throw new HttpError(502, `${host} hat mit Fehler ${res.status} geantwortet.`, 'upstream_error');
  }

  const max = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const declared = Number(res.headers.get('content-length'));
  if (declared > max) throw new HttpError(502, `Antwort von ${host} ist zu groß.`, 'upstream_error');
  if (!res.body) return '';

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new HttpError(502, `Antwort von ${host} ist zu groß.`, 'upstream_error');
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, `Verbindung zu ${host} abgebrochen.`, 'offline');
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const text = await fetchText(url, { ...opts, headers: { Accept: 'application/json', ...opts.headers } });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(502, `${hostOf(url)} hat kein gültiges JSON geschickt.`, 'upstream_error');
  }
}

/** Builds a URL with query parameters (undefined values are skipped). */
export function withQuery(base: string, params: Record<string, string | number | undefined>): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v));
  return u.toString();
}
