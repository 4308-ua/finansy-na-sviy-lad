import { esc } from '../lib/format.js';

export const STATUS = {
  ok: { label: 'ТРИМАЄТЬСЯ', chip: 'line-up', box: 'st-ok' },
  doubt: { label: 'ПІД ПИТАННЯМ', chip: 'line-warn', box: 'st-doubt' },
  check: { label: 'ПЕРЕВІРИТИ', chip: '', box: 'st-check' },
  broken: { label: 'ЗЛАМАНА', chip: 'fill-warn', box: 'st-doubt' }
};
const KINDS = ['ТЕЗА', 'ГІПОТЕЗА', 'СТРАТЕГІЯ'];

function form(prefill = '') {
  return `<form class="card" data-form="thesis" style="display:flex;flex-direction:column;gap:12px">
    <div class="label">НОВА ТЕЗА</div>
    <div class="form-grid">
      <label class="field"><span class="mono muted">ТІКЕР</span><input name="t" required maxlength="8" value="${esc(prefill)}" placeholder="UBER" autocomplete="off"></label>
      <label class="field"><span class="mono muted">ТИП</span><select name="kind">${KINDS.map((k) => `<option>${k}</option>`).join('')}</select></label>
      <label class="field"><span class="mono muted">ПЕРЕГЛЯД</span><input name="review" maxlength="40" placeholder="ПІСЛЯ ЗВІТУ Q4"></label>
    </div>
    <label class="field"><span class="mono muted">ТЕЗА ОДНИМ РЕЧЕННЯМ</span><input name="title" required maxlength="120" placeholder="Чому ця компанія виросте"></label>
    <div class="form-grid">
      <label class="field"><span class="mono muted">ЩО ПІДТВЕРДИТЬ · КОЖЕН ПУНКТ З НОВОГО РЯДКА</span><textarea name="pro" rows="3"></textarea></label>
      <label class="field"><span class="mono muted">ЩО ЗЛАМАЄ · КОЖЕН ПУНКТ З НОВОГО РЯДКА</span><textarea name="con" rows="3"></textarea></label>
    </div>
    <div style="display:flex;gap:8px"><button type="submit" class="btn btn-primary">ЗБЕРЕГТИ</button><button type="button" class="btn" data-act="cancel-form">СКАСУВАТИ</button></div>
  </form>`;
}

export default {
  id: 'thesis',
  num: '03',
  label: 'ГІПОТЕЗИ',
  hero: () => ['ТЕЗИ', 'ЧОМУ КУПИВ І ЩО ЗЛАМАЄ ІДЕЮ'],
  summary: ({ data }) => {
    const n = data.theses.length;
    const doubt = data.theses.filter((t) => t.status === 'doubt' || t.status === 'broken').length;
    return { text: `${n} ТЕЗ${n === 1 ? 'А' : n < 5 && n > 1 ? 'И' : ''}${doubt ? ' · ' + doubt + ' ПІД ПИТАННЯМ' : ''}`, cls: 'muted' };
  },
  render({ data, state }) {
    const list = data.theses;
    const th = list.find((t) => t.id === state.th) || list[0];
    const adding = state.adding === 'thesis';

    return `
    <div class="split">
      <div class="side" style="flex:1 1 340px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="label">ТЕЗИ І ГІПОТЕЗИ</span>
          <button type="button" class="icon-btn" data-act="add" data-id="thesis" aria-label="Нова теза">+</button>
        </div>
        ${list.map((t, i) => `
          <button type="button" class="list-card ${th && t.id === th.id && !adding ? 'on' : ''}" data-act="th" data-id="${esc(t.id)}">
            <span class="mono faint" style="padding-top:3px">${String(i + 1).padStart(2, '0')}</span>
            <span class="box ${STATUS[t.status].box}"></span>
            <span><span class="ttl">${esc(t.title)}</span><span class="mono muted" style="display:block;font-size:10px;margin-top:3px">${esc(t.t)} · ${esc(t.kind)} · ${esc(t.review || 'БЕЗ ДАТИ')}</span></span>
          </button>`).join('')}
        ${list.length ? '' : '<p class="hint">Поки порожньо. Натисни плюс, щоб записати першу тезу.</p>'}
      </div>
      <div class="main" style="display:flex;flex-direction:column;gap:18px">
        ${adding ? form(state.prefill) : th ? `
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px">
            <span class="mono muted" style="font-size:12px;letter-spacing:.08em">${esc(th.t)} · ${esc(th.kind)} · ВІДКРИТО ${esc(th.opened)}</span>
            <span class="chip ${STATUS[th.status].chip}">${STATUS[th.status].label}</span>
          </div>
          <h3 class="big" style="font-size:clamp(20px,2.4vw,26px);text-transform:uppercase">${esc(th.title)}</h3>
          <div class="procon">
            <div class="col pro"><div class="label up" style="margin-bottom:4px">▴ ПІДТВЕРДИТЬ</div>${th.pro.map((x) => `<div class="item">${esc(x)}</div>`).join('') || '<div class="item hint">Не заповнено</div>'}</div>
            <div class="col con"><div class="label down" style="margin-bottom:4px">▾ ЗЛАМАЄ</div>${th.con.map((x) => `<div class="item">${esc(x)}</div>`).join('') || '<div class="item hint">Не заповнено</div>'}</div>
          </div>
          <div>
            <div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;margin-bottom:8px"><span class="label">ПЕРЕВІРКИ ПІСЛЯ ЗВІТІВ</span><span class="mono muted">СВІТЛА · ТРИМАЄТЬСЯ · ПОМАРАНЧЕВА · СУМНІВ · РАМКА · НАСТУПНА</span></div>
            <div class="checks">${Array.from({ length: 8 }, (_, i) => `<i class="${th.checks[i] || ''}"></i>`).join('')}</div>
          </div>
          <div>
            <div class="label" style="margin-bottom:8px">СТАТУС ПІСЛЯ ОСТАННЬОЇ ПЕРЕВІРКИ</div>
            <div class="pills">${Object.entries(STATUS).map(([k, v]) => `<button type="button" class="pill ${k === th.status ? 'on' : ''}" data-act="th-status" data-id="${k}" aria-pressed="${k === th.status}">${v.label}</button>`).join('')}</div>
          </div>
          <label class="field"><span class="label">НОТАТКА</span><textarea rows="3" data-note="${esc(th.id)}" placeholder="Що думаю про тезу зараз">${esc(th.note)}</textarea></label>
          <div><button type="button" class="btn" data-act="th-del" data-id="${esc(th.id)}">ВИДАЛИТИ ТЕЗУ</button></div>
        ` : '<p class="hint">Обери тезу ліворуч.</p>'}
      </div>
    </div>`;
  }
};
