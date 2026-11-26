import { esc, dayMonth, monthShort, dec, signed, tone } from '../lib/format.js';
import { IMPACT } from './overview.js';

const WINDOW = 120;

function reportCard(r, isDemo) {
  if (!r) return `<aside class="side card" style="align-self:flex-start"><div class="label">ОСТАННІЙ ЗВІТ</div><p class="hint">Дані про звіти з’являться після оновлення з ключем Finnhub.</p></aside>`;
  const rows = r.rows || [];
  return `<aside class="side card" style="align-self:flex-start">
    <div class="mono muted">ОСТАННІЙ ЗВІТ · EPS ЗА 4 КВАРТАЛИ</div>
    <div class="big" style="font-size:44px;margin:4px 0 10px">${esc(r.t)} ${esc(r.q)}</div>
    ${rows.length ? `<div class="rtable">
      <span class="h">КВАРТАЛ</span><span class="h">ФАКТ</span><span class="h">ПРОГНОЗ</span><span class="h">СЮРПРИЗ</span>
      ${rows.map((x) => `<span>${x.quarter ? 'Q' + x.quarter + ' ' + x.year : esc(x.period)}</span><span class="num">${x.actual != null ? dec(x.actual, 2) : 'Н/Д'}</span><span class="num muted">${x.estimate != null ? dec(x.estimate, 2) : 'Н/Д'}</span><span class="num ${x.surprise != null ? tone(x.surprise) : 'faint'}">${x.surprise != null ? signed(x.surprise) : 'Н/Д'}</span>`).join('')}
    </div>` : `<p class="hint">${isDemo ? 'У демо режимі цифр звіту немає.' : 'Цифр звіту поки немає.'}</p>`}
    <p class="hint" style="margin-top:12px">Виручку, прогноз компанії і що це означає для тези додамо разом з підсумками від моделі.</p>
  </aside>`;
}

export default {
  id: 'news',
  num: '04',
  label: 'НОВИНИ І ЗВІТИ',
  hero: () => ['ЗВІТИ', 'ПОДІЇ ПО ТВОЇХ КОМПАНІЯХ'],
  summary: ({ data }) => {
    const e = data.earnings[0];
    return { text: e ? `ЗВІТ ${e.t} ${e.in === 0 ? 'СЬОГОДНІ' : 'ЧЕРЕЗ ' + e.in + ' ДН.'}` : data.news.length ? data.news.length + ' НОВИН' : 'ПОДІЙ НЕМАЄ', cls: 'muted' };
  },
  render({ data, state, today }) {
    const pc = (d) => ((d / WINDOW) * 100).toFixed(2) + '%';
    const months = [];
    for (let d = 1; d <= WINDOW; d++) {
      const dt = new Date(today); dt.setDate(dt.getDate() + d);
      if (dt.getDate() === 1) months.push({ d, label: monthShort(dt) + (dt.getMonth() === 0 ? ' ' + dt.getFullYear() : '') });
    }
    const tickers = ['ALL', ...new Set(data.news.map((n) => n.t))];
    const nt = tickers.includes(state.nt) ? state.nt : 'ALL';
    const feed = data.news.filter((n) => nt === 'ALL' || n.t === nt).slice(0, 40);
    const events = data.earnings.filter((e) => e.in <= WINDOW);

    return `
    <div class="label" style="margin-bottom:6px">КАЛЕНДАР ЗВІТІВ · ${WINDOW} ДНІВ</div>
    <div class="scroll-x"><div class="timeline" style="min-width:640px">
      <div class="axis"></div>
      ${months.map((m) => `<div class="month" style="left:${pc(m.d)}"><span class="mono muted">${m.label}</span></div>`).join('')}
      <span class="now-label mono">ЗАРАЗ</span><span class="now-dot"></span>
      ${events.map((e) => `<div class="ev ${e.in <= 7 ? 'soon' : ''}" style="left:${pc(e.in)}" title="${esc(e.t)} ${esc(e.q)} через ${e.in} дн."><b>${esc(e.t)}</b><i></i></div>`).join('')}
    </div></div>
    ${events.length ? '' : '<p class="hint" style="margin:-8px 0 16px">Найближчих звітів не знайдено.</p>'}

    <div class="split" style="border-top:1.5px solid var(--line-2);padding-top:18px">
      <div class="main">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px">
          <span class="label">СТРІЧКА${data.isDemo ? '' : ' · 14 ДНІВ'}</span>
          <div class="pills" role="group" aria-label="Тікер">
            ${tickers.map((t) => `<button type="button" class="pill ${t === nt ? 'on' : ''}" data-act="nt" data-id="${esc(t)}" aria-pressed="${t === nt}">${t === 'ALL' ? 'УСІ' : esc(t)}</button>`).join('')}
          </div>
        </div>
        ${feed.map((n) => {
          const imp = n.impact ? IMPACT[n.impact] : null;
          const title = n.url ? `<a class="news-link" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : esc(n.title);
          return `<div class="feed-row">
            <span class="mono faint">${dayMonth(new Date(n.at))}</span>
            <span class="tk" style="font-size:16px">${esc(n.t)}</span>
            <span><span style="font-weight:600">${title}</span>
              ${n.summary ? `<span style="display:block;color:var(--muted);font-size:13px;margin-top:3px">${esc(n.summary)}</span>` : data.isDemo ? '<span style="display:block;color:var(--muted);font-size:13px;margin-top:3px">[Тут буде короткий зміст новини]</span>' : ''}</span>
            <span class="mono ${imp ? imp[1] : 'faint'}" style="font-size:10px;white-space:nowrap">${imp ? imp[0] : esc((n.source || '').toUpperCase())}</span>
          </div>`;
        }).join('')}
        ${feed.length ? '' : `<p class="hint" style="padding:12px 0">${data.hasKey ? 'Свіжих новин за 14 днів немає.' : 'Новини з’являться, коли додаси ключ Finnhub.'}</p>`}
      </div>
      ${reportCard(data.lastReport, data.isDemo)}
    </div>`;
  }
};
