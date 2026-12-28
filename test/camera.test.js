import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardView } from '../public/board.js';

function camera() {
  const props = new Map();
  const view = Object.assign(Object.create(BoardView.prototype), {
    box: { x: -400, y: -300, w: 800, h: 600 },
    host: { getBoundingClientRect: () => ({ left: 350, top: 150, width: 900, height: 560 }) },
    table: {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 800 }),
      style: { setProperty: (k, v) => props.set(k, parseFloat(v)) },
    },
    svg: { style: {}, setAttribute(k, v) { this[k] = v; } },
  });
  view.fit();
  const world = (x, y) => {
    const [left, top, width, height] = view.svg.viewBox.split(' ').map(Number);
    return [left + x * width / 1600, top + y * height / 800];
  };
  return { view, props, world };
}

test('Fit centres in the clear space while the drawing surface spans the table', () => {
  const { view, props, world } = camera();
  const start = view.svg.viewBox;
  assert.equal(view.svg.style.width, '1600px');
  assert.equal(view.svg.style.left, '-350px');
  assert.deepEqual(world(800, 430).map(Math.round), [0, 0]);
  view.zoomAt(1, null, null, 160, -90);
  assert.equal(Math.round(props.get('--table-x')), 160);
  assert.equal(Math.round(props.get('--pan-y')), -90);
  assert.notEqual(view.svg.viewBox, start);
  view.fit();
  assert.equal(view.svg.viewBox, start);
  assert.equal(props.get('--table-y'), 0);
});

test('Zoom follows the pointer and still allows movement at minimum zoom', () => {
  const { view, world } = camera();
  const anchor = world(1190, 315);
  view.zoomAt(1.6, 1190, 315);
  world(1190, 315).forEach((n, i) => assert.ok(Math.abs(n - anchor[i]) < 1e-6));
  view.zoomAt(.01);
  const before = view.svg.viewBox;
  view.zoomAt(1, null, null, -80, 65);
  assert.notEqual(view.svg.viewBox, before);
  view.zoomAt(1, null, null, 1e5, 1e5);
  assert.ok(world(1250, 710)[0] > view.box.x);
  assert.ok(world(1250, 710)[1] > view.box.y);
});
