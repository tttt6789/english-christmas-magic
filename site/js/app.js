// Календарь ученика: окошки, замки, обратный отсчёт, прохождение дня, итоги.
import { el, toast, fetchJSON, fmtLeft, confetti, clearConfetti, md, spoiler } from './util.js';
import { sendResult, flush } from './sync.js';
import { addDays, zonedMidnight, todayInTz, dayCount, fmtDate, parseNow } from './time.js';
import { makeStore, starsFor } from './storage.js';
import { sfx } from './sounds.js';
import { initSnow, buildGarland } from './snow.js';
import { runStep } from './steps.js';
import { sayBtns, stopSpeech } from './speech.js';

const P = new URLSearchParams(location.search);
const DEBUG = P.get('debug') === '1';
const app = document.getElementById('app');
const ov = document.getElementById('overlay');

let cfg, meta, data, store, N;
let clockShift = 0;
let runToken = 0;
let lastUnlocked = -1;
let SYNC = false;
let examTimer = null;

const now = () => Date.now() + clockShift;
const today = () => todayInTz(cfg.timezone, new Date(now()));
const starStr = (n) => '⭐'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));

function dayMeta(n) {
  // У ученика может быть свой старт: "start": "2026-12-13" в config.json (окошек столько же)
  const date = addDays(meta?.start || cfg.start, n - 1);
  const unlockAt = zonedMidnight(date, cfg.timezone);
  return {
    n, date, unlockAt,
    unlocked: DEBUG || !!meta?.allOpen || now() >= unlockAt,
    d: data.days.find((x) => x.day === n),
    isFinal: n === N,
  };
}

async function main() {
  initSnow(document.getElementById('snow'));
  buildGarland(document.getElementById('garland'));
  if (location.hash.startsWith('#day')) history.replaceState(null, '', location.pathname + location.search);
  try {
    cfg = await fetchJSON('data/config.json');
  } catch (e) {
    console.error(e);
    app.replaceChildren(el('div', { class: 'card' }, 'Не удалось загрузить календарь. Проверь интернет и обнови страницу.'));
    return;
  }
  cfg.timezone ||= 'Europe/Moscow';
  if (P.get('now')) {
    const t = parseNow(P.get('now'), cfg.timezone);
    if (!Number.isNaN(t)) clockShift = t - Date.now();
  }
  // Запоминаем ученика: приложение с главного экрана откроется без ?s= и всё равно найдёт его календарь.
  let id = (P.get('s') || '').trim().toLowerCase();
  try {
    if (!DEBUG && id && cfg.students.some((s) => s.id === id)) localStorage.setItem('ecm-student', id);
    if (!id && !DEBUG) {
      const saved = localStorage.getItem('ecm-student');
      if (saved && cfg.students.some((s) => s.id === saved)) {
        id = saved;
        const u = new URL(location.href); u.searchParams.set('s', id); history.replaceState(null, '', u);
      }
    }
  } catch { /* localStorage недоступен */ }
  if ('serviceWorker' in navigator && window.top === window && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  meta = cfg.students.find((s) => s.id === id);
  if (!meta) { renderWelcome(); return; }
  try {
    data = await fetchJSON(`data/students/${id}.json`);
  } catch (e) {
    console.error(e);
    app.replaceChildren(el('div', { class: 'card' }, 'Не удалось загрузить задания. Обнови страницу.'));
    return;
  }
  data.days ||= [];
  N = dayCount(cfg.start, cfg.end);
  store = makeStore(id, DEBUG);
  SYNC = !!cfg.resultsUrl && !DEBUG && !P.get('now');
  if (SYNC) {
    // Дни, пройденные до подключения таблицы (или без интернета), досылаем при открытии.
    for (let i = 1; i <= N; i++) {
      const st = store.day(i);
      if (st.done && !st.synced) {
        sendResult(cfg.resultsUrl, {
          student: id, day: i, score: st.score, max: st.max, stars: st.stars, steps: [], answers: st.answers || {},
          accepted: st.accepted || [], attempt: st.attempts || 1, backfill: true,
          bestScore: st.score, bestMax: st.max, bestStars: st.stars, doneOn: st.doneOn,
        });
        store.setDay(i, { synced: true });
      }
    }
    flush(cfg.resultsUrl);
    addEventListener('online', () => flush(cfg.resultsUrl));
  }
  document.body.classList.add('theme-' + (meta.theme || 'evergreen'));
  document.title = `${data.name || meta.name} · English Christmas Magic`;
  renderHome();
  setInterval(tick, 1000);
  addEventListener('popstate', () => { if (!ov.hidden) hideOverlay(); });
}

function renderWelcome() {
  app.replaceChildren(el('div', { class: 'card center' },
    el('div', { class: 'big-icon' }, '🎄'),
    el('h2', {}, 'English Christmas Magic'),
    el('p', {}, 'Открой свою персональную ссылку от учителя ✨')));
}

// ---------- главная ----------

function renderHome() {
  const t = store.totals(N);
  const name = data.name || meta.name;
  lastUnlocked = countUnlocked();
  app.replaceChildren(...[
    el('header', { class: 'hero' },
      el('div', { class: 'hero-top' },
        el('span', { class: 'brand' }, '✨ English Christmas Magic'),
        el('button', {
          type: 'button', class: 'sound-btn', 'aria-label': 'Звук',
          onclick: (e) => { const on = sfx.toggle(); e.currentTarget.textContent = on ? '🔔' : '🔕'; toast(on ? 'Звуки включены' : 'Звуки выключены'); },
        }, sfx.on ? '🔔' : '🔕')),
      el('h1', {}, data.greeting || `Merry Christmas, ${name}!`, ' ', meta.emoji || '🎄'),
      el('div', { class: 'stats' },
        stat('⭐', `${t.stars}`, 'звёзд'),
        stat('🔥', store.streak(today()), 'дней подряд'),
        stat('🎁', `${t.done}/${N}`, meta.allOpen ? 'уровней' : 'окошек')),
      meta.ranks ? rankEl(t.stars) : null),
    DEBUG ? el('div', { class: 'debug' }, '🛠 Режим проверки: все окошки открыты, прогресс хранится отдельно. ',
      el('button', { type: 'button', class: 'btn ghost small-btn', onclick: (e) => { const b = e.currentTarget; if (b.dataset.sure) { store.reset(); renderHome(); toast('Прогресс сброшен'); } else { b.dataset.sure = '1'; b.textContent = 'Точно сбросить?'; } } }, 'Сбросить')) : null,
    el('div', { class: 'next', id: 'next' }),
    el('div', { class: 'grid' }, Array.from({ length: N }, (_, i) => doorEl(i + 1))),
    store.day(N).done ? el('button', { type: 'button', class: 'btn big', onclick: () => openSummary() }, '🏆 Мои итоги') : null,
    el('footer', {}, meta.allOpen ? 'Все уровни открыты: проходи в любом порядке и возвращайся, чтобы набрать больше звёзд. Звание растёт вместе со звёздами.' : 'Новое окошко открывается каждый день в 00:00 по московскому времени. Пропущенные окошки можно открыть позже.'),
  ].filter(Boolean));
  tick();
}

// Игровые звания за звёзды (включается в config.json: "ranks": true)
const RANKS = [
  [0, '🎓', 'Cadet'], [0.15, '🛩️', 'Student Pilot'], [0.35, '🧭', 'Second Officer'],
  [0.55, '👨‍✈️', 'First Officer'], [0.75, '✈️', 'Captain'], [0.92, '🏆', 'Chief Pilot'],
];
function rankEl(stars) {
  const max = N * 3;
  let i = 0;
  while (i + 1 < RANKS.length && stars >= Math.ceil(RANKS[i + 1][0] * max)) i++;
  const [, icon, title] = RANKS[i];
  const next = RANKS[i + 1];
  const need = next ? Math.ceil(next[0] * max) - stars : 0;
  return el('div', { class: 'rank' },
    el('div', { class: 'rank-title' }, `${icon} Rank: `, el('b', {}, title)),
    el('div', { class: 'rank-bar' }, el('i', { style: `width:${Math.min(100, Math.round(stars / max * 100))}%` })),
    el('div', { class: 'rank-next' }, next ? `До звания ${next[2]} ${next[1]} — ещё ${need} ⭐` : 'Высшее звание! 🎉'));
}

function stat(icon, val, label) {
  return el('div', { class: 'stat' }, el('div', { class: 'sv' }, icon + ' ' + val), el('div', { class: 'sl' }, label));
}

function doorEl(n) {
  const m = dayMeta(n);
  const st = store.day(n);
  const state = !m.unlocked ? 'locked' : st.done ? 'done' : 'open';
  const icon = m.d?.icon || '🎁';
  const b = el('button', {
    type: 'button', class: `door ${state}${m.isFinal ? ' final' : ''}`, dataset: { n },
    'aria-label': `Окошко ${n}, ${fmtDate(m.date)}` + (state === 'locked' ? ', закрыто' : state === 'done' ? ', выполнено' : ''),
  },
  el('div', { class: 'inside' }, icon),
  el('div', { class: 'leaf' },
    el('span', { class: 'num' }, n),
    el('span', { class: 'date' }, meta.allOpen ? (m.isFinal ? 'Final 🏆' : `Level ${n}`) : m.isFinal && m.date.endsWith('-12-31') ? `${fmtDate(m.date)} · New Year's Eve 🎆` : m.isFinal ? `${fmtDate(m.date)} · Final 🎆` : fmtDate(m.date)),
    state === 'locked' ? el('span', { class: 'lock' }, '🔒', el('small', { class: 'cd', dataset: { n } }))
      : state === 'done' ? el('span', { class: 'stars' }, starStr(st.stars || 0))
        : el('span', { class: 'icon' }, icon)));
  b.onclick = () => onDoor(n, b);
  return b;
}

function onDoor(n, b) {
  const m = dayMeta(n);
  if (!m.unlocked) {
    sfx.locked();
    b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
    toast(`🔒 Окошко ${n} откроется через ${fmtLeft(m.unlockAt - now())}`);
    return;
  }
  sfx.open();
  b.classList.add('opening');
  setTimeout(() => openDay(n), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650);
}

function countUnlocked() {
  let c = 0;
  for (let i = 1; i <= N; i++) if (dayMeta(i).unlocked) c++;
  return c;
}

function tick() {
  if (!data) return;
  if (countUnlocked() !== lastUnlocked && ov.hidden) { renderHome(); return; }
  document.querySelectorAll('.cd').forEach((c) => {
    const m = dayMeta(+c.dataset.n);
    c.textContent = fmtLeft(m.unlockAt - now());
  });
  const next = document.getElementById('next');
  if (next) {
    let firstLocked = null;
    for (let i = 1; i <= N; i++) { const m = dayMeta(i); if (!m.unlocked) { firstLocked = m; break; } }
    next.textContent = firstLocked
      ? `🎁 Окошко ${firstLocked.n} откроется через ${fmtLeft(firstLocked.unlockAt - now())}`
      : (meta.allOpen ? '✈️ Все уровни открыты — выбирай любой!' : '✨ Все окошки открыты!');
  }
}

// ---------- окно дня ----------

function showOverlay(n) {
  stopSpeech();
  runToken++;
  ov.replaceChildren();
  ov.hidden = false;
  ov.scrollTop = 0;
  document.body.classList.add('noscroll');
  if (!history.state?.ecm) history.pushState({ ecm: true }, '', '#day' + n);
}

function closeOverlay() {
  if (history.state?.ecm) history.back(); else hideOverlay();
}

function hideOverlay() {
  runToken++;
  stopSpeech();
  stopTimer();
  clearConfetti();
  ov.hidden = true;
  ov.replaceChildren();
  document.body.classList.remove('noscroll');
  renderHome();
}

function overlayShell(title) {
  const timer = el('span', { class: 'timer', id: 'exam-timer' });
  const body = el('div', { class: 'ov-body' });
  ov.append(
    el('div', { class: 'ov-head' },
      el('button', { type: 'button', class: 'x', 'aria-label': 'Закрыть', onclick: closeOverlay }, '✕'),
      el('div', { class: 'ov-title' }, title),
      timer),
    body);
  return body;
}

function openDay(n) {
  const m = dayMeta(n);
  const d = m.d;
  showOverlay(n);
  const body = overlayShell(meta.allOpen ? `Level ${n} / ${N}` : `Day ${n} · ${fmtDate(m.date)}`);
  store.setDay(n, { opened: true });
  if (!d || !d.steps?.length) {
    body.append(el('div', { class: 'card center' }, el('div', { class: 'big-icon' }, '🎁'), el('p', {}, 'Задание скоро появится!')));
    return;
  }
  const st = store.day(n);
  const tr = !!data.translations;
  body.append(el('div', { class: 'card intro' },
    el('div', { class: 'big-icon pop' }, d.icon || '🎁'),
    d.type ? el('div', { class: 'type-badge' }, d.type) : null,
    el('h2', {}, d.title),
    d.goal ? el('div', { class: 'goal' }, '🎯 ' + d.goal) : null,
    d.instruction ? el('div', { class: 'instr' },
      el('div', { class: 'en' }, d.instruction.en, ' ', sayBtns(d.instruction.en)),
      tr && d.instruction.ru ? spoiler(d.instruction.ru) : null) : null,
    tr ? el('div', { class: 'muted small' }, '🇷🇺 Переводы спрятаны: нажми на размытый текст, чтобы подсмотреть.') : null,
    d.timer ? el('div', { class: 'muted' }, `⏱ Таймер в стиле экзамена: ${Math.round(d.timer / 60)} мин. Это ориентир, а не ограничение.`) : null,
    st.done ? el('div', { class: 'done-note' }, 'Уже выполнено: ' + starStr(st.stars || 0)) : null,
    el('button', { type: 'button', class: 'btn big', onclick: () => runDay(n) }, st.done ? '🔁 Пройти ещё раз' : '▶ Start')));
}

function nextButton(host, label) {
  return new Promise((res) => {
    const b = el('button', { type: 'button', class: 'btn big next', onclick: () => { b.remove(); res(); } }, label);
    host.append(b);
    setTimeout(() => b.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  });
}

function startTimer(sec) {
  stopTimer();
  const t0 = Date.now();
  const elT = document.getElementById('exam-timer');
  const upd = () => {
    const left = Math.round(sec - (Date.now() - t0) / 1000);
    if (!elT) return;
    elT.textContent = left > 0 ? `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : "⏰ Time's up!";
    elT.classList.toggle('late', left <= 0);
  };
  upd();
  examTimer = setInterval(upd, 1000);
}
function stopTimer() { clearInterval(examTimer); examTimer = null; }

async function runDay(n) {
  const my = runToken;
  const m = dayMeta(n);
  const d = m.d;
  const body = ov.querySelector('.ov-body');
  const ctx = {
    translations: !!data.translations, name: data.name || meta.name, studentId: meta.id,
    day: n, dateLabel: meta.allOpen ? `Level ${n}` : fmtDate(m.date), dayTitle: d.title, store, stepIndex: 0,
  };
  let score = 0, max = 0, creative = false;
  const stepRes = [];
  const answers = { ...(store.day(n).answers || {}) };
  if (d.timer) startTimer(d.timer);
  const prog = el('div', { class: 'prog' }, d.steps.map(() => el('i')));
  const goal = d.goal ? el('div', { class: 'goal small' }, '🎯 ' + d.goal) : null;
  for (let i = 0; i < d.steps.length; i++) {
    prog.children[i].classList.add('cur');
    const host = el('div', { class: 'card step' });
    body.replaceChildren(...[prog, el('h2', { class: 'step-title' }, (d.icon || '') + ' ' + d.title), goal, host].filter(Boolean));
    ov.scrollTop = 0;
    ctx.stepIndex = i;
    const r = await runStep(host, d.steps[i], ctx);
    if (my !== runToken) return;
    score += r.score || 0; max += r.max || 0;
    stepRes[i] = [r.score || 0, r.max || 0];
    if (r.creative) creative = true;
    if (r.answer != null) answers[i] = r.answer;
    prog.children[i].classList.replace('cur', 'done');
    await nextButton(host, i < d.steps.length - 1 ? 'Дальше →' : 'Готово! 🎉');
    if (my !== runToken) return;
  }
  stopTimer();
  score = Math.min(max, score + (ctx.bonus || 0));
  const stars = starsFor(score, max, creative);
  const prev = store.day(n);
  const better = !prev.done || stars >= (prev.stars || 0);
  store.setDay(n, {
    done: true, answers,
    ...(ctx.accepted?.length ? { accepted: ctx.accepted } : {}),
    ...(better ? { score, max, stars } : {}),
    doneOn: prev.doneOn || today(),
  });
  store.markActivity(today());
  if (SYNC) {
    const best = store.day(n);
    sendResult(cfg.resultsUrl, {
      student: meta.id, day: n, score, max, stars, steps: stepRes, answers,
      accepted: ctx.accepted || [], attempt: (prev.attempts || 0) + 1,
      bestScore: best.score, bestMax: best.max, bestStars: best.stars, doneOn: best.doneOn,
    });
    store.setDay(n, { synced: true });
  }
  store.setDay(n, { attempts: (prev.attempts || 0) + 1 });
  stopTimer();
  document.getElementById('exam-timer')?.remove();
  if (m.isFinal) renderSummary(body, { stars, score, max, final: true });
  else renderResult(body, n, stars, score, max);
}

function renderResult(body, n, stars, score, max) {
  const starBox = el('div', { class: 'result-stars' });
  const praise = stars === 3 ? ['Amazing work!', 'Потрясающе!'] : stars === 2 ? ['Great job!', 'Отличная работа!'] : ['Good effort! Practice makes perfect.', 'Хорошая попытка! Повторение — мать учения.'];
  body.replaceChildren(el('div', { class: 'card center' },
    el('div', { class: 'big-icon pop' }, '🎉'),
    el('h2', {}, `Day ${n} complete!`),
    starBox,
    max ? el('p', { class: 'score' }, `Баллы: ${score} из ${max}`) : null,
    el('p', {}, el('b', {}, praise[0]), data.translations ? el('span', { class: 'muted' }, ' — ' + praise[1]) : null),
    el('p', { class: 'muted' }, `🔥 Дней подряд: ${store.streak(today())}`),
    el('button', { type: 'button', class: 'btn big', onclick: closeOverlay }, '🎄 К календарю')));
  animateStars(starBox, stars);
  if (stars === 3) confetti(40);
}

function animateStars(box, stars) {
  for (let i = 0; i < 3; i++) {
    const s = el('span', { class: 'rs' + (i < stars ? ' on' : '') }, i < stars ? '⭐' : '☆');
    s.style.animationDelay = i * 0.35 + 's';
    box.append(s);
    if (i < stars) setTimeout(() => sfx.star(), 350 * i + 200);
  }
}

function openSummary() {
  showOverlay(N);
  renderSummary(overlayShell('🏆 Итоги'), { final: false });
}

function renderSummary(body, { stars, final }) {
  const t = store.totals(N);
  const acc = t.max ? Math.round((t.score / t.max) * 100) : null;
  const fin = data.final || {};
  const msg = fin.message || {};
  const starBox = el('div', { class: 'result-stars' });
  body.replaceChildren(...[
    el('div', { class: 'card center final-card' },
      el('div', { class: 'big-icon pop' }, '🎆'),
      el('h2', {}, fin.title || 'Happy New Year!'),
      final ? starBox : null,
      el('div', { class: 'sum-grid' },
        sumItem('🎁', `${t.done} / ${N}`, 'окошек открыто'),
        sumItem('⭐', `${t.stars} / ${N * 3}`, 'звёзд'),
        acc != null ? sumItem('🎯', `${acc}%`, 'верных ответов') : null,
        sumItem('🔥', store.bestStreak(), 'лучшая серия дней'))),
    msg.en ? el('div', { class: 'card letter' },
      el('div', { class: 'letter-en', html: md(msg.en) }), sayBtns(msg.en),
      data.translations && msg.ru ? spoiler(msg.ru, { html: true }) : null,
      fin.signature ? el('p', { class: 'sign' }, fin.signature) : null) : null,
    el('button', { type: 'button', class: 'btn big', onclick: closeOverlay }, '🎄 К календарю'),
  ].filter(Boolean));
  if (final) animateStars(starBox, stars);
  confetti(90);
}

function sumItem(icon, v, label) {
  return el('div', { class: 'sum' }, el('div', { class: 'sv' }, icon + ' ' + v), el('div', { class: 'sl' }, label));
}

main();
