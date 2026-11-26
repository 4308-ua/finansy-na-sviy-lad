// Живі дані з Finnhub (безкоштовний тариф, 60 запитів на хвилину).
// Ключ зберігається лише в localStorage цього браузера і йде тільки на finnhub.io.
// Історії цін (свічок) на безкоштовному тарифі немає, тому дохідність за періоди
// беремо з готових показників /stock/metric.

const BASE = 'https://finnhub.io/api/v1';
const CACHE_KEY = 'fnsl:cache:v1';
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const TTL = { quote: 5 * MIN, metric: DAY, profile: 7 * DAY, news: HOUR, calendar: 12 * HOUR, eps: DAY };

let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { cache = {}; }
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {
    // Сховище переповнене. Прибираємо новини, вони найбільші.
    Object.keys(cache).filter((k) => k.startsWith('news:')).forEach((k) => delete cache[k]);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ }
  }
}
export function clearCache() { cache = {}; saveCache(); }

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

async function request(path, params, key) {
  const wait = Math.max(0, lastCall + 140 - Date.now());
  if (wait) await sleep(wait);
  lastCall = Date.now();
  const qs = new URLSearchParams({ ...params, token: key });
  let res;
  try {
    res = await fetch(`${BASE}${path}?${qs}`);
  } catch {
    throw new ApiError('NETWORK', 'Немає з’єднання з Finnhub.');
  }
  if (res.status === 401) throw new ApiError('KEY', 'Ключ Finnhub не підходить.');
  if (res.status === 429) {
    await sleep(2500);
    const again = await fetch(`${BASE}${path}?${qs}`).catch(() => null);
    if (again && again.ok) return again.json();
    throw new ApiError('LIMIT', 'Забагато запитів до Finnhub, спробуй за хвилину.');
  }
  if (res.status === 403) return null; // ендпоінт платний
  if (!res.ok) throw new ApiError('HTTP', `Finnhub відповів ${res.status}.`);
  return res.json();
}

async function cached(kind, id, ttl, fetcher, force) {
  const k = `${kind}:${id}`;
  const hit = cache[k];
  if (!force && hit && Date.now() - hit.at < ttl) return hit.data;
  try {
    const data = await fetcher();
    cache[k] = { at: Date.now(), data };
    saveCache();
    return data;
  } catch (e) {
    if (hit && e.code !== 'KEY') return hit.data; // краще старі дані, ніж нічого
    throw e;
  }
}

const iso = (d) => d.toISOString().slice(0, 10);

function pickPe(m) {
  for (const k of ['peTTM', 'peBasicExclExtraTTM', 'peExclExtraTTM', 'peNormalizedAnnual']) {
    if (typeof m[k] === 'number' && m[k] > 0) return m[k];
  }
  return null;
}
function avgPe5(series) {
  const arr = (series?.annual?.pe || []).map((x) => x.v).filter((v) => typeof v === 'number' && v > 0).slice(0, 5);
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
}
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

export async function quote(t, key, force) {
  return cached('quote', t, TTL.quote, async () => {
    const q = await request('/quote', { symbol: t }, key);
    if (!q || !q.c) return null;
    return { c: q.c, pc: q.pc, d: q.d, dp: q.dp, t: q.t };
  }, force);
}

export async function metric(t, key, force) {
  return cached('metric', t, TTL.metric, async () => {
    const r = await request('/stock/metric', { symbol: t, metric: 'all' }, key);
    const m = r?.metric || {};
    return {
      hi: num(m['52WeekHigh']), lo: num(m['52WeekLow']), beta: num(m.beta),
      pe: pickPe(m), pe5: avgPe5(r?.series),
      r5d: num(m['5DayPriceReturnDaily']), r13w: num(m['13WeekPriceReturnDaily']), r26w: num(m['26WeekPriceReturnDaily']),
      r52w: num(m['52WeekPriceReturnDaily']), ytd: num(m.yearToDatePriceReturnDaily),
      div: num(m.currentDividendYieldTTM) ?? num(m.dividendYieldIndicatedAnnual)
    };
  }, force);
}

export async function profile(t, key, force) {
  return cached('profile', t, TTL.profile, async () => {
    const p = await request('/stock/profile2', { symbol: t }, key);
    return p && p.name ? { name: p.name } : { name: '' };
  }, force);
}

export async function news(t, key, force) {
  return cached('news', t, TTL.news, async () => {
    const to = new Date(), from = new Date(Date.now() - 14 * DAY);
    const r = await request('/company-news', { symbol: t, from: iso(from), to: iso(to) }, key);
    return (r || []).slice(0, 6).map((n) => ({
      at: n.datetime * 1000, title: n.headline, summary: (n.summary || '').slice(0, 280), source: n.source, url: n.url
    }));
  }, force);
}

export async function calendar(t, key, force) {
  return cached('calendar', t, TTL.calendar, async () => {
    const from = new Date(), to = new Date(Date.now() + 120 * DAY);
    const r = await request('/calendar/earnings', { symbol: t, from: iso(from), to: iso(to) }, key);
    return (r?.earningsCalendar || []).map((e) => ({ date: e.date, quarter: e.quarter, year: e.year, epsEstimate: num(e.epsEstimate) }));
  }, force);
}

export async function eps(t, key, force) {
  return cached('eps', t, TTL.eps, async () => {
    const r = await request('/stock/earnings', { symbol: t }, key);
    return (r || []).slice(0, 4).map((e) => ({ period: e.period, quarter: e.quarter, year: e.year, actual: num(e.actual), estimate: num(e.estimate), surprise: num(e.surprisePercent) }));
  }, force);
}

// Завантажує все потрібне для списку тікерів. own це тікери з портфеля (для них більше даних).
export async function loadAll({ owned, watch, key, force, onProgress }) {
  const tickers = [...new Set([...owned, ...watch, 'SPY'])];
  const out = {};
  let done = 0;
  const total = tickers.length;
  for (const t of tickers) {
    const isEtf = t === 'SPY';
    const row = {};
    row.quote = await quote(t, key, force);
    row.metric = await metric(t, key, force);
    if (!isEtf) {
      row.profile = await profile(t, key, false);
      row.news = await news(t, key, force);
      row.calendar = await calendar(t, key, force);
      if (owned.includes(t)) row.eps = await eps(t, key, force);
    }
    out[t] = row;
    done++;
    onProgress?.(done, total);
  }
  return out;
}

export function cacheAge() {
  const qs = Object.entries(cache).filter(([k]) => k.startsWith('quote:')).map(([, v]) => v.at);
  return qs.length ? Date.now() - Math.max(...qs) : null;
}

// Миттєво віддає те, що вже лежить у кеші, без мережі. Для першого рендеру.
export function peekAll(tickers) {
  const out = {};
  for (const t of [...new Set([...tickers, 'SPY'])]) {
    const g = (kind) => cache[`${kind}:${t}`]?.data ?? null;
    out[t] = { quote: g('quote'), metric: g('metric'), profile: g('profile'), news: g('news'), calendar: g('calendar'), eps: g('eps') };
  }
  return out;
}
