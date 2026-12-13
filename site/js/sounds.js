// Лёгкие звуки, синтезированные Web Audio (без файлов). Можно выключить.
let ctx = null;
let enabled = true;
try { enabled = localStorage.getItem('ecm-sound') !== 'off'; } catch { /* ignore */ }

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, at, dur, { type = 'sine', vol = 0.1 } = {}) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = c.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const play = (fn) => () => { if (enabled) try { fn(); } catch { /* ignore */ } };

export const sfx = {
  get on() { return enabled; },
  toggle() {
    enabled = !enabled;
    try { localStorage.setItem('ecm-sound', enabled ? 'on' : 'off'); } catch { /* ignore */ }
    return enabled;
  },
  open: play(() => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.6, { type: 'triangle', vol: 0.07 }))),
  correct: play(() => [880, 1319].forEach((f, i) => tone(f, i * 0.1, 0.35, { vol: 0.1 }))),
  wrong: play(() => { tone(330, 0, 0.22, { vol: 0.07 }); tone(262, 0.12, 0.3, { vol: 0.07 }); }),
  star: play(() => [1568, 2093, 2637].forEach((f, i) => tone(f, i * 0.09, 0.45, { type: 'triangle', vol: 0.05 }))),
  locked: play(() => tone(196, 0, 0.15, { type: 'square', vol: 0.03 })),
  click: play(() => tone(1200, 0, 0.06, { vol: 0.04 })),
};
