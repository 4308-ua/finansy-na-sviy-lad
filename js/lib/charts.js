// Прості SVG графіки без бібліотек.
import { short } from './format.js';

// Плавна демо крива від 100 до 100+ret з легким шумом. Коли з'являться реальні дані, сюди підемо масив цін.
function synthSeries(ret, seed, amp, n = 32) {
  return Array.from({ length: n }, (_, i) => {
    const base = 100 * (1 + (ret / 100) * (i / (n - 1)));
    if (i === 0 || i === n - 1) return base;
    return base + Math.sin(i * 1.3 + seed) * amp + Math.sin(i * 0.37 + seed * 2) * amp * 1.4;
  });
}

export function comparisonChart(per, portfolioSeries, indexSeries) {
  const amp = Math.max(0.25, Math.abs(per.pct) * 0.12);
  const ps = portfolioSeries || synthSeries(per.pct, 1, amp);
  const ss = indexSeries || synthSeries(per.sp, 4, amp * 0.8);
  const all = [...ps, ...ss, 100];
  const mx = Math.max(...all), mn = Math.min(...all), k = 170 / ((mx - mn) || 1);
  const pts = (arr) => arr.map((v, i) => `${Math.round((i * 600) / (arr.length - 1))},${Math.round(10 + (mx - v) * k)}`).join(' ');
  const baseY = Math.round(10 + (mx - 100) * k);
  return `<svg class="chart" viewBox="0 0 600 190" role="img" aria-label="Портфель проти S&amp;P 500">
    <line x1="0" y1="${baseY}" x2="600" y2="${baseY}" stroke="var(--line)" stroke-dasharray="4 5"></line>
    <polyline points="${pts(ss)}" fill="none" stroke="var(--faint)" stroke-width="2" stroke-dasharray="6 5"></polyline>
    <polyline points="${pts(ps)}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"></polyline>
  </svg>`;
}

export function sparkline(values, label) {
  const mx = Math.max(...values), mn = Math.min(...values), k = 74 / ((mx - mn) || 1);
  const pts = values.map((v, i) => [Math.round((i * 296) / (values.length - 1)), Math.round(8 + (mx - v) * k)]);
  const last = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 300 90" role="img" aria-label="${label}" style="margin-top:0">
    <line x1="0" y1="8" x2="300" y2="8" stroke="var(--line-2)" stroke-dasharray="4 4"></line>
    <polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"></polyline>
    <circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="var(--ink)" stroke="var(--card)" stroke-width="2"></circle>
  </svg>`;
}

// Прогноз накопичень: лінія очікуваного, коридор, лінія цілі, точка досягнення.
export function projectionChart({ mid, lo, hi, target, startYear }) {
  const y = mid.length - 1;
  const top = Math.max(hi[y], target) * 1.08 || 1;
  const X = (k) => (48 + (y ? k / y : 0) * 588).toFixed(1);
  const Y = (v) => (220 - (v / top) * 205).toFixed(1);
  const line = mid.map((v, k) => `${X(k)},${Y(v)}`).join(' ');
  const band = hi.map((v, k) => `${X(k)},${Y(v)}`).concat(lo.map((v, k) => `${X(k)},${Y(v)}`).reverse()).join(' ');
  const hit = mid.findIndex((v) => v >= target);
  const ticks = [1 / 3, 2 / 3, 1].map((f) => top * f / 1.08);
  return `<svg class="chart" viewBox="0 0 640 250" role="img" aria-label="Прогноз накопичень">
    ${ticks.map((v) => `<line x1="48" y1="${Y(v)}" x2="636" y2="${Y(v)}" stroke="var(--band)"></line><text x="0" y="${(+Y(v) + 4).toFixed(1)}" fill="var(--faint)" font-family="IBM Plex Mono, monospace" font-size="8">${short(v)}</text>`).join('')}
    <line x1="48" y1="220" x2="636" y2="220" stroke="var(--line-2)"></line>
    <polygon points="${band}" fill="var(--ink)" fill-opacity=".08"></polygon>
    <line x1="48" y1="${Y(target)}" x2="636" y2="${Y(target)}" stroke="var(--muted)" stroke-dasharray="6 5"></line>
    <text x="52" y="${(+Y(target) - 6).toFixed(1)}" fill="var(--muted)" font-family="IBM Plex Mono, monospace" font-size="8">ЦІЛЬ ${short(target)}</text>
    <polyline points="${line}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"></polyline>
    ${hit >= 0 ? `<circle cx="${X(hit)}" cy="${Y(mid[hit])}" r="6" fill="var(--green)" stroke="var(--bg)" stroke-width="2"></circle>` : ''}
    <text x="48" y="240" fill="var(--faint)" font-family="IBM Plex Mono, monospace" font-size="8">${startYear}</text>
    <text x="636" y="240" fill="var(--faint)" font-family="IBM Plex Mono, monospace" font-size="8" text-anchor="end">${startYear + y}</text>
  </svg>`;
}

// Порівняння портфеля з S&P 500 за всі періоди: пари смуг від нульової осі.
export function comparisonBars(periods, selId, fmt) {
  const rows = periods.filter((p) => p.pct != null || p.sp != null);
  if (!rows.length) return '<p class="hint" style="margin-top:12px">Дохідність з’явиться після першого оновлення цін.</p>';
  const max = Math.max(1, ...rows.flatMap((p) => [Math.abs(p.pct ?? 0), Math.abs(p.sp ?? 0)]));
  const bar = (v, cls) => {
    if (v == null) return `<span class="cb-bar"><span class="cb-na mono faint">Н/Д</span></span>`;
    const w = (Math.abs(v) / max) * 50;
    const side = v >= 0 ? `left:50%;width:${w.toFixed(1)}%` : `left:${(50 - w).toFixed(1)}%;width:${w.toFixed(1)}%`;
    return `<span class="cb-bar"><i class="${cls}" style="${side}"></i></span>`;
  };
  return `<div class="cb" role="table" aria-label="Портфель проти S&amp;P 500 за періоди">
    ${rows.map((p) => `<button type="button" class="cb-row ${p.id === selId ? 'on' : ''}" data-act="per" data-id="${p.id}" role="row">
      <span class="mono cb-l">${p.label}</span>
      <span class="cb-bars">${bar(p.pct, 'me')}${bar(p.sp, 'sp')}</span>
      <span class="cb-v"><span class="num ${p.pct == null ? 'faint' : p.pct >= 0 ? 'up' : 'down'}">${p.pct == null ? 'Н/Д' : fmt(p.pct)}</span><span class="num muted">${p.sp == null ? 'Н/Д' : fmt(p.sp)}</span></span>
    </button>`).join('')}
  </div>`;
}

// Великий річний діапазон для картки акції замість графіка ціни.
export function rangeDetail(q, priceFmt) {
  if (q.lo == null || q.hi == null) return '<p class="hint">Річного діапазону ще немає.</p>';
  const pos = Math.min(1, Math.max(0, (q.price - q.lo) / ((q.hi - q.lo) || 1)));
  return `<div class="rd">
    <div class="rd-track"><i style="left:calc(${(pos * 100).toFixed(1)}% - 2px)"></i></div>
    <div class="rd-l mono"><span>МІН ${priceFmt(q.lo)}</span><span class="rd-now">ЗАРАЗ ${priceFmt(q.price)}</span><span>МАКС ${priceFmt(q.hi)}</span></div>
  </div>`;
}
