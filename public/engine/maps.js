// Map shapes and the board generator: terrain, numbers, harbours and crossings.

import { buildTopology, coastLoops, islands, hexKey, DIRS, UX, UY } from './geometry.js';
import { hashSeed, next, pick, randInt, shuffle } from './rng.js';

export const RESOURCES = ['wood', 'clay', 'herbs', 'grain', 'stone'];
/** What players read for each of them. */
export const RES_NAMES = { wood: 'wood', clay: 'brick', herbs: 'wool', grain: 'hay', stone: 'stone' };

export const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

// Shapes are drawn as text: every other column is a tile, and each row is nudged
// half a tile against the one above it.
const parse = (rows) => {
  const hexes = [];
  rows.forEach((row, r) => {
    [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      if ((i + r) % 2) throw new Error(`Map row ${r} is misaligned at column ${i}`);
      hexes.push({ q: (i - r) / 2, r });
    });
  });
  return hexes;
};

export const MAPS = [
  {
    id: 'hearth', name: 'Hearth Isle', players: '2–4',
    blurb: 'One round island. The best place to learn.',
    rows: [
      '    # # #',
      '   # # # #',
      '  # # # # #',
      '   # # # #',
      '    # # #',
    ],
  },
  {
    id: 'crescent', name: 'The Crescent', players: '3–4',
    blurb: 'A curved shore around a sheltered bay. Long coasts, many harbours.',
    rows: [
      '    # # #',
      '   # # # #',
      '  # # #',
      ' # # #',
      '  # # #',
      '   # # # #',
      '    # # #',
    ],
  },
  {
    id: 'sisters', name: 'Twin Sisters', players: '3–4',
    blurb: 'Two highlands joined by a neck of land worth fighting over.',
    rows: [
      '  # #       # #',
      ' # # #     # # #',
      '  # # # # # # #',
      '   # #     # #',
    ],
  },
  {
    id: 'strand', name: 'The Long Strand', players: '3–4',
    blurb: 'A thin ribbon of land. Get cut off here and you will feel it.',
    rows: [
      '    # # # #',
      ' # # # # # # # #',
      '  # # # # # # #',
      '       # # #',
    ],
  },
  {
    id: 'crown', name: 'The Drowned Crown', players: '3–4',
    blurb: 'A ring of land with a lagoon where the middle should be.',
    rows: [
      '    # # #',
      '   # # # #',
      '# # #   # # #',
      '   # # # #',
      '    # # #',
    ],
  },
  {
    id: 'embers', name: 'Three Embers', players: '3–4',
    blurb: 'Three islands linked by ferry crossings.',
    rows: [
      '  # #       # #',
      ' # # #     # # #',
      '  #           #',
      '       # #',
      '      # # #',
      '       # #',
    ],
  },
  {
    id: 'reach', name: 'The Great Reach', players: '5–6',
    blurb: 'A broad landmass with room for a full table.',
    rows: [
      '      # #',
      '   # # # # #',
      '  # # # # # #',
      '   # # # # #',
      '  # # # # # #',
      '   # # # # #',
      '      # #',
    ],
  },
  {
    id: 'atoll', name: 'The Atoll', players: '5–6',
    blurb: 'A huge ring around open water. Two ways round to everywhere.',
    rows: [
      '    # # # #',
      '   # # # # #',
      '  # #     # #',
      ' # #       # #',
      '  # #     # #',
      '   # # # # #',
      '    # # # #',
    ],
  },
  {
    id: 'wildcoast', name: 'Wild Coast', players: '2–6', random: 'coast',
    blurb: 'A new coastline every game, sized to your table.',
  },
  {
    id: 'wildisles', name: 'Wild Isles', players: '3–6', random: 'isles',
    blurb: 'A new scatter of islands and ferry crossings every game.',
  },
];

const neighbours = (h) => DIRS.map(([dq, dr]) => ({ q: h.q + dq, r: h.r + dr }));

function growIsland(rng, size, start, blocked) {
  const land = new Map([[hexKey(start.q, start.r), start]]);
  while (land.size < size) {
    const options = [];
    for (const h of land.values()) {
      for (const n of neighbours(h)) {
        const key = hexKey(n.q, n.r);
        if (land.has(key) || blocked(n)) continue;
        // Listing a hex once per land neighbour favours chunky shapes over spindly ones.
        options.push(n);
      }
    }
    if (!options.length) break;
    const h = pick(rng, options);
    land.set(hexKey(h.q, h.r), h);
  }
  return [...land.values()];
}

function randomShape(rng, kind, players) {
  const total = (players > 4 ? 29 : 19) + randInt(rng, 4);
  if (kind === 'coast') return growIsland(rng, total, { q: 0, r: 0 }, () => false);

  const count = players > 4 ? 4 : 3;
  for (let attempt = 0; attempt < 60; attempt++) {
    const land = new Map();
    let ok = true;
    for (let i = 0; i < count && ok; i++) {
      const size = Math.floor(total / count) + (i < total % count ? 1 : 0);
      const angle = (i / count) * Math.PI * 2 + next(rng) * 0.7;
      const dist = players > 4 ? 4 : 3.2;
      const r = Math.round((Math.sin(angle) * dist) / 1.0);
      const start = { q: Math.round(Math.cos(angle) * dist - r / 2), r };
      const others = new Set(land.keys());
      const blocked = (h) => others.has(hexKey(h.q, h.r))
        || neighbours(h).some((n) => others.has(hexKey(n.q, n.r)));
      if (blocked(start)) { ok = false; break; }
      const isle = growIsland(rng, size, start, blocked);
      if (isle.length < size) ok = false;
      isle.forEach((h) => land.set(hexKey(h.q, h.r), h));
    }
    if (ok) return [...land.values()];
  }
  return growIsland(rng, total, { q: 0, r: 0 }, () => false);
}

/** Ferry crossings that join every island, returned as vertex-key pairs. */
function ferryLinks(topo) {
  const groups = islands(topo);
  if (groups.length < 2) return [];
  const vertsOf = groups.map((g) => [...new Set(g.flatMap((t) => topo.tiles[t].verts))]);
  const dist = (a, b) => Math.hypot(
    (topo.verts[a].x - topo.verts[b].x) * UX, (topo.verts[a].y - topo.verts[b].y) * UY);

  const pairs = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const options = [];
      for (const a of vertsOf[i]) for (const b of vertsOf[j]) options.push({ a, b, d: dist(a, b) });
      options.sort((x, y) => x.d - y.d || x.a - y.a || x.b - y.b);
      pairs.push({ i, j, options, d: options[0].d });
    }
  }
  pairs.sort((x, y) => x.d - y.d || x.i - y.i || x.j - y.j);

  const root = groups.map((_, i) => i);
  const find = (i) => (root[i] === i ? i : find(root[i]));
  const used = new Set();
  const links = [];
  const addLink = (options, limit, awayFrom) => {
    const o = options.find((c) => c.d <= limit && !used.has(c.a) && !used.has(c.b)
      && (!awayFrom || (dist(c.a, awayFrom.a) >= 1.7 && dist(c.b, awayFrom.b) >= 1.7)));
    if (!o) return null;
    used.add(o.a).add(o.b);
    links.push([topo.verts[o.a].key, topo.verts[o.b].key]);
    return o;
  };
  for (const p of pairs) {
    const joins = find(p.i) !== find(p.j);
    if (!joins && p.d > 3) continue;
    const first = addLink(p.options, joins ? Infinity : 3);
    if (joins) root[find(p.i)] = find(p.j);
    if (first) addLink(p.options, Math.max(first.d * 1.3, 2.1), first);
  }
  return links;
}

const TERRAIN_CYCLE = ['wood', 'herbs', 'grain', 'clay', 'stone'];
// The first 18 are the standard set. All 28 are the set for five and six players: three of each, two of 2 and 12.
const NUMBER_PRIORITY = [6, 8, 5, 9, 4, 10, 3, 11, 6, 8, 5, 9, 4, 10, 3, 11, 2, 12, 5, 9, 4, 10, 3, 11, 6, 8, 2, 12];

function terrainPool(count) {
  const barrens = Math.max(1, Math.round(count / 19));
  const pool = Array(barrens).fill('barren');
  for (let i = 0; pool.length < count; i++) pool.push(TERRAIN_CYCLE[(i % 18) % 5]);
  return pool;
}

const isHot = (n) => n === 6 || n === 8;

function unevenness(topo, tiles) {
  let score = 0;
  for (const t of topo.tiles) {
    const a = tiles[t.id];
    for (const n of t.adj) {
      if (n < t.id) continue;
      const b = tiles[n];
      if (isHot(a.num) && isHot(b.num)) score += 12;
      if (a.num && a.num === b.num) score += 5;
      if (a.res === b.res) score += 2;
    }
  }
  for (const v of topo.verts) {
    if (v.tiles.length < 3) continue;
    const pips = v.tiles.reduce((s, t) => s + (PIPS[tiles[t].num] || 0), 0);
    if (pips > 12) score += 2;
    if (v.tiles.every((t) => tiles[t].res === tiles[v.tiles[0]].res)) score += 6;
  }
  return score;
}

function layTiles(rng, topo, balanced) {
  const terrain = shuffle(rng, terrainPool(topo.tiles.length));
  const producing = terrain.filter((t) => t !== 'barren').length;
  const pool = [];
  while (pool.length < producing) pool.push(NUMBER_PRIORITY[pool.length % NUMBER_PRIORITY.length]);
  const numbers = shuffle(rng, pool);
  const tiles = terrain.map((res) => ({ res, num: res === 'barren' ? 0 : numbers.pop() }));
  if (!balanced) return tiles;

  // Swap pairs of tiles or number tokens for as long as it evens the board out.
  let score = unevenness(topo, tiles);
  for (let i = 0; i < 2500 && score > 0; i++) {
    const a = randInt(rng, tiles.length);
    const b = randInt(rng, tiles.length);
    if (a === b) continue;
    const before = [tiles[a], tiles[b]];
    if (next(rng) < 0.5 && tiles[a].num && tiles[b].num) {
      tiles[a] = { ...before[0], num: before[1].num };
      tiles[b] = { ...before[1], num: before[0].num };
    } else {
      [tiles[a], tiles[b]] = [before[1], before[0]];
    }
    const after = unevenness(topo, tiles);
    if (after <= score) score = after;
    else [tiles[a], tiles[b]] = before;
  }
  return tiles;
}

function layHarbours(rng, topo) {
  const spots = [];
  const ferryEnds = new Set(topo.edges.filter((e) => e.ferry).flatMap((e) => [e.a, e.b]));
  for (const loop of coastLoops(topo)) {
    if (loop.length < 8) continue;
    const count = Math.round(loop.length / 3.4);
    const offset = randInt(rng, loop.length);
    const taken = new Set();
    for (let i = 0; i < count; i++) {
      const base = offset + Math.floor((i * loop.length) / count);
      for (const nudge of [0, 1, -1]) {
        const { id, a, b } = topo.edges[loop[(base + nudge + loop.length) % loop.length]];
        if ([a, b].some((v) => taken.has(v) || ferryEnds.has(v))) continue;
        taken.add(a).add(b);
        spots.push(id);
        break;
      }
    }
  }
  const types = [];
  for (let i = 0; types.length < spots.length; i++) {
    types.push(...(i % 2 === 0 ? shuffle(rng, RESOURCES) : Array(5).fill('any')));
  }
  const dealt = shuffle(rng, types.slice(0, spots.length));
  return spots.map((edge, i) => ({ edge, type: dealt[i] }));
}

/** Cover one side of the map; those tiles stay secret until someone builds next to them. */
function hideFarSide(rng, topo, tiles) {
  const angle = next(rng) * Math.PI * 2;
  const reach = (t) => t.cx * UX * Math.cos(angle) + t.cy * UY * Math.sin(angle);
  const far = [...topo.tiles].sort((a, b) => reach(b) - reach(a));
  const count = Math.floor(tiles.length * 0.32);
  far.slice(0, count).forEach((t) => { tiles[t.id].hidden = true; });
  if (!tiles.some((t) => t.res === 'barren' && !t.hidden)) {
    // The fog needs somewhere visible to start.
    const from = tiles.findIndex((t) => t.res === 'barren');
    const to = far[far.length - 1].id;
    [tiles[from], tiles[to]] = [{ ...tiles[to], hidden: true }, { ...tiles[from], hidden: false }];
  }
}

export function generateBoard({ map = 'hearth', layout = 'balanced', uncharted = false }, seed, players = 4) {
  const def = MAPS.find((m) => m.id === map) || MAPS[0];
  const rng = { rng: hashSeed(`${def.id}/${seed}`) };
  const hexes = def.random ? randomShape(rng, def.random, players) : parse(def.rows);
  const links = ferryLinks(buildTopology(hexes));
  const topo = buildTopology(hexes, links);
  const tiles = layTiles(rng, topo, layout !== 'wild');
  if (uncharted) hideFarSide(rng, topo, tiles);
  const ports = layHarbours(rng, topo);
  const fog = tiles.findIndex((t) => t.res === 'barren' && !t.hidden);
  return { map: def.id, name: def.name, hexes, links, tiles, ports, fog };
}
