import { esc, dec, price, signed, tone } from '../lib/format.js';
import { rangeDetail } from '../lib/charts.js';

const CHIP = { 'ДЕШЕВО': 'fill-soft', 'ДЕШЕВШЕ': 'line-soft', 'ДОРОГО': 'fill-warn', 'БІЛЯ МАКСИМУМУ': 'line-warn', 'НОРМА': '', 'НЕМАЄ ДАНИХ': '' };

// Пороги вердиктів. Звичне просідання за замовчуванням 20%, поки немає історії цін.
const DEFAULT_TYP = 20;
const HIGH_POS = 0.85;

export function analyse(q) {
  if (q.lo == null || q.hi == null || q.price == null) return { ...q, pos: 0.5, dd: null, isHigh: false, verdict: 'НЕМАЄ ДАНИХ' };
  const pos = Math.min(1, Math.max(0, (q.price - q.lo) / ((q.hi - q.lo) || 1)));
  const dd = Math.max(0, Math.round(((q.hi - q.price) / q.hi) * 100));
  const typ = q.typ ?? DEFAULT_TYP;
  const hasPe = q.pe != null && q.pe5 != null;
  const isHigh = pos > HIGH_POS;
  let verdict;
  if (isHigh) verdict = hasPe && q.pe > q.pe5 * 1.05 ? 'ДОРОГО' : 'БІЛЯ МАКСИМУМУ';
  else if (dd >= typ && (!hasPe || q.pe < q.pe5)) verdict = 'ДЕШЕВО';
  else if (dd >= typ * 0.6) verdict = 'ДЕШЕВШЕ';
  else verdict = 'НОРМА';
  return { ...q, pos, dd, isHigh, verdict };
}

const peTxt = (q) => (q.pe != null ? dec(q.pe) : 'Н/Д') + ' · ' + (q.pe5 != null ? dec(q.pe5) : 'Н/Д');

export default {
  id: 'dips',
  num: '02',
  label: 'ДІПИ І ХАЇ',
  hero: () => ['ДІПИ І ХАЇ', 'ЩО ВПАЛО, ЩО ЗЛЕТІЛО І ЩО З ЦИМ РОБИТИ'],
  summary: ({ data }) => {
    const a = data.quotes.map(analyse);
    const cheap = a.filter((x) => x.verdict === 'ДЕШЕВО').length;
    const high = a.filter((x) => x.isHigh).length;
    return { text: a.length ? `${cheap} ДЕШЕВО · ${high} БІЛЯ МАКСИМУМУ` : 'СПИСОК ПОРОЖНІЙ', cls: 'muted' };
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
      ${data.isDemo ? '' : `<form data-form="watch" style="display:flex;gap:6px;margin-left:auto">
        <label class="field" style="flex-direction:row"><span class="sr-only" style="position:absolute;left:-9999px">Тікер для спостереження</span><input name="t" maxlength="10" placeholder="ТІКЕР" autocomplete="off" style="width:120px;height:38px;text-transform:uppercase"></label>
        <button type="submit" class="pill">+ У СПОСТЕРЕЖЕННЯ</button>
      </form>`}
    </div>
    ${all.length ? `
    <div class="split">
      <div class="main scroll-x">
        <div class="dh-grid dh-head"><span>ТІКЕР</span><span>ЦІНА</span><span>52 ТИЖНІ · МІН ДО МАКС</span><span>ВІД МАКС.</span><span>P/E · 5 Р.</span><span style="text-align:right">ВЕРДИКТ</span></div>
        ${rows.map((r) => `
          <button type="button" class="dh-row dh-grid ${sel && r.t === sel.t ? 'on' : ''}" data-act="sel" data-id="${esc(r.t)}" aria-pressed="${sel && r.t === sel.t}">
            <span class="tk">${esc(r.t)}</span>
            <span class="num">${r.price != null ? price(r.price) : 'Н/Д'}</span>
            <span class="range" aria-label="Позиція в діапазоні ${Math.round(r.pos * 100)}%">${r.dd == null ? '' : `<i style="left:calc(${(r.pos * 100).toFixed(1)}% - 1.5px)"></i>`}</span>
            <span class="num muted">${r.dd == null ? 'Н/Д' : r.dd === 0 ? 'НА МАКС.' : '▼ ' + r.dd + '%'}</span>
            <span class="num">${peTxt(r)}</span>
            <span style="text-align:right"><span class="chip ${CHIP[r.verdict]}">${r.verdict}</span></span>
          </button>`).join('')}
        ${rows.length ? '' : '<p class="hint" style="padding:16px 0">У цьому фільтрі поки порожньо.</p>'}
        <p class="hint" style="margin-top:14px;line-height:1.7">Дешево означає, що ціна впала від річного максимуму на ${DEFAULT_TYP}% і більше, а P/E нижче середнього за 5 років. Дорого означає, що ціна у верхніх 15% річного діапазону і P/E вище звичного. Це підказка для перегляду, а не порада.</p>
      </div>
      <aside class="side card detail">
        <div class="mono muted">${esc(sel.n || sel.t)} · ${sel.own ? 'У ПОРТФЕЛІ · ' + sel.share + '%' : 'СПОСТЕРЕЖЕННЯ'}</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px">
          <span class="big" style="font-size:58px;line-height:.9">${esc(sel.t)}</span>
          <span class="chip ${CHIP[sel.verdict]}">${sel.verdict}</span>
        </div>
        ${sel.dp != null ? `<div class="mono ${tone(sel.dp)}">${signed(sel.dp)} СЬОГОДНІ</div>` : ''}
        ${rangeDetail(sel, price)}
        <div class="trio">
          <div><div class="v">${sel.dd == null ? 'Н/Д' : sel.dd === 0 ? '0%' : '▼ ' + sel.dd + '%'}</div><div class="mono muted" style="font-size:10px">ВІД МАКСИМУМУ</div></div>
          <div><div class="v">${sel.pe != null ? dec(sel.pe) : 'Н/Д'}</div><div class="mono muted" style="font-size:10px">P/E ЗАРАЗ</div></div>
          <div><div class="v">${sel.pe5 != null ? dec(sel.pe5) : 'Н/Д'}</div><div class="mono muted" style="font-size:10px">СЕРЕДНЄ 5 Р.</div></div>
        </div>
        ${sel.own && sel.rules ? `
          <div style="border-top:1px solid var(--line-2);padding-top:12px">
            <div class="label" style="margin-bottom:4px">ПРАВИЛА ВИХОДУ</div>
            ${sel.rules.map(([txt, hit]) => `<div class="rule ${hit ? 'hit' : ''}"><span class="box"></span><span>${esc(txt)}</span></div>`).join('')}
            <p class="hint" style="margin-top:8px">Спрацювало правило означає «переглянь», а не «продавай автоматично».</p>
          </div>` : ''}
        ${!sel.own || !sel.isHigh ? `
          <div style="border-top:1px solid var(--line-2);padding-top:12px">
            <div class="label" style="margin-bottom:4px">${sel.isHigh ? 'ЧОМУ ЗРОСЛА' : 'ЧОМУ ВПАЛА'}</div>
            <p style="color:var(--body)">Подивись свіжі новини по ${esc(sel.t)} у секції «Новини і звіти». Короткі пояснення від моделі додамо згодом.</p>
          </div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" class="btn btn-primary" data-act="thesis-for" data-id="${esc(sel.t)}">+ ТЕЗА</button>
          <button type="button" class="btn" data-act="news-for" data-id="${esc(sel.t)}">НОВИНИ</button>
          ${!sel.own && !data.isDemo ? `<button type="button" class="btn" data-act="watch-del" data-id="${esc(sel.t)}">ПРИБРАТИ</button>` : ''}
        </div>
      </aside>
    </div>` : '<p class="hint">Додай позиції або тікери в спостереження, і тут з’являться діпи та хаї.</p>'}`;
  }
};
