// Hex-grid topology. Shared by the server and the browser.
//
// Tiles are pointy-top hexes in axial coordinates (q, r). Everything is placed on
// an integer lattice so corners can be compared exactly:
//   tile centre  = (2q + r, 3r)
//   tile corners = centre + CORNERS[i]
// Multiply lattice x by UX and lattice y by UY to get drawing units.

export const UX = Math.sqrt(3) / 2;
export const UY = 0.5;

const CORNERS = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]];
export const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

export const hexKey = (q, r) => `${q},${r}`;

/**
 * Build tiles, vertices and edges for a list of hexes.
 * `links` are extra crossings over open water, given as pairs of vertex keys.
 */
export function buildTopology(hexes, links = []) {
  const verts = [];
  const vertByKey = new Map();
  const edges = [];
  const edgeByKey = new Map();

  const vertAt = (x, y) => {
    const key = `${x},${y}`;
    let id = vertByKey.get(key);
    if (id === undefined) {
      id = verts.length;
      vertByKey.set(key, id);
      verts.push({ id, key, x, y, tiles: [], edges: [], adj: [] });
    }
    return id;
  };
  const edgeAt = (a, b, ferry = false) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    let id = edgeByKey.get(key);
    if (id === undefined) {
      id = edges.length;
      edgeByKey.set(key, id);
      edges.push({ id, a, b, tiles: [], ferry });
      verts[a].edges.push(id);
      verts[b].edges.push(id);
      verts[a].adj.push(b);
      verts[b].adj.push(a);
    }
    return id;
  };

  const tileByKey = new Map();
  const tiles = hexes.map(({ q, r }, id) => {
    const cx = 2 * q + r;
    const cy = 3 * r;
    tileByKey.set(hexKey(q, r), id);
    const vs = CORNERS.map(([dx, dy]) => vertAt(cx + dx, cy + dy));
    vs.forEach((v) => verts[v].tiles.push(id));
    return { id, q, r, cx, cy, verts: vs, edges: [], adj: [] };
  });
  for (const t of tiles) {
    for (let i = 0; i < 6; i++) {
      const e = edgeAt(t.verts[i], t.verts[(i + 1) % 6]);
      t.edges.push(e);
      edges[e].tiles.push(t.id);
    }
    for (const [dq, dr] of DIRS) {
      const n = tileByKey.get(hexKey(t.q + dq, t.r + dr));
      if (n !== undefined) t.adj.push(n);
    }
  }
  for (const [ka, kb] of links) {
    const a = vertByKey.get(ka);
    const b = vertByKey.get(kb);
    if (a !== undefined && b !== undefined) edgeAt(a, b, true);
  }
  return { tiles, verts, edges, vertByKey };
}

/** Closed loops of coastal edges, in walking order. */
export function coastLoops(topo) {
  const coastal = (e) => topo.edges[e].tiles.length === 1;
  const seen = new Set();
  const loops = [];
  for (const start of topo.edges) {
    if (!coastal(start.id) || seen.has(start.id)) continue;
    const loop = [];
    let edge = start.id;
    let at = start.b;
    while (!seen.has(edge)) {
      seen.add(edge);
      loop.push(edge);
      const next = topo.verts[at].edges.find((e) => coastal(e) && !seen.has(e));
      if (next === undefined) break;
      at = topo.edges[next].a === at ? topo.edges[next].b : topo.edges[next].a;
      edge = next;
    }
    loops.push(loop);
  }
  return loops;
}

/** Groups of tiles joined by land. */
export function islands(topo) {
  const seen = new Set();
  const out = [];
  for (const t of topo.tiles) {
    if (seen.has(t.id)) continue;
    const group = [];
    const stack = [t.id];
    seen.add(t.id);
    while (stack.length) {
      const id = stack.pop();
      group.push(id);
      for (const n of topo.tiles[id].adj) {
        if (!seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    out.push(group);
  }
  return out;
}

const cache = new Map();
/** Cached topology for a generated board. */
export function topologyOf(board) {
  const key = board.hexes.map((h) => hexKey(h.q, h.r)).join(';') + '|' + board.links.join(';');
  let topo = cache.get(key);
  if (!topo) {
    if (cache.size > 200) cache.clear();
    topo = buildTopology(board.hexes, board.links);
    cache.set(key, topo);
  }
  return topo;
}
