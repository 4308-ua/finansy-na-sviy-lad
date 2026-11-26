// ДЕМО ДАНІ. Наступним етапом їх замінять реальні дані з IBKR і API котирувань.
// Структура навмисно проста, щоб підставити справжні значення без зміни інтерфейсу.

export const portfolio = {
  value: 48210,
  invested: 39650,
  cash: 2900,
  dividendsYear: 410,
  dividendYield: 1.1,
  watchCount: 5,
  // Зміна за період: відсоток портфеля, зміна в доларах, відсоток S&P 500, підпис
  periods: [
    { id: 'd', label: 'ДЕНЬ', pct: 0.8, usd: 382, sp: 0.5, since: 'СЬОГОДНІ' },
    { id: 'w', label: 'ТИЖДЕНЬ', pct: 1.9, usd: 900, sp: 1.2, since: 'ЗА 7 ДНІВ' },
    { id: 'm', label: 'МІСЯЦЬ', pct: -1.2, usd: -585, sp: -0.8, since: 'ЗА 30 ДНІВ' },
    { id: 'y', label: 'РІК', pct: 11.4, usd: 4920, sp: 9.8, since: 'ЗА 12 МІСЯЦІВ' },
    { id: 'a', label: 'УВЕСЬ ЧАС', pct: 21.6, usd: 8560, sp: 18.9, since: 'З ПЕРШОЇ ПОКУПКИ' }
  ],
  // Порівняння з S&P 500 за рік. better: чи більше значення краще
  metrics: [
    { label: 'Дохідність', you: 11.4, sp: 9.8, kind: 'pct' },
    { label: 'Альфа', you: 1.6, sp: 0, kind: 'pct' },
    { label: 'Бета', you: 1.08, sp: 1.0, kind: 'num2' },
    { label: 'Волатильність', you: 16.2, sp: 14.1, kind: 'plain' },
    { label: 'Макс. просідання', you: -12.4, sp: -10.1, kind: 'pct' },
    { label: 'Коефіцієнт Шарпа', you: 0.82, sp: 0.74, kind: 'num2' },
    { label: 'Дивідендна дохідність', you: 1.1, sp: 1.3, kind: 'plain' }
  ],
  beta: 1.08,
  allocation: [
    { t: 'VOO', n: 'VANGUARD S&P 500 ETF', target: 60, actual: 64 },
    { t: 'MSFT', n: 'MICROSOFT', target: 10, actual: 21 },
    { t: 'UBER', n: 'UBER TECHNOLOGIES', target: 15, actual: 9 },
    { t: 'ГОТІВКА', n: 'USD У БРОКЕРА', target: 15, actual: 6 }
  ]
};

// Котирування і оцінка. lo/hi це 52 тижневий діапазон, typ це звичне просідання компанії у %.
export const quotes = [
  { t: 'NKE', n: 'NIKE', price: 58.3, lo: 56, hi: 91, typ: 20, pe: 19.4, pe5: 30.5, own: false, s: [90, 86, 82, 79, 75, 72, 70, 66, 64, 61, 60, 58] },
  { t: 'ADBE', n: 'ADOBE', price: 392.5, lo: 380, hi: 570, typ: 24, pe: 21.0, pe5: 38.2, own: false, s: [560, 545, 530, 520, 505, 490, 470, 450, 430, 415, 400, 392] },
  { t: 'UBER', n: 'UBER TECHNOLOGIES', price: 71.4, lo: 66, hi: 95, typ: 22, pe: 24.1, pe5: 31.0, own: true, share: 9, s: [88, 92, 95, 93, 90, 86, 84, 80, 78, 74, 73, 71],
    rules: [['Ціна вище справедливої на 25%', false], ['Теза про роботаксі зламана', false], ['Трейлінг стоп 30% від максимуму', false]] },
  { t: 'ASML', n: 'ASML HOLDING', price: 701, lo: 640, hi: 890, typ: 27, pe: 30.2, pe5: 36.4, own: false, s: [870, 880, 860, 830, 800, 790, 770, 750, 735, 720, 710, 701] },
  { t: 'GEV', n: 'GE VERNOVA', price: 548, lo: 420, hi: 668, typ: 25, pe: 58.2, pe5: 52.0, own: false, s: [600, 640, 668, 652, 630, 610, 598, 590, 575, 560, 552, 548] },
  { t: 'MSFT', n: 'MICROSOFT', price: 520, lo: 400, hi: 535, typ: 14, pe: 33.5, pe5: 31.0, own: true, share: 21, s: [420, 440, 455, 470, 480, 490, 500, 510, 530, 535, 525, 520],
    rules: [['Ціна вище справедливої на 10%', true], ['Частка понад 15% портфеля', true], ['Теза зламана', false]] },
  { t: 'VOO', n: 'VANGUARD S&P 500 ETF', price: 582, lo: 480, hi: 590, typ: 9, pe: 24.8, pe5: 23.9, own: true, share: 64, s: [500, 512, 525, 540, 548, 556, 565, 572, 585, 590, 586, 582],
    rules: [['Частка понад 60% портфеля', true], ['P/E ринку вище звичного на 20%', false], ['Гроші потрібні на ціль', false]] }
];

// Новини: days це скільки днів тому. Тексти підсумків з'являться, коли підключимо джерело новин.
export const news = [
  { days: 1, t: 'UBER', type: 'ЗВІТ', title: 'Квартальний звіт за Q3', impact: 'pro', top: true },
  { days: 2, t: 'MSFT', type: 'АНАЛІТИКИ', title: 'Зміна цільових цін аналітиків', impact: 'neutral' },
  { days: 4, t: 'GEV', type: 'НОВИНА', title: 'Новина про великий контракт', impact: 'pro', top: true },
  { days: 6, t: 'UBER', type: 'SEC', title: 'Інсайдерський продаж · форма 4', impact: 'neutral' },
  { days: 11, t: 'UBER', type: 'НОВИНА', title: 'Новина про конкурента в роботаксі', impact: 'con', top: true },
  { days: 14, t: 'VOO', type: 'НОВИНА', title: 'Ребалансування індексу S&P 500', impact: 'neutral' }
];

// Календар звітів: in це через скільки днів
export const earnings = [
  { in: 3, t: 'ADBE', q: 'Q4' },
  { in: 6, t: 'NKE', q: 'Q2' },
  { in: 41, t: 'MSFT', q: 'Q2' },
  { in: 62, t: 'UBER', q: 'Q4' },
  { in: 70, t: 'GEV', q: 'Q4' }
];

export const lastReport = { t: 'UBER', q: 'Q3', thesis: 'роботаксі' };

// Стартові тези. Після першого запуску вони живуть у твоєму браузері, і їх можна змінювати.
export const theses = [
  { id: 't1', t: 'UBER', kind: 'ТЕЗА', opened: '11.2026', status: 'ok', title: 'Uber стане головною платформою роботаксі',
    pro: ['Нові партнерства з розробниками автопілотів', 'Частка поїздок без водія росте щокварталу'],
    con: ['Виробники роботаксі запускають власні застосунки', 'Маржа падає два квартали поспіль'], review: 'ПІСЛЯ ЗВІТУ Q4', checks: ['ok', 'next'], note: '' },
  { id: 't2', t: 'GEV', kind: 'ГІПОТЕЗА', opened: '10.2026', status: 'doubt', title: 'Енергетика як диверсифікація від техсектору',
    pro: ['Портфель замовлень росте', 'Попит на мережі від дата центрів'],
    con: ['P/E вище 50 без росту прибутку', 'Скорочення замовлень у звіті'], review: 'ПЕРЕД ПОКУПКОЮ', checks: ['doubt', 'next'], note: '' },
  { id: 't3', t: 'VOO', kind: 'ТЕЗА', opened: '2025', status: 'ok', title: 'Основа портфеля на 5 до 10 років',
    pro: ['Ринок росте разом з економікою'], con: ['Гроші знадобляться раніше горизонту'], review: 'РАЗ НА РІК', checks: ['ok', 'ok', 'ok', 'ok', 'next'], note: '' },
  { id: 't4', t: 'VOO', kind: 'СТРАТЕГІЯ', opened: '11.2026', status: 'check', title: 'Докуповувати на падінні понад 10% краще за DCA',
    pro: ['Бектест за 20 років дає вищу дохідність'], con: ['Гроші надто довго лежать без діла', 'Різниця менша за 1% на рік'], review: 'ПІСЛЯ БЕКТЕСТУ', checks: ['next'], note: '' }
];

export const goals = [
  { id: 'g1', name: 'ПЕНСІЯ', type: 'ДОВГА ЦІЛЬ', target: 600000, saved: 30000, m: 500, r: 6, y: 30 },
  { id: 'g2', name: 'ПОДУШКА БЕЗПЕКИ', type: 'РЕЗЕРВ', target: 10000, saved: 6200, m: 300, r: 3, y: 2 },
  { id: 'g3', name: 'ВНЕСОК ЗА ЖИТЛО', type: 'ПОКУПКА', target: 40000, saved: 8000, m: 600, r: 4, y: 5 }
];
