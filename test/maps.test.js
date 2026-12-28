import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBoard, MAPS, RESOURCES } from '../public/engine/maps.js';
import { coastLoops, islands, topologyOf } from '../public/engine/geometry.js';
import { UX, UY } from '../public/engine/geometry.js';
import { boardBounds, harbourSpots, seaHexes } from '../public/board.js';

const SEEDS = 25;

test('fit includes the full sea ring and every harbour on all maps', () => {
  for (const map of MAPS) for (const n of [3, 6]) {
    const board = generateBoard({ map: map.id }, 'fit', n);
    const topo = topologyOf(board);
    const box = boardBounds(topo, board.ports);
    const inside = (x, y, dx, dy) => {
      assert.ok(x - dx >= box.x && x + dx <= box.x + box.w, map.name);
      assert.ok(y - dy >= box.y && y + dy <= box.y + box.h, map.name);
    };
    const sea = seaHexes(topo);
    if (map.id === 'hearth' && n === 3) assert.equal(sea.length, 18);
    for (const { cx, cy } of sea) {
      assert.ok(!topo.tiles.some(t => t.cx === cx && t.cy === cy));
      inside(cx * UX * 60, cy * UY * 60, UX * 60, 60);
    }
    for (const { x, y } of harbourSpots(topo, board.ports)) inside(x, y, 18, 18);
  }
});

for (const map of MAPS) {
  test(`${map.name}: every generated board is sound`, () => {
    for (let i = 0; i < SEEDS; i++) {
      for (const players of [4, 6]) {
        const b = generateBoard({ map: map.id }, `s${i}`, players);
        const topo = topologyOf(b);
        assert.equal(new Set(b.hexes.map((h) => `${h.q},${h.r}`)).size, b.hexes.length, 'no overlapping tiles');

        // Everywhere can be reached by road or ferry.
        const seen = new Set([0]);
        const stack = [0];
        while (stack.length) for (const n of topo.verts[stack.pop()].adj) if (!seen.has(n)) { seen.add(n); stack.push(n); }
        assert.equal(seen.size, topo.verts.length, 'map is connected');

        for (const t of b.tiles) assert.equal(t.num === 0, t.res === 'barren');
        assert.ok(!b.tiles.some((t) => t.num === 7));
        assert.equal(b.tiles[b.fog].res, 'barren');

        const portVerts = b.ports.flatMap(({ edge }) => [topo.edges[edge].a, topo.edges[edge].b]);
        assert.equal(new Set(portVerts).size, portVerts.length, 'harbours do not share corners');
        assert.ok(b.ports.every(({ edge }) => topo.edges[edge].tiles.length === 1), 'harbours are on the coast');
        for (const r of RESOURCES) assert.ok(b.ports.some((p) => p.type === r), `a harbour for ${r}`);

        const ends = b.links.flat();
        assert.equal(new Set(ends).size, ends.length, 'ferries do not share landings');
      }
    }
  });
}

test('the same seed gives the same board and different seeds differ', () => {
  for (const { id } of MAPS) {
    const make = (seed) => JSON.stringify(generateBoard({ map: id }, seed, 4));
    assert.equal(make('a'), make('a'));
    assert.notEqual(make('a'), make('b'));
  }
});

test('number tokens match the standard sets', () => {
  const tally = (map, players) => {
    const n = {};
    for (const t of generateBoard({ map }, 1, players).tiles) if (t.num) n[t.num] = (n[t.num] ?? 0) + 1;
    return n;
  };
  assert.deepEqual(tally('hearth', 4), { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1 });
  assert.deepEqual(tally('atoll', 6), { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 });
});

test('balanced boards keep 6s and 8s apart', () => {
  let clashes = 0;
  let boards = 0;
  for (const { id } of MAPS) {
    for (let i = 0; i < 20; i++) {
      const b = generateBoard({ map: id }, i, 4);
      const hot = (t) => [6, 8].includes(b.tiles[t].num);
      boards++;
      if (topologyOf(b).tiles.some((t) => hot(t.id) && t.adj.some(hot))) clashes++;
    }
  }
  assert.equal(clashes, 0, `${clashes} of ${boards} boards had touching 6s and 8s`);
});

test('uncharted boards hide about a third and start the fog in view', () => {
  for (const { id } of MAPS) {
    for (let i = 0; i < 20; i++) {
      const b = generateBoard({ map: id, uncharted: true }, i, 4);
      const hidden = b.tiles.filter((t) => t.hidden).length;
      assert.equal(hidden, Math.floor(b.tiles.length * 0.32));
      assert.ok(!b.tiles[b.fog].hidden);
      assert.equal(b.tiles[b.fog].res, 'barren');
    }
  }
});

test('island maps have ferries, single islands do not', () => {
  const shape = (id) => {
    const b = generateBoard({ map: id }, 1, 4);
    return { groups: islands(topologyOf(b)).length, links: b.links.length, loops: coastLoops(topologyOf(b)).length };
  };
  assert.deepEqual(shape('hearth'), { groups: 1, links: 0, loops: 1 });
  assert.equal(shape('crown').loops, 2);
  assert.equal(shape('embers').groups, 3);
  assert.ok(shape('embers').links >= 2);
});
