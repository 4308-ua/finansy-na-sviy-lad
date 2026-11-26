// Збереження в localStorage. Тут лише те, що вводиш ти сам (тези, цілі, вигляд).
// Сховище може бути недоступне (приватний режим), тому все в try/catch.

const KEY = 'fnsl:v1';

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clear() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
