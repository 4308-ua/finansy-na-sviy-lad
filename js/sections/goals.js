import { esc, money, short, dec } from '../lib/format.js';
import { projectionChart } from '../lib/charts.js';

const TYPES = ['ДОВГА ЦІЛЬ', 'РЕЗЕРВ', 'ПОКУПКА', 'ІНШЕ'];

// Майбутня вартість з щомісячним внеском і щомісячною капіталізацією.
export function futureValue(saved, monthly, rate, years) {
  const i = rate / 100 / 12, n = years * 12;
  if (i === 0) return saved + monthly * n;
  return saved * Math.pow(1 + i, n) + (monthly * (Math.pow(1 + i, n) - 1)) / i;
}

export function requiredMonthly(saved, target, rate, years) {
  const i = rate / 100 / 12, n = years * 12;
  if (n === 0) return Math.max(0, target - saved);
  if (i === 0) return Math.max(0, (target - saved) / n);
  const g = Math.pow(1 + i, n);
  return Math.max(0, ((target - saved * g) * i) / (g - 1));
}

export function renderOut(g, startYear) {
  const ys = Array.from({ length: g.y + 1 }, (_, k) => k);
  const mid = ys.map((k) => futureValue(g.saved, g.m, g.r, k));
  const lo = ys.map((k) => futureValue(g.saved, g.m, Math.max(0, g.r - 2), k));
  const hi = ys.map((k) => futureValue(g.saved, g.m, g.r + 2, k));
  const end = mid[g.y];
  const hit = mid.findIndex((v) => v >= g.target);
  const req = requiredMonthly(g.saved, g.target, g.r, g.y);
  const own = g.saved + g.m * g.y * 12;
  const ok = end >= g.target;
  return `
    ${projectionChart({ mid, lo, hi, target: g.target, startYear })}
    <div class="legend mono muted">
      <span><i style="border-top:2.5px solid var(--ink)"></i>ОЧІКУВАНО</span>
      <span><i style="height:10px;background:var(--ink);opacity:.15"></i>ДОХІДНІСТЬ ±2 П.П.</span>
    </div>
    <div class="stats" style="margin-top:16px">
      <div class="stat"><div class="label">ПРОГНОЗ НА КІНЕЦЬ</div><div class="v">${money(end)}</div><div class="mono muted">ВІД ${short(lo[g.y])} ДО ${short(hi[g.y])}</div></div>
      <div class="stat"><div class="label">ПОТРІБНО НА МІСЯЦЬ</div><div class="v">${money(req)}</div><div class="mono muted">ЩОБ ВСТИГНУТИ ДО ${startYear + g.y}</div></div>
      <div class="stat"><div class="label">ВНЕСЕШ САМ</div><div class="v">${money(own)}</div><div class="mono muted">РЕШТА ЦЕ СКЛАДНИЙ ВІДСОТОК</div></div>
    </div>
    <p style="margin-top:16px;font-size:17px;font-weight:800" class="${ok ? 'up' : 'warn'}">${ok
      ? `Досягнеш цілі у ${startYear + hit} році, запас ${money(end - g.target)}.`
      : `Не вистачає ${money(g.target - end)}. Додай ${money(req - g.m)} на місяць або збільш горизонт.`}</p>`;
}

function form() {
  return `<form class="card" data-form="goal" style="display:flex;flex-direction:column;gap:12px">
    <div class="label">НОВА ЦІЛЬ</div>
    <div class="form-grid">
      <label class="field"><span class="mono muted">НАЗВА</span><input name="name" required maxlength="40" placeholder="ПЕНСІЯ" autocomplete="off"></label>
      <label class="field"><span class="mono muted">ТИП</span><select name="type">${TYPES.map((t) => `<option>${t}</option>`).join('')}</select></label>
      <label class="field"><span class="mono muted">СУМА ЦІЛІ, $</span><input name="target" type="number" min="100" step="100" required inputmode="numeric" placeholder="100000"></label>
      <label class="field"><span class="mono muted">ВЖЕ Є, $</span><input name="saved" type="number" min="0" step="100" value="0" inputmode="numeric"></label>
      <label class="field"><span class="mono muted">ВНЕСОК НА МІСЯЦЬ, $</span><input name="m" type="number" min="0" step="50" value="300" inputmode="numeric"></label>
      <label class="field"><span class="mono muted">ГОРИЗОНТ, РОКІВ</span><input name="y" type="number" min="1" max="50" value="10" inputmode="numeric"></label>
    </div>
    <div style="display:flex;gap:8px"><button type="submit" class="btn btn-primary">ЗБЕРЕГТИ</button><button type="button" class="btn" data-act="cancel-form">СКАСУВАТИ</button></div>
  </form>`;
}

export default {
  id: 'goals',
  num: '05',
  label: 'ЦІЛІ',
  hero: () => ['ЦІЛІ', 'НА ЩО ПРАЦЮЮТЬ ГРОШІ І КОЛИ ДОЙДЕШ'],
  summary: ({ data }) => ({
    text: data.goals.slice(0, 2).map((g) => `${g.name} ${Math.round((g.saved / g.target) * 100)}%`).join(' · ') || 'ЦІЛЕЙ ЩЕ НЕМАЄ',
    cls: 'muted'
  }),
  render({ data, state, today }) {
    const list = data.goals;
    const g = list.find((x) => x.id === state.g) || list[0];
    const adding = state.adding === 'goal';
    const year = today.getFullYear();

    return `
    <div class="split">
      <div class="side" style="flex:1 1 320px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="label">ФІНАНСОВІ ЦІЛІ</span>
          <button type="button" class="icon-btn" data-act="add" data-id="goal" aria-label="Нова ціль">+</button>
        </div>
        ${list.map((x) => {
          const p = Math.min(100, (x.saved / x.target) * 100);
          return `<button type="button" class="goal-card ${g && x.id === g.id && !adding ? 'on' : ''}" data-act="g" data-id="${esc(x.id)}">
            <span class="row"><span class="tk" style="font-size:18px">${esc(x.name)}</span><span class="mono muted" style="font-size:12px">${Math.round(p)}%</span></span>
            <span class="prog"><i style="width:${p.toFixed(1)}%"></i></span>
            <span class="mono muted" style="font-size:10px">${esc(x.type)} · ${money(x.saved)} З ${money(x.target)}</span>
          </button>`;
        }).join('')}
        ${list.length ? '' : '<p class="hint">Поки порожньо. Натисни плюс, щоб додати ціль.</p>'}
      </div>
      <div class="main" style="display:flex;flex-direction:column;gap:16px">
        ${adding ? form() : g ? `
          <div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 18px">
            <h3 class="big" style="font-size:46px">${esc(g.name)}</h3>
            <span class="mono muted" style="font-size:12px">${money(g.target)} · ЗАРАЗ ${money(g.saved)}</span>
          </div>
          <div class="sliders">
            <label class="slider"><span class="row"><span class="label">ВНЕСОК НА МІСЯЦЬ</span><span class="num" data-out="m">${money(g.m)}</span></span>
              <input type="range" min="0" max="3000" step="50" value="${g.m}" data-goal="m"></label>
            <label class="slider"><span class="row"><span class="label">ДОХІДНІСТЬ НА РІК</span><span class="num" data-out="r">${dec(g.r)}%</span></span>
              <input type="range" min="0" max="12" step="0.5" value="${g.r}" data-goal="r"></label>
            <label class="slider"><span class="row"><span class="label">ГОРИЗОНТ</span><span class="num" data-out="y">${g.y} Р.</span></span>
              <input type="range" min="1" max="45" step="1" value="${g.y}" data-goal="y"></label>
          </div>
          <div id="goal-out">${renderOut(g, year)}</div>
          <p class="hint">Дохідність краще брати реальну, тобто після інфляції. Для широкого ринку акцій історично це близько 5 до 7% на рік, але майбутнє не гарантоване.</p>
          <div><button type="button" class="btn" data-act="g-del" data-id="${esc(g.id)}">ВИДАЛИТИ ЦІЛЬ</button></div>
        ` : '<p class="hint">Обери ціль ліворуч.</p>'}
      </div>
    </div>`;
  }
};
