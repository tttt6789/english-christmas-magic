// Запись голоса на странице (MediaRecorder): записать → прослушать → скачать / отправить.
import { el } from './util.js';

const FALLBACK = '🎙️ Запиши голосовое сообщение в мессенджере и отправь учителю.';

function pickType() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
}
function extFor(mime) {
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function recorderWidget({ filename = 'recording', onRecorded } = {}) {
  const wrap = el('div', { class: 'rec' });
  const supported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  if (!supported) {
    wrap.append(el('div', { class: 'rec-fallback' }, FALLBACK));
    return wrap;
  }
  let mr = null, stream = null, chunks = [], url = null, timer = null, t0 = 0;
  const btn = el('button', { type: 'button', class: 'btn rec-btn' }, '🎙️ Записать');
  const time = el('span', { class: 'rec-time' });
  const out = el('div', { class: 'rec-out' });
  const msg = el('div', { class: 'rec-msg' });
  wrap.append(el('div', { class: 'rec-row' }, btn, time), out, msg);

  btn.onclick = async () => {
    if (mr && mr.state === 'recording') { mr.stop(); return; }
    msg.textContent = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      msg.textContent = 'Нет доступа к микрофону. Разреши доступ в настройках браузера или ' + FALLBACK.slice(3).toLowerCase();
      return;
    }
    const type = pickType();
    try {
      mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    } catch {
      mr = new MediaRecorder(stream);
    }
    chunks = [];
    mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(timer);
      const mime = mr.mimeType || type || 'audio/webm';
      const blob = new Blob(chunks, { type: mime });
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      const name = `${filename}.${extFor(mime)}`;
      const file = typeof File === 'function' ? new File([blob], name, { type: mime }) : null;
      out.replaceChildren(
        el('audio', { controls: true, src: url, preload: 'metadata' }),
        el('div', { class: 'rec-actions' },
          el('a', { class: 'btn ghost', href: url, download: name }, '⬇️ Скачать'),
          file && navigator.canShare?.({ files: [file] })
            ? el('button', {
              type: 'button', class: 'btn ghost',
              onclick: () => navigator.share({ files: [file], title: name }).catch(() => {}),
            }, '📤 Отправить')
            : null),
        el('div', { class: 'muted small' }, 'Скачай файл и отправь учителю в мессенджер.'));
      btn.textContent = '🎙️ Записать заново';
      btn.classList.remove('recording');
      onRecorded?.(blob);
    };
    mr.start();
    t0 = Date.now();
    btn.textContent = '⏹ Стоп';
    btn.classList.add('recording');
    time.textContent = '0:00';
    timer = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      time.textContent = '🔴 ' + fmt(s);
      if (s >= 180 && mr.state === 'recording') mr.stop();
    }, 250);
  };
  return wrap;
}
