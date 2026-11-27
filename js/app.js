import * as demo from './data/demo.js';
import * as store from './lib/store.js';
import * as cloud from './lib/cloud.js';
import { parseIbkr } from './lib/ibkr.js';
import { buildModel } from './lib/model.js';
import { portfolioSeries, riskStats, demoSeries } from './lib/history.js';
import { fmtAxis } from './lib/charts.js';
import { esc, money, dec, isoWeek, lines, signed, tone, arrow } from './lib/format.js';
import overview from './sections/overview.js';
import dips from './sections/dips.js';
import thesis from './sections/thesis.js';
import news from './sections/news.js';
import goals, { renderOut } from './sections/goals.js';

const SECTIONS = [overview, dips, thesis, news, goals];
const IDS = SECTIONS.map((s) => s.id);
const clone = (x) => JSON.parse(JSON.stringify(x));
const TICKER = /^[A-Z0-9.\-]{1,10}$/;
const AUTO_MS = 5 * 60e3;
const MARKET_KEY = 'fnsl:market:v2';

// ---------- Стан ----------
const saved = store.load() || {};
const ui = {
  open: 'overview', per: 'y', range: '1M', showSp: false, mode: 'all', sel: null, th: null, nt: 'ALL', g: null,
  ...(saved.ui || {}), adding: null, editPos: null, prefill: ''
};
const user = {
  positions: saved.positions || [],
  watch: saved.watch || [],
  cash: saved.cash ?? 0,
  cashTarget: saved.cashTarget ?? null,
  source: saved.source || 'manual',
  flex: saved.flex || null,
  theses: saved.theses || clone(demo.theses),
  goals: saved.goals || clone(demo.goals)
};
const fromHash = location.hash.slice(1);
if (IDS.includes(fromHash)) ui.open = fromHash;

let session = null;
let server = null; // { finnhub, flex }
let status = { state: 'idle' };
let market = {};
let quoteAt = null;
try { const m = JSON.parse(localStorage.getItem(MARKET_KEY) || 'null'); if (m) { market = m.market || {}; quoteAt = m.quoteAt || null; } } catch { /* ignore */ }
let model;
let loading = false;
let syncing = false;
let started = false;
const hist = {}; // range -> { series, at, missing, loading, error }
const HIST_TTL = { '1D': 5 * 60e3, '1W': 15 * 60e3 };

const cloudPayload = () => {
  const { open, per, range, showSp, mode, sel, th, nt, g } = ui;
  return { ...user, ui: { open, per, range, showSp, mode, sel, th, nt, g } };
};

let saveTimer;
function persist() {
  store.save(cloudPayload());
  if (!session) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cloud.saveState(cloudPayload()).catch((e) => toast(e.message)), 1200);
}

// ---------- Рендер ----------
const $ = (s) => document.querySelector(s);
const root = $('#sections');

function rebuild() {
  model = buildModel(user, market, status);
  model.session = !!session;
  model.server = server;
  model.hasKey = !!session && !!server?.finnhub;
  model.source = user.source;
  model.flex = user.flex;
  const range = ui.range || '1M';
  if (model.isDemo) {
    const pr = Object.fromEntries(model.portfolio.periods.map((p) => [p.id, p]));
    const map = { '1D': ['d', 1], '1W': ['w', 1], '1M': ['m', 1], '3M': ['y', 0.3], 'YTD': ['y', 0.9], '1Y': ['y', 1], '5Y': ['a', 1.4] };
    const [k, f] = map[range];
    model.chart = { range, s: demoSeries(range, model.portfolio.value, pr[k].pct * f, pr[k].sp * f) };
    model.risk = null;
  } else {
    const h = hist[range];
    const s = h?.series ? portfolioSeries(model.positions, +user.cash || 0, h.series) : null;
    model.chart = { range, s, loading: h?.loading && !s, error: h?.error };
    const y = hist['1Y']?.series ? portfolioSeries(model.positions, +user.cash || 0, hist['1Y'].series) : null;
    model.risk = riskStats(y);
  }
}

function render() {
  rebuild();
  const c = { data: model, state: ui, today: new Date() };
  const openSec = SECTIONS.find((s) => s.id === ui.open);
  const [hero, sub] = (openSec || overview).hero(c);
  const age = quoteAt ? Date.now() - quoteAt : null;
  const ageTxt = model.isDemo || age == null || !session ? '' : age < 90e3 ? ' · ОНОВЛЕНО ЩОЙНО' : ` · ОНОВЛЕНО ${Math.round(age / 60e3)} ХВ ТОМУ`;
  $('#hero').textContent = hero;
  $('#hero-sub').textContent = sub + (!openSec || openSec.id === 'overview' ? ageTxt : '');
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
  bindChart();
}

// Наведення на графік показує вартість і зміну в точці.
function bindChart() {
  const c = model.__chart;
  const svg = document.getElementById('pchart');
  if (!c || !svg) return;
  const { g, s, range } = c;
  const n = s.v.length;
  const cur = document.getElementById('pc-cursor'), dot = document.getElementById('pc-dot');
  const elM = document.getElementById('ch-money'), elP = document.getElementById('ch-pct'), elW = document.getElementById('ch-when');
  const orig = [elM.outerHTML, elP.outerHTML, elW.innerHTML];
  const full = (ts) => {
    const d = new Date(ts);
    const date = d.getDate() + ' ' + ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'][d.getMonth()] + ' ' + d.getFullYear();
    return (range === '1D' || range === '1W' ? fmtAxis(ts, '1D') + ' · ' : '') + date;
  };
  const show = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * g.W;
    const i = Math.max(0, Math.min(n - 1, Math.round((x / g.pw) * (n - 1))));
    const [px, py] = g.pts[i];
    cur.setAttribute('x1', px); cur.setAttribute('x2', px); cur.setAttribute('visibility', 'visible');
    dot.hidden = false; dot.style.left = (px / g.W) * 100 + '%'; dot.style.top = (py / g.H) * 100 + '%';
    const d = s.v[i] - s.v[0], pct = (s.v[i] / s.v[0] - 1) * 100;
    const m = document.getElementById('ch-money'), p = document.getElementById('ch-pct');
    m.className = 'money'; m.textContent = money(s.v[i]);
    p.className = 'pct ' + tone(d); p.textContent = arrow(d) + money(d) + ' · ' + signed(pct);
    elW.textContent = full(s.ts[i]).toUpperCase();
  };
  const hide = () => {
    cur.setAttribute('visibility', 'hidden'); dot.hidden = true;
    document.getElementById('ch-money').outerHTML = orig[0];
    document.getElementById('ch-pct').outerHTML = orig[1];
    elW.innerHTML = orig[2];
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointercancel', hide);
}

function resetHistory() {
  for (const k of Object.keys(hist)) delete hist[k];
  loadHistory(ui.range || '1M');
  if ((ui.range || '1M') !== '1Y') loadHistory('1Y');
}

async function loadHistory(range, force) {
  if (!session) return;
  const owned = user.positions.map((p) => p.t);
  if (!owned.length) return;
  const h = hist[range];
  if (h?.loading) return;
  if (!force && h?.series && Date.now() - h.at < (HIST_TTL[range] || 60 * 60e3)) return;
  hist[range] = { ...(h || {}), loading: true, error: null };
  if (range === ui.range) render();
  try {
    const res = await cloud.call('history', { tickers: owned, range });
    const ok = Object.keys(res.series || {}).length > 0;
    hist[range] = { series: res.series, at: Date.now(), missing: res.missing, loading: false, error: ok ? null : 'Не вдалося отримати історію цін. Спробуй пізніше.' };
  } catch (e) {
    hist[range] = { ...(h || {}), loading: false, error: e.message };
  }
  if (range === ui.range || range === '1Y') render();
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
  toastTimer = setTimeout(() => { el.hidden = true; undo = null; }, undo ? 7000 : 4500);
}

// ---------- Дані з сервера ----------
const tickers = () => ({ owned: user.positions.map((p) => p.t), watch: user.watch });

async function refreshMarket(force, quiet) {
  if (!session) { if (!quiet) { toast('Спершу увійди.'); showPanel('settings', true); } return; }
  const { owned, watch } = tickers();
  if (!owned.length && !watch.length) { if (!quiet) toast('Додай хоча б одну позицію або тікер у спостереження.'); return; }
  if (loading) return;
  loading = true;
  if (!quiet) { status = { state: 'loading', msg: 'Оновлюю ціни, новини і звіти.' }; render(); }
  $('#btn-refresh').classList.add('spin');
  try {
    const res = await cloud.call('market', { owned, watch, force: !!force });
    market = res.market || {};
    quoteAt = res.quoteAt || Date.now();
    try { localStorage.setItem(MARKET_KEY, JSON.stringify({ market, quoteAt })); } catch { /* ignore */ }
    const missing = owned.filter((t) => !market[t]?.quote);
    status = missing.length === owned.length && owned.length
      ? { state: 'error', msg: 'Не прийшло жодної ціни. Перевір тікери або ключ Finnhub у Supabase.' }
      : { state: 'ok', missing, partial: res.partial };
    if (res.partial) setTimeout(() => refreshMarket(false, true), 65e3);
    if (!quiet) toast(missing.length ? `Оновлено. Не знайшов цін для ${missing.join(', ')}.` : 'Дані оновлено.');
  } catch (e) {
    if (e.code === 'NO_FINNHUB') { server = { ...(server || {}), finnhub: false }; status = { state: 'idle' }; }
    else status = { state: 'error', msg: e.message };
    if (!quiet) toast(e.message);
  } finally {
    loading = false;
    $('#btn-refresh').classList.remove('spin');
    render();
  }
}

async function syncIbkr(force, quiet) {
  if (!session || !server?.flex || syncing) return;
  syncing = true;
  if (!quiet) toast('Забираю позиції з IBKR. Це може зайняти до пів хвилини.');
  try {
    const res = await cloud.call('flex', { force: !!force });
    const targets = Object.fromEntries(user.positions.map((p) => [p.t, p.target]));
    const before = JSON.stringify(user.positions.map((p) => [p.t, p.qty]));
    user.positions = (res.positions || []).map((p) => ({ ...p, target: targets[p.t] ?? null }));
    if (res.cash != null) user.cash = Math.round(res.cash * 100) / 100;
    user.source = 'ibkr';
    user.flex = { asOf: res.asOf, warning: res.warning || null, skipped: res.skipped || [], at: Date.now() };
    user.watch = user.watch.filter((t) => !user.positions.some((p) => p.t === t));
    persist();
    const changed = before !== JSON.stringify(user.positions.map((p) => [p.t, p.qty]));
    if (!quiet || changed) toast(`З IBKR отримано ${user.positions.length} позицій${res.skipped?.length ? ', пропущено ' + res.skipped.join(', ') : ''}.`);
    render();
    if (changed) { refreshMarket(false, true); resetHistory(); }
  } catch (e) {
    if (!quiet || e.code !== 'FLEX_WAIT') toast(e.message);
  } finally {
    syncing = false;
  }
}

async function startSession(s) {
  session = s;
  if (started) return;
  started = true;
  try {
    const row = await cloud.loadState();
    if (row?.data && Object.keys(row.data).length) {
      const d = row.data;
      for (const k of ['positions', 'watch', 'theses', 'goals']) if (Array.isArray(d[k])) user[k] = d[k];
      for (const k of ['cash', 'cashTarget', 'source', 'flex']) if (k in d) user[k] = d[k];
      if (d.ui) Object.assign(ui, { per: d.ui.per ?? ui.per, range: d.ui.range ?? ui.range, showSp: d.ui.showSp ?? ui.showSp, mode: d.ui.mode ?? ui.mode, th: d.ui.th ?? ui.th, g: d.ui.g ?? ui.g });
      store.save(cloudPayload());
    } else {
      await cloud.saveState(cloudPayload());
    }
  } catch (e) { toast(e.message); }
  try { server = await cloud.call('status'); } catch (e) { server = null; status = { state: 'error', msg: e.message }; }
  render();
  if (server?.flex) await syncIbkr(false, true);
  loadHistory(ui.range || '1M');
  if ((ui.range || '1M') !== '1Y') loadHistory('1Y');
  await refreshMarket(false, true);
}

function endSession() {
  started = false;
  session = null; server = null; status = { state: 'idle' };
  render();
}

// Автооновлення, поки вкладка відкрита.
setInterval(() => { if (session && document.visibilityState === 'visible') { refreshMarket(false, true); if (ui.range === '1D' || ui.range === '1W') loadHistory(ui.range); } }, AUTO_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session && (!quoteAt || Date.now() - quoteAt > AUTO_MS)) refreshMarket(false, true);
});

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
    user.source = 'manual';
    user.watch = user.watch.filter((t) => !user.positions.some((p) => p.t === t));
    ui.open = 'overview';
    persist(); render();
    toast(`Імпортовано ${positions.length} позицій${skipped.length ? ', пропущено ' + skipped.join(', ') : ''}.`, () => { user.positions = before; persist(); render(); });
    refreshMarket(false, true);
    resetHistory();
  } catch (e) {
    toast(e.message || 'Не вдалося розібрати CSV.');
  }
}

function exportJson() {
  const blob = new Blob([JSON.stringify({ app: 'finansy-na-sviy-lad', v: 2, at: new Date().toISOString(), ...user }, null, 2)], { type: 'application/json' });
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
    refreshMarket(false, true);
  } catch {
    toast('Це не схоже на резервну копію з цього застосунку.');
  }
}

// ---------- Панелі ----------
function accountHtml() {
  if (!cloud.available()) {
    return `<div class="label">АКАУНТ</div><p class="hint warn">Не вдалося завантажити модуль входу. Перевір інтернет і онови сторінку.</p>`;
  }
  if (!session) {
    return `<div class="label">ВХІД</div>
      <form data-form="login" style="display:flex;flex-direction:column;gap:10px">
        <div class="form-grid">
          <label class="field"><span class="mono muted">ПОШТА</span><input name="email" type="email" required autocomplete="email" inputmode="email"></label>
          <label class="field"><span class="mono muted">ПАРОЛЬ</span><input name="password" type="password" autocomplete="current-password"></label>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="submit" class="btn btn-primary">УВІЙТИ</button>
          <button type="button" class="btn" data-act="magic-link">НАДІСЛАТИ ПОСИЛАННЯ НА ПОШТУ</button>
        </div>
        <p class="hint">Вхід зберігається на пристрої, тож вводити пароль треба лише раз. Якщо пароля ще немає, увійди за посиланням і задай його в налаштуваннях.</p>
      </form>`;
  }
  const yes = '<span class="up">ПІДКЛЮЧЕНО</span>', no = '<span class="warn">НЕМАЄ СЕКРЕТУ</span>';
  const asOf = user.flex?.asOf ? String(user.flex.asOf).replace(/^(\d{4})(\d{2})(\d{2})$/, '$3.$2.$1') : null;
  return `<div class="label">АКАУНТ</div>
    <p class="hint">Ти увійшов як <b style="color:var(--ink)">${esc(session.user?.email || '')}</b>. Позиції, тези й цілі синхронізуються між пристроями.</p>
    <div class="mtable" style="grid-template-columns:minmax(0,1fr) auto">
      <span>Finnhub · ціни, новини, звіти</span><span class="r mono">${server?.finnhub ? yes : no}</span>
      <span>IBKR · позиції й готівка${asOf ? ' · стан на ' + asOf : ''}</span><span class="r mono">${server?.flex ? yes : no}</span>
    </div>
    ${server && (!server.finnhub || !server.flex) ? `<p class="hint">Секрети додаються в Supabase, у проєкті finansy-na-sviy-lad. Edge Functions, Secrets, назви FINNHUB_KEY, IBKR_FLEX_TOKEN і IBKR_FLEX_QUERY_ID.</p>` : ''}
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${server?.flex ? '<button type="button" class="btn btn-primary" data-act="sync-ibkr">СИНХРОНІЗУВАТИ З IBKR</button>' : ''}
      <button type="button" class="btn" data-act="retry">ОНОВИТИ ЦІНИ</button>
      <button type="button" class="btn" data-act="logout">ВИЙТИ</button>
    </div>
    <form data-form="password" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:4px">
      <label class="field" style="flex:1 1 220px"><span class="mono muted">ПАРОЛЬ ДЛЯ ВХОДУ НА ІНШИХ ПРИСТРОЯХ</span><input name="password" type="password" minlength="10" required autocomplete="new-password" placeholder="Щонайменше 10 символів"></label>
      <button type="submit" class="btn">ЗБЕРЕГТИ ПАРОЛЬ</button>
    </form>`;
}

function showPanel(kind, forceOpen) {
  const p = $('#panel');
  if (!forceOpen && !p.hidden && p.dataset.kind === kind) { p.hidden = true; return; }
  p.dataset.kind = kind;
  if (kind === 'settings') {
    p.innerHTML = `${accountHtml()}
      <form data-form="cash" class="form-grid" style="align-items:end;margin-top:8px">
        <label class="field"><span class="label">ГОТІВКА В БРОКЕРА, $</span><input name="cash" type="number" min="0" step="any" value="${user.cash || ''}" inputmode="decimal" ${user.source === 'ibkr' ? 'readonly title="Приходить з IBKR"' : ''}></label>
        <label class="field"><span class="label">ЦІЛЬ ДЛЯ ГОТІВКИ, %</span><input name="cashTarget" type="number" min="0" max="100" step="1" value="${user.cashTarget ?? ''}" inputmode="numeric"></label>
        <div><button type="submit" class="btn">ЗБЕРЕГТИ</button></div>
      </form>
      <div class="label" style="margin-top:6px">ДАНІ</div>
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
      <p class="hint">Ціни оновлюються самі кожні 5 хвилин, поки сторінка відкрита. Позиції з IBKR оновлюються раз на день, бо IBKR формує звіт після закриття ринку.</p>
      <p class="hint">Вердикти в «Діпах і хаях» порівнюють падіння від річного максимуму і P/E з середнім за 5 років. Це підказка для перегляду, а не порада купувати чи продавати.</p>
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
  range(id) { ui.range = id; loadHistory(id); },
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
    const before = clone(user.positions); const src = user.source;
    user.positions = []; user.source = 'manual'; $('#panel').hidden = true;
    toast('Позиції очищено.', () => { user.positions = before; user.source = src; persist(); render(); });
  },
  undo() { if (undo) { const fn = undo; undo = null; $('#toast').hidden = true; fn(); } return false; },
  reset() { user.theses = clone(demo.theses); user.goals = clone(demo.goals); ui.th = null; ui.g = null; $('#panel').hidden = true; toast('Демо тези й цілі повернуто.'); },
  'close-panel'() { $('#panel').hidden = true; return false; },
  'open-settings'() { showPanel('settings', true); return false; },
  'import-csv'() { pickFile('.csv,text/csv', importCsv); return false; },
  export() { exportJson(); return false; },
  'import-json'() { pickFile('.json,application/json', importJson); return false; },
  retry() {
    if (!session) { showPanel('settings', true); return false; }
    cloud.call('status').then((s) => { server = s; render(); refreshMarket(true); }).catch((e) => toast(e.message));
    return false;
  },
  'sync-ibkr'() { syncIbkr(true); return false; },
  'magic-link'() {
    const f = document.querySelector('form[data-form="login"]');
    const email = (f?.email?.value || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Введи пошту.'); f?.email?.focus(); return false; }
    cloud.signIn(email)
      .then(() => { f.outerHTML = `<p class="hint" style="color:var(--ink)">Лист надіслано на ${esc(email)}. Відкрий його на цьому пристрої і натисни кнопку входу.</p>`; })
      .catch((err) => toast(err.message));
    return false;
  },
  logout() {
    cloud.signOut().then(() => { $('#panel').hidden = true; toast('Ти вийшов. Дані лишились у хмарі.'); });
    return false;
  }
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

  if (kind === 'login') {
    const email = (v.email || '').trim();
    if (!v.password) { toast('Введи пароль або натисни «Надіслати посилання на пошту».'); return; }
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    cloud.signInPassword(email, v.password).catch((err) => { btn.disabled = false; toast(err.message); });
    return;
  } else if (kind === 'password') {
    const pw = v.password || '';
    if (pw.length < 10) { toast('Пароль має бути щонайменше 10 символів.'); return; }
    cloud.setPassword(pw)
      .then(() => { f.reset(); toast('Пароль збережено. На інших пристроях входь поштою й паролем.'); })
      .catch((err) => toast(err.message));
    return;
  } else if (kind === 'thesis') {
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
    if (isNew) user.positions.push(pos); else user.positions[i] = { ...user.positions[i], ...pos };
    user.watch = user.watch.filter((x) => x !== t);
    ui.adding = null; ui.editPos = null; ui.open = 'overview';
    toast(isNew ? `${t} додано.` : `${t} оновлено.`);
    if (isNew) setTimeout(() => { refreshMarket(false, true); resetHistory(); }, 50);
  } else if (kind === 'watch') {
    const t = (v.t || '').trim().toUpperCase();
    if (!TICKER.test(t)) { toast('Тікер виглядає неправильно.'); return; }
    if (user.positions.some((p) => p.t === t) || user.watch.includes(t)) { toast(`${t} уже є в списку.`); return; }
    user.watch.push(t); ui.sel = t;
    toast(`${t} додано в спостереження.`);
    setTimeout(() => refreshMarket(false, true), 50);
  } else if (kind === 'cash') {
    if (user.source !== 'ibkr') user.cash = Math.max(0, +v.cash || 0);
    user.cashTarget = v.cashTarget === '' ? null : Math.max(0, Math.min(100, +v.cashTarget));
    $('#panel').hidden = true;
    toast('Збережено.');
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
  if (e.target.dataset.toggle === 'sp') { ui.showSp = e.target.checked; persist(); render(); return; }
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
$('#btn-refresh').addEventListener('click', () => { if (user.source === 'ibkr') syncIbkr(false, true); refreshMarket(true); });
$('#btn-import').addEventListener('click', () => pickFile('.csv,text/csv', importCsv));

// ---------- Старт ----------
render();
cloud.init().then((s) => {
  cloud.onAuth((next) => {
    if (next && !session) { $('#panel').hidden = true; toast('Ти увійшов.'); startSession(next); }
    else if (!next && session) endSession();
    else if (next) session = next;
  });
  if (s) startSession(s);
  else render();
});
