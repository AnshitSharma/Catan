import test from 'node:test';
import assert from 'node:assert/strict';
import {
  act, COSTS, createGame, isExtraTurn, legalFor, longestRun, PIECES, RESOURCES, RuleError, total, tradeRates, viewFor,
} from '../public/engine/game.js';
import { topologyOf } from '../public/engine/geometry.js';
import { chooseAction } from '../public/engine/bot.js';
import { generateBoard, MAPS } from '../public/engine/maps.js';
import { pick, randInt } from '../public/engine/rng.js';
import { seats } from './support.mjs';

/** A game just past setup, with empty hands and the given player to act. */
function ready({ players = 3, options, seed = 'rules', phase = 'main' } = {}) {
  let s = createGame({ players: seats(players), options, seed });
  while (s.phase === 'setup') s = act(s, s.current, chooseAction(viewFor(s, s.current)));
  s.players.forEach((_, p) => take(s, p));
  s.phase = phase;
  return s;
}
function take(s, p) {
  for (const r of Object.keys(s.bank)) { s.bank[r] += s.players[p].hand[r]; s.players[p].hand[r] = 0; }
}
function give(s, p, cards) {
  for (const [r, n] of Object.entries(cards)) { s.bank[r] -= n; s.players[p].hand[r] += n; }
}
const refuses = (fn, pattern) => assert.throws(fn, (e) => e instanceof RuleError && (!pattern || pattern.test(e.message)));

test('setup goes round and back again, and the second town pays out', () => {
  let s = createGame({ players: seats(4), seed: 'x' });
  const order = [];
  while (s.phase === 'setup') {
    const legal = legalFor(s, s.current);
    assert.ok(!legal.can.roll);
    if (s.setup.vertex !== null) {
      assert.deepEqual(legal.town, []);
      const edges = topologyOf(s.board).verts[s.setup.vertex].edges;
      assert.deepEqual(legal.road, edges.filter(e => s.roads[e] === undefined));
    }
    if (s.setup.vertex === null) order.push(s.current);
    s = act(s, s.current, chooseAction(viewFor(s, s.current)));
  }
  const f = order[0];
  const round = [0, 1, 2, 3].map((i) => (f + i) % 4);
  assert.deepEqual(order, [...round, ...[...round].reverse()]);
  assert.equal(s.current, f);
  assert.equal(s.phase, 'roll');
  assert.ok(legalFor(s, f).can.roll);
  assert.equal(Object.keys(s.buildings).length, 8);
  assert.equal(Object.keys(s.roads).length, 8);
  for (const p of s.players) assert.ok(total(p.hand) >= 1 && total(p.hand) <= 3);
});

test('the last public dice remain visible between turns without blocking the next roll', () => {
  let s = ready({ phase: 'roll' });
  s = act(s, s.current, { type: 'roll' });
  const dice = s.dice;
  while (s.phase !== 'main') s = act(s, s.current, chooseAction(viewFor(s, s.current)));
  s = act(s, s.current, { type: 'end' });
  assert.equal(s.dice, null);
  assert.deepEqual(viewFor(s, s.current).lastDice, dice);
  assert.deepEqual(viewFor(s, null).lastDice, dice);
  assert.ok(legalFor(s, s.current).can.roll);
});

test('a refused action changes nothing', () => {
  const s = ready();
  const before = JSON.stringify(s);
  refuses(() => act(s, s.current, { type: 'town', at: 0 }));
  refuses(() => act(s, (s.current + 1) % 3, { type: 'end' }), /not your turn/);
  refuses(() => act(s, s.current, { type: 'constructor' }));
  refuses(() => act(s, s.current, { type: 'card', card: 'toString' }));
  refuses(() => act(s, s.current, null));
  assert.equal(JSON.stringify(s), before);
});

test('building costs cards and needs somewhere legal', () => {
  let s = ready();
  const p = s.current;
  const spot = legalFor(s, p).road[0];
  refuses(() => act(s, p, { type: 'road', at: spot }), /need 1 wood/);
  give(s, p, { wood: 1, clay: 1, stone: 3, grain: 2 });
  s = act(s, p, { type: 'road', at: spot });
  const [v] = legalFor(s, p).castle;
  s = act(s, p, { type: 'castle', at: v });
  assert.equal(total(s.players[p].hand), 0);
  assert.equal(s.buildings[v].kind, 'castle');
  assert.equal(viewFor(s, p).players[p].left.town, 4, 'the town piece comes back');
});

test('tiles pay one per town and two per castle, but not under the fog', () => {
  const s = ready({ phase: 'roll' });
  const topo = topologyOf(s.board);
  const [v, b] = Object.entries(s.buildings).find(([x]) =>
    topo.verts[x].tiles.some((t) => s.board.tiles[t].num));
  const tile = topo.verts[v].tiles.find((t) => s.board.tiles[t].num);
  const { num, res } = s.board.tiles[tile];
  // Leave only this one building so the arithmetic is unambiguous.
  s.buildings = { [v]: b };
  const others = topo.verts[v].tiles.filter((t) => t !== tile && s.board.tiles[t].num === num);
  assert.equal(others.length, 0);
  const rollUntil = (state) => {
    for (let i = 0; i < 5000; i++) {
      state.rng = i;
      const after = act(state, state.current, { type: 'roll' });
      if (after.dice[0] + after.dice[1] === num) return after;
    }
    throw new Error('never rolled it');
  };
  assert.equal(rollUntil(s).players[b.p].hand[res], 1);
  s.buildings[v] = { ...b, kind: 'castle' };
  assert.equal(rollUntil(s).players[b.p].hand[res], 2);
  s.bank[res] = 1;
  assert.equal(rollUntil(s).players[b.p].hand[res], 1, 'a lone claimant takes what is left');
  s.bank[res] = 19;
  s.fog = tile;
  assert.equal(rollUntil(s).players[b.p].hand[res], 0);
});

test('a seven makes big hands discard half, then moves the fog', () => {
  let s = ready({ phase: 'roll' });
  const p = s.current;
  const q = (p + 1) % 3;
  give(s, q, { wood: 5, herbs: 4 });
  give(s, p, { clay: 7 });
  for (let i = 0; ; i++) {
    s.rng = i;
    const after = act(s, p, { type: 'roll' });
    if (after.dice[0] + after.dice[1] === 7) { s = after; break; }
  }
  assert.equal(s.phase, 'discard');
  assert.deepEqual(s.owes, { [q]: 4 }, 'nine cards lose four; seven cards are safe');
  refuses(() => act(s, q, { type: 'discard', cards: { wood: 3 } }), /exactly 4/);
  refuses(() => act(s, q, { type: 'discard', cards: { stone: 4 } }));
  refuses(() => act(s, q, { type: 'discard', cards: { wood: 5, herbs: -1 } }));
  s = act(s, q, { type: 'discard', cards: { wood: 4 } });
  assert.equal(s.phase, 'fog');
  refuses(() => act(s, p, { type: 'fog', at: s.fog }));
  s = act(s, p, { type: 'fog', at: legalFor(s, p).fog[0] });
  assert.ok(['main', 'steal'].includes(s.phase));
});

test('harbours improve the supply rate', () => {
  let s = ready();
  const p = s.current;
  const topo = topologyOf(s.board);
  s.buildings = {};
  assert.equal(tradeRates(s, p).herbs, 4);
  const any = s.board.ports.find((h) => h.type === 'any');
  s.buildings = { [topo.edges[any.edge].a]: { p, kind: 'town' } };
  assert.equal(tradeRates(s, p).herbs, 3);
  const herbs = s.board.ports.find((h) => h.type === 'herbs');
  s.buildings[topo.edges[herbs.edge].b] = { p, kind: 'town' };
  assert.equal(tradeRates(s, p).herbs, 2);
  assert.equal(tradeRates(s, p).stone, 3);
  give(s, p, { herbs: 2 });
  s = act(s, p, { type: 'supply', give: 'herbs', want: 'stone' });
  assert.equal(s.players[p].hand.stone, 1);
  assert.equal(s.players[p].hand.herbs, 0);
});

test('player trades: offer, counter, accept', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  give(s, p, { herbs: 2 });
  give(s, q, { stone: 1 });
  refuses(() => act(s, p, { type: 'offer', give: { herbs: 1 }, want: {} }));
  refuses(() => act(s, p, { type: 'offer', give: { clay: 1 }, want: { stone: 1 } }));
  refuses(() => act(s, p, { type: 'offer', give: { herbs: 1 }, want: { herbs: 1 } }));
  s = act(s, p, { type: 'offer', give: { herbs: 1 }, want: { stone: 1 } });
  refuses(() => act(s, p, { type: 'deal', with: q }), /not agreed/);
  refuses(() => act(s, p, { type: 'deal', with: 'constructor' }));
  s = act(s, q, { type: 'reply', answer: 'counter', give: { herbs: 2 }, want: { stone: 1 } });
  s = act(s, p, { type: 'deal', with: q });
  assert.deepEqual([s.players[p].hand.stone, s.players[q].hand.herbs], [1, 2]);
  assert.equal(s.trade, null);
});

test('cards wait a turn, one is played per turn, and relics stay hidden', () => {
  let s = ready();
  const p = s.current;
  give(s, p, { herbs: 1, grain: 1, stone: 1 });
  s.deck.push('levy');
  s = act(s, p, { type: 'buy' });
  refuses(() => act(s, p, { type: 'card', card: 'levy', res: 'herbs' }), /next turn/);
  s.players[p].cards = [{ kind: 'levy', turn: 0 }, { kind: 'salvage', turn: 0 }, { kind: 'relic', turn: 0 }];
  give(s, (p + 1) % 3, { herbs: 2 });
  give(s, (p + 2) % 3, { herbs: 3 });
  s = act(s, p, { type: 'card', card: 'levy', res: 'herbs' });
  assert.equal(s.players[p].hand.herbs, 5);
  refuses(() => act(s, p, { type: 'card', card: 'salvage', want: { stone: 2 } }), /one card/);
  const mine = viewFor(s, p).players[p];
  const theirs = viewFor(s, (p + 1) % 3).players[p];
  assert.equal(mine.light, theirs.light + 1);
  assert.equal(theirs.cards, undefined);
  assert.equal(theirs.hand, undefined);
});

test('road crew builds two free roads, even before rolling', () => {
  let s = ready({ phase: 'roll' });
  const p = s.current;
  s.players[p].cards = [{ kind: 'crew', turn: 0 }];
  s = act(s, p, { type: 'card', card: 'crew' });
  s = act(s, p, { type: 'road', at: legalFor(s, p).road[0] });
  assert.equal(s.phase, 'crew');
  s = act(s, p, { type: 'road', at: legalFor(s, p).road[0] });
  assert.equal(s.phase, 'roll');
  assert.equal(Object.values(s.roads).filter((o) => o === p).length, 4);
});

test('three wardens earn the title, and only a bigger force takes it', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  s.players[p].wardens = 2;
  s.players[p].cards = [{ kind: 'warden', turn: 0 }];
  s = act(s, p, { type: 'card', card: 'warden' });
  assert.deepEqual(s.wardens, { p, count: 3 });
  s.phase = 'main'; s.resume = null; s.current = q; s.cardPlayed = false;
  s.players[q].wardens = 2;
  s.players[q].cards = [{ kind: 'warden', turn: 0 }, { kind: 'warden', turn: 0 }];
  s = act(s, q, { type: 'card', card: 'warden' });
  assert.equal(s.wardens.p, p, 'a tie does not take it');
  s.phase = 'main'; s.resume = null; s.cardPlayed = false;
  s = act(s, q, { type: 'card', card: 'warden' });
  assert.equal(s.wardens.p, q);
});

test('longest run handles loops, forks and rival buildings', () => {
  const s = ready();
  const topo = topologyOf(s.board);
  const inner = topo.tiles.find((t) => t.adj.length === 6);
  s.buildings = {};
  s.roads = Object.fromEntries(inner.edges.map((e) => [e, 0]));
  assert.equal(longestRun(s, 0), 6, 'a closed ring counts every side');
  const spur = topo.verts[inner.verts[0]].edges.find((e) => !inner.edges.includes(e));
  s.roads[spur] = 0;
  assert.equal(longestRun(s, 0), 7, 'ring plus one spur');
  s.buildings[inner.verts[0]] = { p: 1, kind: 'town' };
  assert.equal(longestRun(s, 0), 6, 'a rival building cuts the spur off');
  delete s.roads[spur];
  s.buildings[inner.verts[3]] = { p: 1, kind: 'town' };
  assert.equal(longestRun(s, 0), 3, 'two rivals cut the ring in half');
});

test('a rival building blocks building through it', () => {
  const s = ready();
  const topo = topologyOf(s.board);
  const inner = topo.tiles.find((t) => t.adj.length === 6);
  const [v0, v1] = inner.verts;
  s.buildings = { [v1]: { p: 1, kind: 'town' } };
  s.roads = { [inner.edges[0]]: 0 };
  s.current = 0;
  const spots = legalFor(s, 0).road;
  assert.ok(topo.verts[v0].edges.filter((e) => e !== inner.edges[0]).every((e) => spots.includes(e)));
  assert.ok(topo.verts[v1].edges.every((e) => !spots.includes(e)));
});

test('winning needs the target on your own turn', () => {
  let s = ready({ options: { target: 6 } });
  const p = s.current;
  const q = (p + 1) % 3;
  s.players[q].cards = Array(6).fill({ kind: 'relic', turn: 0 });
  s = act(s, p, { type: 'end' });
  assert.equal(s.phase, 'over', 'they win as soon as their turn starts');
  assert.equal(s.winner, q);
});

test('views never leak secrets', () => {
  const s = ready({ options: { uncharted: true } });
  s.players[1].cards = [{ kind: 'relic', turn: 0 }];
  s.events = [{ kind: 'steal', p: 0, from: 1, res: 'herbs', secret: [0, 1] }];
  const v = viewFor(s, 2);
  for (const k of ['rng', 'deck', 'diceDeck']) assert.equal(v[k], undefined);
  assert.equal(v.seed, null);
  assert.equal(v.events[0].res, undefined);
  assert.equal(v.events[0].secret, undefined);
  assert.equal(viewFor(s, 1).events[0].res, 'herbs');
  assert.ok(v.board.tiles.some((t) => t.hidden));
  for (const t of v.board.tiles) if (t.hidden) assert.deepEqual(t, { hidden: true, res: null, num: 0 });
});

test('gentle fog leaves players on two light alone', () => {
  const s = ready({ options: { gentleFog: true }, phase: 'fog' });
  const topo = topologyOf(s.board);
  for (const t of legalFor(s, s.current).fog) {
    for (const v of topo.tiles[t].verts) assert.ok(!s.buildings[v] || s.buildings[v].p === s.current);
  }
});

// ---------------------------------------------------------------- limits and finer points

const RICH = { wood: 6, clay: 6, herbs: 6, grain: 6, stone: 6 };
const sum = (dice) => dice[0] + dice[1];
/** Roll with whatever luck gives this number. */
function rollOf(s, number) {
  for (let i = 0; i < 5000; i++) {
    const after = act({ ...s, rng: i }, s.current, { type: 'roll' });
    if (sum(after.dice) === number) return after;
  }
  throw new Error(`never rolled ${number}`);
}
/** Corners far enough apart to all hold buildings. */
function apart(topo, n) {
  const out = [];
  for (const v of topo.verts) {
    if (out.length < n && !out.includes(v.id) && v.adj.every((x) => !out.includes(x))) out.push(v.id);
  }
  assert.equal(out.length, n);
  return out;
}
const clear = (s) => { s.buildings = {}; s.roads = {}; s.longest = { p: null, length: 0 }; };
/** An inland tile's six edges and corners, in order: edge i joins corner i to corner i + 1. */
const ringOf = (topo) => topo.tiles.find((t) => t.adj.length === 6);
/** `n` edges end to end, starting from corner `from` and keeping off the corners in `avoid`. */
function chain(topo, from, n, avoid = new Set()) {
  const walk = (v, edges, seen) => {
    if (edges.length === n) return edges;
    for (const e of topo.verts[v].edges) {
      const w = topo.edges[e].a === v ? topo.edges[e].b : topo.edges[e].a;
      if (seen.has(w) || avoid.has(w)) continue;
      const found = walk(w, [...edges, e], new Set([...seen, w]));
      if (found) return found;
    }
    return null;
  };
  return walk(from, [], new Set([from]));
}
const cornersOf = (topo, edges) => new Set(edges.flatMap((e) => [topo.edges[e].a, topo.edges[e].b]));

test('prices, pieces, supply and deck are the standard ones', () => {
  assert.deepEqual(COSTS, {
    road: { wood: 1, clay: 1 },
    town: { wood: 1, clay: 1, herbs: 1, grain: 1 },
    castle: { stone: 3, grain: 2 },
    card: { herbs: 1, grain: 1, stone: 1 },
  });
  assert.deepEqual(PIECES, { road: 15, town: 5, castle: 4 });
  for (const players of [3, 4, 5, 6]) {
    const s = createGame({ players: seats(players), seed: players });
    const big = players > 4;
    for (const r of RESOURCES) assert.equal(s.bank[r], big ? 24 : 19);
    const deck = {};
    for (const k of s.deck) deck[k] = (deck[k] || 0) + 1;
    assert.deepEqual(deck, big
      ? { warden: 20, relic: 5, crew: 3, salvage: 3, levy: 3 }
      : { warden: 14, relic: 5, crew: 2, salvage: 2, levy: 2 });
    assert.equal(s.options.target, 10);
  }
});

test('the round island has the standard tiles, numbers and harbours', () => {
  const tally = (list) => list.reduce((n, x) => ({ ...n, [x]: (n[x] || 0) + 1 }), {});
  const { board, fog } = createGame({ players: seats(4), seed: 'isle' });
  assert.deepEqual(tally(board.tiles.map((t) => t.res)), { wood: 4, herbs: 4, grain: 4, clay: 3, stone: 3, barren: 1 });
  assert.deepEqual(tally(board.tiles.map((t) => t.num)), {
    0: 1, 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1,
  });
  assert.deepEqual(tally(board.ports.map((h) => h.type)), { any: 4, wood: 1, clay: 1, herbs: 1, grain: 1, stone: 1 });
  assert.equal(board.tiles[fog].res, 'barren');
});

test('6s and 8s never touch on a balanced board, at any table size', () => {
  for (const { id } of MAPS) {
    for (const players of [4, 6]) {
      for (let i = 0; i < 40; i++) {
        const b = generateBoard({ map: id }, `apart${i}`, players);
        const hot = (t) => [6, 8].includes(b.tiles[t].num);
        for (const t of topologyOf(b).tiles) assert.ok(!hot(t.id) || !t.adj.some(hot), `${id}, ${players} players, board ${i}`);
      }
    }
  }
});

test('the second town pays one card for each tile beside it, and its road must touch it', () => {
  let s = createGame({ players: seats(3), seed: 'second' });
  const topo = topologyOf(s.board);
  while (s.phase === 'setup') {
    const p = s.current;
    if (s.setup.vertex === null) {
      const taken = Object.keys(s.buildings).map(Number);
      if (taken.length) {
        refuses(() => act(s, p, { type: 'town', at: taken[0] }));
        refuses(() => act(s, p, { type: 'town', at: topo.verts[taken[0]].adj[0] }), /cannot build a town/);
      }
      const { at } = chooseAction(viewFor(s, p));
      const second = taken.length >= 3;
      s = act(s, p, { type: 'town', at });
      const due = Object.fromEntries(RESOURCES.map((r) => [r, 0]));
      if (second) for (const t of topo.verts[at].tiles) if (s.board.tiles[t].num) due[s.board.tiles[t].res]++;
      assert.deepEqual(s.players[p].hand, due);
    } else {
      const v = s.setup.vertex;
      const far = topo.edges.find((e) => e.a !== v && e.b !== v && s.roads[e.id] === undefined);
      refuses(() => act(s, p, { type: 'road', at: far.id }), /town you just placed/);
      s = act(s, p, { type: 'road', at: legalFor(s, p).road[0] });
    }
  }
});

test('nothing but a card may come before the roll, and there is one roll a turn', () => {
  let s = ready({ phase: 'roll' });
  const p = s.current;
  give(s, p, RICH);
  const spot = topologyOf(s.board).edges.findIndex((e) => s.roads[e.id] === undefined);
  for (const a of [
    { type: 'road', at: spot }, { type: 'town', at: 0 }, { type: 'castle', at: +Object.keys(s.buildings)[0] },
    { type: 'buy' }, { type: 'supply', give: 'wood', want: 'clay' },
    { type: 'offer', give: { wood: 1 }, want: { clay: 1 } }, { type: 'end' },
  ]) refuses(() => act(s, p, a));
  s = rollOf(s, 12);
  refuses(() => act(s, p, { type: 'roll' }), /already rolled/);
  // Trading and building may then be mixed in any order.
  s = act(s, p, { type: 'supply', give: 'wood', want: 'clay' });
  s = act(s, p, { type: 'buy' });
  s = act(s, p, { type: 'supply', give: 'herbs', want: 'stone' });
  s = act(s, p, { type: 'buy' });
  assert.equal(s.phase, 'main');
});

test('five towns is the limit until one becomes a castle', () => {
  let s = ready();
  const p = s.current;
  const topo = topologyOf(s.board);
  clear(s);
  const spots = apart(topo, 6);
  for (const v of spots.slice(0, 5)) s.buildings[v] = { p, kind: 'town' };
  s.roads[topo.verts[spots[5]].edges[0]] = p;
  give(s, p, RICH);
  assert.equal(viewFor(s, p).players[p].left.town, 0);
  assert.deepEqual(legalFor(s, p).town, []);
  refuses(() => act(s, p, { type: 'town', at: spots[5] }), /cannot build a town/);
  s = act(s, p, { type: 'castle', at: spots[0] });
  assert.deepEqual(viewFor(s, p).players[p].left, { road: 14, town: 1, castle: 3 });
  s = act(s, p, { type: 'town', at: spots[5] });
  assert.equal(s.buildings[spots[5]].kind, 'town');
});

test('four castles is the limit, and a castle only ever replaces your own town', () => {
  const s = ready();
  const p = s.current;
  const topo = topologyOf(s.board);
  clear(s);
  const spots = apart(topo, 7);
  for (const v of spots.slice(0, 3)) s.buildings[v] = { p, kind: 'castle' };
  s.buildings[spots[3]] = { p, kind: 'town' };
  s.buildings[spots[4]] = { p, kind: 'town' };
  s.buildings[spots[5]] = { p: (p + 1) % 3, kind: 'town' };
  give(s, p, RICH);
  refuses(() => act(s, p, { type: 'castle', at: spots[0] }));
  refuses(() => act(s, p, { type: 'castle', at: spots[5] }));
  refuses(() => act(s, p, { type: 'castle', at: spots[6] }));
  const full = act(s, p, { type: 'castle', at: spots[3] });
  give(full, p, { stone: 3 });
  assert.deepEqual(legalFor(full, p).castle, []);
  refuses(() => act(full, p, { type: 'castle', at: spots[4] }));
});

test('fifteen roads is the limit, for road crews too', () => {
  let s = ready();
  const p = s.current;
  const topo = topologyOf(s.board);
  clear(s);
  topo.edges.slice(0, 14).forEach((e) => { s.roads[e.id] = p; });
  s.players[p].cards = [{ kind: 'crew', turn: 0 }];
  s = act(s, p, { type: 'card', card: 'crew' });
  s = act(s, p, { type: 'road', at: legalFor(s, p).road[0] });
  assert.equal(s.phase, 'main', 'only one road was left to lay');
  give(s, p, RICH);
  assert.equal(viewFor(s, p).players[p].left.road, 0);
  assert.deepEqual(legalFor(s, p).road, []);
  const open = topo.edges.find((e) => s.roads[e.id] === undefined
    && [e.a, e.b].some((v) => topo.verts[v].edges.some((x) => s.roads[x] === p)));
  refuses(() => act(s, p, { type: 'road', at: open.id }), /cannot build a road/);
  s.cardPlayed = false;
  s.players[p].cards = [{ kind: 'crew', turn: 0 }];
  refuses(() => act(s, p, { type: 'card', card: 'crew' }), /nowhere/);
});

test('towns keep two edges apart and need your own road', () => {
  const s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  const topo = topologyOf(s.board);
  clear(s);
  const { verts, edges } = ringOf(topo);
  s.buildings[verts[0]] = { p: q, kind: 'castle' };
  s.roads[edges[1]] = p; // corners 1 and 2
  s.roads[edges[3]] = q; // corners 3 and 4
  give(s, p, RICH);
  refuses(() => act(s, p, { type: 'town', at: verts[0] }));
  refuses(() => act(s, p, { type: 'town', at: verts[1] }), /cannot build a town/);
  refuses(() => act(s, p, { type: 'town', at: verts[4] }), /cannot build a town/);
  assert.deepEqual(legalFor(s, p).town, [verts[2]]);
  assert.ok(!legalFor(s, p).road.includes(edges[3]), 'one road to an edge');
  assert.equal(act(s, p, { type: 'town', at: verts[2] }).buildings[verts[2]].p, p);
});

test('when the supply runs short nobody is paid, unless only one player was due', () => {
  const s = ready({ phase: 'roll' });
  const topo = topologyOf(s.board);
  clear(s);
  const t = s.board.tiles.findIndex((x) => x.num === 6);
  const { res } = s.board.tiles[t];
  const { verts } = topo.tiles[t];
  const other = s.board.tiles.findIndex((x, i) => x.num === 6 && i !== t);
  s.board.tiles[other].res = RESOURCES.find((r) => r !== res);
  const second = s.board.tiles[other].res;
  s.buildings[verts[0]] = { p: 0, kind: 'castle' };
  s.buildings[verts[2]] = { p: 1, kind: 'town' };
  s.buildings[topo.tiles[other].verts.find((v) => !verts.includes(v)
    && topo.verts[v].adj.every((n) => !s.buildings[n]))] = { p: 2, kind: 'town' };
  s.bank[res] = 3;
  let after = rollOf(s, 6);
  assert.deepEqual([0, 1].map((p) => after.players[p].hand[res]), [2, 1], 'exactly enough');
  assert.equal(after.bank[res], 0);
  s.bank[res] = 2;
  after = rollOf(s, 6);
  assert.deepEqual([0, 1].map((p) => after.players[p].hand[res]), [0, 0], 'two claimants, too few cards');
  assert.equal(after.bank[res], 2);
  assert.equal(after.players[2].hand[second], 1, 'other resources are still paid');
  s.buildings[verts[2]] = { p: 0, kind: 'town' };
  after = rollOf(s, 6);
  assert.equal(after.players[0].hand[res], 2, 'one claimant with two buildings takes what is left');
  assert.equal(after.bank[res], 0);
});

test('cards: any number bought, none from an empty deck, and playable a turn later before the roll', () => {
  let s = ready();
  const p = s.current;
  give(s, p, { herbs: 3, grain: 3, stone: 3 });
  s.deck = ['salvage', 'salvage'];
  s = act(s, p, { type: 'buy' });
  s = act(s, p, { type: 'buy' });
  assert.equal(legalFor(s, p).can.buy, false);
  refuses(() => act(s, p, { type: 'buy' }), /no cards left/);
  assert.deepEqual(legalFor(s, p).cards, []);
  s = act(s, p, { type: 'end' });
  refuses(() => act(s, p, { type: 'card', card: 'salvage', want: { wood: 2 } }), /not your turn/);
  s.current = p;
  s = act(s, p, { type: 'card', card: 'salvage', want: { wood: 2 } });
  assert.equal(s.phase, 'roll', 'the dice are still to come');
  assert.equal(s.players[p].hand.wood, 2);
  s = rollOf(s, 12);
  refuses(() => act(s, p, { type: 'card', card: 'salvage', want: { wood: 2 } }), /one card/);
  assert.equal(s.deck.length, 0, 'played cards do not go back');
});

test('salvage takes exactly two cards that the supply really has', () => {
  const s = ready();
  const p = s.current;
  s.players[p].cards = [{ kind: 'salvage', turn: 0 }];
  s.bank.stone = 1;
  const play = (want) => act(s, p, { type: 'card', card: 'salvage', want });
  refuses(() => play({ wood: 1 }), /two/);
  refuses(() => play({ wood: 3 }), /two/);
  refuses(() => play({ stone: 2 }), /does not have/);
  assert.equal(total(play({ stone: 1, wood: 1 }).players[p].hand), 2);
});

test('a relic bought this turn can win this turn', () => {
  let s = ready();
  const p = s.current;
  s.players[p].cards = Array(7).fill({ kind: 'relic', turn: 0 });
  give(s, p, { herbs: 1, grain: 1, stone: 1 });
  s.deck.push('relic');
  s = act(s, p, { type: 'buy' });
  assert.equal(s.phase, 'over', 'two towns and eight relics make ten');
  assert.equal(s.winner, p);
});

test('ten points during a rival turn only count once your own begins', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  s.players[q].cards = Array(8).fill({ kind: 'relic', turn: 0 });
  give(s, p, { herbs: 1, grain: 1, stone: 1 });
  s = act(s, p, { type: 'buy' });
  assert.equal(s.phase, 'main', 'two towns and eight relics make ten, but it is not their turn');
  s = act(s, p, { type: 'end' });
  assert.deepEqual([s.phase, s.winner, s.dice], ['over', q, null], 'no roll needed');
});

test('the fog must move, may go to the salt flats, and takes one card from a neighbour there', () => {
  let s = ready({ phase: 'roll' });
  const p = s.current;
  const [q, r] = [(p + 1) % 3, (p + 2) % 3];
  const topo = topologyOf(s.board);
  clear(s);
  const flats = s.fog;
  const { verts } = topo.tiles[flats];
  s.fog = topo.tiles[flats].adj[0];
  s.buildings[verts[0]] = { p: q, kind: 'town' };
  s.buildings[verts[2]] = { p: r, kind: 'castle' };
  s.buildings[verts[4]] = { p, kind: 'town' };
  give(s, q, { wood: 4, clay: 4, herbs: 1 });
  give(s, r, { stone: 1 });
  s.players[p].cards = [{ kind: 'warden', turn: 0 }];
  s = act(s, p, { type: 'card', card: 'warden' });
  assert.equal(s.phase, 'fog');
  assert.deepEqual(s.owes, {}, 'only a seven makes anyone discard');
  assert.equal(legalFor(s, p).fog.length, topo.tiles.length - 1, 'anywhere but where it is');
  refuses(() => act(s, p, { type: 'fog', at: s.fog }));
  refuses(() => act(s, p, { type: 'roll' }));
  s = act(s, p, { type: 'fog', at: flats });
  assert.deepEqual(new Set(legalFor(s, p).victims), new Set([q, r]));
  refuses(() => act(s, p, { type: 'steal', from: p }));
  const taken = new Set();
  for (let i = 0; i < 60; i++) {
    const after = act({ ...s, rng: i * 7919 }, p, { type: 'steal', from: q });
    assert.equal(total(after.players[p].hand), 1);
    assert.equal(total(after.players[q].hand), 8);
    assert.equal(after.phase, 'roll', 'the turn carries on to the dice');
    taken.add(RESOURCES.find((x) => after.players[p].hand[x]));
  }
  assert.deepEqual(taken, new Set(['wood', 'clay', 'herbs']), 'the card is picked at random');
});

test('a tie never takes Trailblazer, and five roads are needed', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  const topo = topologyOf(s.board);
  clear(s);
  const mine = chain(topo, ringOf(topo).verts[0], 5);
  const theirs = chain(topo, topo.verts.length - 1, 5, cornersOf(topo, mine));
  mine.slice(0, 4).forEach((e) => { s.roads[e] = p; });
  theirs.forEach((e) => { s.roads[e] = q; });
  s.longest = { p: q, length: 5 };
  give(s, p, { wood: 2, clay: 2 });
  s = act(s, p, { type: 'road', at: mine[4] });
  assert.deepEqual(s.longest, { p: q, length: 5 }, 'equal is not longer');
  const next = legalFor(s, p).road.find((e) => longestRun({ ...s, roads: { ...s.roads, [e]: p } }, p) === 6);
  s = act(s, p, { type: 'road', at: next });
  assert.deepEqual(s.longest, { p, length: 6 });
  clear(s);
  mine.slice(0, 3).forEach((e) => { s.roads[e] = p; });
  give(s, p, { wood: 2, clay: 2 });
  s = act(s, p, { type: 'road', at: mine[3] });
  assert.equal(s.longest.p, null, 'four is too few');
  s = act(s, p, { type: 'road', at: mine[4] });
  assert.equal(s.longest.p, p);
});

/** Player 1 holds the title with `held` roads; player 0 is about to cut them after `cut`. */
function aboutToCut(held, cut, rivals) {
  const s = ready();
  const topo = topologyOf(s.board);
  clear(s);
  s.current = 0;
  const middle = ringOf(topo).verts[0];
  // The cut corner needs a road of player 0 beside it, so leave one of its edges free for that.
  const [left, right, spare] = topo.verts[middle].edges;
  const across = (e) => (topo.edges[e].a === middle ? topo.edges[e].b : topo.edges[e].a);
  const banned = new Set([middle, across(spare)]);
  const one = [left, ...(chain(topo, across(left), cut - 1, new Set([...banned, across(right)])))];
  const two = [right, ...(chain(topo, across(right), held - cut - 1, new Set([...banned, ...cornersOf(topo, one)])))];
  [...one, ...two].forEach((e) => { s.roads[e] = 1; });
  s.roads[spare] = 0;
  let used = new Set([...cornersOf(topo, [...one, ...two]), middle, across(spare)]);
  rivals.forEach(([p, n]) => {
    const run = topo.verts.filter((v) => !used.has(v.id)).map((v) => chain(topo, v.id, n, used)).find(Boolean);
    assert.ok(run, 'room for the rival road');
    run.forEach((e) => { s.roads[e] = p; });
    used = new Set([...used, ...cornersOf(topo, run)]);
  });
  s.longest = { p: 1, length: held };
  assert.equal(longestRun(s, 1), held);
  give(s, 0, { wood: 3, clay: 3, herbs: 1, grain: 1 });
  return { before: s, after: act(s, 0, { type: 'town', at: middle }) };
}

test('a building that cuts the longest road can move or shelve Trailblazer', () => {
  // The holder falls to 3 and one rival has the longest road left.
  assert.deepEqual(aboutToCut(6, 3, [[2, 5]]).after.longest, { p: 2, length: 5 });
  // The holder falls to 5 and is level with a rival, so keeps it.
  assert.deepEqual(aboutToCut(7, 2, [[2, 5]]).after.longest, { p: 1, length: 5 });
  // Nobody has five.
  assert.deepEqual(aboutToCut(6, 3, [[2, 4]]).after.longest, { p: null, length: 0 });
});

test('Trailblazer is set aside when others tie after a cut, until one leads', () => {
  let { after: s } = aboutToCut(6, 3, [[0, 5], [2, 5]]);
  assert.deepEqual(s.longest, { p: null, length: 0 }, 'two others are level');
  const longer = legalFor(s, 0).road.find((e) => longestRun({ ...s, roads: { ...s.roads, [e]: 0 } }, 0) === 6);
  s = act(s, 0, { type: 'road', at: longer });
  assert.deepEqual(s.longest, { p: 0, length: 6 });
});

test('longest run matches a count of every possible route', () => {
  // A set of roads is one route when it is joined up and at most two of its ends are odd,
  // treating a corner with a rival building as a separate dead end for each road.
  const s = ready();
  const topo = topologyOf(s.board);
  const isRoute = (edges) => {
    const degree = new Map();
    const root = new Map();
    const find = (x) => (root.get(x) === x ? x : find(root.get(x)));
    for (const e of edges) {
      const [a, b] = [topo.edges[e].a, topo.edges[e].b].map((v) => (s.buildings[v]?.p === 1 ? `${v}/${e}` : `${v}`));
      for (const x of [a, b]) { degree.set(x, (degree.get(x) || 0) + 1); if (!root.has(x)) root.set(x, x); }
      root.set(find(a), find(b));
    }
    return new Set([...root.keys()].map(find)).size === 1 && [...degree.values()].filter((d) => d % 2).length <= 2;
  };
  const luck = { rng: 4 };
  for (let round = 0; round < 40; round++) {
    clear(s);
    const mine = [...ringOf(topo).edges.slice(0, 2 + randInt(luck, 5))];
    while (mine.length < 10) {
      const near = topo.edges.filter((e) => !mine.includes(e.id)
        && [e.a, e.b].some((v) => topo.verts[v].edges.some((x) => mine.includes(x))));
      mine.push(pick(luck, near).id);
    }
    mine.forEach((e) => { s.roads[e] = 0; });
    const corners = [...cornersOf(topo, mine)];
    for (let i = 0; i < 3; i++) {
      const v = pick(luck, corners);
      if (topo.verts[v].adj.every((n) => !s.buildings[n])) s.buildings[v] = { p: i ? 1 : 0, kind: 'town' };
    }
    let best = 0;
    for (let set = 1; set < 1 << mine.length; set++) {
      const chosen = mine.filter((_, i) => set & (1 << i));
      if (chosen.length > best && isRoute(chosen)) best = chosen.length;
    }
    assert.equal(longestRun(s, 0), best, `round ${round}`);
  }
});

test('only the player whose turn it is trades, and never for nothing or like for like', () => {
  let s = ready();
  const p = s.current;
  const [q, r] = [(p + 1) % 3, (p + 2) % 3];
  for (const i of [p, q, r]) give(s, i, { wood: 3, stone: 3 });
  refuses(() => act(s, q, { type: 'offer', give: { wood: 1 }, want: { stone: 1 } }), /not your turn/);
  refuses(() => act(s, q, { type: 'supply', give: 'wood', want: 'clay' }), /not your turn/);
  refuses(() => act(s, p, { type: 'offer', give: { wood: 1 }, want: {} }), /Both sides/);
  refuses(() => act(s, p, { type: 'offer', give: {}, want: { wood: 1 } }), /Both sides/);
  refuses(() => act(s, p, { type: 'offer', give: { stone: 3 }, want: { stone: 1 } }), /for itself/);
  refuses(() => act(s, p, { type: 'offer', give: { stone: 1, wood: 1 }, want: { stone: 1 } }), /for itself/);
  s = act(s, p, { type: 'offer', give: { wood: 1 }, want: { stone: 1 } });
  refuses(() => act(s, q, { type: 'reply', answer: 'counter', give: { wood: 1 }, want: {} }), /Both sides/);
  s = act(s, q, { type: 'reply', answer: 'yes' });
  refuses(() => act(s, r, { type: 'deal', with: q }), /not your turn/);
  s = act(s, p, { type: 'deal', with: q });
  assert.deepEqual([s.players[p].hand.stone, s.players[q].hand.wood], [4, 4]);
});

test('supply trades: four to one, never like for like or for something it has run out of', () => {
  const s = ready();
  const p = s.current;
  clear(s);
  give(s, p, { wood: 4, clay: 3 });
  refuses(() => act(s, p, { type: 'supply', give: 'clay', want: 'wood' }), /need 4 brick/);
  refuses(() => act(s, p, { type: 'supply', give: 'wood', want: 'wood' }), /different/);
  const after = act(s, p, { type: 'supply', give: 'wood', want: 'clay' });
  assert.deepEqual([after.players[p].hand.wood, after.players[p].hand.clay], [0, 4]);
  s.bank.stone = 0;
  refuses(() => act(s, p, { type: 'supply', give: 'wood', want: 'stone' }), /out of stone/);
});

test('a harbour works the moment you build on it, even in fog, and only for its owner', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  const topo = topologyOf(s.board);
  clear(s);
  const { edge } = s.board.ports.find((h) => h.type === 'clay');
  const { a, tiles } = topo.edges[edge];
  s.roads[edge] = p;
  [s.fog] = tiles;
  give(s, p, { wood: 1, clay: 3, herbs: 1, grain: 1 });
  refuses(() => act(s, p, { type: 'supply', give: 'clay', want: 'stone' }), /need 4 brick/);
  s = act(s, p, { type: 'town', at: a });
  s = act(s, p, { type: 'supply', give: 'clay', want: 'stone' });
  assert.deepEqual([s.players[p].hand.clay, s.players[p].hand.stone], [0, 1]);
  assert.equal(tradeRates(s, p).wood, 4, 'a clay harbour helps with clay alone');
  assert.equal(tradeRates(s, q).clay, 4);
});

// ---------------------------------------------------------------- five and six players: the extra building turn

test('with five or six players the third player to the left acts before the dice move on', () => {
  for (const players of [5, 6]) {
    let s = ready({ players });
    const lead = s.current;
    const extra = (lead + 3) % players;
    const { turn } = s;
    give(s, extra, { wood: 1, clay: 1 });
    refuses(() => act(s, extra, { type: 'end' }), /not your turn/);
    s = act(s, lead, { type: 'end' });
    assert.deepEqual([s.current, s.lead, s.phase, s.turn], [extra, lead, 'main', turn]);
    assert.ok(isExtraTurn(s));
    refuses(() => act(s, extra, { type: 'roll' }));
    refuses(() => act(s, lead, { type: 'end' }), /not your turn/);
    s = act(s, extra, { type: 'road', at: legalFor(s, extra).road[0] });
    s = act(s, extra, { type: 'end' });
    assert.deepEqual([s.current, s.lead, s.phase, s.turn], [(lead + 1) % players, null, 'roll', turn + 1]);
  }
});

test('up to four players there is no extra building turn', () => {
  for (const players of [2, 3, 4]) {
    let s = ready({ players });
    const p = s.current;
    s.players.forEach((_, i) => give(s, i, { wood: 1 }));
    s = act(s, p, { type: 'end' });
    assert.deepEqual([s.current, s.phase, isExtraTurn(s)], [(p + 1) % players, 'roll', false]);
  }
});

test('an extra turn allows supply trades but no offers to players', () => {
  let s = ready({ players: 6 });
  const lead = s.current;
  const extra = (lead + 3) % 6;
  assert.equal(legalFor(s, lead).can.offer, true);
  give(s, extra, { wood: 4 });
  give(s, lead, { clay: 1 });
  s = act(s, lead, { type: 'end' });
  const { can, rates } = legalFor(s, extra);
  assert.deepEqual([can.trade, can.offer, can.roll], [true, false, false]);
  refuses(() => act(s, extra, { type: 'offer', give: { wood: 1 }, want: { clay: 1 } }), /only trade with the bank/);
  s = act(s, extra, { type: 'supply', give: 'wood', want: 'stone' });
  assert.equal(s.players[extra].hand.wood, 4 - rates.wood);
  assert.equal(s.players[extra].hand.stone, 1);
});

test('each half of a paired turn may play one card, but not one bought in it', () => {
  let s = ready({ players: 5 });
  const lead = s.current;
  const extra = (lead + 3) % 5;
  const old = { turn: s.turn - 1 };
  s.players[lead].cards = [{ kind: 'salvage', ...old }];
  s.players[extra].cards = [{ kind: 'salvage', ...old }, { kind: 'levy', ...old }];
  s = act(s, lead, { type: 'card', card: 'salvage', want: { wood: 2 } });
  s = act(s, lead, { type: 'end' });
  s = act(s, extra, { type: 'card', card: 'salvage', want: { clay: 2 } });
  refuses(() => act(s, extra, { type: 'card', card: 'levy', res: 'wood' }), /one card each turn/);

  let b = ready({ players: 5 });
  give(b, extra, { herbs: 1, grain: 1, stone: 1 });
  b.deck.push('salvage');
  b = act(b, b.current, { type: 'end' });
  b = act(b, extra, { type: 'buy' });
  refuses(() => act(b, extra, { type: 'card', card: 'salvage', want: { clay: 2 } }), /next turn/);
  b = act(b, extra, { type: 'end' });
  while (b.current !== extra) { b.phase = 'main'; b = act(b, b.current, { type: 'end' }); }
  b.phase = 'main';
  b = act(b, extra, { type: 'card', card: 'salvage', want: { clay: 2 } });
  assert.equal(b.players[extra].hand.clay, 2);
});

test('the extra turn can win the game, and comes too late if the turn before it won', () => {
  let s = ready({ players: 6, options: { target: 6 } });
  const lead = s.current;
  const extra = (lead + 3) % 6;
  give(s, extra, { herbs: 1, grain: 1, stone: 1 });
  s.players[extra].cards = Array.from({ length: 3 }, () => ({ kind: 'relic', turn: 0 }));
  s.deck.push('relic');
  const won = act(act(s, lead, { type: 'end' }), extra, { type: 'buy' });
  assert.deepEqual([won.phase, won.winner], ['over', extra]);

  s.players[lead].cards = Array.from({ length: 3 }, () => ({ kind: 'relic', turn: 0 }));
  give(s, lead, { herbs: 1, grain: 1, stone: 1 });
  const first = act(s, lead, { type: 'buy' });
  assert.deepEqual([first.phase, first.winner], ['over', lead]);
});

test('someone holding no cards at all is passed over, unless they have already won', () => {
  const s = ready({ players: 6, options: { target: 6 } });
  const lead = s.current;
  const extra = (lead + 3) % 6;
  const passed = act(s, lead, { type: 'end' });
  assert.deepEqual([passed.current, passed.phase, isExtraTurn(passed)], [(lead + 1) % 6, 'roll', false]);
  s.longest = { p: extra, length: 5 };
  s.wardens = { p: extra, count: 3 };
  const won = act(s, lead, { type: 'end' });
  assert.deepEqual([won.phase, won.winner], ['over', extra]);
});
