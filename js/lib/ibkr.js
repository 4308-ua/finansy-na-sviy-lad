// Розбір CSV з Interactive Brokers. Файл обробляється лише в браузері.
// Підтримує два формати.
// 1. Activity Statement (звіт про активність), секція «Open Positions».
// 2. Flex Query з колонками Symbol, Quantity і ціною покупки.

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
const toNum = (s) => {
  const v = parseFloat(String(s ?? '').replace(/[\s,]/g, ''));
  return isFinite(v) ? v : null;
};

const SYMBOL = ['symbol', 'ticker', 'underlyingsymbol'];
const QTY = ['quantity', 'position', 'qty', 'shares'];
const COST = ['costprice', 'costbasisprice', 'averagecost', 'avgprice', 'averageprice', 'openprice'];
const COST_TOTAL = ['costbasis', 'costbasismoney'];
const CATEGORY = ['assetcategory', 'assetclass'];
const CURRENCY = ['currency', 'currencyprimary'];

function findCol(header, names) {
  const h = header.map(norm);
  for (const n of names) {
    const i = h.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

export function parseIbkr(text) {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  if (!rows.length) throw new Error('Файл порожній.');

  // Activity Statement: перша колонка це назва секції, друга Header або Data.
  const isStatement = rows.some((r) => r[0] === 'Open Positions' && r[1] === 'Header');
  let header, data;
  if (isStatement) {
    const hIdx = rows.findIndex((r) => r[0] === 'Open Positions' && r[1] === 'Header');
    header = rows[hIdx];
    data = rows.filter((r) => r[0] === 'Open Positions' && r[1] === 'Data');
  } else {
    const hIdx = rows.findIndex((r) => findCol(r, SYMBOL) >= 0 && findCol(r, QTY) >= 0);
    if (hIdx < 0) throw new Error('Не знайшов колонок Symbol і Quantity.');
    header = rows[hIdx];
    data = rows.slice(hIdx + 1).filter((r) => r.length >= header.length - 1);
  }

  const iSym = findCol(header, SYMBOL), iQty = findCol(header, QTY);
  const iCost = findCol(header, COST), iCostTotal = findCol(header, COST_TOTAL);
  const iCat = findCol(header, CATEGORY), iCur = findCol(header, CURRENCY);
  const iDisc = findCol(header, ['datadiscriminator']);
  if (iSym < 0 || iQty < 0) throw new Error('Не знайшов колонок Symbol і Quantity.');

  const merged = new Map();
  const skipped = [];
  for (const r of data) {
    if (iDisc >= 0 && r[iDisc] && !/summary/i.test(r[iDisc])) continue;
    const cat = iCat >= 0 ? r[iCat] : 'Stocks';
    if (cat && !/stock|stk|etf/i.test(cat)) { skipped.push(r[iSym]); continue; }
    const cur = iCur >= 0 ? r[iCur] : 'USD';
    if (cur && cur !== 'USD') { skipped.push(r[iSym] + ' ' + cur); continue; }
    const t = String(r[iSym] || '').trim().toUpperCase().split(' ')[0];
    const qty = toNum(r[iQty]);
    if (!t || !qty || /^total/i.test(t)) continue;
    let cost = iCost >= 0 ? toNum(r[iCost]) : null;
    if (cost == null && iCostTotal >= 0) { const tot = toNum(r[iCostTotal]); if (tot != null) cost = Math.abs(tot / qty); }
    const prev = merged.get(t);
    if (prev) {
      const q2 = prev.qty + qty;
      prev.cost = prev.cost != null && cost != null ? (prev.cost * prev.qty + cost * qty) / q2 : prev.cost ?? cost;
      prev.qty = q2;
    } else merged.set(t, { t, qty, cost: cost ?? 0 });
  }
  const positions = [...merged.values()].filter((p) => p.qty > 0);
  if (!positions.length) throw new Error('У файлі не знайшов позицій в акціях у доларах.');
  return { positions, skipped };
}
