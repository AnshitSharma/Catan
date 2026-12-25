// Computer players. A bot only ever sees `viewFor` its own seat, so it cannot peek.

import { topologyOf } from './geometry.js';
import { PIPS, RESOURCES } from './maps.js';
import { COSTS, total } from './game.js';

const VALUE = { wood: 1, clay: 1.05, herbs: 0.9, grain: 1.15, stone: 1.1 };
const HIDDEN_PIPS = 2.6;

const jitter = (n) => Math.random() * n;
const best = (list, score) => {
  let top = null;
  let topScore = -Infinity;
  for (const item of list) {
    const n = score(item);
    if (n > topScore) { top = item; topScore = n; }
  }
  return top;
};

/** Expected yield per resource from a player's buildings. */
function income(view, topo, p) {
  const out = Object.fromEntries(RESOURCES.map((r) => [r, 0]));
  for (const [v, b] of Object.entries(view.buildings)) {
    if (b.p !== p) continue;
    for (const t of topo.verts[v].tiles) {
      const tile = view.board.tiles[t];
      if (tile.num) out[tile.res] += PIPS[tile.num] * (b.kind === 'castle' ? 2 : 1);
    }
  }
  return out;
}

function spotScore(view, topo, v, have) {
  let score = 0;
  const kinds = new Set();
  for (const t of topo.verts[v].tiles) {
    const tile = view.board.tiles[t];
    if (tile.hidden) { score += HIDDEN_PIPS; continue; }
    if (!tile.num) continue;
    score += PIPS[tile.num] * VALUE[tile.res] * (have[tile.res] ? 1 : 1.35);
    kinds.add(tile.res);
  }
  score += kinds.size * 0.6;
  for (const { edge, type } of view.board.ports) {
    const e = topo.edges[edge];
    if (e.a !== v && e.b !== v) continue;
    score += type === 'any' ? 1 : 0.4 + have[type] * 0.2;
  }
  return score;
}

const openSpot = (view, topo, v) =>
  !view.buildings[v] && topo.verts[v].adj.every((n) => !view.buildings[n]);

/** How good the building spots are beyond a road, fading with distance. */
function edgePromise(view, topo, e, have) {
  const me = view.me;
  let score = 0;
  const seen = new Set();
  let ring = [topo.edges[e].a, topo.edges[e].b].filter((v) => {
    const owner = view.buildings[v]?.p;
    return owner === undefined && !topo.verts[v].edges.some((x) => view.roads[x] === me);
  });
  for (let depth = 0; depth < 3 && ring.length; depth++) {
    const nextRing = [];
    for (const v of ring) {
      if (seen.has(v)) continue;
      seen.add(v);
      if (openSpot(view, topo, v)) score = Math.max(score, spotScore(view, topo, v, have) / (1 + depth * 0.7));
      if (view.buildings[v]) continue;
      for (const x of topo.verts[v].edges) {
        if (view.roads[x] !== undefined) continue;
        nextRing.push(topo.edges[x].a === v ? topo.edges[x].b : topo.edges[x].a);
      }
    }
    ring = nextRing;
  }
  return score;
}

const missing = (hand, cost) =>
  Object.fromEntries(RESOURCES.map((r) => [r, Math.max(0, (cost[r] || 0) - hand[r])]));

/** What the bot is saving for, best first. */
function goals(view, topo) {
  const { legal } = view;
  const me = view.players[view.me];
  const list = [];
  if (legal.castle.length) list.push('castle');
  if (legal.town.length) list.push('town');
  const wantsRoad = legal.road.length && !legal.town.length && me.left.town > 0;
  if (wantsRoad) list.push('road');
  if (view.deckLeft) list.push('card');
  const distance = (g) => total(missing(me.hand, COSTS[g]))
    + { castle: 0, town: -0.5, road: 0.6, card: 1.2 }[g];
  return list.sort((a, b) => distance(a) - distance(b));
}

/** Cards not needed for `cost`. */
const spare = (hand, cost) =>
  Object.fromEntries(RESOURCES.map((r) => [r, Math.max(0, hand[r] - (cost[r] || 0))]));

function chooseDiscard(view, topo) {
  const { hand } = view.players[view.me];
  const goal = goals(view, topo)[0] || 'town';
  const left = { ...hand };
  const cards = Object.fromEntries(RESOURCES.map((r) => [r, 0]));
  for (let i = 0; i < view.legal.owes; i++) {
    const r = best(RESOURCES.filter((x) => left[x] > 0),
      (x) => (left[x] > (COSTS[goal][x] || 0) ? 10 : 0) + left[x] - VALUE[x]);
    left[r]--;
    cards[r]++;
  }
  return { type: 'discard', cards };
}

function chooseFog(view, topo) {
  const me = view.me;
  const at = best(view.legal.fog, (t) => {
    const tile = view.board.tiles[t];
    let score = jitter(0.5);
    for (const v of topo.tiles[t].verts) {
      const b = view.buildings[v];
      if (!b) continue;
      const weight = (PIPS[tile.num] || 0) * (b.kind === 'castle' ? 2 : 1);
      if (b.p === me) score -= weight * 2.5 + 2;
      else score += weight * (0.6 + view.players[b.p].openLight * 0.12) + (view.players[b.p].handSize ? 1 : 0);
    }
    return score;
  });
  return { type: 'fog', at };
}

function answerOffer(view, topo) {
  const { trade } = view;
  const me = view.players[view.me];
  const rival = view.players[trade.from];
  const no = { type: 'reply', answer: 'no' };
  if (RESOURCES.some((r) => trade.want[r] > me.hand[r])) return no;
  if (rival.openLight >= view.options.target - 2) return no;
  const after = Object.fromEntries(RESOURCES.map((r) => [r, me.hand[r] - trade.want[r] + trade.give[r]]));
  const need = (hand) => Math.min(...goals(view, topo).slice(0, 2)
    .map((g) => total(missing(hand, COSTS[g]))), 9);
  const gain = (need(me.hand) - need(after)) * 1.6 + (total(trade.give) - total(trade.want)) * 0.8;
  return gain + jitter(0.4) > 0.9 ? { type: 'reply', answer: 'yes' } : no;
}

function chooseCard(view, topo) {
  const { legal } = view;
  const me = view.players[view.me];
  const { cards } = legal;
  if (cards.includes('warden')) {
    const fogged = topo.tiles[view.fog]?.verts.some((v) => view.buildings[v]?.p === view.me)
      && view.board.tiles[view.fog].num;
    const forTitle = me.wardens + 1 >= 3 && view.wardens.p !== view.me && me.wardens + 1 > view.wardens.count;
    if (fogged || forTitle || (view.phase === 'main' && Math.random() < 0.4)) return { type: 'card', card: 'warden' };
  }
  if (view.phase !== 'main') return null;
  if (cards.includes('crew') && legal.road.length) return { type: 'card', card: 'crew' };
  if (cards.includes('salvage')) {
    const stock = total(view.bank);
    for (const g of ['castle', 'town']) {
      if (!legal[g].length) continue;
      const lack = missing(me.hand, COSTS[g]);
      if (total(lack) === 2 && stock >= 2 && RESOURCES.every((r) => lack[r] <= view.bank[r])) {
        return { type: 'card', card: 'salvage', want: lack };
      }
    }
  }
  if (cards.includes('levy')) {
    // Guess who holds what from what their buildings produce.
    const expected = (r) => view.players.reduce((sum, pl, i) => {
      if (i === view.me) return sum;
      const inc = income(view, topo, i);
      const all = total(inc) || 1;
      return sum + (pl.handSize * inc[r]) / all;
    }, 0);
    const res = best(RESOURCES, (r) => expected(r) * VALUE[r]);
    if (expected(res) >= 2.5) return { type: 'card', card: 'levy', res };
  }
  return null;
}

function tradeWithSupply(view, topo) {
  const { hand } = view.players[view.me];
  for (const g of goals(view, topo)) {
    const lack = missing(hand, COSTS[g]);
    if (!total(lack)) continue;
    const extra = spare(hand, COSTS[g]);
    const swaps = RESOURCES.reduce((n, r) => n + Math.floor(extra[r] / view.legal.rates[r]), 0);
    if (swaps < total(lack) && total(hand) <= 7) continue;
    const give = RESOURCES.find((r) => extra[r] >= view.legal.rates[r]);
    const want = RESOURCES.find((r) => lack[r] && view.bank[r] > 0 && r !== give);
    if (give && want) return { type: 'supply', give, want };
  }
  return null;
}

function makeOffer(view, topo) {
  const { hand } = view.players[view.me];
  for (const g of goals(view, topo)) {
    if (g === 'card') continue;
    const lack = missing(hand, COSTS[g]);
    if (total(lack) !== 1) continue;
    const extra = spare(hand, COSTS[g]);
    const give = best(RESOURCES.filter((r) => extra[r] > 0 && !lack[r]), (r) => extra[r]);
    if (!give) continue;
    const want = RESOURCES.find((r) => lack[r]);
    return { type: 'offer', give: { [give]: 1 }, want: { [want]: 1 } };
  }
  return null;
}

/**
 * The bot's next move, or null if it has nothing to do.
 * `memory` is a scratch object the caller keeps per bot, so it offers one trade a turn.
 */
export function chooseAction(view, memory = {}) {
  const topo = topologyOf(view.board);
  const { me, legal, phase } = view;
  if (phase === 'over') return null;
  if (phase === 'discard') return legal.owes ? chooseDiscard(view, topo) : null;
  if (view.trade && view.trade.from !== me) {
    return view.trade.replies[me] ? null : answerOffer(view, topo);
  }
  if (view.current !== me) return null;

  const have = income(view, topo, me);
  const toward = (e) => edgePromise(view, topo, e, have) + jitter(0.3);

  if (phase === 'setup') {
    if (legal.town.length) {
      return { type: 'town', at: best(legal.town, (v) => spotScore(view, topo, v, have) + jitter(0.8)) };
    }
    return { type: 'road', at: best(legal.road, toward) };
  }
  if (phase === 'roll') return chooseCard(view, topo) || { type: 'roll' };
  if (phase === 'fog') return chooseFog(view, topo);
  if (phase === 'steal') {
    return { type: 'steal', from: best(legal.victims, (p) => view.players[p].openLight * 2 + view.players[p].handSize + jitter(1)) };
  }
  if (phase === 'crew') return { type: 'road', at: best(legal.road, toward) };

  if (view.trade) {
    const answers = Object.entries(view.trade.replies);
    const yes = answers.find(([, r]) => r.answer === 'yes');
    if (yes) return { type: 'deal', with: +yes[0] };
    if (answers.length === view.players.length - 1) return { type: 'withdraw' };
    return { wait: true };
  }

  if (legal.can.castle) {
    const yieldOf = (v) => topo.verts[v].tiles.reduce((n, t) => n + (PIPS[view.board.tiles[t].num] || 0), 0);
    return { type: 'castle', at: best(legal.castle, yieldOf) };
  }
  if (legal.can.town) {
    return { type: 'town', at: best(legal.town, (v) => spotScore(view, topo, v, have)) };
  }
  const card = chooseCard(view, topo);
  if (card) return card;

  const mine = view.players[me];
  if (legal.can.road) {
    const e = best(legal.road, toward);
    const chasingTitle = view.longest.p !== me && mine.run >= 3 && mine.run + 2 >= view.longest.length;
    const useful = edgePromise(view, topo, e, have) > 3 && mine.left.town > 0;
    const waiting = legal.town.length > 0 && total(mine.hand) < 7;
    if ((useful && !waiting) || (chasingTitle && !waiting)) return { type: 'road', at: e };
  }
  if (legal.can.buy) {
    const nearCastle = legal.castle.length && total(missing(mine.hand, COSTS.castle)) <= 1;
    if (!nearCastle || total(mine.hand) > 7) return { type: 'buy' };
  }
  const swap = tradeWithSupply(view, topo);
  if (swap) return swap;
  if (legal.can.offer && memory.offeredOn !== view.turn) {
    memory.offeredOn = view.turn;
    const offer = makeOffer(view, topo);
    if (offer) return offer;
  }
  return { type: 'end' };
}

/** The best few places to settle right now, for showing to new players. */
export function strongSpots(view, count = 3) {
  const topo = topologyOf(view.board);
  const have = income(view, topo, view.me);
  return view.legal.town.map((v) => [v, spotScore(view, topo, v, have)])
    .sort((a, b) => b[1] - a[1]).slice(0, count).map(([v]) => v);
}
