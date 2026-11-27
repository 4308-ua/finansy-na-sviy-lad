// Серверна функція «Фінанси на свій лад».
// 1. Проксі до Finnhub (браузер не може ходити туди напряму), ключ у секреті FINNHUB_KEY.
// 2. Синхронізація позицій і готівки з IBKR Flex Web Service, секрети IBKR_FLEX_TOKEN та IBKR_FLEX_QUERY_ID.
// Доступ лише для власника (таблиця fin_owner). Кеш у таблиці fin_cache.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FINNHUB_KEY = Deno.env.get('FINNHUB_KEY') ?? '';
const FLEX_TOKEN = Deno.env.get('IBKR_FLEX_TOKEN') ?? '';
const FLEX_QUERY = Deno.env.get('IBKR_FLEX_QUERY_ID') ?? '';
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const ORIGINS = ['https://4308-ua.github.io', 'http://localhost:8000', 'http://localhost:8765', 'http://127.0.0.1:8000'];
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const TTL: Record<string, number> = { quote: 3 * MIN, metric: DAY, profile: 7 * DAY, news: HOUR, calendar: 12 * HOUR, eps: DAY, flex: 4 * HOUR };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
const iso = (d: Date) => d.toISOString().slice(0, 10);

type CacheRow = { key: string; data: unknown; at: string };

// ---------- Finnhub ----------
let calls = 0;
const BUDGET = 50; // запас до ліміту 60 на хвилину
class LimitError extends Error {}

async function fh(path: string, params: Record<string, string>) {
  if (calls >= BUDGET) throw new LimitError('budget');
  calls++;
  await sleep(110);
  const qs = new URLSearchParams({ ...params, token: FINNHUB_KEY });
  const res = await fetch(`https://finnhub.io/api/v1${path}?${qs}`);
  if (res.status === 401) throw new Error('KEY');
  if (res.status === 429) throw new LimitError('429');
  if (res.status === 403) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function pickPe(m: Record<string, unknown>) {
  for (const k of ['peTTM', 'peBasicExclExtraTTM', 'peExclExtraTTM', 'peNormalizedAnnual']) {
    const v = m[k];
    if (typeof v === 'number' && v > 0) return v;
  }
  return null;
}
function avgPe5(series: any) {
  const arr = (series?.annual?.pe || []).map((x: any) => x.v).filter((v: unknown) => typeof v === 'number' && (v as number) > 0).slice(0, 5);
  return arr.length ? arr.reduce((a: number, b: number) => a + b, 0) / arr.length : null;
}

const fetchers: Record<string, (t: string) => Promise<unknown>> = {
  async quote(t) {
    const q = await fh('/quote', { symbol: t });
    return q && q.c ? { c: q.c, pc: q.pc, d: q.d, dp: q.dp, t: q.t } : null;
  },
  async metric(t) {
    const r = await fh('/stock/metric', { symbol: t, metric: 'all' });
    const m = r?.metric || {};
    return {
      hi: num(m['52WeekHigh']), lo: num(m['52WeekLow']), beta: num(m.beta), pe: pickPe(m), pe5: avgPe5(r?.series),
      r5d: num(m['5DayPriceReturnDaily']), r13w: num(m['13WeekPriceReturnDaily']), r26w: num(m['26WeekPriceReturnDaily']),
      r52w: num(m['52WeekPriceReturnDaily']), ytd: num(m.yearToDatePriceReturnDaily),
      div: num(m.currentDividendYieldTTM) ?? num(m.dividendYieldIndicatedAnnual)
    };
  },
  async profile(t) {
    const p = await fh('/stock/profile2', { symbol: t });
    return { name: p?.name || '' };
  },
  async news(t) {
    const r = await fh('/company-news', { symbol: t, from: iso(new Date(Date.now() - 14 * DAY)), to: iso(new Date()) });
    return (r || []).slice(0, 6).map((n: any) => ({ at: n.datetime * 1000, title: n.headline, summary: (n.summary || '').slice(0, 280), source: n.source, url: n.url }));
  },
  async calendar(t) {
    const r = await fh('/calendar/earnings', { symbol: t, from: iso(new Date()), to: iso(new Date(Date.now() + 120 * DAY)) });
    return (r?.earningsCalendar || []).map((e: any) => ({ date: e.date, quarter: e.quarter, year: e.year, epsEstimate: num(e.epsEstimate) }));
  },
  async eps(t) {
    const r = await fh('/stock/earnings', { symbol: t });
    return (r || []).slice(0, 4).map((e: any) => ({ period: e.period, quarter: e.quarter, year: e.year, actual: num(e.actual), estimate: num(e.estimate), surprise: num(e.surprisePercent) }));
  }
};

async function market(owned: string[], watch: string[], force: boolean) {
  if (!FINNHUB_KEY) return { error: 'Ключ Finnhub ще не додано в секрети Supabase.', code: 'NO_FINNHUB' };
  const tickers = [...new Set([...owned, ...watch, 'SPY'])].slice(0, 30);
  const plan: [string, string][] = [];
  for (const t of tickers) {
    plan.push(['quote', t], ['metric', t]);
    if (t !== 'SPY') plan.push(['profile', t], ['news', t], ['calendar', t]);
    if (owned.includes(t)) plan.push(['eps', t]);
  }
  const keys = plan.map(([k, t]) => `fh:${k}:${t}`);
  const { data: rows } = await admin.from('fin_cache').select('key,data,at').in('key', keys);
  const cache = new Map<string, CacheRow>((rows || []).map((r: CacheRow) => [r.key, r]));
  const out: Record<string, Record<string, unknown>> = {};
  const fresh: CacheRow[] = [];
  let partial = false;
  // Спершу ціни, потім усе інше, щоб при ліміті ціни точно оновились.
  const order = [...plan.filter((x) => x[0] === 'quote'), ...plan.filter((x) => x[0] !== 'quote')];
  for (const [kind, t] of order) {
    const key = `fh:${kind}:${t}`;
    const hit = cache.get(key);
    const age = hit ? Date.now() - new Date(hit.at).getTime() : Infinity;
    const stale = kind === 'quote' && force ? age > 30e3 : age > TTL[kind];
    let val = hit?.data ?? null;
    if (stale && !partial) {
      try {
        val = await fetchers[kind](t);
        fresh.push({ key, data: val, at: new Date().toISOString() });
      } catch (e) {
        if (e instanceof LimitError) partial = true;
        else if ((e as Error).message === 'KEY') return { error: 'Finnhub не прийняв ключ. Перевір секрет FINNHUB_KEY.', code: 'KEY' };
      }
    }
    (out[t] ||= {})[kind] = val;
  }
  if (fresh.length) await admin.from('fin_cache').upsert(fresh);
  const quoteAt = Math.max(0, ...tickers.map((t) => {
    const f = fresh.find((r) => r.key === `fh:quote:${t}`) || cache.get(`fh:quote:${t}`);
    return f ? new Date(f.at).getTime() : 0;
  }));
  return { market: out, partial, quoteAt };
}

// ---------- IBKR Flex ----------
const attrs = (s: string) => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? null;
const FLEX = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService';

function parseStatement(xml: string) {
  const rows = [...xml.matchAll(/<OpenPosition\s([^>]*?)\/?>/g)].map((m) => attrs(m[1]));
  const summary = rows.some((r) => r.levelOfDetail === 'SUMMARY') ? rows.filter((r) => r.levelOfDetail === 'SUMMARY') : rows;
  const merged = new Map<string, { t: string; qty: number; cost: number }>();
  const skipped: string[] = [];
  for (const r of summary) {
    const t = (r.symbol || '').trim().toUpperCase().split(' ')[0];
    const qty = parseFloat(r.position ?? r.quantity ?? '');
    if (!t || !isFinite(qty) || qty <= 0) continue;
    if (r.assetCategory && !/^(STK|ETF)$/i.test(r.assetCategory)) { skipped.push(t); continue; }
    if (r.currency && r.currency !== 'USD') { skipped.push(`${t} ${r.currency}`); continue; }
    let cost = parseFloat(r.costBasisPrice ?? r.openPrice ?? '');
    if (!isFinite(cost)) { const tot = parseFloat(r.costBasisMoney ?? ''); cost = isFinite(tot) ? Math.abs(tot / qty) : 0; }
    const prev = merged.get(t);
    if (prev) { const q2 = prev.qty + qty; prev.cost = (prev.cost * prev.qty + cost * qty) / q2; prev.qty = q2; }
    else merged.set(t, { t, qty, cost });
  }
  const cashRows = [...xml.matchAll(/<CashReportCurrency\s([^>]*?)\/?>/g)].map((m) => attrs(m[1]));
  const cashRow = cashRows.find((r) => r.currency === 'BASE_SUMMARY') || cashRows.find((r) => r.currency === 'USD');
  const cash = cashRow ? parseFloat(cashRow.endingCash ?? cashRow.endingSettledCash ?? '0') || 0 : null;
  const st = xml.match(/<FlexStatement\s([^>]*?)>/);
  const meta = st ? attrs(st[1]) : {};
  return { positions: [...merged.values()], cash, skipped, asOf: meta.toDate || null, generated: meta.whenGenerated || null };
}

async function flex(force: boolean) {
  if (!FLEX_TOKEN || !FLEX_QUERY) return { error: 'Токен або Query ID для IBKR ще не додано в секрети Supabase.', code: 'NO_FLEX' };
  const { data: hit } = await admin.from('fin_cache').select('data,at').eq('key', 'ibkr:flex').maybeSingle();
  if (hit && !force && Date.now() - new Date(hit.at).getTime() < TTL.flex) return { ...(hit.data as object), cached: true };

  const send = await fetch(`${FLEX}/SendRequest?t=${encodeURIComponent(FLEX_TOKEN)}&q=${encodeURIComponent(FLEX_QUERY)}&v=3`, { headers: { 'User-Agent': 'finansy-na-sviy-lad/1.0' } });
  const sendXml = await send.text();
  const ref = tag(sendXml, 'ReferenceCode');
  if (tag(sendXml, 'Status') !== 'Success' || !ref) {
    const msg = tag(sendXml, 'ErrorMessage') || 'IBKR не прийняв запит.';
    if (hit) return { ...(hit.data as object), cached: true, warning: msg };
    return { error: `IBKR відповів так. ${msg}`, code: 'FLEX' };
  }
  for (let i = 0; i < 8; i++) {
    await sleep(i === 0 ? 2000 : 4000);
    const res = await fetch(`${FLEX}/GetStatement?t=${encodeURIComponent(FLEX_TOKEN)}&q=${encodeURIComponent(ref)}&v=3`, { headers: { 'User-Agent': 'finansy-na-sviy-lad/1.0' } });
    const xml = await res.text();
    if (xml.includes('<FlexQueryResponse') || xml.includes('<FlexStatements')) {
      const data = parseStatement(xml);
      await admin.from('fin_cache').upsert({ key: 'ibkr:flex', data, at: new Date().toISOString() });
      return data;
    }
    const code = tag(xml, 'ErrorCode');
    if (code && code !== '1019' && code !== '1018') {
      const msg = tag(xml, 'ErrorMessage') || 'Помилка IBKR.';
      if (hit) return { ...(hit.data as object), cached: true, warning: msg };
      return { error: `IBKR відповів так. ${msg}`, code: 'FLEX' };
    }
  }
  if (hit) return { ...(hit.data as object), cached: true, warning: 'IBKR ще готує звіт.' };
  return { error: 'IBKR ще готує звіт. Спробуй за хвилину.', code: 'FLEX_WAIT' };
}


// ---------- Історія цін (для графіків) ----------
// Основне джерело Yahoo Finance chart API, запасне Stooq (лише денні дані).
const RANGES: Record<string, { y: string; i: string; ttl: number; days: number }> = {
  '1D': { y: '1d', i: '5m', ttl: 5 * MIN, days: 1 },
  '1W': { y: '5d', i: '30m', ttl: 15 * MIN, days: 7 },
  '1M': { y: '1mo', i: '1d', ttl: 6 * HOUR, days: 31 },
  '3M': { y: '3mo', i: '1d', ttl: 6 * HOUR, days: 92 },
  'YTD': { y: 'ytd', i: '1d', ttl: 6 * HOUR, days: 366 },
  '1Y': { y: '1y', i: '1d', ttl: 6 * HOUR, days: 366 },
  '5Y': { y: '5y', i: '1wk', ttl: 24 * HOUR, days: 1830 }
};
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept': 'application/json,text/csv,*/*' };

async function yahoo(t: string, r: { y: string; i: string }) {
  for (const host of ['query1', 'query2']) {
    try {
      const res = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?range=${r.y}&interval=${r.i}&includePrePost=false`, { headers: UA });
      if (!res.ok) continue;
      const j = await res.json();
      const x = j?.chart?.result?.[0];
      const ts: number[] = x?.timestamp || [];
      const cl: (number | null)[] = x?.indicators?.quote?.[0]?.close || [];
      const out = { ts: [] as number[], c: [] as number[] };
      ts.forEach((v, k) => { const c = cl[k]; if (typeof c === 'number' && isFinite(c)) { out.ts.push(v * 1000); out.c.push(Math.round(c * 10000) / 10000); } });
      if (out.ts.length > 1) return { ...out, src: 'yahoo' };
    } catch { /* пробуємо далі */ }
  }
  return null;
}

async function stooq(t: string, days: number) {
  try {
    const res = await fetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(t.toLowerCase().replace('.', '-'))}.us&i=d`, { headers: UA });
    if (!res.ok) return null;
    const lines = (await res.text()).trim().split('\n').slice(1);
    const from = Date.now() - days * DAY;
    const out = { ts: [] as number[], c: [] as number[] };
    for (const ln of lines) {
      const [d, , , , c] = ln.split(',');
      const ms = Date.parse(d + 'T21:00:00Z');
      const v = parseFloat(c);
      if (ms >= from && isFinite(v)) { out.ts.push(ms); out.c.push(v); }
    }
    return out.ts.length > 1 ? { ...out, src: 'stooq' } : null;
  } catch { return null; }
}

async function history(tickers: string[], range: string) {
  const r = RANGES[range] || RANGES['1Y'];
  const list = [...new Set([...tickers, 'SPY'])].slice(0, 30);
  const keys = list.map((t) => `hist:${range}:${t}`);
  const { data: rows } = await admin.from('fin_cache').select('key,data,at').in('key', keys);
  const cache = new Map<string, CacheRow>((rows || []).map((x: CacheRow) => [x.key, x]));
  const out: Record<string, unknown> = {};
  const fresh: CacheRow[] = [];
  const missing: string[] = [];
  const work = list.map((t) => async () => {
    const key = `hist:${range}:${t}`;
    const hit = cache.get(key);
    if (hit && Date.now() - new Date(hit.at).getTime() < r.ttl && hit.data) { out[t] = hit.data; return; }
    let data = await yahoo(t, r);
    if (!data && r.i !== '5m' && r.i !== '30m') data = await stooq(t, r.days);
    if (data) { out[t] = data; fresh.push({ key, data, at: new Date().toISOString() }); }
    else if (hit?.data) out[t] = hit.data;
    else missing.push(t);
  });
  for (let k = 0; k < work.length; k += 4) await Promise.all(work.slice(k, k + 4).map((f) => f()));
  if (fresh.length) await admin.from('fin_cache').upsert(fresh);
  return { range, series: out, missing };
}

// ---------- Вхід ----------
Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return json({ error: 'Потрібен вхід.', code: 'AUTH' }, 401, origin);
  const { data: owner } = await admin.from('fin_owner').select('user_id').maybeSingle();
  if (!owner || owner.user_id !== auth.user.id) return json({ error: 'Немає доступу.', code: 'FORBIDDEN' }, 403, origin);

  let body: any = {};
  try { body = await req.json(); } catch { /* порожнє тіло */ }
  const clean = (arr: unknown) => (Array.isArray(arr) ? arr : []).map((x) => String(x).toUpperCase()).filter((x) => /^[A-Z0-9.\-]{1,10}$/.test(x));

  try {
    if (body.action === 'status') return json({ finnhub: !!FINNHUB_KEY, flex: !!(FLEX_TOKEN && FLEX_QUERY) }, 200, origin);
    if (body.action === 'market') return json(await market(clean(body.owned), clean(body.watch), !!body.force), 200, origin);
    if (body.action === 'flex') return json(await flex(!!body.force), 200, origin);
    if (body.action === 'history') return json(await history(clean(body.tickers), String(body.range || '1Y')), 200, origin);
    return json({ error: 'Невідома дія.' }, 400, origin);
  } catch (e) {
    console.error(e);
    return json({ error: 'Серверна помилка.', code: 'SERVER' }, 500, origin);
  }
});
