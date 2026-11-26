import { esc, dec, price } from '../lib/format.js';
import { sparkline } from '../lib/charts.js';

const CHIP = { 'ДЕШЕВО': 'fill-soft', 'ДЕШЕВШЕ': 'line-soft', 'ДОРОГО': 'fill-warn', 'БІЛЯ МАКСИМУМУ': 'line-warn', 'НОРМА': '' };

// Логіка вердикту. Пороги легко змінити тут.
export function analyse(q) {
  const pos = (q.price - q.lo) / ((q.hi - q.lo) || 1);
  const dd = Math.max(0, Math.round(((q.hi - q.price) / q.hi) * 100));
  const isHigh = pos > 0.85;
  let verdict;
  if (isHigh) verdict = q.pe > q.pe5 * 1.05 ? 'ДОРОГО' : 'БІЛЯ МАКСИМУМУ';
  else if (dd >= q.typ && q.pe < q.pe5) verdict = 'ДЕШЕВО';
  else if (dd >= q.typ * 0.6) verdict = 'ДЕШЕВШЕ';
  else verdict = 'НОРМА';
  return { ...q, pos: Math.min(1, Math.max(0, pos)), dd, isHigh, verdict };
}

export default {
  id: 'dips',
  num: '02',
  label: 'ДІПИ І ХАЇ',
  hero: () => ['ДІПИ І ХАЇ', 'ЩО ВПАЛО, ЩО ЗЛЕТІЛО І ЩО З ЦИМ РОБИТИ'],
  summary: ({ data }) => {
    const a = data.quotes.map(analyse);
    const cheap = a.filter((x) => x.verdict === 'ДЕШЕВО').length;
    const high = a.filter((x) => x.isHigh).length;
    return { text: `${cheap} ДЕШЕВО · ${high} БІЛЯ МАКСИМУМУ`, cls: 'muted' };
  },
  render({ data, state }) {
    const all = data.quotes.map(analyse).sort((a, b) => a.pos - b.pos);
    const mode = state.mode || 'all';
    const rows = all.filter((r) => mode === 'all' || (mode === 'high' ? r.isHigh : !r.isHigh));
    const sel = all.find((r) => r.t === state.sel) || rows[0] || all[0];
    const modes = [['all', 'УСЕ'], ['low', 'ДІПИ'], ['high', 'ХАЇ']];

    return `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-bottom:16px">
      <div class="pills" role="group" aria-label="Фільтр">
        ${modes.map(([id, l]) => `<button type="button" class="pill ${id === mode ? 'on' : ''}" data-act="mode" data-id="${id}" aria-pressed="${id === mode}">${l}</button>`).join('')}
      </div>
      <span class="mono muted" style="margin-left:auto">ЛІВОРУЧ ДІПИ · ПРАВОРУЧ ХАЇ · ПОЗИЦІЯ ЦІНИ В РІЧНОМУ ДІАПАЗОНІ</span>
    </div>
    <div class="split">
      <div class="main scroll-x">
        <div class="dh-grid dh-head"><span>ТІКЕР</span><span>ЦІНА</span><span>52 ТИЖНІ · МІН ДО МАКС</span><span>ВІД МАКС.</span><span>P/E · 5 Р.</span><span style="text-align:right">ВЕРДИКТ</span></div>
        ${rows.map((r) => `
          <button type="button" class="dh-row dh-grid ${r.t === sel.t ? 'on' : ''}" data-act="sel" data-id="${esc(r.t)}" aria-pressed="${r.t === sel.t}">
            <span class="tk">${esc(r.t)}</span>
            <span class="num">${price(r.price)}</span>
            <span class="range" aria-label="Позиція в діапазоні ${Math.round(r.pos * 100)}%"><i style="left:calc(${(r.pos * 100).toFixed(1)}% - 1.5px)"></i></span>
            <span class="num muted">${r.dd === 0 ? 'НА МАКС.' : '▼ ' + r.dd + '%'}</span>
            <span class="num">${dec(r.pe)} · ${dec(r.pe5)}</span>
            <span style="text-align:right"><span class="chip ${CHIP[r.verdict]}">${r.verdict}</span></span>
          </button>`).join('')}
        ${rows.length ? '' : '<p class="hint" style="padding:16px 0">Тут поки порожньо.</p>'}
        <p class="hint" style="margin-top:14px;line-height:1.7">Дешево означає, що ціна впала глибше за звичне просідання і P/E нижче середнього за 5 років. Дорого означає, що ціна біля річного максимуму і P/E вище звичного.</p>
      </div>
      <aside class="side card detail">
        <div class="mono muted">${esc(sel.n)} · ${sel.own ? 'У ПОРТФЕЛІ · ' + sel.share + '%' : 'СПОСТЕРЕЖЕННЯ'}</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px">
          <span class="big" style="font-size:58px;line-height:.9">${esc(sel.t)}</span>
          <span class="chip ${CHIP[sel.verdict]}">${sel.verdict}</span>
        </div>
        ${sparkline(sel.s, 'Ціна за 12 місяців')}
        <div class="trio">
          <div><div class="v">${sel.dd === 0 ? '0%' : '▼ ' + sel.dd + '%'}</div><div class="mono muted" style="font-size:10px">ВІД МАКСИМУМУ</div></div>
          <div><div class="v">${dec(sel.pe)}</div><div class="mono muted" style="font-size:10px">P/E ЗАРАЗ</div></div>
          <div><div class="v">${dec(sel.pe5)}</div><div class="mono muted" style="font-size:10px">СЕРЕДНЄ 5 Р.</div></div>
        </div>
        ${sel.isHigh && sel.rules ? `
          <div style="border-top:1px solid var(--line-2);padding-top:12px">
            <div class="label" style="margin-bottom:4px">ПРАВИЛА ВИХОДУ</div>
            ${sel.rules.map(([txt, hit]) => `<div class="rule ${hit ? 'hit' : ''}"><span class="box"></span><span>${esc(txt)}</span></div>`).join('')}
            <p class="hint" style="margin-top:8px">Спрацювало правило означає «переглянь», а не «продавай автоматично».</p>
          </div>` : `
          <div style="border-top:1px solid var(--line-2);padding-top:12px">
            <div class="label" style="margin-bottom:4px">${sel.isHigh ? 'ЧОМУ ЗРОСЛА' : 'ЧОМУ ВПАЛА'}</div>
            <p style="color:var(--body)">[Пояснення з останніх новин і звіту з'явиться, коли підключимо джерело новин]</p>
          </div>`}
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" class="btn btn-primary" data-act="thesis-for" data-id="${esc(sel.t)}">+ ТЕЗА</button>
          <button type="button" class="btn" data-act="soon" data-id="Сповіщення">СПОВІЩЕННЯ</button>
        </div>
      </aside>
    </div>`;
  }
};
