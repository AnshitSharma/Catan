// Everything that moves over the table: dice, flying cards, banners and celebrations.

import { $, esc, still, wait } from './dom.js';
import { icon } from './icons.js';

const layer = () => $('#fx');
const quiet = () => still() || document.hidden;

// ---------------------------------------------------------------- dice

const PIP_SPOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const face = (n) => `<span class="die" aria-hidden="true">${Array.from({ length: 9 }, (_, i) =>
  `<i class="${PIP_SPOTS[n].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;

export class Dice {
  constructor(host, stage) {
    this.host = host;
    this.stage = stage;
    host.hidden = true;
    host.setAttribute('role', 'status');
    host.setAttribute('aria-atomic', 'true');
  }

  set(dice) {
    // Retain the last public roll between turns, including on older servers.
    if (!dice || this.last === dice.join()) return;
    this.last = dice.join();
    const [a, b] = dice;
    this.host.hidden = false;
    this.host.innerHTML = `<span class="sr">Last roll: ${a} plus ${b} equals </span>${face(a)}${face(b)}<strong>${a + b}</strong>`;
  }

  async throw(dice) {
    this.set(dice);
    const pair = document.createElement('div');
    pair.className = 'roll-result';
    pair.setAttribute('aria-hidden', 'true');
    pair.innerHTML = dice.map(face).join('');
    this.stage.append(pair);
    // The pause is independent of animation events, including Windows reduced motion.
    await wait(1900);
    pair.remove();
  }
}

// ---------------------------------------------------------------- cards in the air

export const middle = (el) => {
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 3 };
};

/** Send `n` small cards from one point on the screen to another. */
export function fly(res, from, to, n = 1, delay = 0) {
  if (quiet()) return;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = `flyer ${res}`;
    el.innerHTML = icon(res);
    layer().append(el);
    const mx = (from.x + to.x) / 2 + (Math.random() - 0.5) * 70;
    const my = Math.min(from.y, to.y) - 50;
    el.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(.3)`, opacity: 0 },
      { transform: `translate(${from.x}px, ${from.y - 26}px) scale(1.15)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${mx}px, ${my}px) rotate(${(Math.random() - 0.5) * 30}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(.4)`, opacity: 0.2 },
    ], { duration: 900, delay: delay + i * 110, easing: 'ease-in-out', fill: 'both' }).onfinish = () => el.remove();
  }
}

/** A quick swell, for a number that just changed. */
export function bump(el) {
  if (!el || quiet()) return;
  el.animate([{ transform: 'none' }, { transform: 'scale(1.55)', offset: 0.35 }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
}

/** Words that float up from a spot, such as "+1 point". */
export function rise(text, at) {
  if (quiet() || !at) return;
  const el = document.createElement('b');
  el.className = 'riser';
  el.textContent = text;
  $('#fx').append(el);
  el.animate([
    { transform: `translate(${at.x}px, ${at.y + 34}px) translate(-50%, -50%) scale(.6)`, opacity: 0 },
    { transform: `translate(${at.x}px, ${at.y + 26}px) translate(-50%, -50%) scale(1.1)`, opacity: 1, offset: 0.18 },
    { transform: `translate(${at.x}px, ${at.y + 14}px) translate(-50%, -50%)`, opacity: 1, offset: 0.75 },
    { transform: `translate(${at.x}px, ${at.y - 8}px) translate(-50%, -50%)`, opacity: 0 },
  ], { duration: 1900, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove();
}

// ---------------------------------------------------------------- announcements

let bannerEl = null;
/** A ribbon across the table that says what just changed, then leaves by itself. */
export function banner(title, sub = '', color = 'var(--gold)') {
  bannerEl?.remove();
  const el = document.createElement('div');
  bannerEl = el;
  el.className = 'banner';
  el.style.setProperty('--p', color);
  el.innerHTML = `<div><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  layer().append(el);
  const calm = quiet();
  el.animate(calm
    ? [{ opacity: 1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }]
    : [
      { opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'none', offset: 0.14 },
      { opacity: 1, transform: 'none', offset: 0.82 }, { opacity: 0, transform: 'scaleX(1.15)' },
    ], { duration: 1500, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove();
}

let shown = null;
/** Hold up a card so the whole table can read it. */
export function showcase({ art, name, text, who, flip = false }) {
  shown?.remove();
  const el = document.createElement('div');
  shown = el;
  el.className = 'showcase';
  el.innerHTML = `<p>${esc(who)}</p><div class="flip"><div class="big-card front">${icon(art)}<b>${esc(name)}</b><small>${esc(text)}</small></div><div class="big-card back">${icon('light')}</div></div>`;
  layer().append(el);
  const calm = quiet();
  if (flip && !calm) $('.flip', el).animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.25 }, { transform: 'none' }], { duration: 850, easing: 'cubic-bezier(.4, 0, .2, 1)' });
  el.animate(calm ? [{ opacity: 1 }, { opacity: 1, offset: 0.95 }, { opacity: 0 }] : [
    { opacity: 0, transform: 'translate(-50%, -30%) scale(.7)' }, { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.1 },
    { opacity: 1, transform: 'translate(-50%, -50%)', offset: 0.88 }, { opacity: 0, transform: 'translate(-50%, 20%) scale(.6)' },
  ], { duration: flip ? 2700 : 2200, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove();
}

/** Paper lanterns drift up to celebrate a win. */
export function lanterns() {
  if (quiet()) return;
  for (let i = 0; i < 46; i++) {
    const el = document.createElement('div');
    el.className = 'lantern';
    const x = Math.random() * innerWidth;
    const size = 0.5 + Math.random();
    $('#sky').append(el);
    el.animate([
      { transform: `translate(${x}px, ${innerHeight + 60}px) scale(${size})`, opacity: 0 },
      { opacity: 1, offset: 0.12 },
      { transform: `translate(${x + (Math.random() - 0.5) * 240}px, -80px) scale(${size}) rotate(${(Math.random() - 0.5) * 24}deg)`, opacity: 0.25 },
    ], { duration: 5200 + Math.random() * 4500, delay: Math.random() * 2600, fill: 'backwards' }).onfinish = () => el.remove();
  }
}
