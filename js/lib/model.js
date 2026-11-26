// Збирає одну модель для всіх секцій: або з твоїх позицій і живих даних, або з демо.
import * as demo from '../data/demo.js';

const DAY = 864e5;
const wavg = (items) => {
  const ok = items.filter((x) => x.v != null && x.w > 0);
  const w = ok.reduce((a, x) => a + x.w, 0);
  return w ? ok.reduce((a, x) => a + x.v * x.w, 0) / w : null;
};

export function demoModel(user) {
  const now = Date.now();
  return {
    isDemo: true,
    hasKey: !!user.key,
    portfolio: { ...demo.portfolio, equity: demo.portfolio.value - demo.portfolio.cash, dividendsEstimate: false },
    positions: [],
    quotes: demo.quotes.map((q) => ({ ...q, target: null, dp: null })),
    news: demo.news.map((n) => ({ ...n, at: now - n.days * DAY, summary: '' })),
    earnings: demo.earnings,
    lastReport: { t: demo.lastReport.t, q: demo.lastReport.q, rows: [] },
    theses: user.theses,
    goals: user.goals
  };
}

export function liveModel(user, market) {
  const m = (t) => market[t] || {};
  const owned = user.positions.map((p) => p.t);
  const brokenThesis = new Set(user.theses.filter((t) => t.status === 'broken').map((t) => t.t));

  const positions = user.positions.map((p) => {
    const q = m(p.t).quote, mt = m(p.t).metric || {};
    const price = q?.c ?? null;
    const used = price ?? p.cost;
    return {
      ...p, n: m(p.t).profile?.name || '', price, used, value: p.qty * used, prevValue: q ? p.qty * q.pc : null,
      pl: price != null ? p.qty * (price - p.cost) : null, plPct: price != null && p.cost ? (price / p.cost - 1) * 100 : null,
      dp: q?.dp ?? null, metric: mt
    };
  });
  const equity = positions.reduce((a, p) => a + p.value, 0);
  const cash = +user.cash || 0;
  const value = equity + cash;
  const invested = positions.reduce((a, p) => a + p.qty * p.cost, 0);
  positions.forEach((p) => { p.share = value ? (p.value / value) * 100 : 0; });
  const hasPrices = positions.some((p) => p.price != null);

  const spy = m('SPY');
  const spM = spy.metric || {};
  const wret = (key) => wavg(positions.map((p) => ({ v: p.metric[key], w: p.value })));
  const dayUsd = positions.reduce((a, p) => a + (p.prevValue != null ? p.value - p.prevValue : 0), 0);
  const prevEq = positions.reduce((a, p) => a + (p.prevValue ?? 0), 0);
  const usdFrom = (pct) => (pct == null ? null : equity - equity / (1 + pct / 100));
  const per = (id, label, pct, sp) => ({ id, label, pct, usd: usdFrom(pct), sp });
  const periods = [
    { id: 'd', label: 'ДЕНЬ', pct: prevEq ? (dayUsd / prevEq) * 100 : null, usd: prevEq ? dayUsd : null, sp: spy.quote?.dp ?? null },
    per('w', '5 ДНІВ', wret('r5d'), spM.r5d ?? null),
    per('q', '3 МІСЯЦІ', wret('r13w'), spM.r13w ?? null),
    per('h', 'ПІВРОКУ', wret('r26w'), spM.r26w ?? null),
    per('ytd', 'З ПОЧАТКУ РОКУ', wret('ytd'), spM.ytd ?? null),
    per('y', 'РІК', wret('r52w'), spM.r52w ?? null),
    { id: 'a', label: 'УВЕСЬ ЧАС', pct: hasPrices && invested ? (equity / invested - 1) * 100 : null, usd: hasPrices ? equity - invested : null, sp: null }
  ];

  const beta = wavg(positions.map((p) => ({ v: p.metric.beta, w: p.value })));
  const pY = wret('r52w'), sY = spM.r52w ?? null;
  const alpha = pY != null && sY != null && beta != null ? pY - beta * sY : null;
  const divYield = wavg(positions.map((p) => ({ v: p.metric.div ?? 0, w: p.value })));
  const metrics = [
    { label: 'Дохідність за рік', you: pY, sp: sY, kind: 'pct' },
    { label: 'Альфа, спрощено', you: alpha, sp: 0, kind: 'pct' },
    { label: 'Бета', you: beta, sp: 1, kind: 'num2' },
    { label: 'Дивідендна дохідність', you: divYield, sp: spM.div ?? null, kind: 'plain' }
  ].filter((x) => x.you != null);

  const allocation = positions.slice().sort((a, b) => b.value - a.value).map((p) => ({ t: p.t, n: p.n.toUpperCase(), target: p.target ?? null, actual: Math.round(p.share) }));
  if (cash > 0) allocation.push({ t: 'ГОТІВКА', n: 'USD У БРОКЕРА', target: user.cashTarget ?? null, actual: Math.round((cash / value) * 100) });

  const tickers = [...new Set([...owned, ...user.watch])];
  const quotes = tickers.map((t) => {
    const r = m(t), q = r.quote, mt = r.metric || {}, pos = positions.find((p) => p.t === t);
    const price = q?.c ?? pos?.cost ?? null;
    const own = !!pos;
    const rules = own ? [
      ['Частка вище цілі на 5 п.п.', pos.target != null && pos.share > pos.target + 5],
      ['P/E вище середнього за 5 років на 10%', mt.pe != null && mt.pe5 != null && mt.pe > mt.pe5 * 1.1],
      ['Теза позначена як зламана', brokenThesis.has(t)]
    ] : null;
    return {
      t, n: (r.profile?.name || '').toUpperCase(), price, lo: mt.lo, hi: mt.hi, pe: mt.pe, pe5: mt.pe5, dp: q?.dp ?? null,
      own, share: pos ? Math.round(pos.share) : null, target: pos?.target ?? null, rules, noData: !q || mt.hi == null
    };
  });

  const news = [];
  for (const t of tickers) for (const n of m(t).news || []) news.push({ ...n, t, type: 'НОВИНА', top: owned.includes(t) });
  news.sort((a, b) => b.at - a.at);

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const earnings = [];
  for (const t of tickers) {
    for (const e of m(t).calendar || []) {
      const d = new Date(e.date + 'T00:00:00');
      const inDays = Math.round((d - today) / DAY);
      if (inDays >= 0) earnings.push({ in: inDays, t, q: e.quarter ? 'Q' + e.quarter : '', date: e.date });
    }
  }
  earnings.sort((a, b) => a.in - b.in);

  // Останній звіт: найсвіжіший серед позицій, з фактом і прогнозом EPS.
  let lastReport = null;
  for (const t of owned) {
    const rows = (m(t).eps || []).filter((e) => e.actual != null);
    if (!rows.length) continue;
    if (!lastReport || rows[0].period > lastReport.period) {
      lastReport = { t, q: rows[0].quarter ? `Q${rows[0].quarter} ${rows[0].year}` : rows[0].period, period: rows[0].period, rows };
    }
  }

  return {
    isDemo: false, hasKey: !!user.key, hasPrices,
    portfolio: {
      value, equity, invested, cash, periods, metrics, beta, allocation,
      dividendsYear: equity * ((divYield || 0) / 100), dividendYield: divYield || 0, dividendsEstimate: true,
      watchCount: user.watch.filter((t) => !owned.includes(t)).length
    },
    positions, quotes, news, earnings, lastReport, theses: user.theses, goals: user.goals
  };
}

export function buildModel(user, market, status) {
  const m = user.positions.length ? liveModel(user, market || {}) : demoModel(user);
  m.status = status || { state: 'idle' };
  return m;
}
