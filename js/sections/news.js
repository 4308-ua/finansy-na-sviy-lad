import { esc, dayMonth, monthShort } from '../lib/format.js';
import { IMPACT } from './overview.js';

const WINDOW = 120;

export default {
  id: 'news',
  num: '04',
  label: 'НОВИНИ І ЗВІТИ',
  hero: () => ['ЗВІТИ', 'ПОДІЇ ПО ТВОЇХ КОМПАНІЯХ'],
  summary: ({ data }) => {
    const e = data.earnings[0];
    return { text: e ? `ЗВІТ ${e.t} ЧЕРЕЗ ${e.in} ДН.` : 'ЗВІТІВ НЕМАЄ', cls: 'muted' };
  },
  render({ data, state, today }) {
    const pc = (d) => ((d / WINDOW) * 100).toFixed(2) + '%';
    const months = [];
    for (let d = 1; d <= WINDOW; d++) {
      const dt = new Date(today); dt.setDate(dt.getDate() + d);
      if (dt.getDate() === 1) months.push({ d, label: monthShort(dt) + (dt.getMonth() === 0 ? ' ' + dt.getFullYear() : '') });
    }
    const tickers = ['ALL', ...new Set(data.news.map((n) => n.t))];
    const nt = state.nt || 'ALL';
    const feed = data.news.filter((n) => nt === 'ALL' || n.t === nt);
    const r = data.lastReport;
    const rDate = data.news.find((n) => n.type === 'ЗВІТ' && n.t === r.t);
    const rd = new Date(today); if (rDate) rd.setDate(rd.getDate() - rDate.days);

    return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px">
      <span class="label">КАЛЕНДАР ЗВІТІВ · ${WINDOW} ДНІВ</span>
    </div>
    <div class="scroll-x"><div class="timeline" style="min-width:640px">
      <div class="axis"></div>
      ${months.map((m) => `<div class="month" style="left:${pc(m.d)}"><span class="mono muted">${m.label}</span></div>`).join('')}
      <span class="now-label mono">ЗАРАЗ</span><span class="now-dot"></span>
      ${data.earnings.filter((e) => e.in <= WINDOW).map((e) => `<div class="ev ${e.in <= 7 ? 'soon' : ''}" style="left:${pc(e.in)}" title="${esc(e.t)} ${esc(e.q)} через ${e.in} дн."><b>${esc(e.t)}</b><i></i></div>`).join('')}
    </div></div>

    <div class="split" style="border-top:1.5px solid var(--line-2);padding-top:18px">
      <div class="main">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px">
          <span class="label">СТРІЧКА</span>
          <div class="pills" role="group" aria-label="Тікер">
            ${tickers.map((t) => `<button type="button" class="pill ${t === nt ? 'on' : ''}" data-act="nt" data-id="${esc(t)}" aria-pressed="${t === nt}">${t === 'ALL' ? 'УСІ' : esc(t)}</button>`).join('')}
          </div>
        </div>
        ${feed.map((n) => {
          const d = new Date(today); d.setDate(d.getDate() - n.days);
          const [txt, cls] = IMPACT[n.impact];
          return `<div class="feed-row">
            <span class="mono faint">${dayMonth(d)}</span>
            <span class="tk" style="font-size:16px">${esc(n.t)}</span>
            <span><span class="mono muted" style="font-size:10px;margin-right:8px">${esc(n.type)}</span><span style="font-weight:600">${esc(n.title)}</span>
              <span style="display:block;color:var(--muted);font-size:13px;margin-top:2px">[Підсумок від моделі з'явиться після підключення джерела новин]</span></span>
            <span class="mono ${cls}" style="font-size:10px;white-space:nowrap">${txt}</span>
          </div>`;
        }).join('')}
      </div>
      <aside class="side card" style="align-self:flex-start">
        <div class="mono muted">ОСТАННІЙ ЗВІТ · ${dayMonth(rd)}</div>
        <div class="big" style="font-size:44px;margin:4px 0 10px">${esc(r.t)} ${esc(r.q)}</div>
        <div class="rtable">
          <span class="h">ПОКАЗНИК</span><span class="h">ФАКТ</span><span class="h">ОЧІК.</span><span class="h">РІЗНИЦЯ</span>
          ${['Виручка', 'EPS', 'Прогноз'].map((m) => `<span>${m}</span><span class="num">[ ]</span><span class="num">[ ]</span><span class="num">[ ]</span>`).join('')}
        </div>
        <div class="label" style="margin-top:12px">ДЛЯ ТЕЗИ ПРО ${esc(r.thesis.toUpperCase())}</div>
        <p style="color:var(--body)">[Що змінилося для тези · коротко від моделі]</p>
      </aside>
    </div>`;
  }
};
