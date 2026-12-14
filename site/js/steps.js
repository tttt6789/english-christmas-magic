// Отрисовка и проверка шагов задания. Каждый шаг возвращает Promise<{score, max, creative?, answer?}>.
import { el, shuffle, shuffledIdx, norm, md, copyText, toast, wait, spoiler, checkTyped } from './util.js';
import { sayBtns, speakSeq, stopSpeech, ttsSupported } from './speech.js';
import { sfx } from './sounds.js';
import { recorderWidget } from './recorder.js';

const PRAISE = [
  ['Great job!', 'Отлично!'], ['Well done!', 'Молодец!'], ["You're a star! ⭐", 'Ты звезда!'],
  ['Excellent!', 'Превосходно!'], ['Perfect!', 'Идеально!'], ['Brilliant!', 'Блестяще!'], ['Yes, exactly!', 'Да, именно так!'],
];
const CHEER = [
  ['Almost! Keep going!', 'Почти! Продолжай!'], ['No problem — now you know!', 'Не страшно — теперь ты знаешь!'],
  ['Mistakes help us learn!', 'Ошибки помогают учиться!'], ['Nice try!', 'Хорошая попытка!'],
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const DEFAULT_INSTR = {
  choice: ['Choose the correct answer.', 'Выбери правильный ответ.'],
  gaps: ['Fill in the gap.', 'Заполни пропуск.'],
  match: ['Match the pairs.', 'Соедини пары: нажми на слово слева, потом на пару справа.'],
  order: ['Put the words in the correct order.', 'Собери предложение: нажимай на слова по порядку.'],
  mistake: ['Find the mistake. Tap the wrong word.', 'Найди ошибку: нажми на неправильное слово.'],
  dialogue: ['Choose the best reply.', 'Выбирай лучшие реплики в диалоге.'],
  read: ['Read the text and answer the questions.', 'Прочитай текст и ответь на вопросы.'],
  listen: ['Listen and answer the questions.', 'Послушай и ответь на вопросы.'],
  speak: ['Record your answer.', 'Запиши ответ голосом.'],
  write: ['Write your answer.', 'Напиши свой ответ.'],
};

// ---------- общие элементы ----------

function ruToggle(ru) {
  return ru ? { btn: null, line: spoiler(ru) } : null;
}

function instruction(step, ctx) {
  const i = step.instruction || (DEFAULT_INSTR[step.kind] && { en: DEFAULT_INSTR[step.kind][0], ru: DEFAULT_INSTR[step.kind][1] });
  if (!i) return null;
  return el('div', { class: 'step-instr' },
    el('div', { class: 'en' }, i.en),
    ctx.translations && i.ru ? spoiler(i.ru) : null);
}

export function feedback({ ok, explain, correct, ru, ctx, label = 'Правильно:' }) {
  const [en, r] = pick(ok ? PRAISE : CHEER);
  return el('div', { class: 'fb ' + (ok ? 'ok' : 'bad'), role: 'status' },
    el('div', { class: 'fb-head' }, ok ? '✅ ' : '💡 ', el('b', {}, en), ctx.translations ? el('span', { class: 'muted' }, ' — ' + r) : null),
    correct ? el('div', { class: 'fb-correct' }, ok ? null : el('span', { class: 'muted' }, label + ' '), el('b', {}, correct), ' ', sayBtns(correct)) : null,
    ru ? el('div', { class: 'fb-ru' }, '🇷🇺 ', spoiler(ru, { tag: 'span' })) : null,
    explain ? el('div', { class: 'fb-explain', html: '💬 ' + md(explain) }) : null);
}

function nextInner(host, label = 'Следующий вопрос →') {
  return new Promise((res) => {
    const b = el('button', { type: 'button', class: 'btn next', onclick: () => { b.remove(); res(); } }, label);
    host.append(b);
    b.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

/** Кнопка «мой ответ тоже верный»: засчитывает ответ, если автопроверка ошиблась. */
function acceptBtn(ctx, onAccept) {
  const b = el('button', { type: 'button', class: 'btn ghost accept' }, '🙋 Мой ответ тоже верный — засчитать');
  b.onclick = () => {
    b.remove();
    ctx.bonus = (ctx.bonus || 0) + 1;
    ctx.accepted = [...(ctx.accepted || []), ctx.stepIndex + 1];
    sfx.correct();
    onAccept();
  };
  return b;
}

function fillBlank(text, val) { return text.replace(/_{2,}/, val); }
const hasBlank = (t) => /_{2,}/.test(t || '');

/** Текст с выделенным пропуском. */
function blankText(text) {
  const [a, ...rest] = String(text).split(/_{2,}/);
  const blank = el('span', { class: 'blank' }, '____');
  return { node: el('span', {}, a, blank, rest.join('____')), blank };
}

// ---------- вопросы (используются и отдельно, и внутри read/listen) ----------

function choiceQ(host, q, ctx) {
  return new Promise((resolve) => {
    const card = el('div', { class: 'q' });
    if (q.pic) card.append(el('div', { class: 'pic' }, q.pic));
    if (q.say) card.append(sayBtns(q.say, { big: true }) || el('div', { class: 'q-text' }, q.say));
    let blank = null;
    if (q.q) {
      if (hasBlank(q.q)) {
        const bt = blankText(q.q); blank = bt.blank;
        card.append(el('div', { class: 'q-text' }, bt.node, ' ', sayBtns(q.q)));
      } else card.append(el('div', { class: 'q-text' }, q.q, ' ', q.say ? null : sayBtns(q.q)));
    }
    if (q.qRu && ctx.translations) card.append(spoiler(q.qRu));
    const opts = el('div', { class: 'opts' });
    const noShuffle = q.shuffle === false || q.options.some((o) => /^(true|false|not stated)\b/i.test(o));
    const order = noShuffle ? q.options.map((_, i) => i) : shuffle(q.options.map((_, i) => i));
    for (const i of order) {
      const b = el('button', { type: 'button', class: 'opt', dataset: { i } },
        el('span', {}, q.options[i]),
        q.optionsRu && ctx.translations ? spoiler(q.optionsRu[i], { tag: 'small', cls: 'opt-ru' }) : null);
      b.onclick = () => choose(i, b);
      opts.append(b);
    }
    card.append(opts);
    host.append(card);

    function choose(i, b) {
      [...opts.children].forEach((x) => (x.disabled = true));
      const ok = i === q.answer;
      b.classList.add(ok ? 'right' : 'wrong');
      opts.querySelector(`[data-i="${q.answer}"]`).classList.add('right');
      ok ? sfx.correct() : sfx.wrong();
      const ans = q.options[q.answer];
      if (blank) { blank.textContent = ans; blank.classList.add('filled'); }
      const correct = q.full || (hasBlank(q.q) ? fillBlank(q.q, ans) : (q.say ? null : ans));
      card.append(
        q.say ? el('div', { class: 'reveal' }, '🎧 ', el('i', {}, q.say)) : null,
        feedback({ ok, explain: q.explain, correct, ru: q.ru, ctx }));
      resolve({ score: ok ? 1 : 0, max: 1, answer: ok ? q.options[i] : `${q.options[i]}   ✗ верно: ${ans}` });
    }
  });
}

function gapsQ(host, q, ctx) {
  return new Promise((resolve) => {
    const answers = [].concat(q.answer);
    const card = el('div', { class: 'q' });
    if (q.pic) card.append(el('div', { class: 'pic' }, q.pic));
    const bt = blankText(q.text);
    card.append(el('div', { class: 'q-text' }, bt.node, q.word ? el('span', { class: 'base-word' }, q.word) : null, ' ', sayBtns(q.text)));
    if (q.hint) card.append(el('div', { class: 'hint' }, '💡 ' + q.hint));
    if (q.qRu && ctx.translations) card.append(spoiler(q.qRu));
    host.append(card);

    let fragment = false;
    const finish = (val, ok, typo = false, target = answers[0]) => {
      const shown = typo || fragment ? target : val;
      bt.blank.textContent = ok ? (q.options ? val : (typo || fragment ? shown : val)) : answers[0];
      bt.blank.classList.add('filled', ok ? 'ok' : 'bad');
      ok ? sfx.correct() : sfx.wrong();
      const correct = q.full || fillBlank(q.text, answers[0]);
      const fb = feedback({
        ok, explain: q.explain, correct, ru: q.ru, ctx,
        label: ok ? '' : (q.options ? 'Правильно:' : `Твой ответ: «${val}». Правильно:`),
      });
      if (typo) {
        fb.querySelector('.fb-head').after(el('div', { class: 'fb-typo' },
          `✍️ Засчитано! Только проверь написание: «${val}» → `, el('b', {}, target)));
      }
      card.append(fb);
      if (!ok && !q.options) card.append(acceptBtn(ctx, () => {
        bt.blank.textContent = val;
        bt.blank.classList.replace('bad', 'ok');
        fb.classList.replace('bad', 'ok');
        fb.querySelector('.fb-head').replaceChildren('✅ ', el('b', {}, 'Засчитано'),
          el('span', { class: 'muted' }, ' — если сомневаешься, спроси учителя на уроке 😉'));
        const lab = fb.querySelector('.fb-correct .muted');
        if (lab) lab.textContent = 'Вариант из ключа: ';
      }));
      resolve({ score: ok ? 1 : 0, max: 1, answer: val + (typo ? ' (опечатка)' : '') });
    };

    if (q.options) {
      const opts = el('div', { class: 'opts chips' });
      const order = q.shuffle === false ? q.options : shuffle(q.options);
      for (const o of order) {
        const b = el('button', { type: 'button', class: 'opt chip', dataset: { v: o } }, o);
        b.onclick = () => {
          [...opts.children].forEach((x) => (x.disabled = true));
          const ok = answers.some((a) => norm(a) === norm(o));
          b.classList.add(ok ? 'right' : 'wrong');
          [...opts.children].find((x) => norm(x.dataset.v) === norm(answers[0]))?.classList.add('right');
          finish(o, ok);
        };
        opts.append(b);
      }
      card.append(opts);
    } else {
      const inp = el('input', {
        type: 'text', class: 'inp', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
        spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Type here…', 'aria-label': 'Ответ',
      });
      const go = el('button', { type: 'button', class: 'btn' }, 'Проверить');
      const check = () => {
        const v = inp.value.trim();
        if (!v) { inp.focus(); return; }
        inp.disabled = true; go.disabled = true;
        const base = [q.hint, q.word].filter(Boolean).flatMap((h) => String(h).split('/'));
        const full = [q.full, ...answers.map((a) => fillBlank(q.text, a))].filter(Boolean);
        const r = checkTyped(v, answers, { full, base });
        fragment = !!r.fragment;
        finish(v, r.ok, r.typo, r.target || answers[0]);
      };
      go.onclick = check;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      card.append(el('div', { class: 'inp-row' }, inp, go));
    }
  });
}

function question(host, q, ctx) {
  return (q.kind === 'gaps' ? gapsQ : choiceQ)(host, q, ctx);
}

// ---------- виды шагов ----------

const kinds = {
  async info(host, st, ctx) {
    if (st.title) host.append(el('h3', {}, st.title));
    if (st.text) host.append(el('div', { class: 'info-text', html: md(st.text) }));
    if (st.words?.length) host.append(wordsGrid(st.words, ctx));
    if (st.examples?.length) {
      host.append(el('div', { class: 'examples' }, st.examples.map((x) =>
        el('div', { class: 'ex' }, el('div', {}, el('b', {}, x.en), ' ', sayBtns(x.en)), x.ru ? spoiler(x.ru) : null))));
    }
    return { score: 0, max: 0 };
  },

  async choice(host, st, ctx) { return choiceQ(host, st, ctx); },
  async gaps(host, st, ctx) { return gapsQ(host, st, ctx); },

  match(host, st, ctx) {
    return new Promise((resolve) => {
      const pairs = st.pairs;
      const left = el('div', { class: 'mcol' });
      const right = el('div', { class: 'mcol' });
      const mistakes = new Set();
      let sel = null, done = 0;
      pairs.forEach(([a], i) => left.append(el('button', { type: 'button', class: 'mitem', dataset: { side: 'L', i } }, a)));
      shuffledIdx(pairs.length).forEach((i) => right.append(el('button', { type: 'button', class: 'mitem', dataset: { side: 'R', i } }, pairs[i][1])));
      const grid = el('div', { class: 'match' }, left, right);
      host.append(grid);
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('.mitem');
        if (!b || b.disabled) return;
        if (b.dataset.side === 'L' && ttsSupported) speakSeq([b.textContent]);
        if (!sel || sel.dataset.side === b.dataset.side) {
          sel?.classList.remove('sel');
          sel = b; b.classList.add('sel'); sfx.click();
          return;
        }
        const [L, R] = sel.dataset.side === 'L' ? [sel, b] : [b, sel];
        sel.classList.remove('sel'); sel = null;
        if (L.dataset.i === R.dataset.i) {
          L.disabled = R.disabled = true;
          L.classList.add('right'); R.classList.add('right');
          sfx.correct();
          if (++done === pairs.length) {
            const score = pairs.length - mistakes.size;
            host.append(feedback({
              ok: mistakes.size === 0, ctx, explain: st.explain,
              correct: mistakes.size ? `${score} из ${pairs.length} пар с первой попытки` : null,
              label: 'Результат:',
            }));
            resolve({ score, max: pairs.length });
          }
        } else {
          mistakes.add(L.dataset.i);
          sfx.wrong();
          [L, R].forEach((x) => { x.classList.remove('shake'); void x.offsetWidth; x.classList.add('shake', 'wrong'); setTimeout(() => x.classList.remove('wrong'), 600); });
        }
      });
    });
  },

  order(host, st, ctx) {
    return new Promise((resolve) => {
      const strip = (w) => w.replace(/[.!?,]+$/g, '').replace(/^[¿¡]/, '');
      const words = (st.words || st.answer.split(/\s+/).map(strip)).concat(st.extra || []);
      const idx = shuffledIdx(words.length);
      if (st.ru && ctx.translations) host.append(el('div', { class: 'prompt-ru' }, '🇷🇺 ', spoiler(st.ru, { tag: 'span' })));
      if (st.hint) host.append(el('div', { class: 'hint' }, '💡 ' + st.hint));
      const line = el('div', { class: 'build', 'aria-label': 'Твоё предложение' });
      const bank = el('div', { class: 'bank' });
      const built = [];
      const go = el('button', { type: 'button', class: 'btn', disabled: true }, 'Проверить');
      const reset = el('button', { type: 'button', class: 'btn ghost' }, '↺ Сначала');
      const redraw = () => {
        line.replaceChildren(...built.map((i, k) => el('button', { type: 'button', class: 'chip placed', onclick: () => { built.splice(k, 1); redraw(); } }, words[i])));
        if (!built.length) line.append(el('span', { class: 'muted' }, 'Нажимай на слова ниже…'));
        [...bank.children].forEach((b) => (b.disabled = built.includes(+b.dataset.i)));
        go.disabled = built.length === 0;
      };
      idx.forEach((i) => bank.append(el('button', { type: 'button', class: 'chip', dataset: { i }, onclick: () => { built.push(i); sfx.click(); redraw(); } }, words[i])));
      reset.onclick = () => { built.length = 0; redraw(); };
      go.onclick = () => {
        const val = built.map((i) => words[i]).join(' ');
        const ok = [st.answer, ...(st.alt || [])].some((a) => norm(a) === norm(val));
        [...bank.children, ...line.children].forEach((b) => (b.disabled = true));
        go.remove(); reset.remove();
        line.classList.add(ok ? 'ok' : 'bad');
        ok ? sfx.correct() : sfx.wrong();
        host.append(feedback({ ok, explain: st.explain, correct: st.answer, ru: ctx.translations ? null : st.ru, ctx }));
        resolve({ score: ok ? 1 : 0, max: 1, answer: val });
      };
      host.append(line, bank, el('div', { class: 'row' }, reset, go));
      redraw();
    });
  },

  mistake(host, st, ctx) {
    return new Promise((resolve) => {
      const tokens = st.sentence.split(/\s+/);
      const wrongIdx = tokens.findIndex((t) => norm(t) === norm(st.wrong));
      const box = el('div', { class: 'tokens' });
      tokens.forEach((t, i) => box.append(el('button', { type: 'button', class: 'tok', dataset: { i } }, t)));
      host.append(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.tok');
        if (!b || b.disabled) return;
        const i = +b.dataset.i;
        [...box.children].forEach((x) => (x.disabled = true));
        const ok = i === wrongIdx;
        b.classList.add(ok ? 'right' : 'wrong');
        box.children[wrongIdx]?.classList.add('was-wrong');
        ok ? sfx.correct() : sfx.wrong();
        host.append(feedback({ ok, explain: st.explain, correct: st.correct, ru: st.ru, ctx, label: 'Ошибка в слове «' + tokens[wrongIdx] + '». Правильно:' }));
        resolve({ score: ok ? 1 : 0, max: 1 });
      });
    });
  },

  async dialogue(host, st, ctx) {
    if (st.scene) host.append(el('div', { class: 'scene' }, st.scene));
    const chat = el('div', { class: 'chat' });
    host.append(chat);
    let score = 0, max = 0;
    for (const line of st.lines) {
      if (!line.options) {
        chat.append(bubble(line, line.who === 'You' ? 'me' : 'them'));
        chat.lastChild.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        await wait(450);
        continue;
      }
      max++;
      const ok = await new Promise((res) => {
        const turn = el('div', { class: 'your-turn' }, ctx.translations ? '👉 Your turn! / Твоя реплика:' : '👉 Your turn!');
        const opts = el('div', { class: 'opts reply' });
        shuffle(line.options.map((_, i) => i)).forEach((i) => {
          opts.append(el('button', {
            type: 'button', class: 'opt', dataset: { i },
            onclick: () => {
              opts.remove(); turn.remove();
              const good = i === line.answer;
              good ? sfx.correct() : sfx.wrong();
              chat.append(bubble({ who: 'You', en: line.options[i] }, 'me' + (good ? '' : ' wrong')));
              chat.append(feedback({ ok: good, ctx, explain: line.explain, correct: good ? null : line.options[line.answer], ru: line.ru }));
              res(good);
            },
          }, line.options[i]));
        });
        chat.append(turn, opts);
        opts.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      if (ok) score++;
      await wait(500);
    }
    return { score, max };
  },

  async read(host, st, ctx) { return passage(host, st, ctx, false); },
  async listen(host, st, ctx) { return passage(host, st, ctx, true); },

  speak(host, st, ctx) {
    return new Promise((resolve) => {
      if (st.task) host.append(taskBox(st.task, ctx));
      if (st.questions?.length) {
        host.append(el('ol', { class: 'qlist' }, st.questions.map((q) => el('li', {},
          el('div', {}, el('b', {}, q.en), ' ', sayBtns(q.en)),
          q.ru && ctx.translations ? spoiler(q.ru) : null,
          q.hint ? el('div', { class: 'hint' }, '💡 ' + q.hint) : null))));
      }
      if (st.model?.length) host.append(modelBox(st.model, ctx));
      let recorded = false;
      host.append(recorderWidget({ filename: `${ctx.studentId}-day${ctx.day}`, onRecorded: () => { recorded = true; } }));
      const text = () => teacherText(ctx, st, recorded ? '🎙️ Голосовое записано — прикрепляю файл.' : '🎙️ Голосовое прикрепляю отдельно.');
      host.append(el('div', { class: 'row wrap' },
        el('button', { type: 'button', class: 'btn ghost', onclick: async () => toast((await copyText(text())) ? '📋 Скопировано! Вставь в мессенджер учителю.' : 'Не получилось скопировать 😕') }, '📋 Скопировать для учителя'),
        el('button', { type: 'button', class: 'btn', onclick: (e) => { e.target.disabled = true; sfx.correct(); resolve({ score: 0, max: 0, creative: true, answer: recorded ? 'voice' : 'done' }); } }, '✓ Готово')));
    });
  },

  write(host, st, ctx) {
    return new Promise((resolve) => {
      if (st.task) host.append(taskBox(st.task, ctx));
      if (st.words?.length) host.append(wordsGrid(st.words, ctx, true));
      if (st.model?.length) host.append(modelBox(st.model, ctx));
      const prev = ctx.store.day(ctx.day).answers?.[ctx.stepIndex];
      const ta = el('textarea', { class: 'ta', rows: Math.max(6, (st.frame || '').split('\n').length + 2), spellcheck: 'true', 'aria-label': 'Твой ответ' });
      ta.value = typeof prev === 'string' ? prev : (st.frame || '');
      const count = el('div', { class: 'muted small' });
      const minW = st.minWords || 1;
      const words = () => (ta.value.match(/[A-Za-z’']+/g) || []).length;
      const done = el('button', { type: 'button', class: 'btn' }, '✓ Готово');
      const upd = () => {
        const w = words();
        count.textContent = `Слов: ${w}` + (st.maxWords ? ` (нужно ${minW}–${st.maxWords})` : minW > 1 ? ` (минимум ${minW})` : '');
        done.disabled = w < minW || ta.value.trim() === (st.frame || '').trim();
      };
      ta.addEventListener('input', upd);
      const copy = el('button', {
        type: 'button', class: 'btn ghost',
        onclick: async () => toast((await copyText(teacherText(ctx, st, ta.value.trim()))) ? '📋 Скопировано! Вставь в мессенджер учителю.' : 'Не получилось скопировать 😕'),
      }, '📋 Скопировать для учителя');
      done.onclick = () => {
        done.disabled = true; ta.readOnly = true; sfx.correct();
        host.append(el('div', { class: 'fb ok' }, '✅ ', el('b', {}, 'Thank you!'), ' Не забудь нажать «📋 Скопировать для учителя» и отправить ответ учителю.'));
        resolve({ score: 0, max: 0, creative: true, answer: ta.value });
      };
      host.append(ta, count, el('div', { class: 'row wrap' }, copy, done));
      upd();
    });
  },
};

function bubble(line, cls) {
  const t = ruToggle(line.ru);
  return el('div', { class: 'bubble ' + cls },
    line.who ? el('div', { class: 'who' }, (line.emoji ? line.emoji + ' ' : '') + line.who) : null,
    el('div', { class: 'btext' }, line.en, ' ', sayBtns(line.en), t?.btn),
    t?.line);
}

function wordsGrid(words, ctx, compact = false) {
  return el('div', { class: 'words' + (compact ? ' compact' : '') }, words.map((w) =>
    el('div', { class: 'word' },
      w.emoji ? el('div', { class: 'wemoji' }, w.emoji) : null,
      el('div', { class: 'wen' }, w.en, ' ', sayBtns(w.en)),
      w.ru ? spoiler(w.ru, { cls: 'wru' }) : null)));
}

function taskBox(task, ctx) {
  return el('div', { class: 'task' },
    el('div', {}, el('b', {}, task.en)),
    task.ru && ctx.translations ? spoiler(task.ru) : null);
}

function modelBox(model, ctx) {
  const box = el('div', { class: 'model', hidden: true },
    model.map((m) => el('div', { class: 'ex' }, el('div', {}, m.en, ' ', sayBtns(m.en)), m.ru && ctx.translations ? spoiler(m.ru) : null)));
  const b = el('button', { type: 'button', class: 'btn ghost small-btn', onclick: () => { box.hidden = !box.hidden; b.textContent = box.hidden ? '👀 Показать пример' : '🙈 Скрыть пример'; } }, '👀 Показать пример');
  return el('div', {}, b, box);
}

function teacherText(ctx, st, answer) {
  return [
    '🎄 English Christmas Magic',
    `Ученик: ${ctx.name}`,
    `День ${ctx.day} (${ctx.dateLabel}): ${ctx.dayTitle}`,
    `Задание: ${st.task?.en || ''}`,
    ...(st.questions || []).map((q, i) => `  ${i + 1}. ${q.en}`),
    '',
    'Ответ:',
    answer,
  ].join('\n');
}

async function passage(host, st, ctx, listening) {
  if (st.title) host.append(el('h3', {}, st.title));
  const lines = st.text || st.audio || [];
  const textBox = el('div', { class: 'passage' }, lines.map((l) => {
    const t = ruToggle(l.ru);
    return el('p', {}, l.who ? el('b', {}, l.who + ': ') : null, l.en, t ? ' ' : null, t?.btn, t?.line);
  }));
  if (listening) {
    if (ttsSupported) {
      textBox.hidden = true;
      host.append(el('div', { class: 'listen-box' }, el('div', { class: 'big-ear' }, '🎧'), sayBtns(() => lines, { big: true })));
    } else {
      host.append(el('div', { class: 'hint' }, 'В этом браузере нет озвучки, поэтому текст показан сразу.'));
    }
    host.append(textBox);
  } else {
    host.append(el('div', { class: 'row' }, sayBtns(() => lines, { big: true })), textBox);
  }
  let score = 0, max = 0;
  const qs = st.questions || [];
  for (let i = 0; i < qs.length; i++) {
    const qHost = el('div', { class: 'subq' }, el('div', { class: 'qnum' }, `Question ${i + 1} / ${qs.length}`));
    host.append(qHost);
    qHost.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const r = await question(qHost, qs[i], ctx);
    score += r.score; max += r.max;
    if (i < qs.length - 1) await nextInner(host);
  }
  if (listening && textBox.hidden) {
    host.append(el('button', { type: 'button', class: 'btn ghost', onclick: (e) => { textBox.hidden = false; e.target.remove(); textBox.scrollIntoView({ behavior: 'smooth' }); } }, '📄 Показать текст'));
  }
  return { score, max };
}

export async function runStep(host, step, ctx) {
  stopSpeech();
  const fn = kinds[step.kind];
  if (!fn) {
    host.append(el('div', { class: 'hint' }, `Неизвестный тип шага: ${step.kind}`));
    return { score: 0, max: 0 };
  }
  if (step.kind !== 'info') {
    const ins = instruction(step, ctx);
    if (ins) host.append(ins);
  }
  return fn(host, step, ctx);
}
