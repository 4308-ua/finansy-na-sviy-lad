// Історія вартості портфеля і показники ризику з неї.

export const RANGES = [
  { id: '1D', label: 'ДЕНЬ' },
  { id: '1W', label: 'ТИЖДЕНЬ' },
  { id: '1M', label: 'МІСЯЦЬ' },
  { id: '3M', label: '3 МІСЯЦІ' },
  { id: 'YTD', label: 'З ПОЧАТКУ РОКУ' },
  { id: '1Y', label: 'РІК' },
  { id: '5Y', label: '5 РОКІВ' }
];

// Вартість портфеля в кожній точці часу за поточною кількістю акцій.
// Таймлайн беремо з SPY (або з найдовшого ряду), ціни заповнюємо останнім відомим значенням.
export function portfolioSeries(positions, cash, series) {
  const owned = positions.filter((p) => series[p.t]?.ts?.length);
  const ref = series.SPY?.ts?.length ? series.SPY : owned.map((p) => series[p.t]).sort((a, b) => b.ts.length - a.ts.length)[0];
  if (!ref || !owned.length) return null;
  const ts = ref.ts;
  const lookup = owned.map((p) => {
    const s = series[p.t];
    const vals = new Array(ts.length);
    let j = 0, last = s.c[0];
    for (let i = 0; i < ts.length; i++) {
      while (j < s.ts.length && s.ts[j] <= ts[i] + 60e3) { last = s.c[j]; j++; }
      vals[i] = last;
    }
    return { qty: p.qty, vals };
  });
  const v = ts.map((_, i) => cash + lookup.reduce((a, x) => a + x.qty * x.vals[i], 0));
  const sp = series.SPY?.ts?.length ? series.SPY.c.slice(0, ts.length) : null;
  const missing = positions.filter((p) => !series[p.t]?.ts?.length).map((p) => p.t);
  return { ts, v, sp, missing };
}

// Показники ризику з денного ряду за рік.
export function riskStats(s, riskFree = 4) {
  if (!s || s.v.length < 30) return null;
  const r = [];
  for (let i = 1; i < s.v.length; i++) r.push(s.v[i] / s.v[i - 1] - 1);
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1));
  const vol = sd * Math.sqrt(252) * 100;
  let peak = s.v[0], mdd = 0;
  for (const x of s.v) { peak = Math.max(peak, x); mdd = Math.min(mdd, x / peak - 1); }
  const total = (s.v[s.v.length - 1] / s.v[0] - 1) * 100;
  const sharpe = vol ? (total - riskFree) / vol : null;
  let beta = null, spVol = null, spMdd = null, spTotal = null;
  if (s.sp && s.sp.length === s.v.length) {
    const m = [];
    for (let i = 1; i < s.sp.length; i++) m.push(s.sp[i] / s.sp[i - 1] - 1);
    const mm = m.reduce((a, b) => a + b, 0) / m.length;
    let cov = 0, varM = 0;
    for (let i = 0; i < m.length; i++) { cov += (r[i] - mean) * (m[i] - mm); varM += (m[i] - mm) ** 2; }
    beta = varM ? cov / varM : null;
    spVol = Math.sqrt(varM / (m.length - 1)) * Math.sqrt(252) * 100;
    let pk = s.sp[0]; spMdd = 0;
    for (const x of s.sp) { pk = Math.max(pk, x); spMdd = Math.min(spMdd, x / pk - 1); }
    spMdd *= 100;
    spTotal = (s.sp[s.sp.length - 1] / s.sp[0] - 1) * 100;
  }
  return { vol, mdd: mdd * 100, sharpe, beta, total, spVol, spMdd, spTotal, spSharpe: spVol ? (spTotal - riskFree) / spVol : null };
}

// Демо ряд для режиму без входу.
export function demoSeries(range, value, pct, spPct) {
  const n = { '1D': 78, '1W': 65, '1M': 22, '3M': 64, 'YTD': 230, '1Y': 252, '5Y': 260 }[range] || 60;
  const span = { '1D': 6.5 * 36e5, '1W': 5 * 864e5, '1M': 30 * 864e5, '3M': 91 * 864e5, 'YTD': 330 * 864e5, '1Y': 365 * 864e5, '5Y': 5 * 365 * 864e5 }[range];
  const end = Date.now();
  const start = value / (1 + pct / 100);
  const ts = [], v = [], sp = [];
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const wob = i === 0 || i === n - 1 ? 0 : Math.sin(i * 0.9) * 0.006 + Math.sin(i * 0.23 + 1) * 0.012;
    ts.push(end - span + span * k);
    v.push(start * (1 + (pct / 100) * k + wob * (1 + Math.abs(pct) / 10)));
    sp.push(500 * (1 + (spPct / 100) * k + wob * 0.8));
  }
  return { ts, v, sp, missing: [] };
}
