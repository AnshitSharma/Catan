// Draws the board as SVG: sea tiles, land, beaches, harbours, pieces, fog and the spots you can click.

import { coastLoops, topologyOf, UX, UY } from './engine/geometry.js';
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

// Separate the red paint from the timber and cream plaster before tinting it.
function enamel(color, hex) {
  const channels = hex.slice(1).match(/../g).map(n => parseInt(n, 16) / 255);
  const tint = channels.map(v => `${v} ${1-v} 0 0 0`).join(' ');
  return `<filter id="paint-${color}" color-interpolation-filters="sRGB">
    <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 4 -10 6 1 -1.2" result="mask"/>
    <feColorMatrix in="SourceGraphic" values="${tint} 0 0 0 1 0"/>
    <feComposite in2="mask" operator="in"/>
    <feComposite in2="SourceGraphic" operator="over"/>
  </filter>`;
}

const defs = `<defs>
  ${Object.entries(PLAYER_COLORS).filter(([c]) => !['red','ivory'].includes(c)).map(([c,p]) => enamel(c,p.main)).join('')}
  <linearGradient id="sunlight" x2=".72" y2="1">
    <stop stop-color="#ffda86" stop-opacity=".22"/><stop offset=".48" stop-color="#ffda86" stop-opacity="0"/>
    <stop offset="1" stop-color="#231429" stop-opacity=".28"/>
  </linearGradient>
  <linearGradient id="gilt" x2=".55" y2="1">
    <stop stop-color="#ffefb3"/><stop offset=".5" stop-color="#e8ab50"/><stop offset="1" stop-color="#98561e"/>
  </linearGradient>
  <linearGradient id="pin"><stop stop-color="#623201"/><stop offset=".32" stop-color="#ffdf77"/><stop offset=".7" stop-color="#bf750d"/><stop offset="1" stop-color="#5a2a03"/></linearGradient>
  <linearGradient id="edge"><stop stop-color="#bc803e"/><stop offset=".26" stop-color="#f6ca88"/><stop offset=".72" stop-color="#d69850"/><stop offset="1" stop-color="#8e5426"/></linearGradient>
  <radialGradient id="contact"><stop stop-color="#1c0e06" stop-opacity=".96"/><stop offset=".59" stop-color="#231107" stop-opacity=".7"/><stop offset="1" stop-color="#301605" stop-opacity="0"/></radialGradient>
  <clipPath id="tile-cut"><polygon points="${hexPoints(1)}"/></clipPath>
  <radialGradient id="porcelain" cx=".35" cy=".23" r=".8"><stop stop-color="#fff9e6"/><stop offset=".87" stop-color="#f8dfb3"/><stop offset="1" stop-color="#dca968"/></radialGradient>
  <radialGradient id="brass" cx=".3" cy=".2" r=".75"><stop stop-color="white"/><stop offset=".42" stop-color="#ffcb56"/><stop offset="1" stop-color="#944806"/></radialGradient>
</defs>`;

/** A smooth beach that follows the outside of the tiles. */
function shoreline(topo) {
  const away = (x, y, tiles, by) => {
    const cx = tiles.reduce((n, t) => n + X(topo.tiles[t].cx), 0) / tiles.length;
    const cy = tiles.reduce((n, t) => n + Y(topo.tiles[t].cy), 0) / tiles.length;
    const d = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / d) * by, y + ((y - cy) / d) * by];
  };
  return coastLoops(topo).map((loop) => {
    const pts = [];
    loop.forEach((id, i) => {
      const e = topo.edges[id];
      const after = topo.edges[loop[(i + 1) % loop.length]];
      const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
      pts.push(away((X(a.x) + X(b.x)) / 2, (Y(a.y) + Y(b.y)) / 2, e.tiles, 9));
      const corner = topo.verts[[e.a, e.b].find((v) => v === after.a || v === after.b)];
      pts.push(away(X(corner.x), Y(corner.y), corner.tiles, 9));
    });
    const n = pts.length;
    const f = (v) => v.toFixed(1);
    return `M${pts[0].map(f)}${pts.map((p, i) => {
      const [p0, p2, p3] = [pts[(i - 1 + n) % n], pts[(i + 1) % n], pts[(i + 2) % n]];
      return `C${f(p[0] + (p2[0] - p0[0]) / 6)} ${f(p[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p[0]) / 6)} ${f(p2[1] - (p3[1] - p[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
    }).join('')}Z`;
  }).join('');
}

function coastLayer(topo) {
  const d = shoreline(topo);
  return `<g class="coast" stroke-linejoin="round" fill-rule="evenodd">
    <path class="shelf" d="${d}" stroke-width="24"/>
    <path d="${d}" fill="none" stroke="#d6fff9" stroke-width="8" opacity=".52" style="filter:blur(2px)"/>
    <path class="cliff" d="${d}" transform="translate(1 5)"/><path class="sand" d="${d}"/></g>`;
}

function landLayers(topo, board) {
  const each = (fn) => topo.tiles.map((t) => `<g transform="translate(${X(t.cx)} ${Y(t.cy)})">${fn(board.tiles[t.id], t)}</g>`).join('');
  return `<g>${each((tile, t) => {
    const k = tile.hidden ? 'hidden' : tile.res;
    // Vary the visible patch without mirroring the direction of the sunlight.
    const size = 123 + (t.id * 7 % 16);
    const x = -size / 2 + (t.id * 11 % 15) - 7;
    const label = tile.hidden ? 'Uncharted' : `${RES_INFO[tile.res].from}${tile.num ? `, ${tile.num}` : ''}`;
    return `<g class="tile" data-tile="${t.id}" style="--i:${t.id}"><title>${label}</title>
        <polygon points="${hexPoints(1)}" fill="${LAND[k]}"/>
        ${tile.hidden ? '<text class="unknown" text-anchor="middle" y="15">?</text>' :
          `<image href="art/sun-${k}.svg" x="${x}" y="${-size/2}" width="${size}" height="${size}" clip-path="url(#tile-cut)"/>`}
        <polygon fill="url(#sunlight)" points="${hexPoints(1)}"/>
        <polygon class="joint" points="${hexPoints(.97)}"/>
        <polygon class="terrain-edge" points="${hexPoints(1)}"/>
        <polygon class="flash" points="${hexPoints(.98)}"/></g>`;
  })}</g>
    <g class="seams">${each(() => `<polygon points="${hexPoints(1)}"/>`)}</g>
    <g>${each((tile, t) => (tile.num ? token(tile.num, t.id) : ''))}</g>`;
}

function token(num, id) {
  const hot = num === 6 || num === 8;
  const pips = PIPS[num];
  const dots = Array.from({ length: pips }, (_, i) => `<circle class="pip" cx="${((i - (pips - 1) / 2) * 5.400).toFixed(1)}" cy="12.800" r="2.050"/>`).join('');
  return `<g class="token${hot ? ' hot' : ''}" data-token="${id}" transform="translate(0 1) scale(.84)" style="--i:${id}"><circle class="rim" cy="2.2" r="20.2" fill="url(#edge)"/><circle r="20" fill="url(#porcelain)" stroke="#ffedc3" stroke-width=".65"/>
    <text text-anchor="middle" y="6.500">${num}</text>${dots}</g>`;
}

const SIGN = 22; // radius of a harbour sign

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
      ${type === 'any' ? '<text class="any" text-anchor="middle" y="7">3:1</text>' : `<g transform="translate(-13 -19) scale(1.080)">${shape(type)}</g><text text-anchor="middle" y="17">2:1</text>`}</g></g>`;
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
const WHOLE = [1.2, 1.2];
const SNUG = [1.15, 1.12, 1.18];

/** A still picture of a board, for the lobby. */
export function boardPicture(board, { buildings = [], roads = [] } = {}) {
  const topo = topologyOf(board);
  const b = bounds(topo, ...WHOLE);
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
  return beam(d, color, e.ferry ? [p(cut), p(1 - cut)] : [p(0), p(1)]);
}

export function beam(d, color, ends) {
  const c = PLAYER_COLORS[color];
  // Extrude each beam downwards. Highlight the edge facing the light.
  const layer = (stroke, width, x, y, opacity = 1) =>
    `<path class="lay" pathLength="1" d="${d}" transform="translate(${x} ${y})" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" stroke-linecap="round"/>`;
  const pins = ends.map(at => `<g transform="translate(${at})">
    <rect x="-3.4" y="-2" width="6.8" height="6.2" rx="2" fill="url(#pin) #b27722"/>
    <circle cy="-2" r="3.55" fill="url(#brass) #e4a643" stroke="#9a580f" stroke-width=".45"/>
    <ellipse cx="-1" cy="-3.4" rx="1.25" ry=".72" fill="#fff9d4"/>
  </g>`).join('');
  return `<g class="beam-shadow">${layer('#1a0c03', 11, 3.2, 5, .6)}</g>`
    + layer('#391908', 9.4, .6, 2.5, .84) + layer(c.dark, 9, .25, 1.8)
    + layer(c.main, 8.7, 0, .5, .45) + layer(c.light, 8.7, -.38, -1.6)
    + layer(c.main, 8, 0, -1) + layer('#fff4cb', 6, -.45, -1.75, .22)
    + layer('#fff9da', .35, -1.2, -2.6, .48) + pins;
}

export function pieceArt(kind, color) {
  const castle = kind === 'castle';
  const w = castle ? 46 : 40;
  const h = castle ? 39 : 33;
  const url = `art/sun-${kind}${color === 'ivory' ? '' : '-red'}.svg`;
  const sprite = `href="${url}" x="${-w/2}" y="${11-h}" width="${w}" height="${h}" preserveAspectRatio="none"`;
  const tint = ['red', 'ivory'].includes(color) ? '' : `url(#paint-${color})`;
  // Project the actual silhouette onto the tile, anchoring its base at the vertex.
  return `<g class="cast" aria-hidden="true">
      <image ${sprite} transform="matrix(1 0 -.64 -.37 5 10)"/>
    </g>
    <ellipse class="contact" cx="2" cy="7" rx="${w * .58}" ry="10" fill="url(#contact) #301508"/>
    <image class="mini" ${sprite} style="filter:${tint} drop-shadow(.6px 1px .65px #311304a6)"/>
  `;
}

const STAR = '<path class="star" transform="scale(.8)" d="M0-13 3.600-4.600 12.700-3.900 5.800 2.100 7.900 11 0 6.200-7.900 11-5.800 2.100-12.700-3.900-3.600-4.600z"/>';

/** The fog: one plain cloud over the tile's picture, so the number below it stays readable. */
const PUFFS = '<circle cx="-22" cy="-18" r="15"/><circle cx="-4" cy="-28" r="20"/><circle cx="19" cy="-20" r="16"/><path d="M-22-18H19V-4H-22z"/>';
const mist = `<g class="mist" transform="translate(0 -21) scale(.66)"><g fill="#33404d" stroke="#33404d" stroke-width="5" stroke-linejoin="round">${PUFFS}</g><g fill="#eef2f5">${PUFFS}</g><path d="M-19-14H16M-10-24H9" stroke="#a9b6c2" stroke-width="4" stroke-linecap="round"/></g>`;

export class BoardView {
  constructor(host, onPick) {
    this.host = host;
    this.onPick = onPick;
    this.key = null;
    this.kind = null; // what the current targets are for
    this.selected = null; // the target that shows a piece, waiting to be confirmed
    this.onSelect = null;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'board');
    this.svg.setAttribute('role', 'group');
    this.svg.setAttribute('aria-label', 'Game board');
    host.append(this.svg);
    this.enablePanZoom();
    new ResizeObserver(() => this.applyView()).observe(host);
  }

  layer(name) { return this.svg.querySelector(`[data-layer="${name}"]`); }

  update(view) {
    this.topo = topologyOf(view.board);
    const fogAt = this.spot('fog', view.fog);
    const fogMove = `translate(${fogAt.x}px, ${fogAt.y}px)`;
    const shapeKey = JSON.stringify([view.board.hexes, view.board.links]);
    const key = shapeKey + JSON.stringify(view.board.tiles) + JSON.stringify(view.board.ports);
    if (key !== this.key) {
      const sameMap = this.shapeKey === shapeKey;
      if (!sameMap) {
        this.svg.innerHTML = `${defs}<g data-layer="coast"></g><g data-layer="ferries"></g><g data-layer="piers"></g><g data-layer="land"></g><g data-layer="harbours"></g><g data-layer="roads"></g><g data-layer="fog"><g class="fog" style="transform:${fogMove}">${mist}</g></g><g data-layer="buildings"></g><g data-layer="targets"></g>`;
        this.targetKey = null; // the old targets went with the old map
        this.selected = null;
        this.layer('coast').innerHTML = coastLayer(this.topo);
        this.layer('ferries').innerHTML = ferryLayer(this.topo);
        this.box = bounds(this.topo, ...SNUG);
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
      return `${line('hit', 0.14)}<circle class="hit" r="23"/>${line('lane-edge', 0.2)}${line('lane', 0.2)}${ring(11.5)}${line('shade', 0.17)}
        <g class="ghost road"><g transform="translate(${-x} ${-y})">${roadArt(this.topo, id, color)}</g></g>`;
    }
    if (kind === 'fog') {
      return `<polygon class="hit" points="${hexPoints(0.93)}"/><polygon class="ring-edge" points="${hexPoints(0.84)}"/><polygon class="ring" points="${hexPoints(0.84)}"/><g class="ghost">${mist}</g>`;
    }
    const own = kind === 'castle'; // the ring goes round the town that is already there
    return `<circle class="hit" r="${own ? 34 : 26}"/>${ring(own ? 30 : 12.5, own ? -4 : 0)}${strong ? STAR : ''}<ellipse class="shade" cx="3" cy="8" rx="${own ? 24 : 21}" ry="7"/>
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
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    // A shallow tabletop perspective on wide screens. Keep the pieces and tokens upright.
    const aspect = Math.max(1, Math.min(1.32, width * this.box.h / (height * this.box.w)));
    const scale = Math.min(width / this.box.w, height * aspect / this.box.h) * this.zoom;
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.svg.style.setProperty('--upright', aspect);
    this.scaleY = scale / aspect;
    const w = width / scale;
    const h = height / this.scaleY;
    const limit = (c, lo, size) => Math.min(lo + size, Math.max(lo, c));
    this.center.x = limit(this.center.x, this.box.x, this.box.w);
    this.center.y = limit(this.center.y, this.box.y, this.box.h);
    this.scale = scale;
    this.svg.setAttribute('viewBox', `${this.center.x - w / 2} ${this.center.y - h / 2} ${w} ${h}`);
  }

  zoomAt(factor, cx, cy) {
    const r = this.host.getBoundingClientRect();
    const next = Math.min(4, Math.max(1, this.zoom * factor));
    const real = next / this.zoom;
    const dx = (cx - r.left - r.width / 2) / this.scale;
    const dy = (cy - r.top - r.height / 2) / this.scaleY;
    this.center.x += dx - dx / real;
    this.center.y += dy - dy / real;
    this.zoom = next;
    if (next === 1) this.center = { x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 };
    this.applyView();
  }

  enablePanZoom() {
    const { svg } = this;
    const fingers = new Map();
    let moved = 0;
    let spread = 0;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      if (!fingers.size) moved = 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      spread = 0;
    });
    window.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x;
      const dy = e.clientY - f.y;
      moved += Math.abs(dx) + Math.abs(dy);
      Object.assign(f, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1 && moved > 8) {
        this.center.x -= dx / this.scale;
        this.center.y -= dy / this.scaleY;
        this.applyView();
      } else if (fingers.size === 2) {
        const [a, b] = [...fingers.values()];
        const now = Math.hypot(a.x - b.x, a.y - b.y);
        if (spread) this.zoomAt(now / spread, (a.x + b.x) / 2, (a.y + b.y) / 2);
        spread = now;
      }
    });
    const lift = (e) => { fingers.delete(e.pointerId); spread = 0; };
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);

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
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest?.('.target');
      if (el) { e.preventDefault(); choose(el); }
    });
  }
}
