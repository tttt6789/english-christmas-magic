// Падающий снег на canvas и гирлянда.
export function initSnow(canvas) {
  if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = canvas.getContext('2d');
  let w, h, flakes = [];
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(90, (w * h) / 9000));
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: 1 + Math.random() * 2.8, s: 0.3 + Math.random() * 0.9, d: Math.random() * Math.PI * 2,
    }));
  };
  resize();
  addEventListener('resize', resize);
  const frame = () => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.beginPath();
    for (const f of flakes) {
      f.d += 0.01;
      f.y += f.s;
      f.x += Math.sin(f.d) * 0.4;
      if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
      c.moveTo(f.x, f.y);
      c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    }
    c.fill();
    if (!document.hidden) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), 500);
  };
  requestAnimationFrame(frame);
}

export function buildGarland(box) {
  if (!box) return;
  const n = Math.max(8, Math.round(innerWidth / 42));
  box.replaceChildren(...Array.from({ length: n }, () => {
    const w = document.createElement('span');
    w.className = 'bw';
    const b = document.createElement('i');
    w.append(b);
    return w;
  }));
}
