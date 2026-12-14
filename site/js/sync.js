// Отправка результатов в Google Таблицу учителя (Apps Script, адрес — "resultsUrl" в config.json).
// Результаты копятся в очереди и уходят, когда есть интернет. Ученик ничего не нажимает.

const OUTBOX = 'ecm-outbox';

function load() { try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]'); } catch { return []; } }
function save(q) { try { localStorage.setItem(OUTBOX, JSON.stringify(q.slice(-200))); } catch { /* нет места */ } }

export function deviceId() {
  try {
    let id = localStorage.getItem('ecm-device');
    if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('ecm-device', id); }
    return id;
  } catch { return 'unknown'; }
}

let busy = false;
export async function flush(url) {
  if (!url || busy) return;
  busy = true;
  try {
    let q = load();
    while (q.length) {
      // text/plain — «простой» запрос: Google принимает его без лишних проверок браузера
      await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(q[0]) });
      q = load(); q.shift(); save(q);
    }
  } catch { /* нет сети — попробуем позже */ } finally { busy = false; }
}

export function sendResult(url, payload) {
  if (!url) return;
  const q = load();
  q.push({ ...payload, device: deviceId(), sentAt: new Date().toISOString() });
  save(q);
  flush(url);
}
