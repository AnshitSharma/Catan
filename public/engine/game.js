// The rules of Lanternreach. State is plain JSON; `act` is the only way to change it.

import { topologyOf } from './geometry.js';
import { generateBoard, RES_NAMES, RESOURCES } from './maps.js';
import { hashSeed, pick, randInt, shuffle } from './rng.js';

export { RESOURCES };

export const COSTS = {
  road: { wood: 1, clay: 1 },
  town: { wood: 1, clay: 1, herbs: 1, grain: 1 },
  castle: { stone: 3, grain: 2 },
  card: { herbs: 1, grain: 1, stone: 1 },
};
export const PIECES = { road: 15, town: 5, castle: 4 };
/** Resource cards of each kind in the supply, and what the reach card deck holds. */
export const supplyFor = (players) => (players > 4 ? 24 : 19);
export const deckFor = (players) => (players > 4
  ? { warden: 20, relic: 5, crew: 3, salvage: 3, levy: 3 }
  : { warden: 14, relic: 5, crew: 2, salvage: 2, levy: 2 });
export const HAND_LIMIT = 7;

export const CARDS = {
  warden: { name: 'Fog Warden', text: 'Move the fog to another tile and take a card from someone beside it.' },
  crew: { name: 'Road Crew', text: 'Build two roads for free.' },
  salvage: { name: 'Salvage', text: 'Take any two resources from the bank.' },
  levy: { name: 'Harbour Levy', text: 'Name a resource. Everyone hands you all they hold of it.' },
  relic: { name: 'Relic', text: 'Worth 1 point. It stays secret and counts by itself.' },
};

export const DEFAULT_OPTIONS = {
  map: 'hearth',
  layout: 'balanced', // or 'wild'
  target: 10,
  uncharted: false,
  tides: false,
  gentleFog: false,
  evenDice: false,
};

export class RuleError extends Error {}
const need = (ok, message) => { if (!ok) throw new RuleError(message); };

const emptyHand = () => Object.fromEntries(RESOURCES.map((r) => [r, 0]));
export const total = (hand) => RESOURCES.reduce((s, r) => s + (hand[r] || 0), 0);
const has = (hand, cost) => RESOURCES.every((r) => hand[r] >= (cost[r] || 0));

/** Validate a {resource: count} object that came from a player. */
function bundle(raw) {
  need(raw && typeof raw === 'object', 'Choose some resources first.');
  const out = emptyHand();
  for (const r of RESOURCES) {
    const n = raw[r] ?? 0;
    need(Number.isInteger(n) && n >= 0 && n <= 99, 'That is not a valid number of cards.');
    out[r] = n;
  }
  return out;
}

export function normaliseOptions(raw = {}) {
  const o = { ...DEFAULT_OPTIONS };
  if (typeof raw.map === 'string') o.map = raw.map;
  if (raw.layout === 'wild') o.layout = 'wild';
  if (Number.isInteger(raw.target)) o.target = Math.min(16, Math.max(6, raw.target));
  for (const k of ['uncharted', 'tides', 'gentleFog', 'evenDice']) o[k] = raw[k] === true;
  return o;
}

/** `seed` picks the board and is public; `luck` drives dice and cards and must stay secret. */
export function createGame({ players, options, seed, luck = seed }) {
  need(players.length >= 2 && players.length <= 6, 'Lanternreach needs 2 to 6 players.');
  const opts = normaliseOptions(options);
  const { fog, ...board } = generateBoard(opts, seed, players.length);
  const s = {
    version: 1,
    seed: String(seed),
    rng: hashSeed(`game/${luck}`),
    options: opts,
    board,
    fog,
    players: players.map((p) => ({
      name: p.name, color: p.color, bot: !!p.bot,
      hand: emptyHand(), cards: [], wardens: 0,
      gained: 0, stolen: 0,
    })),
    buildings: {}, // vertex id -> { p, kind }
    roads: {}, // edge id -> player
    bank: Object.fromEntries(RESOURCES.map((r) => [r, supplyFor(players.length)])),
    deck: [],
    diceDeck: [],
    phase: 'setup',
    turn: 0,
    current: 0,
    lead: null, // whose turn it is while someone else takes the extra building turn
    setup: { order: [], step: 0, vertex: null },
    dice: null,
    owes: {}, // player -> cards still to discard
    resume: null, // phase to return to after a card interrupts the turn
    freeRoads: 0,
    cardPlayed: false,
    trade: null,
    longest: { p: null, length: 0 },
    wardens: { p: null, count: 0 },
    rolls: {},
    winner: null,
    seq: 0,
    events: [],
    log: [],
  };
  s.deck = shuffle(s, Object.entries(deckFor(players.length)).flatMap(([k, n]) => Array(n).fill(k)));
  const first = randInt(s, players.length);
  const round = players.map((_, i) => (first + i) % players.length);
  s.setup.order = [...round, ...[...round].reverse()];
  s.current = s.setup.order[0];
  say(s, null, `Welcome to ${board.name}. ${s.players[first].name} goes first.`);
  return s;
}

// ---------------------------------------------------------------- helpers

function say(s, p, text) {
  s.log.push({ n: (s.log.at(-1)?.n ?? 0) + 1, p, text });
  if (s.log.length > 120) s.log.shift();
}
const emit = (s, event) => s.events.push(event);

const count = (map, test) => Object.values(map).filter(test).length;
export const piecesLeft = (s, p) => ({
  road: PIECES.road - count(s.roads, (o) => o === p),
  town: PIECES.town - count(s.buildings, (b) => b.p === p && b.kind === 'town'),
  castle: PIECES.castle - count(s.buildings, (b) => b.p === p && b.kind === 'castle'),
});

/** Light everyone can see: buildings and the two titles. */
export function openLight(s, p) {
  let n = 0;
  for (const b of Object.values(s.buildings)) if (b.p === p) n += b.kind === 'castle' ? 2 : 1;
  if (s.longest.p === p) n += 2;
  if (s.wardens.p === p) n += 2;
  return n;
}
const allLight = (s, p) => openLight(s, p) + s.players[p].cards.filter((c) => c.kind === 'relic').length;

function pay(s, p, cost) {
  for (const r of RESOURCES) {
    s.players[p].hand[r] -= cost[r] || 0;
    s.bank[r] += cost[r] || 0;
  }
}

function canSettle(s, topo, v) {
  return !s.buildings[v] && topo.verts[v].adj.every((n) => !s.buildings[n]);
}

function roadReaches(s, topo, p, e) {
  if (s.roads[e] !== undefined) return false;
  const { a, b } = topo.edges[e];
  return [a, b].some((v) => {
    const owner = s.buildings[v]?.p;
    if (owner === p) return true;
    if (owner !== undefined) return false; // someone else's building blocks the way
    return topo.verts[v].edges.some((n) => s.roads[n] === p);
  });
}

const roadSpots = (s, topo, p) =>
  (piecesLeft(s, p).road > 0
    ? topo.edges.filter((e) => roadReaches(s, topo, p, e.id)).map((e) => e.id) : []);

function townSpots(s, topo, p) {
  if (s.phase === 'setup') {
    const open = topo.verts.filter((v) => canSettle(s, topo, v.id));
    const charted = open.filter((v) => v.tiles.every((t) => !s.board.tiles[t].hidden));
    return (charted.length ? charted : open).map((v) => v.id);
  }
  if (piecesLeft(s, p).town < 1) return [];
  return topo.verts
    .filter((v) => canSettle(s, topo, v.id) && v.edges.some((e) => s.roads[e] === p))
    .map((v) => v.id);
}

const castleSpots = (s, p) =>
  (piecesLeft(s, p).castle > 0
    ? Object.entries(s.buildings).filter(([, b]) => b.p === p && b.kind === 'town').map(([v]) => +v) : []);

function fogSpots(s, topo) {
  const open = topo.tiles.map((t) => t.id).filter((t) => t !== s.fog && !s.board.tiles[t].hidden);
  if (!s.options.gentleFog) return open;
  const kind = open.filter((t) => topo.tiles[t].verts.every((v) => {
    const b = s.buildings[v];
    return !b || b.p === s.current || openLight(s, b.p) > 2;
  }));
  return kind.length ? kind : open;
}

function fogVictims(s, topo, tile) {
  const found = new Set();
  for (const v of topo.tiles[tile].verts) {
    const b = s.buildings[v];
    if (!b || b.p === s.current || total(s.players[b.p].hand) === 0) continue;
    if (s.options.gentleFog && openLight(s, b.p) <= 2) continue;
    found.add(b.p);
  }
  return [...found];
}

/** Cards of `r` the supply wants for one card of anything else. */
export function tradeRates(s, p) {
  const topo = topologyOf(s.board);
  const rates = Object.fromEntries(RESOURCES.map((r) => [r, 4]));
  for (const { edge, type } of s.board.ports) {
    const { a, b } = topo.edges[edge];
    if (s.buildings[a]?.p !== p && s.buildings[b]?.p !== p) continue;
    if (type === 'any') for (const r of RESOURCES) rates[r] = Math.min(rates[r], 3);
    else rates[type] = 2;
  }
  return rates;
}

/** Longest unbroken run of one player's roads. */
export function longestRun(s, p) {
  const topo = topologyOf(s.board);
  const mine = Object.keys(s.roads).filter((e) => s.roads[e] === p).map(Number);
  const used = new Set();
  const walk = (v) => {
    const owner = s.buildings[v]?.p;
    if (used.size && owner !== undefined && owner !== p) return 0;
    let best = 0;
    for (const e of topo.verts[v].edges) {
      if (s.roads[e] !== p || used.has(e)) continue;
      used.add(e);
      best = Math.max(best, 1 + walk(topo.edges[e].a === v ? topo.edges[e].b : topo.edges[e].a));
      used.delete(e);
    }
    return best;
  };
  const ends = new Set(mine.flatMap((e) => [topo.edges[e].a, topo.edges[e].b]));
  return Math.max(0, ...[...ends].map(walk));
}

function updateLongest(s) {
  const runs = s.players.map((_, p) => longestRun(s, p));
  const best = Math.max(...runs);
  const before = s.longest.p;
  let holder = null;
  if (best >= 5) {
    const leaders = runs.flatMap((n, p) => (n === best ? [p] : []));
    if (leaders.includes(before)) holder = before;
    else if (leaders.length === 1) [holder] = leaders;
  }
  s.longest = { p: holder, length: holder === null ? 0 : runs[holder] };
  if (holder !== before) {
    if (holder !== null) {
      say(s, holder, `${s.players[holder].name} claims the Trailblazer title with ${best} roads.`);
      emit(s, { kind: 'title', p: holder, title: 'longest' });
    } else say(s, null, 'Nobody holds the Trailblazer title now.');
  }
}

/** Turn over any secret tiles next to something `p` just built. */
function explore(s, p, tiles) {
  for (const t of tiles) {
    const tile = s.board.tiles[t];
    if (!tile.hidden) continue;
    tile.hidden = false;
    emit(s, { kind: 'reveal', tile: t });
    if (tile.res === 'barren' || s.bank[tile.res] < 1) {
      say(s, p, `${s.players[p].name} charts new land: salt flats.`);
      continue;
    }
    s.bank[tile.res]--;
    s.players[p].hand[tile.res]++;
    s.players[p].gained++;
    emit(s, { kind: 'gain', p, tile: t, res: tile.res, n: 1 });
    say(s, p, `${s.players[p].name} charts new land and finds 1 ${RES_NAMES[tile.res]}.`);
  }
}

function placeRoad(s, topo, p, e) {
  s.roads[e] = p;
  emit(s, { kind: 'build', p, what: 'road', at: e });
  explore(s, p, [topo.edges[e].a, topo.edges[e].b].flatMap((v) => topo.verts[v].tiles));
}

function placeTown(s, topo, p, v) {
  s.buildings[v] = { p, kind: 'town' };
  emit(s, { kind: 'build', p, what: 'town', at: v });
  explore(s, p, topo.verts[v].tiles);
}

function rollDice(s) {
  if (!s.options.evenDice) return [1 + randInt(s, 6), 1 + randInt(s, 6)];
  // Even dice: draw from all 36 combinations, reshuffling before the end so nobody can count them.
  if (s.diceDeck.length <= 8) s.diceDeck = shuffle(s, Array.from({ length: 36 }, (_, i) => i));
  const n = s.diceDeck.pop();
  return [1 + Math.floor(n / 6), 1 + (n % 6)];
}

function produce(s, topo, number) {
  const due = s.players.map(() => emptyHand());
  const sources = [];
  s.board.tiles.forEach((tile, t) => {
    if (tile.num !== number || tile.hidden || t === s.fog) return;
    for (const v of topo.tiles[t].verts) {
      const b = s.buildings[v];
      if (!b) continue;
      const n = b.kind === 'castle' ? 2 : 1;
      due[b.p][tile.res] += n;
      sources.push({ p: b.p, tile: t, res: tile.res, n });
    }
  });
  for (const r of RESOURCES) {
    const owed = due.reduce((sum, d) => sum + d[r], 0);
    if (owed <= s.bank[r]) continue;
    // Not enough to go round: nobody is paid, unless only one player was due.
    const takers = due.flatMap((d, p) => (d[r] ? [p] : []));
    for (const p of takers) due[p][r] = takers.length === 1 ? s.bank[r] : 0;
    say(s, null, `The bank has run short of ${RES_NAMES[r]}.`);
  }
  const left = due.map((d) => ({ ...d }));
  for (const src of sources) {
    const n = Math.min(src.n, left[src.p][src.res]);
    left[src.p][src.res] -= n;
    if (n) emit(s, { kind: 'gain', ...src, n });
  }
  due.forEach((d, p) => {
    if (!total(d)) return;
    for (const r of RESOURCES) {
      s.players[p].hand[r] += d[r];
      s.bank[r] -= d[r];
    }
    s.players[p].gained += total(d);
    say(s, p, `${s.players[p].name} gathers ${describe(d)}.`);
  });
}

export const describe = (hand) =>
  RESOURCES.filter((r) => hand[r]).map((r) => `${hand[r]} ${RES_NAMES[r]}`).join(', ');

function shiftTides(s) {
  const open = s.board.tiles.flatMap((t, i) => (t.num && !t.hidden ? [i] : []));
  const a = pick(s, open);
  const others = open.filter((i) => s.board.tiles[i].num !== s.board.tiles[a].num);
  if (!others.length) return;
  const b = pick(s, others);
  const [ta, tb] = [s.board.tiles[a], s.board.tiles[b]];
  [ta.num, tb.num] = [tb.num, ta.num];
  emit(s, { kind: 'tide', tiles: [a, b] });
  say(s, null, `The tide turns: ${tb.num} and ${ta.num} change places.`);
}

function steal(s, victim) {
  const hand = s.players[victim].hand;
  const cards = RESOURCES.flatMap((r) => Array(hand[r]).fill(r));
  const thief = s.players[s.current];
  if (cards.length) {
    const res = pick(s, cards);
    hand[res]--;
    thief.hand[res]++;
    thief.stolen++;
    emit(s, { kind: 'steal', p: s.current, from: victim, res, secret: [s.current, victim] });
    say(s, s.current, `${thief.name} takes a card from ${s.players[victim].name}.`);
  }
}

function endInterruption(s) {
  s.phase = s.resume || 'main';
  s.resume = null;
}

function clearTurn(s) {
  s.trade = null;
  s.cardPlayed = false;
  s.freeRoads = 0;
}

/** Is someone taking the extra building turn right now? */
export const isExtraTurn = (s) => s.lead !== null && s.lead !== undefined;

/**
 * With five or six players, the third player to the left acts too before the dice move on.
 * They do everything except roll and trade with players. Someone holding nothing at all is passed over.
 */
function extraTurn(s) {
  if (s.players.length < 5 || isExtraTurn(s)) return false;
  const p = (s.current + 3) % s.players.length;
  const { hand, cards, name } = s.players[p];
  if (!total(hand) && !cards.length && allLight(s, p) < s.options.target) return false;
  s.lead = s.current;
  s.current = p;
  clearTurn(s);
  say(s, p, `${name} takes an extra building turn.`);
  return true;
}

function nextTurn(s) {
  s.current = ((isExtraTurn(s) ? s.lead : s.current) + 1) % s.players.length;
  s.lead = null;
  s.turn++;
  s.phase = 'roll';
  s.lastDice = s.dice; // Keep the last public roll available to reconnecting players.
  s.dice = null;
  clearTurn(s);
}

function swap(s, a, b, give, want) {
  for (const r of RESOURCES) {
    s.players[a].hand[r] += want[r] - give[r];
    s.players[b].hand[r] += give[r] - want[r];
  }
}

const fairTrade = (give, want) => {
  need(total(give) > 0 && total(want) > 0, 'Both sides have to put something in.');
  need(RESOURCES.every((r) => !give[r] || !want[r]), 'You cannot swap a resource for itself.');
};

// ---------------------------------------------------------------- actions

const setupActions = {
  town(s, topo, p, a) {
    need(s.setup.vertex === null, 'Place a road next to your new town.');
    need(townSpots(s, topo, p).includes(a.at), 'You cannot build a town there.');
    placeTown(s, topo, p, a.at);
    s.setup.vertex = a.at;
    if (s.setup.step >= s.players.length) {
      // The second town pays out its surroundings straight away.
      for (const t of topo.verts[a.at].tiles) {
        const { res } = s.board.tiles[t];
        if (res === 'barren' || s.bank[res] < 1) continue;
        s.bank[res]--;
        s.players[p].hand[res]++;
        s.players[p].gained++;
        emit(s, { kind: 'gain', p, tile: t, res, n: 1 });
      }
    }
  },
  road(s, topo, p, a) {
    need(s.setup.vertex !== null, 'Place a town first.');
    need(setupRoads(s, topo).includes(a.at), 'Start from the town you just placed.');
    placeRoad(s, topo, p, a.at);
    s.setup.vertex = null;
    s.setup.step++;
    if (s.setup.step < s.setup.order.length) {
      s.current = s.setup.order[s.setup.step];
      return;
    }
    s.current = s.setup.order[0];
    s.phase = 'roll';
    s.turn = 1;
    say(s, null, 'Everyone has settled. Let the dice decide.');
  },
};
const setupRoads = (s, topo) =>
  topo.verts[s.setup.vertex].edges.filter((e) => s.roads[e] === undefined);

const cardEffects = {
  warden(s, topo, p) {
    const me = s.players[p];
    me.wardens++;
    if (me.wardens >= 3 && me.wardens > s.wardens.count) {
      if (s.wardens.p !== p) {
        say(s, p, `${me.name} becomes Storm Warden.`);
        emit(s, { kind: 'title', p, title: 'wardens' });
      }
      s.wardens = { p, count: me.wardens };
    }
    s.resume = s.phase;
    s.phase = 'fog';
  },
  crew(s, topo, p) {
    const spots = roadSpots(s, topo, p);
    need(spots.length > 0, 'You have nowhere to build a road.');
    s.freeRoads = Math.min(2, piecesLeft(s, p).road);
    s.resume = s.phase;
    s.phase = 'crew';
  },
  salvage(s, topo, p, a) {
    const want = bundle(a.want);
    need(total(want) === Math.min(2, total(s.bank)), 'Choose two resources.');
    need(has(s.bank, want), 'The bank does not have those.');
    for (const r of RESOURCES) {
      s.bank[r] -= want[r];
      s.players[p].hand[r] += want[r];
    }
    s.players[p].gained += total(want);
    say(s, p, `${s.players[p].name} salvages ${describe(want)}.`);
  },
  levy(s, topo, p, a) {
    need(RESOURCES.includes(a.res), 'Name a resource.');
    let got = 0;
    s.players.forEach((other, i) => {
      if (i === p) return;
      const n = other.hand[a.res];
      if (n) emit(s, { kind: 'levy', p, from: i, res: a.res, n });
      got += n;
      other.hand[a.res] = 0;
    });
    s.players[p].hand[a.res] += got;
    say(s, p, `${s.players[p].name} collects ${got} ${RES_NAMES[a.res]} in levies.`);
  },
};

function playCard(s, topo, p, a) {
  need(!s.cardPlayed, 'You can play one card each turn.');
  need(typeof a.card === 'string' && a.card !== 'relic' && Object.hasOwn(cardEffects, a.card), 'That card cannot be played.');
  const at = s.players[p].cards.findIndex((c) => c.kind === a.card && c.turn < s.turn);
  need(at >= 0, 'You can play that card from your next turn.');
  say(s, p, `${s.players[p].name} plays ${CARDS[a.card].name}.`);
  cardEffects[a.card](s, topo, p, a);
  s.players[p].cards.splice(at, 1);
  s.cardPlayed = true;
  emit(s, { kind: 'card', p, card: a.card });
}

const turnActions = {
  roll(s, topo, p) {
    need(s.phase === 'roll', 'You have already rolled.');
    s.dice = rollDice(s);
    const sum = s.dice[0] + s.dice[1];
    s.rolls[sum] = (s.rolls[sum] || 0) + 1;
    emit(s, { kind: 'roll', p, dice: s.dice });
    say(s, p, `${s.players[p].name} rolls ${sum}.`);
    s.phase = 'main';
    if (sum !== 7) { produce(s, topo, sum); return; }
    if (s.options.tides) shiftTides(s);
    s.owes = {};
    s.players.forEach((pl, i) => {
      const n = total(pl.hand);
      if (n > HAND_LIMIT) s.owes[i] = Math.floor(n / 2);
    });
    s.resume = 'main';
    s.phase = Object.keys(s.owes).length ? 'discard' : 'fog';
  },
  card(s, topo, p, a) {
    need(s.phase === 'roll' || s.phase === 'main', 'Finish what you are doing first.');
    playCard(s, topo, p, a);
    s.trade = null;
  },
  fog(s, topo, p, a) {
    need(s.phase === 'fog', 'The fog is not moving right now.');
    need(fogSpots(s, topo).includes(a.at), 'The fog cannot go there.');
    s.fog = a.at;
    emit(s, { kind: 'fog', p, at: a.at });
    const victims = fogVictims(s, topo, a.at);
    if (victims.length > 1) { s.phase = 'steal'; return; }
    if (victims.length === 1) steal(s, victims[0]);
    endInterruption(s);
  },
  steal(s, topo, p, a) {
    need(s.phase === 'steal', 'There is nobody to take from.');
    need(fogVictims(s, topo, s.fog).includes(a.from), 'You cannot take from that player.');
    steal(s, a.from);
    endInterruption(s);
  },
  road(s, topo, p, a) {
    const free = s.phase === 'crew';
    need(free || s.phase === 'main', 'Roll the dice first.');
    need(roadSpots(s, topo, p).includes(a.at), 'You cannot build a road there.');
    if (!free) {
      need(has(s.players[p].hand, COSTS.road), 'You need 1 wood and 1 brick.');
      pay(s, p, COSTS.road);
    }
    placeRoad(s, topo, p, a.at);
    say(s, p, `${s.players[p].name} builds a road.`);
    updateLongest(s);
    if (free && (--s.freeRoads === 0 || !roadSpots(s, topo, p).length)) {
      s.freeRoads = 0;
      endInterruption(s);
    }
  },
  town(s, topo, p, a) {
    need(s.phase === 'main', 'You cannot build right now.');
    need(townSpots(s, topo, p).includes(a.at), 'You cannot build a town there.');
    need(has(s.players[p].hand, COSTS.town), 'You need wood, brick, wool and hay.');
    pay(s, p, COSTS.town);
    placeTown(s, topo, p, a.at);
    say(s, p, `${s.players[p].name} builds a town.`);
    updateLongest(s);
  },
  castle(s, topo, p, a) {
    need(s.phase === 'main', 'You cannot build right now.');
    need(castleSpots(s, p).includes(a.at), 'Choose one of your towns.');
    need(has(s.players[p].hand, COSTS.castle), 'You need 3 stone and 2 hay.');
    pay(s, p, COSTS.castle);
    s.buildings[a.at] = { p, kind: 'castle' };
    emit(s, { kind: 'build', p, what: 'castle', at: a.at });
    say(s, p, `${s.players[p].name} builds a castle.`);
  },
  buy(s, topo, p) {
    need(s.phase === 'main', 'You cannot buy a card right now.');
    need(s.deck.length > 0, 'There are no cards left.');
    need(has(s.players[p].hand, COSTS.card), 'You need wool, hay and stone.');
    pay(s, p, COSTS.card);
    const kind = s.deck.pop();
    s.players[p].cards.push({ kind, turn: s.turn });
    emit(s, { kind: 'buy', p, card: kind, secret: [p] });
    say(s, p, `${s.players[p].name} buys a card.`);
  },
  supply(s, topo, p, a) {
    need(s.phase === 'main', 'You cannot trade right now.');
    need(RESOURCES.includes(a.give) && RESOURCES.includes(a.want) && a.give !== a.want, 'Choose two different resources.');
    const rate = tradeRates(s, p)[a.give];
    need(s.players[p].hand[a.give] >= rate, `You need ${rate} ${RES_NAMES[a.give]} for that.`);
    need(s.bank[a.want] > 0, `The bank is out of ${RES_NAMES[a.want]}.`);
    pay(s, p, { [a.give]: rate });
    s.bank[a.want]--;
    s.players[p].hand[a.want]++;
    emit(s, { kind: 'supply', p });
    say(s, p, `${s.players[p].name} trades ${rate} ${RES_NAMES[a.give]} for 1 ${RES_NAMES[a.want]}.`);
  },
  offer(s, topo, p, a) {
    need(s.phase === 'main', 'You cannot trade right now.');
    need(!isExtraTurn(s), 'In an extra turn you can only trade with the bank.');
    const give = bundle(a.give);
    const want = bundle(a.want);
    fairTrade(give, want);
    need(has(s.players[p].hand, give), 'You do not have those cards.');
    s.trade = { from: p, give, want, replies: {} };
    emit(s, { kind: 'offer', p });
    say(s, p, `${s.players[p].name} offers ${describe(give)} for ${describe(want)}.`);
  },
  withdraw(s) {
    need(s.trade, 'There is no offer to withdraw.');
    s.trade = null;
  },
  deal(s, topo, p, a) {
    need(s.trade, 'There is no offer open.');
    const reply = Object.hasOwn(s.trade.replies, a.with) ? s.trade.replies[a.with] : null;
    need(reply && reply.answer !== 'no', 'That player has not agreed.');
    const { give, want } = reply;
    need(has(s.players[p].hand, give), 'You no longer have those cards.');
    need(has(s.players[a.with].hand, want), 'They no longer have those cards.');
    swap(s, p, a.with, give, want);
    s.trade = null;
    emit(s, { kind: 'deal', p, with: a.with });
    say(s, p, `${s.players[p].name} and ${s.players[a.with].name} trade ${describe(give)} for ${describe(want)}.`);
  },
  end(s) {
    need(s.phase === 'main', s.phase === 'roll' ? 'Roll the dice first.' : 'Finish what you are doing first.');
    if (!extraTurn(s)) nextTurn(s);
  },
};

function discard(s, p, a) {
  need(s.phase === 'discard' && s.owes[p], 'You do not need to discard.');
  const cards = bundle(a.cards);
  need(total(cards) === s.owes[p], `Choose exactly ${s.owes[p]} cards.`);
  need(has(s.players[p].hand, cards), 'You do not have those cards.');
  pay(s, p, cards);
  delete s.owes[p];
  say(s, p, `${s.players[p].name} loses ${total(cards)} cards to the storm.`);
  if (!Object.keys(s.owes).length) s.phase = 'fog';
}

/** Another player's answer to the open offer. `give` and `want` are always the offerer's side. */
function reply(s, p, a) {
  need(s.trade && s.trade.from !== p, 'There is no offer to answer.');
  if (a.answer === 'no') { s.trade.replies[p] = { answer: 'no' }; return; }
  let { give, want } = s.trade;
  if (a.answer === 'counter') {
    give = bundle(a.give);
    want = bundle(a.want);
    fairTrade(give, want);
  } else need(a.answer === 'yes', 'Answer yes or no.');
  need(has(s.players[p].hand, want), 'You do not have those cards.');
  s.trade.replies[p] = { answer: a.answer, give, want };
  emit(s, { kind: 'reply', p });
}

/** Apply one action for player `p`. Throws RuleError, leaving the state untouched, if it is not allowed. */
export function act(state, p, action) {
  need(state.phase !== 'over', 'The game is over.');
  need(action && typeof action.type === 'string', 'Unknown action.');
  const s = structuredClone(state);
  const topo = topologyOf(s.board);
  s.events = [];

  if (action.type === 'discard') discard(s, p, action);
  else if (action.type === 'reply') reply(s, p, action);
  else {
    need(p === s.current, 'It is not your turn.');
    const table = s.phase === 'setup' ? setupActions : turnActions;
    need(Object.hasOwn(table, action.type), 'You cannot do that right now.');
    table[action.type](s, topo, p, action);
  }

  const c = s.current;
  if (s.phase !== 'setup' && allLight(s, c) >= s.options.target) {
    s.phase = 'over';
    s.winner = c;
    s.trade = null;
    emit(s, { kind: 'win', p: c });
    say(s, c, `${s.players[c].name} wins with ${allLight(s, c)} points!`);
  }
  s.seq++;
  return s;
}

// ---------------------------------------------------------------- what a player may see and do

export function legalFor(s, p) {
  const topo = topologyOf(s.board);
  const none = {
    road: [], town: [], castle: [], fog: [], victims: [], cards: [],
    can: {}, rates: tradeRates(s, p),
  };
  if (s.phase === 'over') return none;
  const owes = s.owes[p] || 0;
  if (p !== s.current) return { ...none, owes };
  if (s.phase === 'setup') {
    return s.setup.vertex === null
      ? { ...none, town: townSpots(s, topo, p) }
      : { ...none, road: setupRoads(s, topo) };
  }
  const { hand } = s.players[p];
  const main = s.phase === 'main';
  const legal = {
    ...none,
    owes,
    road: main || s.phase === 'crew' ? roadSpots(s, topo, p) : [],
    town: main ? townSpots(s, topo, p) : [],
    castle: main ? castleSpots(s, p) : [],
    fog: s.phase === 'fog' ? fogSpots(s, topo) : [],
    victims: s.phase === 'steal' ? fogVictims(s, topo, s.fog) : [],
  };
  legal.can = {
    roll: s.phase === 'roll',
    end: main,
    trade: main,
    offer: main && !isExtraTurn(s),
    road: main && legal.road.length > 0 && has(hand, COSTS.road),
    town: main && legal.town.length > 0 && has(hand, COSTS.town),
    castle: main && legal.castle.length > 0 && has(hand, COSTS.castle),
    buy: main && s.deck.length > 0 && has(hand, COSTS.card),
  };
  if ((main || s.phase === 'roll') && !s.cardPlayed) {
    legal.cards = [...new Set(s.players[p].cards
      .filter((c) => c.kind !== 'relic' && c.turn < s.turn).map((c) => c.kind))]
      .filter((k) => k !== 'crew' || roadSpots(s, topo, p).length > 0);
  }
  return legal;
}

/** The game as player `p` sees it: nobody else's cards, no deck order, no secret tiles. */
export function viewFor(s, p) {
  const over = s.phase === 'over';
  const { rng, deck, diceDeck, seed, ...open } = s;
  return structuredClone({
    ...open,
    me: p,
    seed: s.options.uncharted && !over ? null : seed,
    deckLeft: deck.length,
    board: {
      ...s.board,
      tiles: s.board.tiles.map((t) => (t.hidden ? { hidden: true, res: null, num: 0 } : t)),
    },
    players: s.players.map((pl, i) => {
      const { hand, cards, ...rest } = pl;
      const mine = i === p;
      return {
        ...rest,
        handSize: total(hand),
        cardCount: cards.length,
        run: longestRun(s, i),
        light: over || mine ? allLight(s, i) : openLight(s, i),
        openLight: openLight(s, i),
        left: piecesLeft(s, i),
        ...(mine ? { hand, cards } : {}),
        ...(over ? { cards } : {}),
      };
    }),
    events: s.events.map((e) => {
      if (!e.secret) return e;
      const { secret, ...rest } = e;
      if (secret.includes(p)) return rest;
      return { ...rest, res: undefined, card: undefined };
    }),
    legal: p === null ? null : legalFor(s, p),
  });
}
