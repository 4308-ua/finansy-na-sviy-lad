// Вхід, збереження стану і виклики серверної функції в Supabase.
import { SUPABASE_URL, SUPABASE_KEY, FUNCTION } from '../config.js';

let sb = null;
let loadError = null;

export async function init() {
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'implicit' } });
    const { data } = await sb.auth.getSession();
    return data.session;
  } catch (e) {
    loadError = e;
    return null;
  }
}

export const available = () => !!sb;
export const failed = () => loadError;

export function onAuth(cb) {
  if (!sb) return;
  sb.auth.onAuthStateChange((_event, session) => cb(session));
}

export async function signIn(email) {
  if (!sb) throw new Error('Не вдалося завантажити модуль входу. Перевір інтернет.');
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  if (error) {
    if (/signups? not allowed|Database error|Реєстрацію закрито/i.test(error.message)) throw new Error('Ця пошта не має доступу до цього сайту.');
    if (/rate limit/i.test(error.message)) throw new Error('Забагато листів за короткий час. Спробуй за кілька хвилин.');
    throw new Error('Не вдалося надіслати лист. ' + error.message);
  }
}

export async function signInPassword(email, password) {
  if (!sb) throw new Error('Не вдалося завантажити модуль входу. Перевір інтернет.');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('Неправильна пошта або пароль. Якщо пароль ще не задано, увійди за посиланням і задай його в налаштуваннях.');
    if (/rate limit|too many/i.test(error.message)) throw new Error('Забагато спроб. Спробуй за кілька хвилин.');
    throw new Error('Не вдалося увійти. ' + error.message);
  }
}

export async function setPassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) {
    if (/weak|short|at least/i.test(error.message)) throw new Error('Пароль надто простий. Візьми щонайменше 10 символів.');
    if (/different from the old/i.test(error.message)) throw new Error('Це той самий пароль, що й зараз.');
    throw new Error('Не вдалося зберегти пароль. ' + error.message);
  }
}

export async function signOut() { if (sb) await sb.auth.signOut(); }

export async function loadState() {
  const { data, error } = await sb.from('fin_state').select('data,updated_at').maybeSingle();
  if (error) throw new Error('Не вдалося завантажити дані з хмари.');
  return data;
}

export async function saveState(state) {
  const { error } = await sb.from('fin_state').upsert({ data: state, updated_at: new Date().toISOString() });
  if (error) throw new Error('Не вдалося зберегти в хмару.');
}

export async function call(action, payload = {}) {
  const { data, error } = await sb.functions.invoke(FUNCTION, { body: { action, ...payload } });
  if (error) {
    let body = null;
    try { body = await error.context?.json?.(); } catch { /* ignore */ }
    const err = new Error(body?.error || 'Сервер не відповів. Спробуй ще раз.');
    err.code = body?.code || 'SERVER';
    throw err;
  }
  if (data?.error) { const err = new Error(data.error); err.code = data.code; throw err; }
  return data;
}
