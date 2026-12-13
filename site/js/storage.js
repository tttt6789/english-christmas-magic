// Прогресс ученика в localStorage.
import { addDays } from './time.js';

function safeGet(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function safeSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* приватный режим и т.п. */ }
}

export function starsFor(score, max, creative) {
  if (!max) return 3;               // только творческие шаги
  const r = score / max;
  let s = r >= 0.9 ? 3 : r >= 0.6 ? 2 : 1;
  if (creative && s < 3) s += 1;    // творческая часть добавляет звезду
  return Math.min(3, s);
}

export function makeStore(id, debug) {
  const key = (debug ? 'ecm-debug:' : 'ecm:') + id;
  let state = safeGet(key) || {};
  state.days ||= {};
  state.activity ||= [];
  const save = () => safeSet(key, state);

  return {
    day(n) { return state.days[n] || {}; },
    setDay(n, patch) { state.days[n] = { ...(state.days[n] || {}), ...patch }; save(); },
    markActivity(ymd) {
      if (!state.activity.includes(ymd)) { state.activity.push(ymd); state.activity.sort(); save(); }
    },
    streak(today) {
      const set = new Set(state.activity);
      let d = set.has(today) ? today : addDays(today, -1);
      let s = 0;
      while (set.has(d)) { s++; d = addDays(d, -1); }
      return s;
    },
    bestStreak() {
      let best = 0, cur = 0, prev = null;
      for (const d of state.activity) {
        cur = prev && addDays(prev, 1) === d ? cur + 1 : 1;
        best = Math.max(best, cur);
        prev = d;
      }
      return best;
    },
    totals(n) {
      let done = 0, stars = 0, score = 0, max = 0;
      for (let i = 1; i <= n; i++) {
        const d = state.days[i];
        if (d?.done) { done++; stars += d.stars || 0; score += d.score || 0; max += d.max || 0; }
      }
      return { done, stars, score, max };
    },
    reset() { state = { days: {}, activity: [] }; save(); },
  };
}
