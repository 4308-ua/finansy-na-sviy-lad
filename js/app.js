import * as demo from './data/demo.js';
import * as store from './lib/store.js';
import { esc, money, dec, isoWeek, lines } from './lib/format.js';
import overview from './sections/overview.js';
import dips from './sections/dips.js';
import thesis from './sections/thesis.js';
import news from './sections/news.js';
import goals, { renderOut } from './sections/goals.js';

const SECTIONS = [overview, dips, thesis, news, goals];
const IDS = SECTIONS.map((s) => s.id);
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- Стан ----------
const saved = store.load() || {};
const state = {
  open: 'overview', per: 'y', mode: 'all', sel: 'UBER', th: null, nt: 'ALL', g: null, adding: null, prefill: '',
  ...(saved.ui || {})
};
const data = {
  portfolio: demo.portfolio,
  quotes: demo.quotes,
  news: demo.news,
  earnings: demo.earnings,
  lastReport: demo.lastReport,
  theses: saved.theses || clone(demo.theses),
  goals: saved.goals || clone(demo.goals)
};
const fromHash = location.hash.slice(1);
if (IDS.includes(fromHash)) state.open = fromHash;
state.adding = null;

function persist() {
  const { open, per, mode, sel, th, nt, g } = state;
  store.save({ ui: { open, per, mode, sel, th, nt, g }, theses: data.theses, goals: data.goals });
}

// ---------- Рендер ----------
const $ = (s) => document.querySelector(s);
const root = $('#sections');

function ctx() { return { data, state, today: new Date() }; }

function render() {
  const c = ctx();
  const openSec = SECTIONS.find((s) => s.id === state.open);
  const [hero, sub] = (openSec || overview).hero(c);
  $('#hero').textContent = hero;
  $('#hero-sub').textContent = sub;
  $('#mast-issue').textContent = `ПОРТФЕЛЬ ${c.today.getFullYear()} · ТИЖДЕНЬ ${isoWeek(c.today)}`;
  document.title = openSec ? `${openSec.label} · Фінанси на свій лад` : 'Фінанси на свій лад';

  root.innerHTML = SECTIONS.map((s) => {
    const isOpen = s.id === state.open;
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
  toastTimer = setTimeout(() => { el.hidden = true; undo = null; }, undo ? 7000 : 3500);
}

// ---------- Панелі ----------
function showPanel(kind) {
  const p = $('#panel');
  if (!p.hidden && p.dataset.kind === kind) { p.hidden = true; return; }
  p.dataset.kind = kind;
  if (kind === 'settings') {
    p.innerHTML = `<div class="label">НАЛАШТУВАННЯ</div>
      <p class="hint">Зараз застосунок працює на демо даних. Тези й цілі, які ти змінюєш, зберігаються лише в цьому браузері.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" class="btn" data-act="reset">ПОВЕРНУТИ ДЕМО ТЕЗИ Й ЦІЛІ</button>
        <button type="button" class="btn" data-act="close-panel">ЗАКРИТИ</button>
      </div>`;
  } else if (kind === 'help') {
    p.innerHTML = `<div class="label">ЯК ЦЕ ЧИТАТИ</div>
      <p class="hint">Кожна смуга це розділ. Натисни, щоб розгорнути, ще раз, щоб згорнути. Праворуч на смузі коротке зведення.</p>
      <p class="hint">Зелений і червоний означають лише ріст і падіння. Помаранчевий означає «зверни увагу», наприклад вихід за алокацію або дорогу акцію.</p>
      <p class="hint">Вердикти в «Діпах і хаях» порівнюють падіння з типовим для компанії і P/E з середнім за 5 років. Це підказка для перегляду, а не порада купувати чи продавати.</p>
      <div><button type="button" class="btn" data-act="close-panel">ЗРОЗУМІЛО</button></div>`;
  }
  p.hidden = false;
}

// ---------- Події ----------
const actions = {
  toggle(id) {
    state.open = state.open === id ? null : id;
    state.adding = null;
    history.replaceState(null, '', state.open ? '#' + state.open : location.pathname);
    render();
    if (state.open) document.getElementById('bar-' + id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  per(id) { state.per = id; },
  mode(id) { state.mode = id; },
  sel(id) { state.sel = id; },
  nt(id) { state.nt = id; },
  th(id) { state.th = id; state.adding = null; },
  g(id) { state.g = id; state.adding = null; },
  add(kind) { state.adding = kind; state.prefill = ''; },
  'cancel-form'() { state.adding = null; },
  'thesis-for'(t) { state.open = 'thesis'; state.adding = 'thesis'; state.prefill = t; history.replaceState(null, '', '#thesis'); },
  'th-status'(st) {
    const t = data.theses.find((x) => x.id === state.th) || data.theses[0];
    if (t) t.status = st;
  },
  'th-del'(id) {
    const i = data.theses.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [removed] = data.theses.splice(i, 1);
    state.th = data.theses[0]?.id || null;
    toast('Тезу видалено.', () => { data.theses.splice(i, 0, removed); state.th = removed.id; });
  },
  'g-del'(id) {
    const i = data.goals.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [removed] = data.goals.splice(i, 1);
    state.g = data.goals[0]?.id || null;
    toast('Ціль видалено.', () => { data.goals.splice(i, 0, removed); state.g = removed.id; });
  },
  undo() { if (undo) { undo(); undo = null; $('#toast').hidden = true; } },
  soon(name) { toast(`${name} з'являться в наступній версії.`); },
  reset() {
    data.theses = clone(demo.theses); data.goals = clone(demo.goals);
    state.th = null; state.g = null; $('#panel').hidden = true;
    toast('Демо тези й цілі повернуто.');
  },
  'close-panel'() { $('#panel').hidden = true; }
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  fn(el.dataset.id);
  if (el.dataset.act !== 'toggle' && el.dataset.act !== 'close-panel') render();
  persist();
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f).entries());
  const now = new Date();
  const stamp = String(now.getMonth() + 1).padStart(2, '0') + '.' + now.getFullYear();
  if (f.dataset.form === 'thesis') {
    const t = { id: 't' + Date.now(), t: v.t.trim().toUpperCase(), kind: v.kind, opened: stamp, status: 'check', title: v.title.trim(),
      pro: lines(v.pro), con: lines(v.con), review: v.review.trim().toUpperCase(), checks: ['next'], note: '' };
    data.theses.unshift(t); state.th = t.id;
    toast('Тезу збережено.');
  } else if (f.dataset.form === 'goal') {
    const g = { id: 'g' + Date.now(), name: v.name.trim().toUpperCase(), type: v.type, target: Math.max(100, +v.target || 0),
      saved: Math.max(0, +v.saved || 0), m: Math.max(0, +v.m || 0), r: 5, y: Math.min(45, Math.max(1, +v.y || 10)) };
    data.goals.unshift(g); state.g = g.id;
    toast('Ціль збережено.');
  }
  state.adding = null;
  render(); persist();
});

// Повзунки цілей перераховують лише результат, щоб не збивати перетягування.
document.addEventListener('input', (e) => {
  const key = e.target.dataset.goal;
  if (!key) return;
  const g = data.goals.find((x) => x.id === state.g) || data.goals[0];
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
    const t = data.theses.find((x) => x.id === noteId);
    if (t) { t.note = e.target.value; persist(); toast('Нотатку збережено.'); }
  }
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (IDS.includes(id) && id !== state.open) { state.open = id; render(); persist(); }
});

$('#btn-settings').addEventListener('click', () => showPanel('settings'));
$('#btn-help').addEventListener('click', () => showPanel('help'));
$('#btn-refresh').addEventListener('click', () => toast('Оновлення котирувань з’явиться, коли підключимо API.'));
$('#btn-import').addEventListener('click', () => toast('Імпорт з IBKR з’явиться в наступній версії.'));

render();
