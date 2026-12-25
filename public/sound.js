// Every sound is synthesised on the spot, so there are no audio files.

let ctx = null;
let muted = localStorage.getItem('lantern.muted') === '1';

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('lantern.muted', muted ? '1' : '0');
  return muted;
}

// Browsers only allow audio after the first tap or key press.
const wake = () => {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
};
window.addEventListener('pointerdown', wake);
window.addEventListener('keydown', wake);

function tone(freq, start, length, { type = 'sine', gain = 0.12, slide = 1 } = {}) {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

function noise(start, length, { gain = 0.2, freq = 1200 } = {}) {
  const t = ctx.currentTime + start;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start(t);
}

const SOUNDS = {
  roll() { for (let i = 0; i < 7; i++) noise(i * 0.075 + Math.random() * 0.03, 0.06, { gain: 0.5, freq: 900 + Math.random() * 1400 }); },
  tap() { tone(520, 0, 0.07, { type: 'triangle', gain: 0.06 }); },
  gain() { tone(784, 0, 0.16, { gain: 0.06 }); tone(1175, 0.07, 0.22, { gain: 0.05 }); },
  road() { noise(0, 0.09, { gain: 0.6, freq: 500 }); noise(0.1, 0.08, { gain: 0.45, freq: 700 }); },
  town() { noise(0, 0.1, { gain: 0.5, freq: 400 }); [523, 659, 784].forEach((f, i) => tone(f, 0.08 + i * 0.08, 0.4, { type: 'triangle', gain: 0.09 })); },
  castle() { [392, 523, 659, 1047].forEach((f, i) => tone(f, i * 0.1, 0.7, { type: 'triangle', gain: 0.1 })); },
  fog() { tone(110, 0, 1.1, { type: 'sawtooth', gain: 0.05, slide: 0.8 }); tone(82, 0.1, 1.2, { gain: 0.14, slide: 0.85 }); },
  card() { noise(0, 0.12, { gain: 0.25, freq: 3000 }); tone(660, 0.05, 0.25, { type: 'triangle', gain: 0.06 }); },
  offer() { tone(587, 0, 0.15, { type: 'triangle', gain: 0.08 }); tone(740, 0.12, 0.25, { type: 'triangle', gain: 0.08 }); },
  deal() { [659, 880].forEach((f, i) => tone(f, i * 0.09, 0.3, { type: 'triangle', gain: 0.09 })); },
  turn() { tone(880, 0, 0.5, { gain: 0.1 }); tone(1320, 0.12, 0.7, { gain: 0.07 }); },
  title() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.5, { type: 'triangle', gain: 0.08 })); },
  win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.13, 1.1, { type: 'triangle', gain: 0.1 })); },
};

export function play(name) {
  if (muted || !ctx || ctx.state !== 'running') return;
  SOUNDS[name]?.();
}
