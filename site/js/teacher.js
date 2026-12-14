// Страница учителя: ссылки, предпросмотр, план «ученик × день».
import { el, fetchJSON, copyText, toast } from './util.js';
import { addDays, dayCount, fmtDate } from './time.js';

const root = document.getElementById('t');

async function main() {
  const cfg = await fetchJSON('data/config.json');
  const N = dayCount(cfg.start, cfg.end);
  const students = await Promise.all(cfg.students.map(async (s) => {
    try { return { ...s, data: await fetchJSON(`data/students/${s.id}.json`) }; }
    catch { return { ...s, data: { days: [] } }; }
  }));
  const base = new URL(document.body.dataset.calendar || 'index.html', location.href);
  const link = (id, extra = '') => `${base.href}?s=${encodeURIComponent(id)}${extra}`;

  const frame = el('iframe', { title: 'Предпросмотр', src: link(students[0].id, '&debug=1') });
  const sel = el('select', { 'aria-label': 'Ученик', onchange: () => { frame.src = link(sel.value, '&debug=1'); openLink.href = frame.src; } },
    students.map((s) => el('option', { value: s.id }, `${s.emoji || ''} ${s.name}`)));
  const openLink = el('a', { class: 'btn ghost', href: frame.src, target: '_blank', rel: 'noopener' }, '↗ Открыть в новой вкладке');

  root.replaceChildren(
    el('h1', {}, '🎄 English Christmas Magic — страница учителя'),
    el('p', { class: 'sub' }, `Календарь: ${fmtDate(cfg.start)} – ${fmtDate(cfg.end)} ${cfg.end.slice(0, 4)}, ${N} окошек, часовой пояс ${cfg.timezone}.`),

    el('h2', {}, '🔗 Ссылки для учеников'),
    el('div', { class: 'links' }, students.map((s) => {
      const url = link(s.id);
      const ready = s.data.days.filter((d) => d.steps?.length).length;
      const inp = el('input', { value: url, readonly: true, onclick: (e) => e.target.select() });
      return el('div', { class: 'lnk' },
        el('div', { class: 'top' }, s.emoji || '🎁', ' ', s.name, el('span', { class: 'prog-badge' }, `заполнено ${ready}/${N}`)),
        s.start ? el('div', { class: 'muted small' }, `Свой старт: ${fmtDate(s.start)} – ${fmtDate(addDays(s.start, N - 1))}`) : null,
        inp,
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn', onclick: async () => toast((await copyText(url)) ? `Ссылка для ${s.name} скопирована` : 'Не получилось скопировать') }, '📋 Скопировать'),
          el('a', { class: 'btn ghost', href: link(s.id, '&debug=1'), target: '_blank', rel: 'noopener' }, '👀 Проверить')));
    })),

    resultsSection(cfg, students, N),

    el('h2', {}, '📱 Предпросмотр (все дни открыты)'),
    el('p', { class: 'sub' }, 'Режим ?debug=1 открывает все окошки. Прогресс в этом режиме хранится отдельно и не мешает ученикам.'),
    el('div', { class: 'preview' }, el('div', { class: 'phone' }, frame), el('div', {}, sel, el('br'), el('br'), openLink)),

    el('h2', {}, '🗓 План: ученик × день'),
    el('div', { class: 'legend' }, '✅ — задание заполнено, ⚠️ — пока только план (шагов нет).'),
    el('div', { class: 'tablebox' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'День'), students.map((s) => el('th', {}, `${s.emoji || ''} ${s.name}`)))),
      el('tbody', {}, Array.from({ length: N }, (_, i) => {
        const n = i + 1;
        return el('tr', {},
          el('th', {}, `${n}`, el('br'), el('span', { class: 'muted small' }, fmtDate(addDays(cfg.start, i)))),
          students.map((s) => {
            const d = s.data.days.find((x) => x.day === n);
            if (!d) return el('td', { class: 'muted' }, '—');
            const steps = d.steps?.length || 0;
            return el('td', {},
              el('span', { class: 'cell-type t-' + (d.type || '').replace(/\s+/g, '-') }, d.type || ''),
              el('div', { class: 'cell-title' }, `${d.icon || ''} ${d.title}`),
              el('div', { class: 'cell-goal' }, d.goal || ''),
              steps ? el('div', { class: 'ready' }, `✅ ${steps} шагов`) : el('div', { class: 'draft' }, '⚠️ черновик'));
          }));
      })))));
}

// ---------- результаты из Google Таблицы ----------

const KEY_STORE = 'ecm-teacher-key';
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const fmtTime = (t) => { const d = new Date(t); return isNaN(d) ? String(t || '') : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const parse = (v, def) => { try { return typeof v === 'string' ? JSON.parse(v || 'null') ?? def : v ?? def; } catch { return def; } };

/** Короткое описание шага, чтобы было понятно, о каком вопросе речь. */
function stepLabel(st) {
  if (!st) return '';
  const t = st.q || st.text || st.sentence || st.title || st.task?.en || st.answer || st.scene || '';
  return `${st.kind}: ${String(Array.isArray(t) ? t[0] : t).replace(/\*\*/g, '').slice(0, 90)}`;
}

function resultsSection(cfg, students, N) {
  const box = el('div', { class: 'res' });
  const wrap = el('section', {}, el('h2', {}, '📊 Результаты учеников'), box);
  if (!cfg.resultsUrl) {
    box.append(el('p', { class: 'sub' }, 'Таблица результатов пока не подключена (в config.json нет "resultsUrl").'));
    return wrap;
  }
  const keyInp = el('input', { type: 'password', placeholder: 'Пароль от таблицы', value: localStorage.getItem(KEY_STORE) || '', autocomplete: 'current-password' });
  const status = el('span', { class: 'muted small' });
  const out = el('div');
  const load = async () => {
    const key = keyInp.value.trim();
    if (!key) { keyInp.focus(); return; }
    status.textContent = '⏳ Загружаю…';
    try {
      const res = await fetch(`${cfg.resultsUrl}?key=${encodeURIComponent(key)}&t=${Date.now()}`);
      const j = await res.json();
      if (j.error) { status.textContent = '❌ Неверный пароль'; return; }
      localStorage.setItem(KEY_STORE, key);
      status.textContent = `✅ Обновлено ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} · записей: ${j.rows.length}`;
      out.replaceChildren(renderResults(j.rows, students, N));
    } catch (e) {
      console.error(e);
      status.textContent = '❌ Не удалось загрузить. Проверьте интернет и адрес таблицы.';
    }
  };
  box.append(
    el('p', { class: 'sub' }, 'Результаты приходят сами, когда ученик заканчивает день. Показан лучший результат; в скобках — сколько раз проходил. Нажмите на ячейку, чтобы увидеть ответы.'),
    el('div', { class: 'row res-login' }, keyInp, el('button', { type: 'button', class: 'btn', onclick: load }, '🔄 Загрузить результаты'), status),
    out);
  keyInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
  if (keyInp.value) load();
  return wrap;
}

function renderResults(rows, students, N) {
  // student → day → [записи]
  const by = {};
  for (const r of rows) ((by[r.student] ||= {})[r.day] ||= []).push(r);
  const best = (list) => list.reduce((a, b) => {
    const pa = pct(a.score, a.max) ?? (a.stars || 0) * 33, pb = pct(b.score, b.max) ?? (b.stars || 0) * 33;
    return pb > pa || (pb === pa && new Date(b.time) > new Date(a.time)) ? b : a;
  });
  const detail = el('div', { class: 'res-detail' }, el('p', { class: 'muted' }, '👆 Нажмите на результат в таблице, чтобы увидеть ответы по шагам.'));

  const showDetail = (s, n, list) => {
    const d = s.data.days.find((x) => x.day === n) || { steps: [] };
    const sorted = [...list].sort((a, b) => new Date(b.time) - new Date(a.time));
    detail.replaceChildren(
      el('h3', {}, `${s.emoji || ''} ${s.name} — день ${n}: ${d.icon || ''} ${d.title || ''}`),
      ...sorted.map((r, k) => {
        const steps = parse(r.steps, []);
        const answers = parse(r.answers, {});
        const acc = String(r.accepted || '').split(',').map((x) => +x).filter(Boolean);
        const items = (d.steps || []).map((st, i) => {
          const [sc, mx] = steps[i] || [];
          const a = answers[i];
          if (!mx && a == null) return null;
          const cls = !mx ? 'neutral' : sc >= mx ? 'good' : sc > 0 ? 'mid' : 'bad';
          return el('li', { class: cls },
            el('b', {}, `Шаг ${i + 1}`), mx ? ` — ${sc} из ${mx}` : '', acc.includes(i + 1) ? ' 🙋 засчитано вручную' : '',
            el('div', { class: 'muted small' }, stepLabel(st)),
            a != null ? el('div', { class: 'ans' }, a === 'voice' ? '🎙 записал(а) голос (аудио остаётся у ученика)' : a === 'done' ? '✓ отметил(а) выполненным' : String(a)) : null);
        }).filter(Boolean);
        return el('div', { class: 'attempt' },
          el('div', { class: 'att-head' }, `${k === 0 ? 'Последняя попытка' : 'Попытка'} · ${fmtTime(r.time)} · `,
            el('b', {}, r.max ? `${r.score} из ${r.max}` : 'творческое'), ` · ${'⭐'.repeat(r.stars || 0)}`,
            r.backfill ? el('span', { class: 'muted small' }, ' (досылка: по шагам не сохранилось)') : null),
          items.length ? el('ol', { class: 'steps-list' }, items) : el('p', { class: 'muted small' }, 'Подробностей по шагам нет.'));
      }));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const table = el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, 'День'), students.map((s) => {
      const days = by[s.id] || {};
      const done = Object.keys(days).length;
      const stars = Object.values(days).reduce((t, l) => t + (best(l).stars || 0), 0);
      return el('th', {}, `${s.emoji || ''} ${s.name}`, el('br'), el('span', { class: 'small' }, `✅ ${done}/${N} · ⭐ ${stars}`));
    }))),
    el('tbody', {}, Array.from({ length: N }, (_, i) => {
      const n = i + 1;
      return el('tr', {}, el('th', {}, `${n}`), students.map((s) => {
        const list = by[s.id]?.[n];
        if (!list) return el('td', { class: 'muted' }, '·');
        const b = best(list);
        const p = pct(b.score, b.max);
        const cls = p == null ? 'good' : p >= 90 ? 'good' : p >= 60 ? 'mid' : 'bad';
        return el('td', { class: 'rc ' + cls, title: 'Показать ответы', onclick: () => showDetail(s, n, list) },
          el('b', {}, b.max ? `${b.score}/${b.max}` : '✍️'), ` ${'⭐'.repeat(b.stars || 0)}`,
          el('div', { class: 'small muted' }, `${p != null ? p + '% · ' : ''}${list.length > 1 ? `(${list.length}×) ` : ''}${fmtTime(b.time)}`));
      }));
    })));
  return el('div', {}, el('div', { class: 'tablebox' }, table), detail);
}

main().catch((e) => { console.error(e); root.textContent = 'Ошибка загрузки: ' + e.message; });
