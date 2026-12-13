// Проверка JSON-файлов с заданиями: node tools/check.mjs
// Ищет типичные ошибки: неверный индекс ответа, ответ не из вариантов, дубли, слово-ошибка не найдено и т.п.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'data');
const normKey = (s) => norm(s) || String(s ?? '').trim();
const norm = (s) => String(s ?? '').toLowerCase().replace(/[’‘`´]/g, "'")
  .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
  .replace(/[.!?,;:"«»()…]/g, ' ').replace(/\s+/g, ' ').trim();

let errors = 0, warnings = 0;
const err = (where, msg) => { errors++; console.log(`❌ ${where}: ${msg}`); };
const warn = (where, msg) => { warnings++; console.log(`⚠️  ${where}: ${msg}`); };

const cfg = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8'));
const dayMs = (s) => Date.UTC(...s.split('-').map((v, i) => (i === 1 ? v - 1 : +v)));
const N = Math.round((dayMs(cfg.end) - dayMs(cfg.start)) / 86400000) + 1;
const KINDS = ['info', 'choice', 'gaps', 'match', 'order', 'mistake', 'dialogue', 'read', 'listen', 'speak', 'write'];

function checkChoice(w, q) {
  if (!Array.isArray(q.options) || q.options.length < 2) return err(w, 'нужно минимум 2 варианта (options)');
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) err(w, `answer=${q.answer} вне диапазона вариантов`);
  if (new Set(q.options.map(normKey)).size !== q.options.length) err(w, 'есть одинаковые варианты');
  if (q.optionsRu && q.optionsRu.length !== q.options.length) err(w, 'optionsRu не совпадает по длине с options');
  if (q.q && (q.q.match(/_{2,}/g) || []).length > 1) warn(w, 'в вопросе больше одного пропуска');
}
function checkGaps(w, q) {
  if (!/_{2,}/.test(q.text || '')) err(w, 'в text нет пропуска ___');
  const ans = [].concat(q.answer ?? []);
  if (!ans.length) err(w, 'нет answer');
  if (q.options) {
    if (!ans.some((a) => q.options.some((o) => norm(o) === norm(a)))) err(w, `ответ «${ans[0]}» не найден среди options`);
    const hits = q.options.filter((o) => ans.some((a) => norm(a) === norm(o)));
    if (hits.length > 1) err(w, 'среди options несколько верных ответов');
    if (new Set(q.options.map(norm)).size !== q.options.length) err(w, 'есть одинаковые варианты');
  }
}
function checkQ(w, q) { (q.kind === 'gaps' ? checkGaps : checkChoice)(w, q); }

for (const s of cfg.students) {
  let data;
  try { data = JSON.parse(readFileSync(join(root, 'students', `${s.id}.json`), 'utf8')); }
  catch (e) { err(s.id, 'не удалось прочитать JSON: ' + e.message); continue; }
  if (data.id !== s.id) err(s.id, `id в файле (${data.id}) не совпадает с config.json`);
  const seen = new Set();
  let filled = 0;
  for (const d of data.days || []) {
    const W = `${s.id} день ${d.day}`;
    if (seen.has(d.day)) err(W, 'день повторяется');
    seen.add(d.day);
    if (d.day < 1 || d.day > N) warn(W, `номер дня вне календаря (1–${N})`);
    if (!d.title) err(W, 'нет title');
    if (!d.goal) warn(W, 'нет goal (учебной цели)');
    if (!d.steps?.length) continue;
    filled++;
    d.steps.forEach((st, i) => {
      const w = `${W}, шаг ${i + 1} (${st.kind})`;
      if (!KINDS.includes(st.kind)) return err(w, 'неизвестный kind');
      switch (st.kind) {
        case 'choice': checkChoice(w, st); break;
        case 'gaps': checkGaps(w, st); break;
        case 'match':
          if (!st.pairs?.length) err(w, 'нет pairs');
          else {
            if (new Set(st.pairs.map((p) => norm(p[0]))).size !== st.pairs.length) err(w, 'повторяются левые элементы');
            if (new Set(st.pairs.map((p) => norm(p[1]))).size !== st.pairs.length) err(w, 'повторяются правые элементы');
          }
          break;
        case 'order': {
          if (!st.answer) err(w, 'нет answer');
          const toks = st.answer.split(/\s+/);
          if (toks.length < 2) err(w, 'слишком короткое предложение');
          if (new Set(toks.map(norm)).size !== toks.length) warn(w, 'в предложении повторяются слова (проверка всё равно сработает)');
          break;
        }
        case 'mistake': {
          const toks = st.sentence.split(/\s+/);
          const hits = toks.filter((t) => norm(t) === norm(st.wrong)).length;
          if (hits === 0) err(w, `слово «${st.wrong}» не найдено в предложении`);
          if (hits > 1) warn(w, `слово «${st.wrong}» встречается ${hits} раза — засчитается первое`);
          if (!st.correct) err(w, 'нет correct');
          if (norm(st.correct) === norm(st.sentence)) err(w, 'correct совпадает с sentence');
          break;
        }
        case 'dialogue':
          if (!st.lines?.some((l) => l.options)) warn(w, 'в диалоге нет выбора реплик');
          st.lines?.forEach((l, k) => { if (l.options) checkChoice(`${w}, реплика ${k + 1}`, l); else if (!l.en) err(`${w}, реплика ${k + 1}`, 'нет en'); });
          break;
        case 'read': case 'listen':
          if (!(st.text || st.audio)?.length) err(w, 'нет текста');
          if (!st.questions?.length) warn(w, 'нет вопросов');
          st.questions?.forEach((q, k) => checkQ(`${w}, вопрос ${k + 1}`, q));
          break;
        case 'speak': case 'write':
          if (!st.task?.en) err(w, 'нет task.en');
          break;
      }
      if (data.translations && ['order'].includes(st.kind) && !st.ru) warn(w, 'нет перевода ru');
    });
  }
  console.log(`📘 ${s.name}: заполнено ${filled}/${N} дней`);
}
console.log(`\nИтого: ошибок ${errors}, предупреждений ${warnings}`);
process.exit(errors ? 1 : 0);
