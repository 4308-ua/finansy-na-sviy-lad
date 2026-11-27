import { esc, money, dec, signed, tone, arrow, dayMonth, price } from '../lib/format.js';
import { portfolioChart } from '../lib/charts.js';
import { RANGES } from '../lib/history.js';

export const IMPACT = { pro: ['ЗА ТЕЗУ', 'up'], con: ['ПРОТИ ТЕЗИ', 'down'], neutral: ['НЕЙТРАЛЬНО', 'faint'] };

const fmtMetric = (m, v) => {
  if (v == null) return 'Н/Д';
  if (m.kind === 'pct') return v === 0 ? '0' : signed(v);
  if (m.kind === 'num2') return dec(v, 2);
  return dec(v) + '%';
};
const metricTone = (m) => (m.kind !== 'pct' || !m.you ? '' : m.you >= 0 ? 'up' : 'down');

function positionForm(pos, lock) {
  const p = pos || {};
  const ro = lock ? 'readonly' : '';
  return `<form class="card" data-form="pos" style="display:flex;flex-direction:column;gap:12px;margin-top:12px">
    <div class="label">${pos ? 'ЗМІНИТИ ПОЗИЦІЮ ' + esc(p.t) : 'НОВА ПОЗИЦІЯ'}</div>
    <div class="form-grid">
      <label class="field"><span class="mono muted">ТІКЕР</span><input name="t" required maxlength="10" value="${esc(p.t || '')}" ${pos ? 'readonly' : ''} placeholder="VOO" autocomplete="off"></label>
      <label class="field"><span class="mono muted">КІЛЬКІСТЬ АКЦІЙ</span><input name="qty" type="number" step="any" min="0" required value="${p.qty ?? ''}" inputmode="decimal" ${ro}></label>
      <label class="field"><span class="mono muted">СЕРЕДНЯ ЦІНА ПОКУПКИ, $</span><input name="cost" type="number" step="any" min="0" required value="${p.cost ?? ''}" inputmode="decimal" ${ro}></label>
      <label class="field"><span class="mono muted">ЦІЛЬОВА ЧАСТКА, % (НЕОБОВ’ЯЗКОВО)</span><input name="target" type="number" step="1" min="0" max="100" value="${p.target ?? ''}" inputmode="numeric"></label>
    </div>
    ${lock ? '<p class="hint">Кількість і ціна приходять з IBKR. Тут можна змінити лише цільову частку.</p>' : ''}
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      <button type="submit" class="btn btn-primary">ЗБЕРЕГТИ</button>
      <button type="button" class="btn" data-act="cancel-form">СКАСУВАТИ</button>
      ${pos && !lock ? `<button type="button" class="btn" data-act="pos-del" data-id="${esc(p.t)}" style="margin-left:auto">ВИДАЛИТИ</button>` : ''}
    </div>
  </form>`;
}

function onboarding(model) {
  if (!model.session) {
    return `<div class="card onboard">
      <div class="label">ЗАРАЗ ТИ БАЧИШ ДЕМО ДАНІ</div>
      <p class="hint" style="color:var(--body)">Увійди за поштою, і позиції та готівка підтягнуться з IBKR, а ціни, новини й звіти оновлюватимуться самі. Тези й цілі синхронізуються між пристроями.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" class="btn btn-primary" data-act="open-settings">УВІЙТИ</button>
        <button type="button" class="btn" data-act="add" data-id="pos">+ ПОЗИЦІЯ ВРУЧНУ</button>
        <button type="button" class="btn" data-act="import-csv">ІМПОРТ CSV</button>
      </div>
    </div>`;
  }
  return `<div class="card onboard">
    <div class="label">ПОЗИЦІЙ ЩЕ НЕМАЄ</div>
    <p class="hint" style="color:var(--body)">${model.server?.flex ? 'Натисни синхронізацію, щоб забрати позиції з IBKR.' : 'Додай токен і Query ID від IBKR у секрети Supabase, і позиції підтягнуться самі. Поки можна додати їх вручну або з CSV.'}</p>
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${model.server?.flex ? '<button type="button" class="btn btn-primary" data-act="sync-ibkr">СИНХРОНІЗУВАТИ З IBKR</button>' : ''}
      <button type="button" class="btn" data-act="add" data-id="pos">+ ПОЗИЦІЯ</button>
      <button type="button" class="btn" data-act="import-csv">ІМПОРТ CSV</button>
    </div>
  </div>`;
}

function positionsBlock(model, state) {
  const editing = state.adding === 'pos' ? null : model.positions.find((p) => p.t === state.editPos);
  const ibkr = model.source === 'ibkr';
  const asOf = model.flex?.asOf ? String(model.flex.asOf).replace(/^(\d{4})(\d{2})(\d{2})$/, '$3.$2.$1') : '';
  return `
    <div class="sec-head" style="margin-top:34px">
      <h2>ПОЗИЦІЇ</h2><span class="mono muted" style="flex:1">${model.positions.length} У ПОРТФЕЛІ${ibkr ? ' · З IBKR' + (asOf ? ' · СТАН НА ' + asOf : '') : ''}</span>
      ${ibkr ? '<button type="button" class="btn" data-act="sync-ibkr">СИНХРОНІЗУВАТИ</button>' : `<button type="button" class="btn" data-act="import-csv">ІМПОРТ CSV</button>
      <button type="button" class="btn btn-primary" data-act="add" data-id="pos">+ ПОЗИЦІЯ</button>`}
    </div>
    ${model.flex?.warning ? `<p class="hint warn">IBKR повідомив так. ${esc(model.flex.warning)} Показую останні збережені позиції.</p>` : ''}
    ${state.adding === 'pos' ? positionForm(null) : ''}
    ${editing ? positionForm(editing, ibkr) : ''}
    <div class="scroll-x">
      <div class="pos-grid pos-head"><span>ТІКЕР</span><span class="r">К-СТЬ</span><span class="r">СЕРЕДНЯ</span><span class="r">ЦІНА</span><span class="r">ВАРТІСТЬ</span><span class="r">ПРИБУТОК</span><span class="r">ЦІЛЬ</span><span></span></div>
      ${model.positions.slice().sort((a, b) => b.value - a.value).map((p) => `
        <div class="pos-grid pos-row">
          <span><span class="tk">${esc(p.t)}</span>${p.dp != null ? `<span class="mono ${tone(p.dp)}" style="display:block;font-size:10px">${signed(p.dp)} ДЕНЬ</span>` : ''}</span>
          <span class="num r">${dec(p.qty, p.qty % 1 ? 2 : 0)}</span>
          <span class="num r muted">${price(p.cost)}</span>
          <span class="num r">${p.price != null ? price(p.price) : '<span class="faint">Н/Д</span>'}</span>
          <span class="num r">${money(p.value)}</span>
          <span class="num r ${p.pl == null ? 'faint' : tone(p.pl)}">${p.pl == null ? 'Н/Д' : arrow(p.pl) + money(p.pl) + ' · ' + dec(p.plPct) + '%'}</span>
          <span class="num r muted">${p.target != null ? p.target + '%' : '·'}</span>
          <button type="button" class="icon-btn" data-act="pos-edit" data-id="${esc(p.t)}" aria-label="Змінити ${esc(p.t)}" style="font-size:15px;height:32px">✎</button>
        </div>`).join('')}
    </div>
    ${model.hasKey ? '' : '<p class="hint" style="margin-top:10px">Поки немає живих цін, вартість рахується за ціною покупки.</p>'}`;
}

function statusBanner(model) {
  if (model.isDemo && !model.session) return '';
  const st = model.status || {};
  let title = '', text = '', btn = '';
  if (!model.session) {
    title = 'ЦІНИ ЩЕ НЕ ПІДТЯГНУТІ';
    text = 'Позиції є, але живі ціни, новини й звіти працюють після входу.';
    btn = '<button type="button" class="btn btn-primary" data-act="open-settings">УВІЙТИ</button>';
  } else if (st.state === 'loading') {
    title = 'ОНОВЛЮЮ ДАНІ';
    text = `<span id="status-msg">${esc(st.msg)}</span>`;
  } else if (model.server && !model.server.finnhub) {
    title = 'ДОДАЙ КЛЮЧ FINNHUB';
    text = 'У Supabase ще немає секрету FINNHUB_KEY, тому немає цін. Після додавання натисни «Спробувати ще».';
    btn = '<button type="button" class="btn btn-primary" data-act="retry">СПРОБУВАТИ ЩЕ</button>';
  } else if (st.state === 'error') {
    title = 'НЕ ВДАЛОСЯ ОНОВИТИ ДАНІ';
    text = esc(st.msg);
    btn = '<button type="button" class="btn btn-primary" data-act="retry">СПРОБУВАТИ ЩЕ</button>';
  } else if (model.isDemo) {
    return '';
  } else if (!model.hasPrices) {
    title = 'ЦІН ЩЕ НЕМАЄ';
    text = 'Натисни оновити, щоб підтягнути дані.';
    btn = '<button type="button" class="btn btn-primary" data-act="retry">ОНОВИТИ</button>';
  } else if (st.missing && st.missing.length) {
    title = 'НЕ ДЛЯ ВСІХ ТІКЕРІВ Є ЦІНИ';
    text = `Finnhub не знайшов ${esc(st.missing.join(', '))}. Перевір написання тікера.`;
  } else if (st.partial) {
    title = 'ЧАСТИНУ ДАНИХ ОНОВЛЮ ПІЗНІШЕ';
    text = 'Безкоштовний Finnhub дає 60 запитів на хвилину. Ціни оновлено, решта підтягнеться за хвилину сама.';
  } else return '';
  return `<div class="card onboard" role="status" style="margin-bottom:24px;border-color:${st.state === 'error' ? 'var(--orange)' : 'var(--edge)'}">
    <div class="label ${st.state === 'error' ? 'warn' : ''}">${title}</div><p class="hint" style="color:var(--body)">${text}</p>
    ${btn ? `<div style="display:flex;flex-wrap:wrap;gap:8px">${btn}</div>` : ''}
  </div>`;
}

function chartBlock(data, state) {
  const ch = data.chart || {};
  const range = ch.range || state.range || '1M';
  const tabs = RANGES.map((r) => `<button type="button" class="pill ${r.id === range ? 'on' : ''}" data-act="range" data-id="${r.id}" aria-pressed="${r.id === range}">${r.label}</button>`).join('');
  let head = '', body = '';
  const s = ch.s;
  if (s && s.v.length > 1) {
    const d = s.v[s.v.length - 1] - s.v[0], pct = (s.v[s.v.length - 1] / s.v[0] - 1) * 100;
    const sp = s.sp ? (s.sp[s.sp.length - 1] / s.sp[0] - 1) * 100 : null;
    const g = portfolioChart(s, { range, showSp: !!state.showSp });
    data.__chart = { g, s, range };
    head = `<span class="money ${tone(d)}" id="ch-money">${arrow(d)}${money(d)}</span>
      <span class="pct ${tone(pct)}" id="ch-pct">${signed(pct)}</span>
      <span class="when" id="ch-when">${sp != null ? 'S&amp;P 500 ' + signed(sp) + ' · РІЗНИЦЯ ' + signed(pct - sp, ' П.П.') : 'ЗА ПЕРІОД'}</span>`;
    body = `<div class="chart-wrap" id="chart-wrap">${g.html}</div>
      ${s.missing?.length ? `<p class="hint">Немає історії для ${esc(s.missing.join(', '))}, їх у графіку немає.</p>` : ''}`;
  } else {
    data.__chart = null;
    const msg = ch.loading ? 'Завантажую графік.' : ch.error ? esc(ch.error) : data.session ? 'Графік з\u2019явиться після оновлення даних.' : 'Увійди, щоб побачити графік свого портфеля.';
    body = `<div class="chart-empty">${msg}</div>`;
  }
  return `<div class="chart-tools">
      <div class="pills" role="group" aria-label="Період графіка">${tabs}</div>
      <label class="toggle"><input type="checkbox" data-toggle="sp" ${state.showSp ? 'checked' : ''}> ПОРІВНЯТИ З S&amp;P 500</label>
    </div>
    <div class="chart-head">${head}</div>
    ${body}
    ${data.isDemo || !s ? '' : '<p class="hint" style="margin-top:6px">Графік рахується за поточною кількістю акцій, тож покупки й продажі всередині періоду в ньому не видно.</p>'}`;
}

function riskMetrics(data) {
  const r = data.risk, p = data.portfolio;
  if (!r) return p.metrics;
  const div = p.metrics.find((m) => /Дивіденд/.test(m.label));
  const list = [
    { label: 'Дохідність за рік', you: r.total, sp: r.spTotal, kind: 'pct' },
    { label: 'Альфа, спрощено', you: r.beta != null && r.spTotal != null ? r.total - r.beta * r.spTotal : null, sp: 0, kind: 'pct' },
    { label: 'Бета', you: r.beta, sp: 1, kind: 'num2' },
    { label: 'Волатильність', you: r.vol, sp: r.spVol, kind: 'plain' },
    { label: 'Макс. просідання', you: r.mdd, sp: r.spMdd, kind: 'pct' },
    { label: 'Коефіцієнт Шарпа', you: r.sharpe, sp: r.spSharpe, kind: 'num2' }
  ];
  if (div) list.push(div);
  return list.filter((m) => m.you != null);
}

export default {
  id: 'overview',
  num: '01',
  label: 'ОГЛЯД ПОРТФЕЛЯ',
  hero: ({ data }) => [money(data.portfolio.value), data.isDemo ? 'ДЕМО ПОРТФЕЛЬ' : 'ВАРТІСТЬ ПОРТФЕЛЯ'],
  summary: ({ data }) => {
    const d = data.portfolio.periods[0];
    return { text: money(data.portfolio.value) + (d.pct != null ? ' · ' + signed(d.pct) + ' ЗА ДЕНЬ' : ''), cls: d.pct != null ? tone(d.pct) : 'muted' };
  },
  render({ data, state, today }) {
    const p = data.portfolio;
    const per = p.periods.find((x) => x.id === state.per) || p.periods.find((x) => x.id === 'y') || p.periods[0];
    const over = p.allocation.filter((a) => a.target != null && a.actual - a.target > 5);
    const maxA = Math.max(70, ...p.allocation.map((a) => Math.max(a.actual, a.target ?? 0) + 5));
    const scale = 100 / maxA;
    const top = data.news.filter((n) => n.top).slice(0, 3);
    const nextReport = data.earnings[0];
    const nextThesis = data.theses.find((t) => t.status === 'ok' && /ЗВІТ/.test(t.review));
    const profit = p.value - p.cash - p.invested;
    const ownCount = data.isDemo ? data.quotes.filter((q) => q.own).length : data.positions.length;

    return `
    ${statusBanner(data)}
    ${data.isDemo ? onboarding(data) + (state.adding === 'pos' ? positionForm(null) : '') + '<div style="height:24px"></div>' : ''}
    <div class="split">
      <div class="main">
        ${chartBlock(data, state)}

        <div class="sec-head" style="margin-top:34px">
          <h2>АЛОКАЦІЇ</h2><span class="mono muted">ВЕРТИКАЛЬНА РИСКА ЦЕ ЦІЛЬ</span>
        </div>
        ${p.allocation.map((a) => {
          const off = a.target != null && Math.abs(a.actual - a.target) > 5;
          return `<div class="alloc-row">
            <div><div class="tk">${esc(a.t)}</div><div class="mono faint" style="font-size:10px">${esc(a.n)}</div></div>
            <div class="track"><div class="fill ${off ? 'over' : ''}" style="width:${Math.min(100, a.actual * scale).toFixed(1)}%"></div>${a.target != null ? `<div class="tgt" style="left:calc(${(a.target * scale).toFixed(1)}% - 1px)"></div>` : ''}</div>
            <div style="text-align:right"><span class="numv ${off ? 'warn' : ''}">${a.actual}%</span><span class="mono muted"> ${a.target != null ? 'ЦІЛЬ ' + a.target + '%' : 'БЕЗ ЦІЛІ'}</span></div>
          </div>`;
        }).join('')}
        ${over.length ? `<p class="hint" style="margin-top:10px">${over.map((a) => `${esc(a.t)} перевищує ціль на ${a.actual - a.target} п.п.`).join(' ')} Деталі у секції «Діпи і хаї».</p>` : ''}
        ${data.isDemo ? '' : positionsBlock(data, state)}
      </div>

      <aside class="side">
        <div class="label">ПРОТИ S&amp;P 500 · ЗА РІК</div>
        <div class="mtable">
          <span class="h">ПОКАЗНИК</span><span class="h" style="text-align:right">ТИ</span><span class="h" style="text-align:right">S&amp;P 500</span>
          ${riskMetrics(data).map((m) => `<span>${esc(m.label)}</span><span class="r ${metricTone(m)}">${fmtMetric(m, m.you)}</span><span class="r muted">${fmtMetric(m, m.sp)}</span>`).join('')}
        </div>
        ${(data.risk?.beta ?? p.beta) != null ? `<p class="hint">Бета ${dec(data.risk?.beta ?? p.beta, 2)} означає, що портфель ${Math.abs((data.risk?.beta ?? p.beta) - 1) < 0.03 ? 'рухається приблизно як ринок' : `у середньому рухається на ${Math.round(Math.abs((data.risk?.beta ?? p.beta) - 1) * 100)}% ${(data.risk?.beta ?? p.beta) > 1 ? 'сильніше' : 'слабше'} за ринок, і вгору, і вниз`}.</p>` : ''}
        ${data.isDemo || data.risk ? '' : '<p class="hint">Волатильність, просідання і коефіцієнт Шарпа з’являться, коли завантажиться річна історія цін.</p>'}
        ${data.risk ? '<p class="hint">Ризики пораховано за денними цінами за останній рік. Шарп рахується зі ставкою без ризику 4%.</p>' : ''}

        <div class="label" style="margin-top:14px">ВАЖЛИВЕ</div>
        ${nextReport ? `<div class="now-card is-now"><span class="mono" style="padding-top:3px">${nextReport.in <= 7 ? 'ЗАРАЗ' : 'СКОРО'}</span><div><div class="t">ЗВІТ ${esc(nextReport.t)}</div><div class="mono muted">${nextReport.in === 0 ? 'СЬОГОДНІ' : 'ЧЕРЕЗ ' + nextReport.in + ' ДН.'}</div></div></div>` : ''}
        ${nextThesis ? `<div class="now-card"><span class="mono muted" style="padding-top:3px">ДАЛІ</span><div><div class="t">ПЕРЕГЛЯНУТИ ТЕЗУ ${esc(nextThesis.t)}</div><div class="mono muted">${esc(nextThesis.review)}</div></div></div>` : ''}
        ${top.map((n) => {
          const imp = n.impact ? IMPACT[n.impact] : null;
          const title = n.url ? `<a class="news-link" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : esc(n.title);
          return `<div class="news-mini"><span class="mono faint">${dayMonth(new Date(n.at))}</span><div><span class="tk" style="margin-right:8px">${esc(n.t)}</span>${title}${imp ? `<div class="mono ${imp[1]}" style="font-size:10px">${imp[0]}</div>` : ''}</div></div>`;
        }).join('')}
        ${!nextReport && !top.length ? '<p class="hint">Події з’являться після оновлення даних.</p>' : ''}
      </aside>
    </div>

    <div class="stats" style="margin-top:34px">
      <div class="stat"><div class="label">ВНЕСЕНО</div><div class="v">${money(p.invested)}</div><div class="mono muted">ПРИБУТОК <span class="${tone(profit)}">${arrow(profit)}${money(profit)}</span></div></div>
      <div class="stat"><div class="label">ДИВІДЕНДИ ЗА РІК${p.dividendsEstimate ? ' · ОЦІНКА' : ''}</div><div class="v">${money(p.dividendsYear)}</div><div class="mono muted">ДОХІДНІСТЬ ${dec(p.dividendYield)}%</div></div>
      <div class="stat"><div class="label">ПОЗИЦІЙ</div><div class="v">${ownCount} + ${p.watchCount}</div><div class="mono muted">У ПОРТФЕЛІ · У СПОСТЕРЕЖЕННІ</div></div>
      <div class="stat"><div class="label">ГОТІВКА</div><div class="v">${money(p.cash)}</div><div class="mono muted">${p.value ? Math.round((p.cash / p.value) * 100) : 0}% ПОРТФЕЛЯ</div></div>
    </div>`;
  }
};
