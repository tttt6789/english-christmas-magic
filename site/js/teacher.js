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

main().catch((e) => { console.error(e); root.textContent = 'Ошибка загрузки: ' + e.message; });
