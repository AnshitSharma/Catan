import assert from 'node:assert/strict';
import { act, createGame, RESOURCES, viewFor, piecesLeft, openLight } from '../public/engine/game.js';
import { chooseAction } from '../public/engine/bot.js';
import { topologyOf } from '../public/engine/geometry.js';

export const COLORS = ['red', 'blue', 'ivory', 'amber', 'mint', 'rose'];
export const seats = (n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, color: COLORS[i], bot: true }));

/** Things that must be true after every single action. */
export function checkInvariants(s) {
  const each = s.players.length > 4 ? 24 : 19;
  for (const r of RESOURCES) {
    const sum = s.bank[r] + s.players.reduce((n, p) => n + p.hand[r], 0);
    assert.equal(sum, each, `${r} cards must be conserved`);
    assert.ok(s.bank[r] >= 0, `supply of ${r} went negative`);
    for (const p of s.players) assert.ok(p.hand[r] >= 0, `${p.name} has negative ${r}`);
  }
  const topo = topologyOf(s.board);
  for (const v of Object.keys(s.buildings)) {
    assert.ok(topo.verts[v].adj.every((n) => !s.buildings[n]), 'buildings may not be neighbours');
  }
  s.players.forEach((_, p) => {
    for (const [kind, n] of Object.entries(piecesLeft(s, p))) assert.ok(n >= 0, `too many ${kind}s`);
  });
  assert.ok(!s.board.tiles[s.fog].hidden, 'fog sits on a visible tile');
}

/** Play a whole game between bots. */
export function playOut({ players = 4, options = {}, seed, maxSteps = 12000, check = checkInvariants }) {
  let s = createGame({ players: seats(players), options, seed });
  const memory = s.players.map(() => ({}));
  check(s);
  let steps = 0;
  while (s.phase !== 'over' && steps < maxSteps) {
    let moved = false;
    for (let p = 0; p < players && s.phase !== 'over'; p++) {
      const action = chooseAction(viewFor(s, p), memory[p]);
      if (!action || action.wait) continue;
      s = act(s, p, action);
      check(s);
      steps++;
      moved = true;
    }
    assert.ok(moved, `game stalled in phase ${s.phase}`);
  }
  return { state: s, steps, light: s.players.map((_, p) => openLight(s, p)) };
}
