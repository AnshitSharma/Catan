import test from 'node:test';
import assert from 'node:assert/strict';
import { playOut } from './support.mjs';

const TWISTS = {
  'wild layout': { layout: 'wild' },
  uncharted: { uncharted: true },
  'uncharted isles': { map: 'wildisles', uncharted: true },
  tides: { tides: true },
  'gentle fog': { gentleFog: true },
  'even dice': { evenDice: true },
  'everything at once': { map: 'wildcoast', layout: 'wild', uncharted: true, tides: true, gentleFog: true, evenDice: true, target: 12 },
};

for (const [name, options] of Object.entries(TWISTS)) {
  test(`full games with ${name}`, () => {
    for (const players of [3, 5]) {
      const { state } = playOut({ players, options, seed: `${name}-${players}` });
      assert.equal(state.phase, 'over', `${players} players did not finish (turn ${state.turn})`);
    }
  });
}
