import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAction } from '../public/engine/bot.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 20000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const saves = fs.mkdtempSync(path.join(os.tmpdir(), 'lanternreach-test-'));
let server;

async function start() {
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT, HOST: '127.0.0.1', LANTERN_SAVES: saves, BOT_PACE: '0.004' },
  });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${BASE}/api/info`); return; } catch { await new Promise((r) => { setTimeout(r, 50); }); }
  }
  throw new Error('server did not start');
}
const halt = () => new Promise((r) => { server.once('exit', r); server.kill(); });

before(start);
after(async () => { await halt(); fs.rmSync(saves, { recursive: true, force: true }); });

async function post(name, body, headers = { 'content-type': 'application/json' }) {
  const res = await fetch(`${BASE}/api/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
}
const lobby = (s, action) => post('act', { ...s, action });
const move = (s, action) => post('act', { ...s, action, game: true });

/** Follow a seat's event stream; `until` resolves with the first message that passes. */
async function follow({ code, token }) {
  const stop = new AbortController();
  // Browsers send this header for event streams. Some antivirus software holds the stream back without it.
  const headers = { accept: "text/event-stream" };
  const res = await fetch(`${BASE}/api/events?code=${code}&token=${token}`, { signal: stop.signal, headers });
  assert.equal(res.status, 200);
  const seen = { last: null, waiters: [], close: () => stop.abort() };
  (async () => {
    let buffer = '';
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const p of parts) {
        if (!p.startsWith('data: ')) continue;
        seen.last = JSON.parse(p.slice(6));
        seen.waiters = seen.waiters.filter((w) => !w(seen.last));
      }
    }
  })().catch(() => {});
  seen.until = (check) => new Promise((resolve, reject) => {
    if (seen.last && check(seen.last)) { resolve(seen.last); return; }
    const timer = setTimeout(() => reject(new Error('timed out waiting for an update')), 20000);
    seen.waiters.push((m) => { if (!check(m)) return false; clearTimeout(timer); resolve(m); return true; });
  });
  return seen;
}

test('two people and a bot play a whole game, surviving a restart', async () => {
  const anna = await post('create', { name: 'Anna' });
  const ben = await post('join', { code: anna.code.toLowerCase(), name: 'Ben' });
  assert.equal(anna.status, 200);
  assert.equal(ben.status, 200);
  assert.equal((await lobby(ben, { type: 'start' })).status, 403, 'only the host starts');
  await lobby(anna, { type: 'addBot' });
  await lobby(anna, { type: 'options', options: { target: 7, map: 'embers' } });
  let streams = [await follow(anna), await follow(ben)];
  await streams[0].until((m) => m.seats.length === 3 && m.options.target === 7 && m.preview);
  assert.equal((await lobby(anna, { type: 'start' })).status, 200);

  const people = [anna, ben];
  const memory = [{}, {}];
  let restarted = false;
  for (let step = 0; step < 6000; step++) {
    const views = await Promise.all(streams.map((s) => s.until((m) => m.game)));
    const [a, b] = views.map((m) => m.game);
    if (a.phase === 'over') break;
    assert.equal(a.players[1].hand, undefined, 'Anna cannot see Ben’s cards');
    if (!restarted && a.turn > 8) {
      restarted = true;
      await new Promise((r) => { setTimeout(r, 700); }); // let the save settle
      streams.forEach((s) => s.close());
      await halt();
      await start();
      const { games } = await post('check', { games: [anna, ben, { code: 'ZZZZ', token: 'x' }] });
      assert.deepEqual(games.map((x) => x.name), ['Anna', 'Ben']);
      streams = [await follow(anna), await follow(ben)];
      continue;
    }
    let acted = false;
    for (const [i, view] of [a, b].entries()) {
      const action = chooseAction(view, memory[i]);
      if (!action || action.wait) continue;
      const { seq } = view;
      const r = await move(people[i], action);
      // A bot may have moved in between, which makes a stale choice invalid; that is fine.
      if (r.status === 200) await Promise.all(streams.map((s) => s.until((m) => m.game && m.game.seq > seq)));
      acted = true;
      break;
    }
    if (!acted) {
      const { seq } = a;
      await Promise.race([streams[0].until((m) => m.game.seq > seq), new Promise((r) => { setTimeout(r, 400); })]);
    }
  }
  const end = await streams[0].until((m) => m.game?.phase === 'over');
  assert.ok(restarted);
  assert.ok(end.game.players[end.game.winner].light >= 7);
  assert.equal((await lobby(anna, { type: 'again' })).status, 200);
  await streams[1].until((m) => !m.game && m.preview);
  streams.forEach((s) => s.close());
});

test('bad requests are refused politely', async () => {
  const cat = await post('create', { name: 'Cat' });
  const checks = [
    [await post('create', { name: '   ' }), 400],
    [await post('join', { code: 'QQQQ', name: 'X' }), 404],
    [await post('nope', {}), 404],
    [await post('constructor', {}), 404],
    [await post('create', { name: 'X' }, { 'content-type': 'text/plain' }), 415],
    [await lobby({ code: cat.code, token: 'wrong' }, { type: 'start' }), 403],
    [await lobby(cat, { type: 'start' }), 400],
    [await lobby(cat, { type: 'toString' }), 400],
    [await lobby(cat, { type: 'options', options: { map: 'nowhere' } }), 400],
    [await move(cat, { type: 'roll' }), 400],
    [await post('create', { name: 'x'.repeat(30000) }).catch(() => ({ status: 413 })), 413],
  ];
  for (const [got, want] of checks) {
    assert.equal(got.status, want);
    if (got.error) assert.doesNotMatch(got.error, /server\.js|undefined|TypeError/);
  }
});

test('only files in the public folder are served', async () => {
  for (const p of ['/', '/app.js', '/engine/game.js', '/style.css', '/favicon.svg']) {
    assert.equal((await fetch(BASE + p)).status, 200, p);
  }
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/..%5cserver.js', '/saves', '/engine', '/%E0%A4%A']) {
    assert.ok([400, 404].includes((await fetch(BASE + p)).status), p);
  }
});

test('a full table and a started game turn people away', async () => {
  const host = await post('create', { name: 'Dee' });
  for (let i = 0; i < 5; i++) await lobby(host, { type: 'addBot' });
  assert.equal((await post('join', { code: host.code, name: 'Late' })).status, 400);
  await lobby(host, { type: 'start' });
  const late = await post('join', { code: host.code, name: 'Later' });
  assert.match(late.error, /already started/);
});
