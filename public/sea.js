// The wooden table everything sits on. It is painted once per window size and then left alone,
// so it costs nothing while people play.

const PLANK = 138; // height of one board, in screen pixels
const WOODS = ['#a96031', '#a45d30', '#ad6434', '#a76134'];

function numbers(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One long board: base colour, a few soft lines of grain, and a seam below it. */
function plank(c, y, w, i) {
  const rand = numbers(i * 7919 + 17);
  c.save();
  c.beginPath();
  c.rect(0, y, w, PLANK);
  c.clip();
  c.fillStyle = WOODS[i % WOODS.length];
  c.fillRect(0, y, w, PLANK);

  for (let n = 0; n < 5; n++) {
    c.fillStyle = n % 2 ? 'rgba(255,196,128,.05)' : 'rgba(52,22,6,.07)';
    c.fillRect(0, y + rand() * PLANK, w, 10 + rand() * 26);
  }
  for (let n = 0; n < 12; n++) {
    const base = y + (n + rand()) * (PLANK / 12);
    const [bend, sway] = [rand() * 7, 1 + rand() * 3];
    c.strokeStyle = `rgba(48,20,6,${0.015 + rand() * 0.025})`;
    c.lineWidth = 1 + rand();
    c.beginPath();
    for (let x = -20; x <= w + 20; x += 24) {
      const gy = base + Math.sin(x * 0.004 + bend) * sway;
      if (x === -20) c.moveTo(x, gy); else c.lineTo(x, gy);
    }
    c.stroke();
  }
  c.restore();
  c.fillStyle = 'rgba(255,205,145,.17)';
  c.fillRect(0, y, w, 1.5);
  c.fillStyle = 'rgba(54,26,12,.25)';
  c.fillRect(0, y + PLANK - 2, w, 2);
}

export function startSea(canvas) {
  const c = canvas.getContext('2d');
  let drawn = '';

  function paint() {
    const [w, h] = [innerWidth, innerHeight];
    const sharp = Math.min(1.5, devicePixelRatio || 1);
    const size = `${w}x${h}x${sharp}`;
    if (size === drawn || !w || !h) return;
    drawn = size;
    canvas.width = Math.ceil(w * sharp);
    canvas.height = Math.ceil(h * sharp);
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    for (let y = -46, i = 0; y < h; y += PLANK, i++) plank(c, y, w, i);

    // Lamp light over the middle of the table, falling away to the corners.
    const reach = Math.hypot(w, h) / 2;
    const light = c.createRadialGradient(w / 2, h * 0.44, 0, w / 2, h * 0.44, reach);
    light.addColorStop(0, 'rgba(255,201,132,.18)');
    light.addColorStop(0.42, 'rgba(255,170,90,.07)');
    light.addColorStop(0.6, 'rgba(40,15,3,.12)');
    light.addColorStop(1, 'rgba(30,14,5,.37)');
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
  }

  paint();
  // Phones change height as the address bar slides, so wait until the size has settled.
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(paint, 160); });
}
