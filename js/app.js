import * as demo from './data/demo.js';
import * as store from './lib/store.js';
import * as fh from './lib/finnhub.js';
import { parseIbkr } from './lib/ibkr.js';
import { buildModel } from './lib/model.js';
import { esc, money, dec, isoWeek, lines } from './lib/format.js';
import overview from './sections/overview.js';
import dips from './sections/dips.js';
import thesis from './sections/thesis.js';
import news from './sections/news.js';
import goals, { renderOut } from './sections/goals.js';

const SECTIONS = [overview, dips, thesis, news, goals];
const IDS = SECTIONS.map((s) => s.id);
const clone = (x) => JSON.parse(JSON.stringify(x));
const TICKER = /^[A-Z0-9.\-]{1,10}$/;

// ---------- Стан ----------
const saved = store.load() || {};
const ui = {
  open: 'overview', per: 'y', mode: 'all', sel: null, th: null, nt: 'ALL', g: null,
  ...(saved.ui || {}), adding: null, editPos: null, prefill: ''
};
const user = {
  key: saved.key || '',
  positions: saved.positions || [],
  watch: saved.watch || [],
  cash: saved.cash ?? 0,
  cashTarget: saved.cashTarget ?? null,
  theses: saved.theses || clone(demo.theses),
  goals: saved.goals || clone(demo.goals)
};
const fromHash = location.hash.slice(1);
if (IDS.includes(fromHash)) ui.open = fromHash;

const tickers = () => ({ owned: user.positions.map((p) => p.t), watch: user.watch });
let status = { state: 'idle' };
let market = fh.peekAll([...tickers().owned, ...tickers().watch]);
let model = buildModel(user, market, status);
let loading = false;

function persist() {
  const { open, per, mode, sel, th, nt, g } = ui;
  store.save({ ui: { open, per, mode, sel, th, nt, g }, ...user });
}

// ---------- Рендер ----------
const $ = (s) => document.querySelector(s);
const root = $('#sections');
const ctx = () => ({ data: model, state: ui, today: new Date() });

function render() {
  model = buildModel(user, market, status);
  const c = ctx();
  const openSec = SECTIONS.find((s) => s.id === ui.open);
  const [hero, sub] = (openSec || overview).hero(c);
  const age = fh.cacheAge();
  const ageTxt = model.isDemo || age == null ? '' : age < 90e3 ? ' · ОНОВЛЕНО ЩОЙНО' : ` · ОНОВЛЕНО ${Math.round(age / 60e3)} ХВ ТОМУ`;
  $('#hero').textContent = hero;
  $('#hero-sub').textContent = sub + (openSec?.id === 'overview' || !openSec ? ageTxt : '');
  $('#mast-issue').textContent = `ПОРТФЕЛЬ ${c.today.getFullYear()} · ТИЖДЕНЬ ${isoWeek(c.today)}`;
  $('#demo-chip').hidden = !model.isDemo;
  document.title = openSec ? `${openSec.label} · Фінанси на свій лад` : 'Фінанси на свій лад';

  root.innerHTML = SECTIONS.map((s) => {
    const isOpen = s.id === ui.open;
    const sum = s.summary(c);
    return `<section aria-labelledby="bar-${s.id}">
      <button type="button" id="bar-${s.id}" class="bar ${isOpen ? 'is-open' : ''}" data-act="toggle" data-id="${s.id}" aria-expanded="${isOpen}" aria-controls="body-${s.id}">
        <span class="bar-num">${s.num}</span>
        <span class="bar-label">${s.label}</span>
        <span class="bar-sum ${isOpen ? '' : sum.cls}">${isOpen ? 'ЗГОРНУТИ ↑' : esc(sum.text)}</span>
      </button>
      ${isOpen ? `<div class="section-body" id="body-${s.id}">${s.render(c)}</div>` : ''}
    </section>`;
  }).join('');
}

// ---------- Підказки ----------
let toastTimer;
let undo = null;
function toast(msg, undoFn) {
  const el = $('#toast');
  undo = undoFn || null;
  el.innerHTML = esc(msg) + (undo ? ' <button type="button" class="pill" data-act="undo" style="margin-left:10px;height:32px">ПОВЕРНУТИ</button>' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; undo = null; }, undo ? 7000 : 4000);
}

// ---------- Живі дані ----------
async function refresh(force) {
  const { owned, watch } = tickers();
  if (!user.key) { toast('Спершу додай ключ Finnhub у налаштуваннях.'); showPanel('settings', true); return; }
  if (!owned.length && !watch.length) { toast('Додай хоча б одну позицію або тікер у спостереження.'); return; }
  if (loading) return;
  loading = true;
  status = { state: 'loading', msg: 'Оновлюю дані з Finnhub.' };
  render();
  $('#btn-refresh').classList.add('spin');
  try {
    market = await fh.loadAll({ owned, watch, key: user.key, force,
      onProgress: (d, t) => { $('#btn-refresh').title = `Оновлюю ${d} з ${t}`; const b = document.getElementById('status-msg'); if (b) b.textContent = `Оновлюю ${d} з ${t} тікерів.`; } });
    const missing = owned.filter((t) => !market[t]?.quote);
    status = missing.length === owned.length && owned.length
      ? { state: 'error', msg: 'Finnhub не повернув цін для жодної позиції. Перевір, чи правильні тікери і чи активний ключ.' }
      : { state: 'ok', missing };
    render();
    toast(missing.length ? `Оновлено. Не знайшов цін для ${missing.join(', ')}.` : 'Дані оновлено.');
  } catch (e) {
    status = { state: 'error', msg: e.message || 'Не вдалося оновити дані.', code: e.code };
    render();
    toast(e.message || 'Не вдалося оновити дані.');
    if (e.code === 'KEY') showPanel('settings', true);
  } finally {
    loading = false;
    $('#btn-refresh').classList.remove('spin');
    $('#btn-refresh').title = 'Оновити дані';
  }
}

// ---------- Файли ----------
function pickFile(accept, onText) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = accept;
  inp.addEventListener('change', () => {
    const f = inp.files?.[0];
    if (!f) return;
    if (f.size > 5e6) { toast('Файл завеликий.'); return; }
    f.text().then(onText).catch(() => toast('Не вдалося прочитати файл.'));
  });
  inp.click();
}

function importCsv(text) {
  try {
    const { positions, skipped } = parseIbkr(text);
    const before = clone(user.positions);
    const targets = Object.fromEntries(before.map((p) => [p.t, p.target]));
    user.positions = positions.map((p) => ({ ...p, target: targets[p.t] ?? null }));
    user.watch = user.watch.filter((t) => !user.positions.some((p) => p.t === t));
    ui.open = 'overview';
    persist(); render();
    toast(`Імпортовано ${positions.length} позицій${skipped.length ? ', пропущено ' + skipped.join(', ') : ''}.`, () => { user.positions = before; persist(); render(); });
    if (user.key) refresh(false);
  } catch (e) {
    toast(e.message || 'Не вдалося розібрати CSV.');
  }
}

function exportJson() {
  const { key, ...rest } = user;
  const blob = new Blob([JSON.stringify({ app: 'finansy-na-sviy-lad', v: 1, at: new Date().toISOString(), ...rest }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `finansy-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importJson(text) {
  try {
    const d = JSON.parse(text);
    if (d.app !== 'finansy-na-sviy-lad') throw new Error();
    for (const k of ['positions', 'watch', 'theses', 'goals']) if (Array.isArray(d[k])) user[k] = d[k];
    if (typeof d.cash === 'number') user.cash = d.cash;
    if ('cashTarget' in d) user.cashTarget = d.cashTarget;
    persist(); render(); $('#panel').hidden = true;
    toast('Резервну копію відновлено.');
    if (user.key) refresh(false);
  } catch {
    toast('Це не схоже на резервну копію з цього застосунку.');
  }
}

// ---------- Панелі ----------
function showPanel(kind, forceOpen) {
  const p = $('#panel');
  if (!forceOpen && !p.hidden && p.dataset.kind === kind) { p.hidden = true; return; }
  p.dataset.kind = kind;
  if (kind === 'settings') {
    p.innerHTML = `<div class="label">НАЛАШТУВАННЯ</div>
      <form data-form="key" class="field">
        <span class="label">КЛЮЧ FINNHUB</span>
        <span class="hint">Зареєструйся на finnhub.io, натисни Get free API key і скопіюй ключ з Dashboard. Ключ зберігається лише в цьому браузері і відправляється тільки на finnhub.io.</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="${user.key ? 'Ключ збережено' : 'Встав ключ'}" style="flex:1 1 240px;height:44px;padding:0 12px;border:1.5px solid var(--line-2);border-radius:9px;background:var(--bg)">
          <button type="submit" class="btn btn-primary">ЗБЕРЕГТИ КЛЮЧ</button>
          ${user.key ? '<button type="button" class="btn" data-act="key-del">ВИДАЛИТИ КЛЮЧ</button>' : ''}
        </div>
      </form>
      <form data-form="cash" class="form-grid" style="align-items:end">
        <label class="field"><span class="label">ГОТІВКА В БРОКЕРА, $</span><input name="cash" type="number" min="0" step="any" value="${user.cash || ''}" inputmode="decimal"></label>
        <label class="field"><span class="label">ЦІЛЬ ДЛЯ ГОТІВКИ, %</span><input name="cashTarget" type="number" min="0" max="100" step="1" value="${user.cashTarget ?? ''}" inputmode="numeric"></label>
        <div><button type="submit" class="btn">ЗБЕРЕГТИ</button></div>
      </form>
      <div class="label" style="margin-top:6px">ДАНІ</div>
      <p class="hint">Твої позиції, тези й цілі зберігаються лише в цьому браузері. Роби резервну копію, щоб перенести їх на інший пристрій.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" class="btn" data-act="import-csv">ІМПОРТ CSV З IBKR</button>
        <button type="button" class="btn" data-act="export">ЗБЕРЕГТИ КОПІЮ</button>
        <button type="button" class="btn" data-act="import-json">ВІДНОВИТИ З КОПІЇ</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" class="btn" data-act="reset">ДЕМО ТЕЗИ Й ЦІЛІ</button>
        ${user.positions.length ? '<button type="button" class="btn" data-act="clear-positions">ОЧИСТИТИ ПОЗИЦІЇ</button>' : ''}
        <button type="button" class="btn" data-act="close-panel" style="margin-left:auto">ЗАКРИТИ</button>
      </div>`;
  } else if (kind === 'help') {
    p.innerHTML = `<div class="label">ЯК ЦЕ ЧИТАТИ</div>
      <p class="hint">Кожна смуга це розділ. Натисни, щоб розгорнути, ще раз, щоб згорнути. Праворуч на смузі коротке зведення.</p>
      <p class="hint">Зелений і червоний означають лише ріст і падіння. Помаранчевий означає «зверни увагу», наприклад вихід за алокацію або дорогу акцію.</p>
      <p class="hint">Вердикти в «Діпах і хаях» порівнюють падіння від річного максимуму і P/E з середнім за 5 років. Це підказка для перегляду, а не порада купувати чи продавати.</p>
      <p class="hint">Імпорт з IBKR. У Client Portal відкрий Performance &amp; Reports, Statements, Activity, формат CSV. Або зроби Flex Query з полями Symbol, Quantity, CostBasisPrice. Файл обробляється лише в браузері.</p>
      <div><button type="button" class="btn" data-act="close-panel">ЗРОЗУМІЛО</button></div>`;
  }
  p.hidden = false;
  if (forceOpen) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---------- Дії ----------
const actions = {
  toggle(id) {
    ui.open = ui.open === id ? null : id;
    ui.adding = null; ui.editPos = null;
    history.replaceState(null, '', ui.open ? '#' + ui.open : location.pathname);
    render();
    if (ui.open) document.getElementById('bar-' + id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return false;
  },
  per(id) { ui.per = id; },
  mode(id) { ui.mode = id; },
  sel(id) { ui.sel = id; },
  nt(id) { ui.nt = id; },
  th(id) { ui.th = id; ui.adding = null; },
  g(id) { ui.g = id; ui.adding = null; },
  add(kind) { ui.adding = kind; ui.prefill = ''; ui.editPos = null; },
  'cancel-form'() { ui.adding = null; ui.editPos = null; },
  'thesis-for'(t) { ui.open = 'thesis'; ui.adding = 'thesis'; ui.prefill = t; history.replaceState(null, '', '#thesis'); },
  'news-for'(t) { ui.open = 'news'; ui.nt = t; history.replaceState(null, '', '#news'); },
  'th-status'(st) { const t = user.theses.find((x) => x.id === ui.th) || user.theses[0]; if (t) t.status = st; },
  'th-del'(id) {
    const i = user.theses.findIndex((x) => x.id === id); if (i < 0) return;
    const [r] = user.theses.splice(i, 1); ui.th = user.theses[0]?.id || null;
    toast('Тезу видалено.', () => { user.theses.splice(i, 0, r); ui.th = r.id; persist(); render(); });
  },
  'g-del'(id) {
    const i = user.goals.findIndex((x) => x.id === id); if (i < 0) return;
    const [r] = user.goals.splice(i, 1); ui.g = user.goals[0]?.id || null;
    toast('Ціль видалено.', () => { user.goals.splice(i, 0, r); ui.g = r.id; persist(); render(); });
  },
  'pos-edit'(t) { ui.editPos = t; ui.adding = null; },
  'pos-del'(t) {
    const i = user.positions.findIndex((p) => p.t === t); if (i < 0) return;
    const [r] = user.positions.splice(i, 1); ui.editPos = null;
    toast(`${t} видалено з позицій.`, () => { user.positions.splice(i, 0, r); persist(); render(); });
  },
  'watch-del'(t) {
    const i = user.watch.indexOf(t); if (i < 0) return;
    user.watch.splice(i, 1); ui.sel = null;
    toast(`${t} прибрано зі спостереження.`, () => { user.watch.splice(i, 0, t); persist(); render(); });
  },
  'clear-positions'() {
    const before = clone(user.positions); user.positions = []; $('#panel').hidden = true;
    toast('Позиції очищено.', () => { user.positions = before; persist(); render(); });
  },
  'key-del'() { user.key = ''; fh.clearCache(); market = {}; showPanel('settings', true); toast('Ключ видалено.'); },
  undo() { if (undo) { const fn = undo; undo = null; $('#toast').hidden = true; fn(); } return false; },
  reset() { user.theses = clone(demo.theses); user.goals = clone(demo.goals); ui.th = null; ui.g = null; $('#panel').hidden = true; toast('Демо тези й цілі повернуто.'); },
  'close-panel'() { $('#panel').hidden = true; return false; },
  'open-settings'() { showPanel('settings', true); return false; },
  retry() { refresh(true); return false; },
  'import-csv'() { pickFile('.csv,text/csv', importCsv); return false; },
  export() { exportJson(); return false; },
  'import-json'() { pickFile('.json,application/json', importJson); return false; }
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  const res = fn(el.dataset.id);
  if (res !== false) render();
  persist();
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f).entries());
  const kind = f.dataset.form;
  const now = new Date();
  const stamp = String(now.getMonth() + 1).padStart(2, '0') + '.' + now.getFullYear();

  if (kind === 'thesis') {
    const t = { id: 't' + Date.now(), t: v.t.trim().toUpperCase(), kind: v.kind, opened: stamp, status: 'check', title: v.title.trim(),
      pro: lines(v.pro), con: lines(v.con), review: (v.review || '').trim().toUpperCase(), checks: ['next'], note: '' };
    user.theses.unshift(t); ui.th = t.id; ui.adding = null;
    toast('Тезу збережено.');
  } else if (kind === 'goal') {
    const g = { id: 'g' + Date.now(), name: v.name.trim().toUpperCase(), type: v.type, target: Math.max(100, +v.target || 0),
      saved: Math.max(0, +v.saved || 0), m: Math.max(0, +v.m || 0), r: 5, y: Math.min(45, Math.max(1, +v.y || 10)) };
    user.goals.unshift(g); ui.g = g.id; ui.adding = null;
    toast('Ціль збережено.');
  } else if (kind === 'pos') {
    const t = v.t.trim().toUpperCase();
    if (!TICKER.test(t)) { toast('Тікер виглядає неправильно.'); return; }
    const pos = { t, qty: +v.qty || 0, cost: +v.cost || 0, target: v.target === '' ? null : Math.max(0, Math.min(100, +v.target)) };
    if (pos.qty <= 0) { toast('Кількість має бути більшою за нуль.'); return; }
    const i = user.positions.findIndex((p) => p.t === t);
    const isNew = i < 0;
    if (isNew) user.positions.push(pos); else user.positions[i] = pos;
    user.watch = user.watch.filter((x) => x !== t);
    ui.adding = null; ui.editPos = null; ui.open = 'overview';
    toast(isNew ? `${t} додано.` : `${t} оновлено.`);
    if (isNew && user.key) setTimeout(() => refresh(false), 50);
  } else if (kind === 'watch') {
    const t = (v.t || '').trim().toUpperCase();
    if (!TICKER.test(t)) { toast('Тікер виглядає неправильно.'); return; }
    if (user.positions.some((p) => p.t === t) || user.watch.includes(t)) { toast(`${t} уже є в списку.`); return; }
    user.watch.push(t); ui.sel = t;
    toast(`${t} додано в спостереження.`);
    if (user.key) setTimeout(() => refresh(false), 50);
  } else if (kind === 'key') {
    const k = (v.key || '').trim();
    if (!/^[A-Za-z0-9]{10,64}$/.test(k)) { toast('Ключ виглядає неправильно.'); return; }
    user.key = k; persist(); $('#panel').hidden = true;
    toast('Ключ збережено. Оновлюю дані.');
    refresh(true);
    return;
  } else if (kind === 'cash') {
    user.cash = Math.max(0, +v.cash || 0);
    user.cashTarget = v.cashTarget === '' ? null : Math.max(0, Math.min(100, +v.cashTarget));
    $('#panel').hidden = true;
    toast('Готівку збережено.');
  }
  persist(); render();
});

// Повзунки цілей перераховують лише результат, щоб не збивати перетягування.
document.addEventListener('input', (e) => {
  const key = e.target.dataset.goal;
  if (!key) return;
  const g = user.goals.find((x) => x.id === ui.g) || user.goals[0];
  if (!g) return;
  g[key] = +e.target.value;
  const out = { m: money(g.m), r: dec(g.r) + '%', y: g.y + ' Р.' };
  document.querySelector(`[data-out="${key}"]`).textContent = out[key];
  document.getElementById('goal-out').innerHTML = renderOut(g, new Date().getFullYear());
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.goal) persist();
  const noteId = e.target.dataset.note;
  if (noteId) {
    const t = user.theses.find((x) => x.id === noteId);
    if (t) { t.note = e.target.value; persist(); toast('Нотатку збережено.'); }
  }
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (IDS.includes(id) && id !== ui.open) { ui.open = id; render(); persist(); }
});

$('#btn-settings').addEventListener('click', () => showPanel('settings'));
$('#btn-help').addEventListener('click', () => showPanel('help'));
$('#btn-refresh').addEventListener('click', () => refresh(true));
$('#btn-import').addEventListener('click', () => pickFile('.csv,text/csv', importCsv));

render();
const age = fh.cacheAge();
if (user.key && user.positions.length && (age == null || age > fh.TTL.quote)) refresh(false);
