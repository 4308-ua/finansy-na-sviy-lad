import { esc, money, dec, signed, tone, arrow, dayMonth } from '../lib/format.js';
import { comparisonChart } from '../lib/charts.js';

const IMPACT = { pro: ['ЗА ТЕЗУ', 'up'], con: ['ПРОТИ ТЕЗИ', 'down'], neutral: ['НЕЙТРАЛЬНО', 'faint'] };
export { IMPACT };

const fmtMetric = (m, v) => {
  if (m.kind === 'pct') return v === 0 ? '0' : signed(v);
  if (m.kind === 'num2') return dec(v, 2);
  return dec(v) + '%';
};
const metricTone = (m) => {
  if (m.kind !== 'pct' || m.you === 0) return '';
  return m.you >= 0 ? 'up' : 'down';
};

export default {
  id: 'overview',
  num: '01',
  label: 'ОГЛЯД ПОРТФЕЛЯ',
  hero: ({ data }) => [money(data.portfolio.value), 'ВАРТІСТЬ ПОРТФЕЛЯ · IBKR'],
  summary: ({ data }) => {
    const d = data.portfolio.periods[0];
    return { text: money(data.portfolio.value) + ' · ' + signed(d.pct) + ' ЗА ДЕНЬ', cls: tone(d.pct) };
  },
  render({ data, state, today }) {
    const p = data.portfolio;
    const per = p.periods.find((x) => x.id === state.per) || p.periods[3];
    const diff = per.pct - per.sp;
    const over = p.allocation.filter((a) => a.actual - a.target > 5);
    const scale = 100 / 70;
    const top = data.news.filter((n) => n.top).slice(0, 3);
    const nextReport = data.earnings[0];
    const nextThesis = data.theses.find((t) => t.status === 'ok' && /ЗВІТУ/.test(t.review));
    const profit = p.value - p.invested;
    const ownCount = data.quotes.filter((q) => q.own).length;

    return `
    <div class="split">
      <div class="main">
        <div class="pills" role="group" aria-label="Період">
          ${p.periods.map((x) => `<button type="button" class="pill ${x.id === per.id ? 'on' : ''}" data-act="per" data-id="${x.id}" aria-pressed="${x.id === per.id}">${x.label}</button>`).join('')}
        </div>
        <div class="change">
          <span class="money ${tone(per.usd)}">${arrow(per.usd)}${money(per.usd)}</span>
          <span class="pct ${tone(per.pct)}">${signed(per.pct)}</span>
          <span class="mono muted" style="font-size:12px">S&amp;P 500 ${signed(per.sp)} · РІЗНИЦЯ ${signed(diff, ' П.П.')}</span>
        </div>
        ${comparisonChart(per)}
        <div class="legend mono muted" style="margin-top:4px">
          <span><i style="border-top:2.5px solid var(--ink)"></i>ПОРТФЕЛЬ</span>
          <span><i style="border-top:2px dashed var(--faint)"></i>S&amp;P 500</span>
          <span>${per.since}</span>
        </div>

        <div class="sec-head" style="margin-top:34px">
          <h2>АЛОКАЦІЇ</h2><span class="mono muted">ВЕРТИКАЛЬНА РИСКА ЦЕ ЦІЛЬ</span>
        </div>
        ${p.allocation.map((a) => {
          const off = Math.abs(a.actual - a.target) > 5;
          return `<div class="alloc-row">
            <div><div class="tk" style="font-size:19px">${esc(a.t)}</div><div class="mono faint" style="font-size:10px">${esc(a.n)}</div></div>
            <div class="track"><div class="fill ${off ? 'over' : ''}" style="width:${Math.min(100, a.actual * scale).toFixed(1)}%"></div><div class="tgt" style="left:calc(${(a.target * scale).toFixed(1)}% - 1px)"></div></div>
            <div style="text-align:right"><span class="tk ${off ? 'warn' : ''}" style="font-size:22px">${a.actual}%</span><span class="mono muted"> ЦІЛЬ ${a.target}%</span></div>
          </div>`;
        }).join('')}
        ${over.length ? `<p class="hint" style="margin-top:10px">${over.map((a) => `${esc(a.t)} перевищує ціль на ${a.actual - a.target} п.п.`).join(' ')} Деталі у секції «Діпи і хаї».</p>` : ''}
      </div>

      <aside class="side">
        <div class="label">ПРОТИ S&amp;P 500 · ЗА РІК</div>
        <div class="mtable">
          <span class="h">ПОКАЗНИК</span><span class="h" style="text-align:right">ТИ</span><span class="h" style="text-align:right">S&amp;P 500</span>
          ${p.metrics.map((m) => `<span>${esc(m.label)}</span><span class="r ${metricTone(m)}">${fmtMetric(m, m.you)}</span><span class="r muted">${fmtMetric(m, m.sp)}</span>`).join('')}
        </div>
        <p class="hint">Бета ${dec(p.beta, 2)} означає, що портфель у середньому рухається на ${Math.round(Math.abs(p.beta - 1) * 100)}% ${p.beta >= 1 ? 'сильніше' : 'слабше'} за ринок, і вгору, і вниз.</p>

        <div class="label" style="margin-top:14px">ВАЖЛИВЕ</div>
        ${nextReport ? `<div class="now-card is-now"><span class="mono" style="padding-top:3px">ЗАРАЗ</span><div><div class="t">ЗВІТ ${esc(nextReport.t)}</div><div class="mono muted">ЧЕРЕЗ ${nextReport.in} ДН.</div></div></div>` : ''}
        ${nextThesis ? `<div class="now-card"><span class="mono muted" style="padding-top:3px">ДАЛІ</span><div><div class="t">ПЕРЕГЛЯНУТИ ТЕЗУ ${esc(nextThesis.t)}</div><div class="mono muted">${esc(nextThesis.review)}</div></div></div>` : ''}
        ${top.map((n) => {
          const d = new Date(today); d.setDate(d.getDate() - n.days);
          const [txt, cls] = IMPACT[n.impact];
          return `<div class="news-mini"><span class="mono faint">${dayMonth(d)}</span><div><span class="tk" style="margin-right:8px">${esc(n.t)}</span>${esc(n.title)}<div class="mono ${cls}" style="font-size:10px">${txt}</div></div></div>`;
        }).join('')}
      </aside>
    </div>

    <div class="stats" style="margin-top:34px">
      <div class="stat"><div class="label">ВНЕСЕНО</div><div class="v">${money(p.invested)}</div><div class="mono muted">ПРИБУТОК <span class="${tone(profit)}">${money(profit)}</span></div></div>
      <div class="stat"><div class="label">ДИВІДЕНДИ ЗА РІК</div><div class="v">${money(p.dividendsYear)}</div><div class="mono muted">ДОХІДНІСТЬ ${dec(p.dividendYield)}%</div></div>
      <div class="stat"><div class="label">ПОЗИЦІЙ</div><div class="v">${ownCount} + ${p.watchCount}</div><div class="mono muted">У ПОРТФЕЛІ · У СПОСТЕРЕЖЕННІ</div></div>
      <div class="stat"><div class="label">ГОТІВКА В IBKR</div><div class="v">${money(p.cash)}</div><div class="mono muted">${Math.round(p.cash / p.value * 100)}% ПОРТФЕЛЯ</div></div>
    </div>`;
  }
};
