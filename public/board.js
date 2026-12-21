// Draws the board as SVG: land, sea shelf, harbours, pieces, fog and the spots you can click.

import { topologyOf, UX, UY } from './engine/geometry.js';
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

const LAND = {
  driftwood: ['#3f8a5c', '#23593f', '#163c2b'],
  coral: ['#e8937a', '#b8574c', '#74302d'],
  kelp: ['#b4d162', '#7ea338', '#4c6a1d'],
  glowcap: ['#7d63b8', '#4f3a86', '#302257'],
  basalt: ['#8397b3', '#566983', '#333f54'],
  barren: ['#efe2bd', '#cfba87', '#8d7a50'],
  hidden: ['#2b4560', '#182c42', '#0d1a29'],
};

function seeded(n) {
  let a = (n * 2654435761 + 12345) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hexPoints = (scale, dy = 0) => [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]]
  .map(([x, y]) => `${(X(x) * scale).toFixed(1)},${(Y(y) * scale + dy).toFixed(1)}`).join(' ');

/** Scattered positions that leave the middle free for the number token. */
function ringSpots(rand, count, near = 0.52, far = 0.68) {
  const turn = rand() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const a = turn + ((i + (rand() - 0.5) * 0.45) / count) * Math.PI * 2;
    const d = (near + rand() * (far - near)) * S;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  }).sort((a, b) => a.y - b.y);
}
const at = (p, body, scale = 1) => `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${scale.toFixed(2)})">${body}</g>`;

const SCENERY = {
  driftwood(rand) {
    return ringSpots(rand, 10).map((p) => {
      const green = ['#2f7a4d', '#3c9460', '#24633f'][Math.floor(rand() * 3)];
      return at(p, `<ellipse cx="2" cy="4" rx="10" ry="3.500" fill="#0c2a1c" opacity=".45"/>
        <path d="M-1 4c0-5 0-7 1-10M-1-1l-5 5M0-1l5 5" stroke="#6b4326" stroke-width="1.800" fill="none" stroke-linecap="round"/>
        <circle cx="-5" cy="-7" r="5.500" fill="${green}"/><circle cx="5" cy="-7" r="5.500" fill="${green}"/><circle cy="-11" r="6.500" fill="${green}"/>
        <circle cx="-2" cy="-13" r="3.300" fill="#7fd08d" opacity=".5"/>`, 0.8 + rand() * 0.4);
    }).join('');
  },
  coral(rand) {
    return ringSpots(rand, 8).map((p) => {
      const c = ['#ff6f61', '#ffb199', '#ffd1a6', '#e8456b'][Math.floor(rand() * 4)];
      return at(p, `<ellipse cy="4" rx="10" ry="3.500" fill="#4a1717" opacity=".4"/>
        <path d="M0 4v-9M0 0l-6-5v-5M0-2l6-4v-6M0-5l-1-8M-6-5l-4-1M6-6l4 0" stroke="#7a2626" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M0 4v-9M0 0l-6-5v-5M0-2l6-4v-6M0-5l-1-8M-6-5l-4-1M6-6l4 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, 0.75 + rand() * 0.4);
    }).join('');
  },
  kelp(rand) {
    return ringSpots(rand, 11).map((p) => {
      const lean = (rand() - 0.5) * 8;
      const c = ['#3f7d23', '#2f6620', '#5a9a2c'][Math.floor(rand() * 3)];
      return at(p, `<ellipse cy="4" rx="8" ry="2.800" fill="#2c4310" opacity=".35"/>
        <g fill="none" stroke-linecap="round" stroke="${c}" stroke-width="3.200"><path d="M0 4c-4-5 3-8 ${lean / 2}-13s${lean}-3 ${lean}-7"/><path d="M-4 4c-3-4 1-6-3-11"/><path d="M4 4c3-4-1-6 3-12"/></g>
        <path d="M0 4c-4-5 3-8 ${lean / 2}-13" stroke="#e2f59a" stroke-width="1" fill="none" opacity=".7"/>`, 0.75 + rand() * 0.35);
    }).join('');
  },
  glowcap(rand) {
    return ringSpots(rand, 8).map((p) => at(p, `<circle cy="-6" r="17" fill="url(#lr-glow)" opacity=".75"/>
        <ellipse cy="4" rx="8" ry="2.600" fill="#1c1236" opacity=".5"/>
        <path d="M-2.300-5h4.600l1 9h-6.600z" fill="#f4e8cd"/><path d="M-9-4c0-7 4-11 9-11s9 4 9 11c0 1.600-18 1.600-18 0z" fill="#ffc23d"/>
        <path d="M-7-6c1-4 3-6.500 6.500-7" stroke="#fff2c0" stroke-width="1.400" fill="none" stroke-linecap="round"/>
        <circle cx="-2" cy="-8.500" r="1.400" fill="#fff6d8"/><circle cx="4" cy="-7.500" r="1.200" fill="#fff6d8"/>`, 0.6 + rand() * 0.6)).join('');
  },
  basalt(rand) {
    return ringSpots(rand, 8, 0.54, 0.68).map((p) => {
      const column = (x, y, h) => `<path d="M${x - 5} ${y - h}v${h}l5 3 5-3v-${h}z" fill="#4a5a74"/><path d="M${x} ${y - h + 3}v${h}l5-3v-${h}z" fill="#333f55"/><path d="M${x - 5} ${y - h}l5-3 5 3-5 3z" fill="#c8d6e8"/>`;
      return at(p, `<ellipse cy="4" rx="12" ry="4" fill="#1c2534" opacity=".45"/>${column(-4, 0, 9 + rand() * 8)}${column(5, 1, 6 + rand() * 8)}${column(0, 4, 4 + rand() * 5)}`, 0.75 + rand() * 0.35);
    }).join('');
  },
  barren(rand) {
    const cracks = ringSpots(rand, 7, 0.45, 0.62).map((p) =>
      at(p, `<path d="M-9 1l6-4 5 3 7-3M-3-3l-1-6M2 0l1 7" stroke="#a8925e" stroke-width="1.300" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, 0.8 + rand() * 0.5)).join('');
    const crystals = ringSpots(rand, 4).map((p) =>
      at(p, `<path d="M-6 4-3-6l3 10zM-1 4l3-13 4 13z" fill="#fffaf0"/><path d="M2-9l4 13H2z" fill="#d6dfe6"/>`, 0.7 + rand() * 0.3)).join('');
    return cracks + crystals;
  },
  hidden(rand) {
    const stars = Array.from({ length: 12 }, () => {
      const a = rand() * Math.PI * 2;
      const d = (0.3 + rand() * 0.4) * S;
      return `<circle cx="${(Math.cos(a) * d).toFixed(1)}" cy="${(Math.sin(a) * d).toFixed(1)}" r="${(0.6 + rand()).toFixed(1)}" fill="#cfe4ff" opacity="${(0.3 + rand() * 0.5).toFixed(2)}"/>`;
    }).join('');
    return `${stars}<text class="unknown" text-anchor="middle" y="12">?</text>`;
  },
};

const defs = `<defs>
  ${Object.entries(LAND).map(([k, [a, b]]) => `<radialGradient id="lr-${k}" cx="42%" cy="32%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join('')}
  <radialGradient id="lr-glow"><stop offset="0" stop-color="#ffd35c" stop-opacity=".75"/><stop offset="1" stop-color="#ffd35c" stop-opacity="0"/></radialGradient>
  <radialGradient id="lr-token" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#e6d3a8"/></radialGradient>
  <radialGradient id="lr-mist"><stop offset="0" stop-color="#eef5fb" stop-opacity=".95"/><stop offset=".55" stop-color="#b9cbdb" stop-opacity=".72"/><stop offset="1" stop-color="#90a7bb" stop-opacity="0"/></radialGradient>
  <linearGradient id="lr-beam"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></linearGradient>
</defs>`;

function landLayers(topo, board) {
  const each = (fn) => topo.tiles.map((t) => `<g transform="translate(${X(t.cx)} ${Y(t.cy)})">${fn(board.tiles[t.id], t)}</g>`).join('');
  const kind = (tile) => (tile.hidden ? 'hidden' : tile.res);
  return `
    <g class="shelf">${each(() => `<polygon points="${hexPoints(1.42, 6)}"/>`)}</g>
    <g class="shelf near">${each(() => `<polygon points="${hexPoints(1.23, 5)}"/>`)}</g>
    <g class="cliff">${each(() => `<polygon points="${hexPoints(1.09, 11)}"/>`)}</g>
    <g class="sand">${each(() => `<polygon points="${hexPoints(1.09)}"/>`)}</g>
    <g>${each((tile, t) => {
    const k = kind(tile);
    const label = tile.hidden ? 'Uncharted' : `${RES_INFO[tile.res].from}${tile.num ? `, ${tile.num}` : ''}`;
    return `<g class="tile" data-tile="${t.id}"><title>${label}</title>
        <polygon points="${hexPoints(0.95, 3)}" fill="${LAND[k][2]}"/>
        <polygon class="face" points="${hexPoints(0.95)}" fill="url(#lr-${k})"/>
        <polygon points="${hexPoints(0.9)}" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.500"/>
        ${SCENERY[k](seeded(t.id * 31 + t.cx * 7 + t.cy + 97))}
        <polygon class="flash" points="${hexPoints(0.95)}"/></g>`;
  })}</g>
    <g>${each((tile, t) => (tile.num ? token(tile.num, t.id) : ''))}</g>`;
}

function token(num, id) {
  const hot = num === 6 || num === 8;
  const pips = PIPS[num];
  const dots = Array.from({ length: pips }, (_, i) => `<circle cx="${((i - (pips - 1) / 2) * 5).toFixed(1)}" cy="11.500" r="1.700"/>`).join('');
  return `<g class="token${hot ? ' hot' : ''}" data-token="${id}"><circle cy="2.500" r="19.500" fill="#0b1826" opacity=".4"/><circle r="19" fill="url(#lr-token)" stroke="#8a6d3a" stroke-width="1.500"/>
    <text text-anchor="middle" y="5.500">${num}</text>${dots}</g>`;
}

function harbourLayer(topo, board) {
  return board.ports.map(({ edge, type }) => {
    const e = topo.edges[edge];
    const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
    const t = topo.tiles[e.tiles[0]];
    const mx = (X(a.x) + X(b.x)) / 2;
    const my = (Y(a.y) + Y(b.y)) / 2;
    const dx = mx - X(t.cx);
    const dy = my - Y(t.cy);
    const len = Math.hypot(dx, dy);
    const px = mx + (dx / len) * 38;
    const py = my + (dy / len) * 38;
    const pier = (v) => `<path d="M${X(v.x)} ${Y(v.y)}L${px.toFixed(1)} ${py.toFixed(1)}"/>`;
    const label = type === 'any' ? 'Harbour: any 3 alike for 1' : `Harbour: 2 ${type} for 1`;
    return `<g class="harbour"><title>${label}</title><g class="pier under">${pier(a)}${pier(b)}</g><g class="pier">${pier(a)}${pier(b)}</g>
      <g transform="translate(${px.toFixed(1)} ${py.toFixed(1)})"><circle cy="2.500" r="17.500" fill="#0b1826" opacity=".45"/><circle r="17" class="plate"/>
      <g transform="translate(-9 -14) scale(.75)">${shape(type)}</g><text text-anchor="middle" y="13">${type === 'any' ? '3:1' : '2:1'}</text></g></g>`;
  }).join('');
}

function ferryLayer(topo) {
  return topo.edges.filter((e) => e.ferry).map((e) => {
    const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
    return `<g class="ferry"><title>Ferry crossing: build a causeway here to link the islands</title><path d="M${X(a.x)} ${Y(a.y)}L${X(b.x)} ${Y(b.y)}"/>
      <circle cx="${X(a.x)}" cy="${Y(a.y)}" r="5"/><circle cx="${X(b.x)}" cy="${Y(b.y)}" r="5"/></g>`;
  }).join('');
}

function bounds(topo, pad = 1.35) {
  const xs = topo.verts.map((v) => X(v.x));
  const ys = topo.verts.map((v) => Y(v.y));
  const p = pad * S;
  const x = Math.min(...xs) - p;
  const y = Math.min(...ys) - p;
  return { x, y, w: Math.max(...xs) + p - x, h: Math.max(...ys) + p - y };
}

/** A still picture of a board, for the lobby. */
export function boardPicture(board) {
  const topo = topologyOf(board);
  const b = bounds(topo, 1.15);
  return `<svg class="board still" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" role="img" aria-label="Preview of ${board.name}">${defs}${ferryLayer(topo)}${landLayers(topo, board)}${harbourLayer(topo, board)}</svg>`;
}

/** A tiny silhouette for the map picker. */
export function mapSilhouette(hexes) {
  const topo = topologyOf({ hexes, links: [] });
  const b = bounds(topo, 0.2);
  return `<svg viewBox="${b.x} ${b.y} ${b.w} ${b.h}" aria-hidden="true">${topo.tiles.map((t) => `<polygon transform="translate(${X(t.cx)} ${Y(t.cy)})" points="${hexPoints(0.94)}"/>`).join('')}</svg>`;
}

function causewayArt(topo, id, color) {
  const e = topo.edges[id];
  const [a, b] = [topo.verts[e.a], topo.verts[e.b]];
  const [x1, y1, x2, y2] = [X(a.x), Y(a.y), X(b.x), Y(b.y)];
  const cut = e.ferry ? 0.1 : 0.17;
  const p = (f) => `${(x1 + (x2 - x1) * f).toFixed(1)} ${(y1 + (y2 - y1) * f).toFixed(1)}`;
  const d = `M${p(cut)}L${p(1 - cut)}`;
  const c = PLAYER_COLORS[color];
  return `<path d="${d}" stroke="#08131f" stroke-width="14" opacity=".85"/><path d="${d}" stroke="${c.dark}" stroke-width="11"/>
    <path d="${d}" stroke="${c.main}" stroke-width="8"/><path d="${d}" stroke="${c.light}" stroke-width="2" stroke-dasharray="1 6" opacity=".9"/>`;
}

export function pieceArt(kind, color) {
  const c = PLAYER_COLORS[color];
  const ink = 'stroke="#08131f" stroke-width="2" stroke-linejoin="round"';
  if (kind === 'beacon') {
    return `<ellipse cy="6" rx="15" ry="5" fill="#08131f" opacity=".5"/><circle cy="-19" r="20" fill="url(#lr-glow)" class="flicker"/>
      <path d="M-11 7-8-9H8L11 7Q0 11-11 7z" fill="${c.main}" ${ink}/><path d="M1-9h7l3 16q-5 2-9 2z" fill="${c.dark}" opacity=".45"/>
      <path d="M-11-9h22l-3-5H-8z" fill="${c.light}" ${ink}/><path d="M-3 8V1q3-4 6 0v7z" fill="#08131f" opacity=".75"/>
      <path class="flicker" d="M0-28c5 5 6 10 0 14-6-4-5-9 0-14z" fill="#ffd35c" stroke="#b45f06" stroke-width="1.200"/>`;
  }
  return `<ellipse cy="7" rx="18" ry="6" fill="#08131f" opacity=".5"/>
    <g class="beams"><path d="M0-36 58-47v22z" fill="url(#lr-beam)"/><path d="M0-36 58-47v22z" fill="url(#lr-beam)" transform="scale(-1 1)"/></g>
    <circle cy="-36" r="24" fill="url(#lr-glow)"/>
    <path d="M-15 8q15 6 30 0l-2-6h-26z" fill="${c.dark}" ${ink}/>
    <path d="M-11 4-7-28H7l4 32q-11 4-22 0z" fill="${c.main}" ${ink}/><path d="M-9.700-7-8.500-17h17l1.200 10z" fill="#fff" opacity=".85"/><path d="M1-28h6l4 32q-5 2-10 2z" fill="${c.dark}" opacity=".4"/>
    <path d="M-9-28H9v-3H-9z" fill="${c.light}" ${ink}/><path d="M-5.500-31h11v-10h-11z" fill="#fff0b8" ${ink}/><path d="M-8-41H8L0-50z" fill="${c.main}" ${ink}/>`;
}

const mist = `<g class="mist">
  <ellipse class="m1" cx="-14" cy="4" rx="38" ry="24"/><ellipse class="m2" cx="16" cy="-6" rx="36" ry="23"/><ellipse class="m3" cx="2" cy="14" rx="42" ry="20"/><ellipse class="m2" cx="-4" cy="-16" rx="28" ry="18"/>
  <g class="eyes"><path d="M-14-3q5-6 9 0-5 4-9 0zM5-3q4-6 9 0-4 4-9 0z"/></g></g>`;

export class BoardView {
  constructor(host, onPick) {
    this.host = host;
    this.onPick = onPick;
    this.key = null;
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
    const shapeKey = JSON.stringify([view.board.hexes, view.board.links]);
    const key = shapeKey + JSON.stringify(view.board.tiles) + JSON.stringify(view.board.ports);
    if (key !== this.key) {
      const sameMap = this.shapeKey === shapeKey;
      if (!sameMap) {
        this.svg.innerHTML = `${defs}<g data-layer="ferries"></g><g data-layer="land"></g><g data-layer="harbours"></g><g data-layer="causeways"></g><g data-layer="fog"><g class="fog">${mist}</g></g><g data-layer="buildings"></g><g data-layer="targets"></g>`;
        this.layer('ferries').innerHTML = ferryLayer(this.topo);
        this.box = bounds(this.topo);
        this.shapeKey = shapeKey;
        this.pieces = new Map();
        this.fit();
      }
      this.layer('land').innerHTML = landLayers(this.topo, view.board);
      this.layer('harbours').innerHTML = harbourLayer(this.topo, view.board);
      this.key = key;
    }
    this.syncPieces(view);
    const t = this.topo.tiles[view.fog];
    this.svg.querySelector('.fog').style.transform = `translate(${X(t.cx)}px, ${Y(t.cy)}px)`;
  }

  syncPieces(view) {
    const wanted = new Map();
    for (const [e, p] of Object.entries(view.causeways)) {
      wanted.set(`c${e}:${p}`, { layer: 'causeways', y: 0, html: causewayArt(this.topo, e, view.players[p].color) });
    }
    for (const [v, b] of Object.entries(view.buildings)) {
      const { x, y } = this.topo.verts[v];
      wanted.set(`b${v}:${b.p}:${b.kind}`, {
        layer: 'buildings', y,
        html: `<title>${b.kind === 'beacon' ? 'Beacon' : 'Lighthouse'}</title><g class="piece">${pieceArt(b.kind, view.players[b.p].color)}</g>`,
        move: `translate(${X(x)} ${Y(y)})`,
      });
    }
    for (const [k, el] of this.pieces) {
      if (!wanted.has(k)) { el.remove(); this.pieces.delete(k); }
    }
    for (const [k, w] of wanted) {
      if (this.pieces.has(k)) continue;
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', w.layer === 'causeways' ? 'causeway drop' : 'building drop');
      if (w.move) g.setAttribute('transform', w.move);
      g.innerHTML = w.html;
      g.dataset.y = w.y;
      // Keep nearer buildings in front of farther ones.
      const layer = this.layer(w.layer);
      layer.insertBefore(g, [...layer.children].find((c) => +c.dataset.y > w.y) || null);
      this.pieces.set(k, g);
    }
  }

  /** Show places to click. `kind` is causeway, beacon, lighthouse or fog. */
  setTargets(kind, list, color) {
    const key = JSON.stringify([kind, list, color, this.shapeKey?.length]);
    if (key === this.targetKey) return;
    this.targetKey = key;
    this.armed = null;
    const layer = this.layer('targets');
    if (!layer) return;
    layer.style.setProperty('--c', color ? PLAYER_COLORS[color].light : '#ffe08a');
    const attrs = (id, label) => `class="target ${kind}" data-id="${id}" tabindex="0" role="button" aria-label="${label}"`;
    layer.innerHTML = list.map((id, i) => {
      if (kind === 'causeway') {
        const e = this.topo.edges[id];
        const [a, b] = [this.topo.verts[e.a], this.topo.verts[e.b]];
        const p = (f) => `${(X(a.x) + (X(b.x) - X(a.x)) * f).toFixed(1)} ${(Y(a.y) + (Y(b.y) - Y(a.y)) * f).toFixed(1)}`;
        return `<g ${attrs(id, `Build a causeway, spot ${i + 1}`)}><path class="hit" d="M${p(0.12)}L${p(0.88)}"/><path class="halo" d="M${p(0.22)}L${p(0.78)}"/><path class="mark" d="M${p(0.22)}L${p(0.78)}"/></g>`;
      }
      if (kind === 'fog') {
        const t = this.topo.tiles[id];
        return `<g ${attrs(id, `Move the fog, tile ${i + 1}`)} transform="translate(${X(t.cx)} ${Y(t.cy)})"><polygon class="hit" points="${hexPoints(0.93)}"/><polygon class="mark" points="${hexPoints(0.86)}"/></g>`;
      }
      const v = this.topo.verts[id];
      return `<g ${attrs(id, `Build a ${kind}, spot ${i + 1}`)} transform="translate(${X(v.x)} ${Y(v.y)})"><circle class="hit" r="24"/><circle class="halo" r="15"/><circle class="mark" r="10"/></g>`;
    }).join('');
  }

  tilePoint(id) {
    const t = this.topo.tiles[id];
    return this.toScreen(X(t.cx), Y(t.cy));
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
    const scale = Math.min(width / this.box.w, height / this.box.h) * this.zoom;
    const w = width / scale;
    const h = height / scale;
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
    const dy = (cy - r.top - r.height / 2) / this.scale;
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
      // Remembered here because Safari does not report it on the click itself.
      this.pointer = e.pointerType;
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
        this.center.y -= dy / this.scale;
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

    const choose = (el, touch) => {
      if (!el) { this.disarm(); return; }
      // On touch screens the first tap selects and the second confirms, so a fat finger costs nothing.
      if (touch && this.armed !== el) {
        this.disarm();
        this.armed = el;
        el.classList.add('armed');
        this.onArm?.();
        return;
      }
      this.onPick(el.classList[1], +el.dataset.id);
    };
    svg.addEventListener('click', (e) => {
      if (moved > 8) return;
      choose(e.target.closest?.('.target'), this.pointer === 'touch');
    });
    svg.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest?.('.target');
      if (el) { e.preventDefault(); choose(el, false); }
    });
  }

  disarm() {
    this.armed?.classList.remove('armed');
    this.armed = null;
  }
}
