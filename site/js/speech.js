// Озвучка через Web Speech API, американский английский (en-US).
import { el } from './util.js';

const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
let voice = null;
const PREFERRED = ['Google US English', 'Samantha', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Guy', 'Alex', 'Ava', 'Allison'];

function pickVoice() {
  if (!supported) return;
  const vs = speechSynthesis.getVoices();
  const us = vs.filter((v) => v.lang && v.lang.replace('_', '-').toLowerCase() === 'en-us');
  voice = PREFERRED.map((n) => us.find((v) => v.name.includes(n))).find(Boolean) || us[0] || null;
}
if (supported) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export const ttsSupported = supported;

function clean(text) {
  return String(text)
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/_{2,}/g, ' … ')
    .replace(/\s+/g, ' ')
    .trim();
}

function utter(text, slow, pitch = 1) {
  const u = new SpeechSynthesisUtterance(clean(text));
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  u.rate = slow ? 0.62 : 0.92;
  u.pitch = pitch;
  return u;
}

export function stopSpeech() { if (supported) speechSynthesis.cancel(); }

export function speak(text, slow = false) {
  if (!supported || !text) return false;
  speechSynthesis.cancel();
  speechSynthesis.speak(utter(text, slow));
  return true;
}

/** Несколько реплик подряд; у разных говорящих немного разный тон голоса. */
export function speakSeq(items, slow = false) {
  if (!supported) return false;
  speechSynthesis.cancel();
  const pitches = [1, 0.8, 1.25, 0.9, 1.12];
  const who = [];
  for (const it of items) {
    const line = typeof it === 'string' ? { en: it } : it;
    let idx = 0;
    if (line.who) {
      if (!who.includes(line.who)) who.push(line.who);
      idx = who.indexOf(line.who);
    }
    speechSynthesis.speak(utter(line.en, slow, pitches[idx % pitches.length]));
  }
  return true;
}

/** Пара кнопок 🔊 / 🐢. big = крупные кнопки для аудирования. */
export function sayBtns(textOrFn, { big = false } = {}) {
  if (!supported) return null;
  const get = () => (typeof textOrFn === 'function' ? textOrFn() : textOrFn);
  const play = (slow) => (e) => {
    e.stopPropagation();
    const t = get();
    if (Array.isArray(t)) speakSeq(t, slow); else speak(t, slow);
  };
  if (big) {
    return el('div', { class: 'say-big' },
      el('button', { type: 'button', class: 'btn say-play', onclick: play(false) }, '🔊 Listen'),
      el('button', { type: 'button', class: 'btn ghost say-play', onclick: play(true) }, '🐢 Slower'));
  }
  return el('span', { class: 'say' },
    el('button', { type: 'button', class: 'say-btn', 'aria-label': 'Послушать', title: 'Послушать', onclick: play(false) }, '🔊'),
    el('button', { type: 'button', class: 'say-btn', 'aria-label': 'Медленнее', title: 'Медленнее', onclick: play(true) }, '🐢'));
}
