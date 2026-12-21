import test from 'node:test';
import assert from 'node:assert/strict';
import { act, createGame, legalFor, longestRun, RuleError, tradeRates, viewFor, total } from '../public/engine/game.js';
import { topologyOf } from '../public/engine/geometry.js';
import { chooseAction } from '../public/engine/bot.js';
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

test('setup goes round and back again, and the second beacon pays out', () => {
  let s = createGame({ players: seats(4), seed: 'x' });
  const order = [];
  while (s.phase === 'setup') {
    if (s.setup.vertex === null) order.push(s.current);
    s = act(s, s.current, chooseAction(viewFor(s, s.current)));
  }
  const f = order[0];
  const round = [0, 1, 2, 3].map((i) => (f + i) % 4);
  assert.deepEqual(order, [...round, ...[...round].reverse()]);
  assert.equal(s.current, f);
  assert.equal(s.phase, 'roll');
  for (const p of s.players) assert.ok(total(p.hand) >= 1 && total(p.hand) <= 3);
});

test('a refused action changes nothing', () => {
  const s = ready();
  const before = JSON.stringify(s);
  refuses(() => act(s, s.current, { type: 'beacon', at: 0 }));
  refuses(() => act(s, (s.current + 1) % 3, { type: 'end' }), /not your turn/);
  refuses(() => act(s, s.current, { type: 'constructor' }));
  refuses(() => act(s, s.current, { type: 'card', card: 'toString' }));
  refuses(() => act(s, s.current, null));
  assert.equal(JSON.stringify(s), before);
});

test('building costs cards and needs somewhere legal', () => {
  let s = ready();
  const p = s.current;
  const spot = legalFor(s, p).causeway[0];
  refuses(() => act(s, p, { type: 'causeway', at: spot }), /need 1 driftwood/);
  give(s, p, { driftwood: 1, coral: 1, basalt: 3, glowcap: 2 });
  s = act(s, p, { type: 'causeway', at: spot });
  const [v] = legalFor(s, p).lighthouse;
  s = act(s, p, { type: 'lighthouse', at: v });
  assert.equal(total(s.players[p].hand), 0);
  assert.equal(s.buildings[v].kind, 'lighthouse');
  assert.equal(viewFor(s, p).players[p].left.beacon, 4, 'the beacon piece comes back');
});

test('tiles pay one per beacon and two per lighthouse, but not under the fog', () => {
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
  s.buildings[v] = { ...b, kind: 'lighthouse' };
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
  give(s, q, { driftwood: 5, kelp: 4 });
  give(s, p, { coral: 7 });
  for (let i = 0; ; i++) {
    s.rng = i;
    const after = act(s, p, { type: 'roll' });
    if (after.dice[0] + after.dice[1] === 7) { s = after; break; }
  }
  assert.equal(s.phase, 'discard');
  assert.deepEqual(s.owes, { [q]: 4 }, 'nine cards lose four; seven cards are safe');
  refuses(() => act(s, q, { type: 'discard', cards: { driftwood: 3 } }), /exactly 4/);
  refuses(() => act(s, q, { type: 'discard', cards: { basalt: 4 } }));
  refuses(() => act(s, q, { type: 'discard', cards: { driftwood: 5, kelp: -1 } }));
  s = act(s, q, { type: 'discard', cards: { driftwood: 4 } });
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
  assert.equal(tradeRates(s, p).kelp, 4);
  const any = s.board.ports.find((h) => h.type === 'any');
  s.buildings = { [topo.edges[any.edge].a]: { p, kind: 'beacon' } };
  assert.equal(tradeRates(s, p).kelp, 3);
  const kelp = s.board.ports.find((h) => h.type === 'kelp');
  s.buildings[topo.edges[kelp.edge].b] = { p, kind: 'beacon' };
  assert.equal(tradeRates(s, p).kelp, 2);
  assert.equal(tradeRates(s, p).basalt, 3);
  give(s, p, { kelp: 2 });
  s = act(s, p, { type: 'supply', give: 'kelp', want: 'basalt' });
  assert.equal(s.players[p].hand.basalt, 1);
  assert.equal(s.players[p].hand.kelp, 0);
});

test('player trades: offer, counter, accept', () => {
  let s = ready();
  const p = s.current;
  const q = (p + 1) % 3;
  give(s, p, { kelp: 2 });
  give(s, q, { basalt: 1 });
  refuses(() => act(s, p, { type: 'offer', give: { kelp: 1 }, want: {} }));
  refuses(() => act(s, p, { type: 'offer', give: { coral: 1 }, want: { basalt: 1 } }));
  refuses(() => act(s, p, { type: 'offer', give: { kelp: 1 }, want: { kelp: 1 } }));
  s = act(s, p, { type: 'offer', give: { kelp: 1 }, want: { basalt: 1 } });
  refuses(() => act(s, p, { type: 'deal', with: q }), /not agreed/);
  refuses(() => act(s, p, { type: 'deal', with: 'constructor' }));
  s = act(s, q, { type: 'reply', answer: 'counter', give: { kelp: 2 }, want: { basalt: 1 } });
  s = act(s, p, { type: 'deal', with: q });
  assert.deepEqual([s.players[p].hand.basalt, s.players[q].hand.kelp], [1, 2]);
  assert.equal(s.trade, null);
});

test('cards wait a turn, one is played per turn, and relics stay hidden', () => {
  let s = ready();
  const p = s.current;
  give(s, p, { kelp: 1, glowcap: 1, basalt: 1 });
  s.deck.push('levy');
  s = act(s, p, { type: 'buy' });
  refuses(() => act(s, p, { type: 'card', card: 'levy', res: 'kelp' }), /next turn/);
  s.players[p].cards = [{ kind: 'levy', turn: 0 }, { kind: 'salvage', turn: 0 }, { kind: 'relic', turn: 0 }];
  give(s, (p + 1) % 3, { kelp: 2 });
  give(s, (p + 2) % 3, { kelp: 3 });
  s = act(s, p, { type: 'card', card: 'levy', res: 'kelp' });
  assert.equal(s.players[p].hand.kelp, 5);
  refuses(() => act(s, p, { type: 'card', card: 'salvage', want: { basalt: 2 } }), /one card/);
  const mine = viewFor(s, p).players[p];
  const theirs = viewFor(s, (p + 1) % 3).players[p];
  assert.equal(mine.light, theirs.light + 1);
  assert.equal(theirs.cards, undefined);
  assert.equal(theirs.hand, undefined);
});

test('causeway crew builds two free causeways, even before rolling', () => {
  let s = ready({ phase: 'roll' });
  const p = s.current;
  s.players[p].cards = [{ kind: 'crew', turn: 0 }];
  s = act(s, p, { type: 'card', card: 'crew' });
  s = act(s, p, { type: 'causeway', at: legalFor(s, p).causeway[0] });
  assert.equal(s.phase, 'crew');
  s = act(s, p, { type: 'causeway', at: legalFor(s, p).causeway[0] });
  assert.equal(s.phase, 'roll');
  assert.equal(Object.values(s.causeways).filter((o) => o === p).length, 4);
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
  s.causeways = Object.fromEntries(inner.edges.map((e) => [e, 0]));
  assert.equal(longestRun(s, 0), 6, 'a closed ring counts every side');
  const spur = topo.verts[inner.verts[0]].edges.find((e) => !inner.edges.includes(e));
  s.causeways[spur] = 0;
  assert.equal(longestRun(s, 0), 7, 'ring plus one spur');
  s.buildings[inner.verts[0]] = { p: 1, kind: 'beacon' };
  assert.equal(longestRun(s, 0), 6, 'a rival building cuts the spur off');
  delete s.causeways[spur];
  s.buildings[inner.verts[3]] = { p: 1, kind: 'beacon' };
  assert.equal(longestRun(s, 0), 3, 'two rivals cut the ring in half');
});

test('a rival building blocks building through it', () => {
  const s = ready();
  const topo = topologyOf(s.board);
  const inner = topo.tiles.find((t) => t.adj.length === 6);
  const [v0, v1] = inner.verts;
  s.buildings = { [v1]: { p: 1, kind: 'beacon' } };
  s.causeways = { [inner.edges[0]]: 0 };
  s.current = 0;
  const spots = legalFor(s, 0).causeway;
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
  s.events = [{ kind: 'steal', p: 0, from: 1, res: 'kelp', secret: [0, 1] }];
  const v = viewFor(s, 2);
  for (const k of ['rng', 'deck', 'diceDeck']) assert.equal(v[k], undefined);
  assert.equal(v.seed, null);
  assert.equal(v.events[0].res, undefined);
  assert.equal(v.events[0].secret, undefined);
  assert.equal(viewFor(s, 1).events[0].res, 'kelp');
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
