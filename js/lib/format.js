// Форматування чисел і безпечний вивід тексту.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const group = (n) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export const money = (n) => '$' + group(n);

export const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return '$' + (a / 1e6).toFixed(1).replace('.', ',') + ' млн';
  if (a >= 1e3) return '$' + Math.round(a / 1e3) + 'k';
  return '$' + Math.round(a);
};

export const dec = (n, d = 1) => Math.abs(n).toFixed(d).replace('.', ',');

export const arrow = (n) => (n >= 0 ? '▲ ' : '▼ ');

export const signed = (n, suffix = '%', d = 1) => arrow(n) + dec(n, d) + suffix;

export const tone = (n) => (n >= 0 ? 'up' : 'down');

export const price = (p) => '$' + p.toFixed(p < 100 ? 2 : 0);

const MONTHS = ['СІЧ', 'ЛЮТ', 'БЕР', 'КВІТ', 'ТРАВ', 'ЧЕРВ', 'ЛИП', 'СЕРП', 'ВЕР', 'ЖОВТ', 'ЛИСТ', 'ГРУД'];
export const dayMonth = (d) => d.getDate() + ' ' + MONTHS[d.getMonth()];
export const monthShort = (d) => MONTHS[d.getMonth()];

export const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 864e5 + 1) / 7);
};

export const lines = (txt) => String(txt || '').split('\n').map((s) => s.trim()).filter(Boolean);
