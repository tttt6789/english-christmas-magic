// Небольшие помощники: создание элементов, перемешивание, сравнение ответов, копирование.

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return e;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Перемешивает индексы так, чтобы порядок отличался от исходного (если это возможно). */
export function shuffledIdx(n) {
  const base = [...Array(n).keys()];
  if (n < 2) return base;
  let s;
  do { s = shuffle(base); } while (s.every((v, i) => v === i));
  return s;
}

/** Нормализация ответа: регистр, апострофы, пунктуация, пробелы. */
export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[.!?,;:"«»()…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Мини-разметка для текстов из JSON: **жирный** и переносы строк. */
export function md(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export async function fetchJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export function fmtLeft(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} д ${h} ч`;
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин ${String(sec).padStart(2, '0')} с`;
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function clearConfetti() { document.querySelectorAll('.confetti').forEach((c) => c.remove()); }

export function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const items = ['❄️', '⭐', '🎉', '✨', '🎄', '🎁'];
  const box = el('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const s = el('span', {}, items[i % items.length]);
    s.style.left = Math.random() * 100 + 'vw';
    s.style.animationDelay = Math.random() * 1.5 + 's';
    s.style.animationDuration = 2.5 + Math.random() * 2 + 's';
    s.style.fontSize = 12 + Math.random() * 12 + 'px';
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}

/** Русский перевод под спойлером: размыт, открывается нажатием. */
export function spoiler(text, { tag = 'div', cls = 'ru-line', html = false } = {}) {
  if (!text) return null;
  const e = document.createElement(tag);
  e.className = cls + ' spoiler';
  e.setAttribute('role', 'button');
  e.setAttribute('tabindex', '0');
  e.setAttribute('aria-label', 'Показать перевод');
  if (html) e.innerHTML = md(text); else e.textContent = text;
  return e;
}

// Первое нажатие на спойлер только открывает перевод и не нажимает кнопку под ним.
if (typeof document !== 'undefined') {
  const open = (e) => {
    const sp = e.target.closest?.('.spoiler:not(.open)');
    if (!sp) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    sp.classList.add('open');
    sp.removeAttribute('aria-label');
  };
  document.addEventListener('click', open, true);
  document.addEventListener('keydown', open, true);
}

// ---------- проверка вписанных ответов ----------

/** Нормализация для сравнения ответов: регистр, апострофы, сокращения, пунктуация, пробелы. */
export function normAnswer(s) {
  let x = ' ' + String(s ?? '').toLowerCase()
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[-–—_/]/g, ' ') + ' ';
  x = x
    .replace(/\b(do|does|did|is|are|was|were|have|has|had|could|would|should|must|need)nt\b/g, '$1 not')
    .replace(/\bdont\b/g, 'do not').replace(/\bcant\b/g, 'can not').replace(/\bwont\b/g, 'will not').replace(/\bim\b/g, 'i am')
    .replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b/g, 'can not').replace(/\bcannot\b/g, 'can not')
    .replace(/\bshan't\b/g, 'shall not').replace(/\bain't\b/g, 'is not')
    .replace(/n't\b/g, ' not')
    .replace(/'ll\b/g, ' will').replace(/'re\b/g, ' are').replace(/'m\b/g, ' am')
    .replace(/'ve\b/g, ' have').replace(/'d\b/g, ' would').replace(/'s\b/g, ' is')
    .replace(/'/g, '')
    .replace(/[.!?,;:"«»()…]/g, ' ');
  return x.replace(/\s+/g, ' ').trim();
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Окончания, которые меняют грамматику: их разница — ошибка, а не опечатка.
const GRAMMAR_TAILS = ['s', 'es', 'd', 'ed', 'ing', 'er', 'ers', 'r', 'est', 'ly', 'ment', 'ness', 'ful', 'less', 'ion', 'tion', 'en', 'n'];
const SUFFIXES = ['ing', 'ed', 'es', 's', 'd', 'ers', 'er', 'est', 'ly', 'ment', 'ness', 'ful', 'less', 'tion', 'ion'];

/** Похоже ли слово b на опечатку в слове a (а не на другую форму слова)? */
function isTypo(a, b, banned) {
  if (a.length < 5 || banned.has(b)) return false;
  const limit = a.length >= 9 ? 2 : 1;
  if (editDistance(a, b) > limit) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const tail = long.slice(short.length);
  const doubled = tail.length === 1 && tail === short.slice(-1); // kindnes → kindness
  if (long.startsWith(short) && GRAMMAR_TAILS.includes(tail) && !doubled) return false;
  if (long.endsWith(short)) return false; // un-/im-/dis-… — другое слово
  for (const [x, y] of [[a, b], [b, a]]) {
    for (const suf of SUFFIXES) {
      const st = x.slice(0, -suf.length);
      if (x.endsWith(suf) && !y.endsWith(suf) && st.length > 2 && y.startsWith(st)) {
        const rest = y.slice(st.length);
        if (rest === '' || SUFFIXES.includes(rest)) return false;
      }
    }
  }
  return true;
}

/**
 * Проверка вписанного ответа.
 * answers — правильные варианты; full — полные правильные предложения (можно вписать всё предложение);
 * base — исходные слова из подсказки (их нельзя засчитать как «опечатку»).
 * Возвращает { ok, typo, target }.
 */
export function checkTyped(input, answers, { full = [], base = [] } = {}) {
  const v = normAnswer(input);
  if (!v) return { ok: false };
  const targets = [...answers, ...full].map((a) => ({ raw: a, n: normAnswer(a) })).filter((t) => t.n);
  for (const t of targets) if (t.n === v) return { ok: true, typo: false, target: t.raw };
  // ответ вписан вместе с соседними словами из предложения: «we'll travel» вместо «will travel»
  const pad = (x) => ' ' + x + ' ';
  for (const f of full.map(normAnswer)) {
    if (!pad(f).includes(pad(v))) continue;
    const hit = answers.map(normAnswer).find((a) => a && pad(v).includes(pad(a)) && pad(f).includes(pad(a)));
    if (hit) return { ok: true, typo: false, fragment: true, target: answers.find((a) => normAnswer(a) === hit) };
  }
  const banned = new Set(base.flatMap((b) => normAnswer(b).split(' ')));
  const vw = v.split(' ');
  for (const t of targets) {
    const tw = t.n.split(' ');
    if (tw.length !== vw.length) continue;
    if (tw.every((w, i) => w === vw[i] || isTypo(w, vw[i], banned))) return { ok: true, typo: true, target: t.raw };
  }
  return { ok: false };
}
