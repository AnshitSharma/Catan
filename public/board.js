// Draws the board as SVG: sea tiles, land, beaches, harbours, pieces, fog and the spots you can click.

import { DIRS, hexKey, topologyOf, UX, UY } from './engine/geometry.js';
import { PIPS } from './engine/maps.js';
import { shape, RES_INFO } from './icons.js';

const S = 60; // size of one hex side
const X = (x) => +(x * UX * S).toFixed(2);
const Y = (y) => +(y * UY * S).toFixed(2);
const NS = 'http://www.w3.org/2000/svg';

export const PLAYER_COLORS = {
  red: { main: '#e8483d', dark: '#8f1d1b', light: '#ff9184' },
  blue: { main: '#3f8cff', dark: '#174a9c', light: '#9cc6ff' },
  ivory: { main: '#f4eee0', dark: '#8d8268', light: '#ffffff' },
  amber: { main: '#ff9f1c', dark: '#96530a', light: '#ffd08a' },
  mint: { main: '#2fd09a', dark: '#0c7453', light: '#a2f3d5' },
  rose: { main: '#ec5fc5', dark: '#8c2371', light: '#ffb3e8' },
};

// Base colours remain visible while the terrain artwork loads.
const LAND = {
  wood: '#5fa866', clay: '#e8a07b', herbs: '#b3da6c', grain: '#f7d977',
  stone: '#b9c3d0', barren: '#efdfb2', hidden: '#47637f',
};

const hexPoints = (scale) => [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]]
  .map(([x, y]) => `${(X(x) * scale).toFixed(1)},${(Y(y) * scale).toFixed(1)}`).join(' ');

// ---------------------------------------------------------------- scenery

const defs = `<defs>
  <clipPath id="tile-cut"><polygon points="${hexPoints(.92)}"/></clipPath>
  <radialGradient id="beach">
    <stop offset=".52" stop-color="#efcb89" stop-opacity="0"/>
    <stop offset=".78" stop-color="#efcb89" stop-opacity=".18"/>
    <stop offset=".94" stop-color="#efcb89" stop-opacity=".95"/>
    <stop offset="1" stop-color="#efcb89"/>
  </radialGradient>
  <linearGradient id="shallows" x2=".3" y2="1"><stop stop-color="#598da9"/><stop offset="1" stop-color="#44758d"/></linearGradient>
</defs>`;

// Water is decorative. Keep it out of game topology and placement hit testing.
export function seaHexes(topo) {
  const land = new Set(topo.tiles.map(t => hexKey(t.q, t.r)));
  const water = new Map();
  for (const { q, r } of topo.tiles) for (const [dq, dr] of DIRS) {
    const key = hexKey(q + dq, r + dr);
    if (!land.has(key)) water.set(key, { cx: 2 * (q + dq) + r + dr, cy: 3 * (r + dr) });
  }
  return [...water.values()];
}

function coastLayer(topo) {
  const tiles = (list, scale) => list.map(({cx, cy}) =>
    `<polygon transform="translate(${X(cx)} ${Y(cy)})" points="${hexPoints(scale)}"/>`).join('');
  return `<g class="coast" stroke-linejoin="round">
    <g class="water">${tiles(seaHexes(topo), 1)}</g>
    <g class="sand">${tiles(topo.tiles, 1.13)}</g></g>`;
}

function landLayers(topo, board) {
  const each = (fn) => topo.tiles.map((t) => `<g transform="translate(${X(t.cx)} ${Y(t.cy)})">${fn(board.tiles[t.id], t)}</g>`).join('');
  return `<g>${each((tile, t) => {
    const k = tile.hidden ? 'hidden' : tile.res;
    // Leave a clear band of sand for roads and placement rings.
    const size = 123 + (t.id * 7 % 16);
    const x = -size / 2 + (t.id * 11 % 15) - 7;
    const label = tile.hidden ? 'Uncharted' : `${RES_INFO[tile.res].from}${tile.num ? `, ${tile.num}` : ''}`;
    return `<g class="tile" data-tile="${t.id}" style="--i:${t.id}"><title>${label}</title>
        <polygon points="${hexPoints(1)}" fill="${tile.hidden ? LAND.hidden : '#efcb89'}"/>
        <polygon points="${hexPoints(.92)}" fill="${LAND[k]}"/>
        ${tile.hidden ? '<text class="unknown" text-anchor="middle" y="15">?</text>' :
          `<image href="art/sun-${k}.svg" x="${x}" y="${-size/2}" width="${size}" height="${size}" clip-path="url(#tile-cut)"/>
           <polygon points="${hexPoints(.92)}" fill="url(#beach)"/>`}
        <polygon class="terrain-edge" points="${hexPoints(1)}"/>
        <polygon class="flash" points="${hexPoints(.98)}"/></g>`;
  })}</g>
    <g>${each((tile, t) => (tile.num ? token(tile.num, t.id) : ''))}</g>`;
}

function token(num, id) {
  const hot = num === 6 || num === 8;
  const pips = PIPS[num];
  const dots = Array.from({ length: pips }, (_, i) => `<circle class="pip" cx="${((i - (pips - 1) / 2) * 5.400).toFixed(1)}" cy="12.800" r="2.050"/>`).join('');
  return `<g class="token${hot ? ' hot' : ''}" data-token="${id}" transform="scale(.76)" style="--i:${id}"><circle class="rim" r="20"/>
    <text text-anchor="middle" y="6.500">${num}</text>${dots}</g>`;
}

const SIGN = 18; // radius of a harbour sign

/** Where each harbour sign stands: straight out from its coast, then nudged until no two signs touch. */
export function harbourSpots(topo, ports) {
  const spots = ports.map(({ edge }) => {
    const e = topo.edges[edge];
    const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
    const t = topo.tiles[e.tiles[0]];
    const [mx, my] = [(X(a.x) + X(b.x)) / 2, (Y(a.y) + Y(b.y)) / 2];
    const [dx, dy] = [mx - X(t.cx), my - Y(t.cy)];
    const len = Math.hypot(dx, dy);
    return { x: mx + (dx / len) * 44, y: my + (dy / len) * 44 };
  });
  const apart = (p, x, y, min, share) => {
    const [dx, dy] = [p.x - x, p.y - y];
    const d = Math.hypot(dx, dy) || 1;
    if (d >= min) return false;
    p.x += (dx / d) * (min - d) * share;
    p.y += (dy / d) * (min - d) * share;
    return true;
  };
  for (let round = 0, moved = true; moved && round < 200; round++) {
    moved = false;
    for (const p of spots) {
      for (const q of spots) if (p !== q && apart(p, q.x, q.y, SIGN * 2 + 3, 0.5)) moved = true;
    }
    if (moved) for (const p of spots) for (const t of topo.tiles) apart(p, X(t.cx), Y(t.cy), 70, 0.6);
  }
  return spots;
}

function harbourLayer(topo, board, part) {
  const spots = harbourSpots(topo, board.ports);
  return board.ports.map(({ edge, type }, i) => {
    const e = topo.edges[edge];
    const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
    const { x: px, y: py } = spots[i];
    const pier = (v) => `<path d="M${X(v.x)} ${Y(v.y)}L${px.toFixed(1)} ${py.toFixed(1)}"/>`;
    const label = type === 'any' ? 'Harbour: any 3 alike for 1' : `Harbour: 2 ${RES_INFO[type].name.toLowerCase()} for 1`;
    if (part === 'piers') return `<g class="harbour"><g class="pier under">${pier(a)}${pier(b)}</g><g class="pier">${pier(a)}${pier(b)}</g></g>`;
    return `<g class="harbour"><title>${label}</title><g transform="translate(${px.toFixed(1)} ${py.toFixed(1)})"><circle r="${SIGN}" class="plate"/>
      ${type === 'any' ? '<text class="any" text-anchor="middle" y="7">3:1</text>' : `<g transform="translate(-10 -16) scale(.84)">${shape(type)}</g><text text-anchor="middle" y="14">2:1</text>`}</g></g>`;
  }).join('');
}

function ferryLayer(topo) {
  return topo.edges.filter((e) => e.ferry).map((e) => {
    const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
    return `<g class="ferry"><title>Ferry crossing: build a road here to link the islands</title><path d="M${X(a.x)} ${Y(a.y)}L${X(b.x)} ${Y(b.y)}"/>
      <circle cx="${X(a.x)}" cy="${Y(a.y)}" r="5"/><circle cx="${X(b.x)}" cy="${Y(b.y)}" r="5"/></g>`;
  }).join('');
}

function bounds(topo, across, down = across, below = down) {
  const xs = topo.verts.map((v) => X(v.x));
  const ys = topo.verts.map((v) => Y(v.y));
  const x = Math.min(...xs) - across * S;
  const y = Math.min(...ys) - down * S;
  return { x, y, w: Math.max(...xs) + across * S - x, h: Math.max(...ys) + below * S - y };
}
// Include every harbour, even where neighbouring signs have pushed each other apart.
export function boardBounds(topo, ports) {
  // One ring of sea hexes adds two lattice steps horizontally and three vertically.
  const b = bounds(topo, 2 * UX + .1, 3 * UY + .1);
  let right = b.x + b.w, bottom = b.y + b.h;
  const margin = SIGN + 9;
  for (const { x, y } of harbourSpots(topo, ports)) {
    b.x = Math.min(b.x, x - margin);
    b.y = Math.min(b.y, y - margin);
    right = Math.max(right, x + margin);
    bottom = Math.max(bottom, y + margin);
  }
  return { x: b.x, y: b.y, w: right - b.x, h: bottom - b.y };
}

/** A still picture of a board, for the lobby. */
export function boardPicture(board, { buildings = [], roads = [] } = {}) {
  const topo = topologyOf(board);
  const b = boardBounds(topo, board.ports);
  const at = (v) => `translate(${X(topo.verts[v].x)} ${Y(topo.verts[v].y)})`;
  const pieces = roads.map(([e, color]) => `<g class="road">${roadArt(topo, e, color)}</g>`).join('')
    + buildings.map(([v, kind, color]) => `<g class="building" transform="${at(v)}">${pieceArt(kind, color)}</g>`).join('');
  return `<svg class="board still" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" role="img" aria-label="Preview of ${board.name}">${defs}${coastLayer(topo)}${ferryLayer(topo)}${harbourLayer(topo, board, 'piers')}${landLayers(topo, board)}${harbourLayer(topo, board, 'signs')}${pieces}</svg>`;
}

/** A tiny silhouette for the map picker. */
export function mapSilhouette(hexes) {
  const topo = topologyOf({ hexes, links: [] });
  const b = bounds(topo, 0.2);
  return `<svg viewBox="${b.x} ${b.y} ${b.w} ${b.h}" aria-hidden="true">${topo.tiles.map((t) => `<polygon transform="translate(${X(t.cx)} ${Y(t.cy)})" points="${hexPoints(0.94)}"/>`).join('')}</svg>`;
}

function roadArt(topo, id, color) {
  const e = topo.edges[id];
  const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
  const [x1, y1, x2, y2] = [X(a.x), Y(a.y), X(b.x), Y(b.y)];
  const cut = e.ferry ? 0.08 : 0.025;
  const p = (f) => `${(x1 + (x2 - x1) * f).toFixed(1)} ${(y1 + (y2 - y1) * f).toFixed(1)}`;
  const d = `M${p(cut)}L${p(1 - cut)}`;
  return beam(d, color);
}

export function beam(d, color) {
  const c = PLAYER_COLORS[color];
  const line = (stroke, width, y) =>
    `<path class="lay" pathLength="1" d="${d}" transform="translate(0 ${y})" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  return line('#30251e', 14, 0) + line(c.dark, 11, 0) + line(c.main, 10, -1) + line(c.light, 2, -4);
}

// A single outline keeps the silhouette clear over both light fields and dark woods.
export function pieceArt(kind, color) {
  const c = PLAYER_COLORS[color];
  const town = kind === 'town';
  const outline = town
    ? 'M-16 10V-6H-21L-6-23H8L21-6H17V10Z'
    : 'M-20 11V-10H-22V-22H-16V-17H-10V-22H-7V-30H-2V-25H3V-30H8V-22H11V-17H16V-22H22V-10H20V11Z';
  return `<g class="mini" transform="scale(.88)" stroke-linejoin="round">
    <path d="${outline}" fill="${c.main}" stroke="#fffae9" stroke-width="4"/>
    ${town ? `<path d="M4-6H17V10H4Z" fill="${c.dark}"/>
      <path d="M-6-23H8L21-6H6Z" fill="${c.light}"/>
      <path d="M-21-6L-6-23L7-6H21" fill="none" stroke="#35271e" stroke-width="2.5"/>
      <path d="M-10 10V-2H-3V10" fill="#35271e"/>
      <path d="M9-2H13V3H9Z" fill="#fff5c7"/>`
    : `<path d="M-10-16V10H11V-16Z" fill="${c.dark}"/>
      <path d="M-22-10H-10M11-10H22M-7-20H8" stroke="${c.light}" stroke-width="4"/>
      <path d="M-6 11V1A6 6 0 0 1 6 1V11" fill="#30251e" stroke="${c.light}" stroke-width="2"/>
      <path d="M-15-6V1M15-6V1M0-16V-10" stroke="#30251e" stroke-width="3"/>`}
    <path d="${outline}" fill="none" stroke="#30251e" stroke-width="2.5"/>
  </g>`;
}

const STAR = '<path class="star" transform="scale(.8)" d="M0-13 3.600-4.600 12.700-3.900 5.800 2.100 7.900 11 0 6.200-7.900 11-5.800 2.100-12.700-3.900-3.600-4.600z"/>';

/** The fog: one plain cloud over the tile's picture, so the number below it stays readable. */
const PUFFS = '<circle cx="-22" cy="-18" r="15"/><circle cx="-4" cy="-28" r="20"/><circle cx="19" cy="-20" r="16"/><path d="M-22-18H19V-4H-22z"/>';
const mist = `<g class="mist" transform="translate(0 -21) scale(.66)"><g fill="#33404d" stroke="#33404d" stroke-width="5" stroke-linejoin="round">${PUFFS}</g><g fill="#eef2f5">${PUFFS}</g><path d="M-19-14H16M-10-24H9" stroke="#a9b6c2" stroke-width="4" stroke-linecap="round"/></g>`;

export class BoardView {
  constructor(host, onPick) {
    this.host = host;
    this.table = host.closest('.table');
    this.onPick = onPick;
    this.key = null;
    this.kind = null; // what the current targets are for
    this.selected = null; // the target that shows a piece, waiting to be confirmed
    this.onSelect = null;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'board');
    this.svg.setAttribute('role', 'group');
    this.svg.setAttribute('aria-label', 'Game board');
    this.svg.setAttribute('tabindex', '0');
    this.svg.setAttribute('aria-description', 'Drag or use the arrow keys to move the board. Scroll to zoom. Home fits the board.');
    host.append(this.svg);
    this.enablePanZoom();
    const resize = new ResizeObserver(() => this.applyView());
    resize.observe(host);
    resize.observe(this.table);
  }

  layer(name) { return this.svg.querySelector(`[data-layer="${name}"]`); }

  update(view) {
    this.topo = topologyOf(view.board);
    const fogAt = this.spot('fog', view.fog);
    const fogMove = `translate(${fogAt.x}px, ${fogAt.y}px)`;
    const shapeKey = JSON.stringify([view.board.hexes, view.board.links, view.board.ports]);
    const key = shapeKey + JSON.stringify(view.board.tiles);
    if (key !== this.key) {
      const sameMap = this.shapeKey === shapeKey;
      if (!sameMap) {
        this.svg.innerHTML = `${defs}<g data-layer="coast"></g><g data-layer="ferries"></g><g data-layer="piers"></g><g data-layer="land"></g><g data-layer="harbours"></g><g data-layer="roads"></g><g data-layer="fog"><g class="fog" style="transform:${fogMove}">${mist}</g></g><g data-layer="buildings"></g><g data-layer="targets"></g>`;
        this.targetKey = null; // the old targets went with the old map
        this.selected = null;
        this.layer('coast').innerHTML = coastLayer(this.topo);
        this.layer('ferries').innerHTML = ferryLayer(this.topo);
        this.box = boardBounds(this.topo, view.board.ports);
        this.shapeKey = shapeKey;
        this.pieces = new Map();
        this.fit();
      }
      this.layer('land').innerHTML = landLayers(this.topo, view.board);
      this.layer('piers').innerHTML = harbourLayer(this.topo, view.board, 'piers');
      this.layer('harbours').innerHTML = harbourLayer(this.topo, view.board, 'signs');
      this.key = key;
    }
    this.syncPieces(view);
    this.svg.querySelector('.fog').style.transform = fogMove;
  }

  syncPieces(view) {
    const wanted = new Map();
    for (const [e, p] of Object.entries(view.roads)) {
      wanted.set(`c${e}:${p}`, { layer: 'roads', y: 0, html: roadArt(this.topo, e, view.players[p].color) });
    }
    for (const [v, b] of Object.entries(view.buildings)) {
      const { x, y } = this.topo.verts[v];
      wanted.set(`b${v}:${b.p}:${b.kind}`, {
        layer: 'buildings', y, at: v,
        html: `<title>${b.kind === 'town' ? 'Town' : 'Castle'}</title><g class="piece">${pieceArt(b.kind, view.players[b.p].color)}</g>`,
        move: `translate(${X(x)} ${Y(y)})`,
      });
    }
    for (const [k, el] of this.pieces) {
      if (!wanted.has(k)) { el.remove(); this.pieces.delete(k); }
    }
    for (const [k, w] of wanted) {
      if (this.pieces.has(k)) continue;
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', w.layer === 'roads' ? 'road drop' : 'building drop');
      if (w.move) g.setAttribute('transform', w.move);
      g.innerHTML = w.html;
      g.dataset.y = w.y;
      if (w.at !== undefined) g.dataset.at = w.at;
      // Keep nearer buildings in front of farther ones.
      const layer = this.layer(w.layer);
      layer.insertBefore(g, [...layer.children].find((c) => +c.dataset.y > w.y) || null);
      this.pieces.set(k, g);
    }
  }

  /** Show places to click. `kind` is road, town, castle or fog. A new list forgets the old choice. */
  setTargets(kind, list, color, stars = []) {
    const key = JSON.stringify([kind, list, color, stars]);
    if (key === this.targetKey) return;
    const layer = this.layer('targets');
    if (!layer) return;
    this.targetKey = key;
    this.select(null);
    this.kind = kind;
    layer.innerHTML = list.map((id, i) => {
      const strong = stars.includes(id);
      const { x, y } = this.spot(kind, id);
      const name = kind === 'fog' ? `Move the fog, tile ${i + 1}` : `Build a ${kind}, spot ${i + 1}${strong ? ', a strong spot' : ''}`;
      return `<g class="target ${kind}" data-id="${id}" tabindex="0" role="button" aria-pressed="false" aria-label="${name}" transform="translate(${x} ${y})">${this.targetArt(kind, id, color, strong)}</g>`;
    }).join('');
  }

  targetArt(kind, id, color, strong) {
    const ring = (r, cy = 0) => `<g class="rings"><circle class="ring-edge" cy="${cy}" r="${r}"/><circle class="ring" cy="${cy}" r="${r}"/></g>`;
    if (kind === 'road') {
      const e = this.topo.edges[id];
      const { x, y } = this.spot(kind, id);
      const [a, b] = [this.topo.verts[e.a], this.topo.verts[e.b]];
      const p = (f) => `${(X(a.x) + (X(b.x) - X(a.x)) * f - x).toFixed(1)} ${(Y(a.y) + (Y(b.y) - Y(a.y)) * f - y).toFixed(1)}`;
      const line = (cls, from) => `<path class="${cls}" d="M${p(from)}L${p(1 - from)}"/>`;
      return `${line('hit', 0.14)}<circle class="hit" r="23"/>${ring(10)}${line('shade', 0.17)}
        <g class="ghost road"><g transform="translate(${-x} ${-y})">${roadArt(this.topo, id, color)}</g></g>`;
    }
    if (kind === 'fog') {
      return `<polygon class="hit" points="${hexPoints(0.93)}"/><polygon class="ring-edge" points="${hexPoints(0.84)}"/><polygon class="ring" points="${hexPoints(0.84)}"/><g class="ghost">${mist}</g>`;
    }
    const own = kind === 'castle'; // the ring goes round the town that is already there
    return `<circle class="hit" r="${own ? 34 : 26}"/>${ring(own ? 30 : 10.5, own ? -4 : 0)}${strong ? STAR : ''}<ellipse class="shade" cx="3" cy="8" rx="${own ? 24 : 21}" ry="7"/>
      <g class="ghost">${pieceArt(kind, color)}</g>`;
  }

  /** Choose a spot, or null for none. The board shows the piece there until it is confirmed. */
  select(id) {
    const layer = this.layer('targets');
    const next = id === null || id === undefined ? null : layer?.querySelector(`.target[data-id="${Number(id)}"]`);
    const old = layer?.querySelector('.target.chosen');
    if (old && old !== next) { old.classList.remove('chosen'); old.setAttribute('aria-pressed', 'false'); }
    if (next) { next.classList.add('chosen'); next.setAttribute('aria-pressed', 'true'); }
    layer?.classList.toggle('choosing', !!next);
    this.selected = next ? +next.dataset.id : null;
    // A castle takes the place of a town, so the town fades while the castle hovers over it.
    const under = this.kind === 'castle' ? this.selected : null;
    this.layer('buildings')?.querySelectorAll('.building').forEach((el) => el.classList.toggle('under', under !== null && +el.dataset.at === under));
  }

  /** Middle of a spot, in board units. */
  spot(kind, id) {
    if (kind === 'fog') { const t = this.topo.tiles[id]; return { x: X(t.cx), y: Y(t.cy) }; }
    if (kind !== 'road') { const v = this.topo.verts[id]; return { x: X(v.x), y: Y(v.y) }; }
    const e = this.topo.edges[id];
    const [a, b] = [this.topo.verts[e.a], this.topo.verts[e.b]];
    return { x: +((X(a.x) + X(b.x)) / 2).toFixed(2), y: +((Y(a.y) + Y(b.y)) / 2).toFixed(2) };
  }

  /** The tiles beside a spot: up to three for a corner, two for a road. */
  spotTiles(kind, id) {
    if (kind === 'fog') return [id];
    return [...(kind === 'road' ? this.topo.edges[id] : this.topo.verts[id]).tiles];
  }

  tilePoint(id) {
    const t = this.topo.tiles[id];
    return this.toScreen(X(t.cx), Y(t.cy));
  }

  /** The middle of something built: a road's edge or a building's corner. */
  spotPoint(kind, id) {
    const { x, y } = this.spot(kind, id);
    return this.toScreen(x, y);
  }

  toScreen(x, y) {
    const m = this.svg.getScreenCTM();
    return { x: m.a * x + m.e, y: m.d * y + m.f };
  }

  flashNumber(view, num) {
    view.board.tiles.forEach((t, id) => {
      if (t.num !== num) return;
      const blocked = id === view.fog;
      for (const el of this.svg.querySelectorAll(`[data-tile="${id}"], [data-token="${id}"]`)) {
        el.classList.remove('lit', 'blocked');
        void el.getBoundingClientRect();
        el.classList.add(blocked ? 'blocked' : 'lit');
        setTimeout(() => el.classList.remove('lit', 'blocked'), 2200);
      }
    });
  }

  flashTiles(ids) {
    for (const id of ids) {
      for (const el of this.svg.querySelectorAll(`[data-tile="${id}"], [data-token="${id}"]`)) {
        el.classList.add('lit');
        setTimeout(() => el.classList.remove('lit'), 2200);
      }
    }
  }

  // ------------------------------------------------------------ camera

  fit() {
    this.zoom = 1;
    this.center = { x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 };
    this.applyView();
  }

  applyView() {
    if (!this.box) return;
    const frame = this.host.getBoundingClientRect();
    const { width, height } = frame;
    if (!width || !height) return;
    // Use the slightly wider tabletop proportions only when there is horizontal room.
    const aspect = Math.max(1, Math.min(1.18, width * this.box.h / (height * this.box.w)));
    const scale = Math.min(width / this.box.w, height * aspect / this.box.h) * this.zoom;
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.scaleY = scale / aspect;
    // Fit into the space between controls, but draw and receive gestures across the table.
    const area = this.table.getBoundingClientRect();
    const left = frame.left - area.left;
    const top = frame.top - area.top;
    Object.assign(this.svg.style, {
      left: `${-left}px`, top: `${-top}px`, width: `${area.width}px`, height: `${area.height}px`,
    });
    // Allow panning even when zoomed out. Leave a strip of the island within reach.
    const limit = (c, lo, size, viewport) => {
      const extra = viewport / 2 - Math.min(size * .28, viewport * .32);
      return Math.min(lo + size + extra, Math.max(lo - extra, c));
    };
    this.center.x = limit(this.center.x, this.box.x, this.box.w, width / scale);
    this.center.y = limit(this.center.y, this.box.y, this.box.h, height / this.scaleY);
    this.scale = scale;
    const x = this.center.x - (left + width / 2) / scale;
    const y = this.center.y - (top + height / 2) / this.scaleY;
    this.svg.setAttribute('viewBox', `${x} ${y} ${area.width / scale} ${area.height / this.scaleY}`);
    const dx = (this.box.x + this.box.w / 2 - this.center.x) * scale;
    const dy = (this.box.y + this.box.h / 2 - this.center.y) * this.scaleY;
    this.table.style.setProperty('--table-x', `${dx}px`);
    this.table.style.setProperty('--pan-y', `${dy}px`);
    this.table.style.setProperty('--table-y', `${dy + (this.zoom - 1) * height / 2}px`);
  }

  zoomAt(factor, cx, cy, panX = 0, panY = 0) {
    const r = this.host.getBoundingClientRect();
    cx ??= r.left + r.width / 2;
    cy ??= r.top + r.height / 2;
    const next = Math.min(4, Math.max(.8, this.zoom * factor));
    const real = next / this.zoom;
    const dx = (cx - r.left - r.width / 2) / this.scale;
    const dy = (cy - r.top - r.height / 2) / this.scaleY;
    this.center.x += dx - dx / real - panX / (this.scale * real);
    this.center.y += dy - dy / real - panY / (this.scaleY * real);
    this.zoom = next;
    this.applyView();
  }

  enablePanZoom() {
    const { svg } = this;
    const fingers = new Map();
    let moved = 0;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (!fingers.size) moved = 0;
      else moved = 9; // pinching must never place a piece
      e.target.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    svg.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x;
      const dy = e.clientY - f.y;
      moved += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 1 && moved > 8) {
        this.center.x -= dx / this.scale;
        this.center.y -= dy / this.scaleY;
        this.applyView();
      } else if (fingers.size === 2) {
        const [a, b] = [...fingers.values()];
        const spread = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        const other = a === f ? b : a;
        const now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (spread) this.zoomAt(now / spread, cx, cy, dx / 2, dy / 2);
      }
      Object.assign(f, { x: e.clientX, y: e.clientY });
    });
    const lift = (e) => fingers.delete(e.pointerId);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(type, lift);

    // The first click, tap or key press chooses a spot and shows the piece there. The second one
    // confirms it, so a slip costs nothing. Anywhere else on the board takes the choice back.
    const choose = (el) => {
      if (!el) {
        if (this.selected === null) return;
        this.select(null);
        this.onSelect?.(this.kind, null);
        return;
      }
      const id = +el.dataset.id;
      if (id === this.selected) { this.onPick(this.kind, id); return; }
      this.select(id);
      this.onSelect?.(this.kind, id);
    };
    svg.addEventListener('click', (e) => { if (moved <= 8) choose(e.target.closest?.('.target')); });
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'Home') { e.preventDefault(); this.fit(); return; }
      const move = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
      if (move) { e.preventDefault(); this.zoomAt(1, null, null, ...move); return; }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest?.('.target');
      if (el) { e.preventDefault(); choose(el); }
    });
  }
}
