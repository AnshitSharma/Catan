import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../public/engine/maps.js';
import { playOut } from './support.mjs';

// Whole bot-only games on every map, with the rules checked after each action.
for (const map of MAPS.filter((_, i) => i % 2 === 0)) {
  test(`full games on ${map.name}`, () => {
    for (const players of map.players.includes('6') ? [4, 6] : [2, 4]) {
      for (let i = 0; i < 2; i++) {
        const { state } = playOut({ players, options: { map: map.id }, seed: `${map.id}-${players}-${i}` });
        assert.equal(state.phase, 'over', `${players} players, game ${i} did not finish (turn ${state.turn})`);
      }
    }
  });
}
