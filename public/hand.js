// Your resource cards at the bottom of the table. Every card keeps its own element,
// so cards slide aside, arrive from the tile that made them and leave towards what they paid for.

import { still } from './dom.js';
import { RESOURCES } from './engine/maps.js';
import { icon, RES_INFO } from './icons.js';

export class Hand {
  constructor(host, onTap) {
    this.host = host;
    this.cards = Object.fromEntries(RESOURCES.map((r) => [r, []]));
    this.tallies = {};
    this.strip = document.createElement('div');
    this.strip.className = 'resource-strip';
    for (const r of RESOURCES) {
      const item = document.createElement('button');
      item.innerHTML = `${icon(r)}<span>${RES_INFO[r].name}</span><b>0</b>`;
      item.addEventListener('click', () => onTap(r));
      this.strip.append(item);
    }
    host.append(this.strip);
    this.empty = document.createElement('p');
    this.empty.className = 'fan-empty';
    this.empty.textContent = 'Your cards land here.';
    host.append(this.empty);
    for (const r of RESOURCES) {
      const el = document.createElement('b');
      el.className = 'tally';
      el.hidden = true;
      host.append(el);
      this.tallies[r] = el;
    }
    host.addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) onTap(c.dataset.res); });
    new ResizeObserver(() => this.layout()).observe(host);
  }

  /** `from(res)` and `to(res)` give the screen points that cards come from and go to. */
  update(hand, { from, to } = {}) {
    RESOURCES.forEach((r, i) => {
      const item = this.strip.children[i];
      const count = item.querySelector('b');
      if (+count.textContent !== hand[r] && !still()) {
        item.animate([{ transform: 'translateY(-5px)', color: '#ffcc64' }, { transform: 'none' }], 480);
      }
      count.textContent = hand[r];
      item.disabled = !hand[r];
      item.setAttribute('aria-label', `${RES_INFO[r].name} ${hand[r]}`);
      item.title = RES_INFO[r].name;
    });
    const fresh = [];
    for (const r of RESOURCES) {
      const pile = this.cards[r];
      while (pile.length > hand[r]) this.leave(pile.pop(), to?.(r));
      while (pile.length < hand[r]) {
        const el = document.createElement('button');
        el.className = `card ${r}`;
        el.dataset.res = r;
        el.innerHTML = `<span class="art">${icon(r)}</span><small>${RES_INFO[r].name}</small>`;
        this.host.append(el);
        pile.push(el);
        fresh.push({ el, at: from?.(r) });
      }
    }
    this.layout();
    fresh.forEach((f, i) => this.arrive(f.el, f.at, i));
  }

  layout() {
    if (this.strip.offsetWidth) return;
    const width = this.host.clientWidth;
    const piles = RESOURCES.map((r) => this.cards[r]).filter((p) => p.length);
    this.empty.hidden = piles.length > 0;
    for (const r of RESOURCES) this.tallies[r].hidden = !this.cards[r].length;
    if (!piles.length || !width) return;
    const w = piles[0][0].offsetWidth;
    // Cards of a kind sit almost on top of each other, because the number on the pile says how many there are.
    const room = width - 14 - piles.length * w;
    const lean = (n, most) => (n > 1 ? Math.min(most / 4, most / (n - 1)) : 0);
    const spread = (most) => piles.reduce((sum, p) => sum + lean(p.length, most) * (p.length - 1), 0);
    const most = [24, 10, 3].find((m) => spread(m) + (piles.length - 1) * 5 <= room) ?? 2;
    const gap = piles.length > 1 ? Math.min(16, (room - spread(most)) / (piles.length - 1)) : 0;
    let x = 6;
    let i = 0;
    for (const pile of piles) {
      const r = pile[0].dataset.res;
      const start = x;
      const step = lean(pile.length, most);
      pile.forEach((el, k) => {
        el.style.transform = `translate(${x.toFixed(1)}px, 0)`;
        el.style.zIndex = i + 1;
        const front = k === pile.length - 1;
        el.tabIndex = front ? 0 : -1;
        el.setAttribute('aria-hidden', front ? 'false' : 'true');
        el.setAttribute('aria-label', `${RES_INFO[r].name}, ${pile.length}`);
        x += front ? w + gap : step;
        i++;
      });
      const tally = this.tallies[r];
      if (tally.textContent !== String(pile.length)) tally.textContent = pile.length;
      tally.style.transform = `translate(${(start + (pile.length - 1) * step + w - 18).toFixed(1)}px, -8px)`;
      tally.style.zIndex = 100; // counts stay readable when piles overlap
    }
  }

  point(el, at) {
    const h = this.host.getBoundingClientRect();
    return `translate(${at.x - h.left - el.offsetWidth / 2}px, ${at.y - h.top - el.offsetHeight / 2}px)`;
  }

  arrive(el, at, i) {
    if (this.strip.offsetWidth || still() || document.hidden) return;
    const rest = el.style.transform;
    const start = at ? this.point(el, at) : `${rest} translateY(80px)`;
    el.animate([
      { transform: `${start} scale(.25)`, opacity: 0 },
      { transform: at ? `${start} translateY(-30px) scale(.7)` : start, opacity: 1, offset: 0.3 },
      { transform: rest },
    ], { duration: at ? 950 : 420, delay: i * 90, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' });
  }

  leave(el, at) {
    el.classList.add('leaving');
    if (this.strip.offsetWidth || still() || document.hidden) { el.remove(); return; }
    const rest = el.style.transform;
    el.animate([
      { transform: rest, opacity: 1 },
      { transform: at ? `${this.point(el, at)} scale(.25)` : `${rest} translateY(-90px)`, opacity: 0 },
    ], { duration: 520, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' }).onfinish = () => el.remove();
  }
}
