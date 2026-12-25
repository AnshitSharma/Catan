// Everything that moves over the table: dice, flying cards, banners and celebrations.

import { $, esc, still, wait } from './dom.js';
import { icon } from './icons.js';

const layer = () => $('#fx');
const quiet = () => still() || document.hidden;

// ---------------------------------------------------------------- dice

const PIP_SPOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// How to turn a cube so that each number faces the player.
const SHOW = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const face = (n) => `<div class="face f${n}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIP_SPOTS[n].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;
const turned = (n, x = 0, y = 0) => `rotateX(${SHOW[n][0] + x}deg) rotateY(${SHOW[n][1] + y}deg)`;

export class Dice {
  constructor(host) {
    this.host = host;
    host.innerHTML = ['a', 'b'].map((k) => `<div class="die ${k}"><div class="cube">${[1, 2, 3, 4, 5, 6].map(face).join('')}</div></div>`).join('');
    host.hidden = true;
    host.setAttribute('role', 'img');
  }

  set(dice) {
    this.host.hidden = !dice;
    if (!dice) return;
    this.host.setAttribute('aria-label', `Rolled ${dice[0] + dice[1]}`);
    this.host.querySelectorAll('.cube').forEach((el, i) => { el.style.transform = turned(dice[i]); });
  }

  /** Throw across the middle of `stage`, settle, then slide back to the tray. Resolves once the roll can be read. */
  async throw(dice, stage) {
    this.set(dice);
    if (quiet()) return;
    const home = this.host.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    const dx = area.left + area.width / 2 - (home.left + home.width / 2);
    const dy = area.top + area.height / 2 - (home.top + home.height / 2);
    const side = Math.min(260, area.width * 0.45);
    this.host.querySelectorAll('.die').forEach((el, i) => {
      const cube = $('.cube', el);
      const out = i ? 26 : -26;
      const at = (x, y, s) => `translate(${dx + x}px, ${dy + y}px) scale(${s})`;
      el.animate([
        { transform: at(side + out, 130 - i * 50, 1.5), opacity: 0, easing: 'ease-out' },
        { transform: at(side * 0.55 + out, -70, 2), opacity: 1, offset: 0.16, easing: 'ease-in' },
        { transform: at(side * 0.2 + out, 18, 1.8), offset: 0.34, easing: 'ease-out' },
        { transform: at(out * 1.2, -26, 1.9), offset: 0.46, easing: 'ease-in' },
        { transform: at(out, 8, 1.8), offset: 0.58, easing: 'ease-out' },
        { transform: at(out, 8, 1.8), offset: 0.8, easing: 'cubic-bezier(.5, 0, .2, 1)' },
        { transform: 'none' },
      ], { duration: 1750, delay: i * 60, fill: 'backwards' });
      cube.animate([
        { transform: turned(dice[i], 540 + i * 180, 720), easing: 'cubic-bezier(.3, .45, .75, .9)' }, // stops as it lands, without a slow last turn
        { transform: turned(dice[i]) },
      ], { duration: 1020 + i * 60, fill: 'backwards' });
    });
    await wait(1180);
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
