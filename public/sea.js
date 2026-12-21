// The night sea behind everything: slow swells and drifting lantern reflections.

export function startSea(canvas) {
  const c = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let glints = [];

  function size() {
    w = canvas.width = Math.ceil(innerWidth / 2);
    h = canvas.height = Math.ceil(innerHeight / 2);
    glints = Array.from({ length: Math.round((w * h) / 5200) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 2 + Math.random() * 7, p: Math.random() * 7, s: 0.3 + Math.random() * 0.7,
    }));
    draw(0);
  }

  function draw(ms) {
    const t = ms / 1000;
    const g = c.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.75);
    g.addColorStop(0, '#1b5a72');
    g.addColorStop(0.45, '#103d56');
    g.addColorStop(1, '#071a2b');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

    c.lineWidth = 1;
    for (let y = -10, i = 0; y < h + 10; y += 13, i++) {
      c.strokeStyle = `rgba(150,215,230,${0.035 + 0.03 * Math.sin(i * 1.7 + t * 0.35)})`;
      c.beginPath();
      for (let x = 0; x <= w + 12; x += 12) {
        const dy = Math.sin(x * 0.028 + i * 0.9 + t * 0.55) * 3.2 + Math.sin(x * 0.011 - t * 0.3 + i) * 4;
        if (x) c.lineTo(x, y + dy); else c.moveTo(x, y + dy);
      }
      c.stroke();
    }
    c.fillStyle = '#ffdf9a';
    for (const s of glints) {
      const a = Math.sin(t * s.s + s.p);
      if (a <= 0) continue;
      c.globalAlpha = a * 0.17;
      c.fillRect(s.x + Math.sin(t * 0.2 + s.p) * 5, s.y, s.r, 1);
    }
    c.globalAlpha = 1;
  }

  addEventListener('resize', size);
  size();
  if (still) return;
  let last = 0;
  const loop = (ms) => {
    if (ms - last > 45) { last = ms; draw(ms); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
