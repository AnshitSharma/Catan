import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAction } from '../public/engine/bot.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 20000 + Math.floor(Math.random() * 20000);
const BASE = `http://127.0.0.1:${PORT}`;
const saves = fs.mkdtempSync(path.join(os.tmpdir(), 'lanternreach-test-'));
let server;

async function start(extra = { NO_LIMITS: '1' }) {
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT, HOST: '127.0.0.1', LANTERN_SAVES: saves, BOT_PACE: '0.004', ...extra },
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

/** Listen as a seat or a watcher; `until` resolves with the first message that passes. */
async function follow(hello) {
  const socket = new WebSocket(`ws://127.0.0.1:${PORT}/live`);
  const seen = { last: null, waiters: [], close: () => socket.close() };
  seen.closed = new Promise((r) => { socket.onclose = (e) => r(e.code); });
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('no connection')); });
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.beat) return;
    seen.last = m;
    seen.waiters = seen.waiters.filter((w) => !w(m));
  };
  socket.send(JSON.stringify(hello));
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
      const { games } = await post('check', { games: [anna, ben, { code: 'ZZZZZZ', token: 'x' }] });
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
    [await post('join', { code: 'QQQQQQ', name: 'X' }), 404],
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

test('an invite link shows who is waiting, and friends can say they are ready', async () => {
  const host = await post('create', { name: 'Eve' });
  assert.match(host.code, /^[A-Z]{6}$/);
  const seen = await post('look', { code: host.code });
  assert.deepEqual([seen.host, seen.started, seen.full, seen.seats.length], ['Eve', false, false, 1]);
  assert.ok(!JSON.stringify(seen).includes(host.token), 'an invite never reveals a seat token');
  const fay = await post('join', { code: host.code, name: 'Fay' });
  const stream = await follow(host);
  assert.equal((await stream.until((m) => m.seats.length === 2)).seats[1].ready, false);
  await lobby(fay, { type: 'ready', ready: true });
  await stream.until((m) => m.seats[1].ready);
  stream.close();
});

test('people can watch a game without seeing any cards', async () => {
  const host = await post('create', { name: 'Gil' });
  await lobby(host, { type: 'addBot' });
  await lobby(host, { type: 'start' });
  const [me, watcher] = [await follow(host), await follow({ code: host.code, watch: true })];
  const m = await watcher.until((x) => x.game);
  assert.equal(m.me, null);
  assert.equal(m.game.legal, null);
  assert.equal(m.watching, 1);
  for (const p of m.game.players) assert.deepEqual([p.hand, p.cards], [undefined, undefined]);
  assert.ok(!JSON.stringify(m).includes(host.token));
  await me.until((x) => x.watching === 1);
  watcher.close();
  await me.until((x) => x.watching === 0);
  me.close();
});

test('live connections without a seat are closed', async () => {
  const host = await post('create', { name: 'Hal' });
  assert.equal(await (await follow({ code: host.code, token: 'wrong' })).closed, 4003);
  assert.equal(await (await follow({ code: 'QQQQQQ', watch: true })).closed, 4004);
  assert.equal(await (await follow('nonsense')).closed, 4004);
});

/** Send bytes no browser would, and wait for the server to hang up. */
const raw = (text) => new Promise((resolve) => {
  let got = '';
  const socket = net.connect(PORT, '127.0.0.1', () => socket.write(text));
  socket.on('data', (d) => { got += d; });
  socket.on('error', () => {});
  socket.on('close', () => resolve(got));
});
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('malformed requests cannot stop the server', async () => {
  const kit = await post('create', { name: 'Kit' });
  const seat = await follow(kit);
  await seat.until((m) => m.seats.length === 1);
  assert.match(await raw('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'), /^HTTP\/1.1 404/);
  assert.match(await raw('GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'), /^HTTP\/1.1 404/);
  for (const code of [{ toString: 1 }, [], 7, null]) {
    assert.equal(await (await follow({ code })).closed, 4004);
    assert.equal((await post('look', { code })).status, 404);
  }
  assert.equal((await lobby(kit, { type: 'chat', text: 'still here' })).status, 200);
  await seat.until((m) => m.chat.at(-1)?.text === 'still here');
  seat.close();
});

test('chat keeps its names when someone leaves, and hidden boards are new boards', async () => {
  const lou = await post('create', { name: 'Lou' });
  const mia = await post('join', { code: lou.code, name: 'Mia' });
  const ned = await post('join', { code: lou.code, name: 'Ned' });
  await lobby(mia, { type: 'chat', text: 'from Mia' });
  await lobby(ned, { type: 'chat', text: 'from Ned' });
  await lobby(mia, { type: 'leave' });
  const seat = await follow(lou);
  const { chat, seats, seed } = await seat.until((m) => m.seats.length === 2);
  assert.deepEqual(chat.map((c) => [seats[c.p]?.name ?? c.name, c.text]), [['Mia', 'from Mia'], ['Ned', 'from Ned']]);
  await lobby(lou, { type: 'options', options: { uncharted: true } });
  await seat.until((m) => m.options.uncharted && m.seed === null);
  await lobby(lou, { type: 'options', options: { uncharted: false } });
  assert.notEqual((await seat.until((m) => !m.options.uncharted)).seed, seed, 'the board everyone saw is not the hidden one');
  seat.close();
});

test('being connected keeps a lobby alive, and old saves are left alone', async () => {
  const oli = await post('create', { name: 'Oli' });
  await pause(700);
  const file = path.join(saves, `${oli.code}.json`);
  const long = new Date(Date.now() - 4 * 3600_000);
  fs.utimesSync(file, long, long);
  const seat = await follow(oli);
  await seat.until((m) => m.seats.length === 1);
  seat.close();
  await pause(900);
  const gone = await post('create', { name: 'Pip' });
  await pause(700);
  fs.utimesSync(path.join(saves, `${gone.code}.json`), long, long);
  const old = path.join(saves, 'OLDE.json');
  fs.writeFileSync(old, JSON.stringify({ code: 'OLDE', seats: [], game: { players: [{ hand: { driftwood: 1 } }] } }));
  await halt();
  await start();
  assert.equal((await post('look', { code: oli.code })).status, 200, 'someone was here a moment ago');
  assert.equal((await post('look', { code: gone.code })).status, 404, 'nobody came back for hours');
  assert.equal((await post('look', { code: 'OLDE' })).status, 404);
  assert.ok(fs.existsSync(old), 'the old file is not deleted');
});

test('another player can stand in for a host who drops out', async () => {
  await halt();
  await start({ NO_LIMITS: '1', HOST_GRACE: '400' });
  const quin = await post('create', { name: 'Quin' });
  const ray = await post('join', { code: quin.code, name: 'Ray' });
  await lobby(quin, { type: 'start' });
  const [host, guest] = [await follow(quin), await follow(ray)];
  await guest.until((m) => m.host === 0 && m.seats[0].online);
  assert.equal((await lobby(ray, { type: 'away', seat: 0, away: true })).status, 403);
  host.close();
  await guest.until((m) => m.host === 1);
  assert.equal((await lobby(ray, { type: 'away', seat: 0, away: true })).status, 200);
  await guest.until((m) => m.seats[0].away);
  const back = await follow(quin);
  await back.until((m) => m.host === 0 && !m.seats[0].away);
  back.close();
  guest.close();
});

test('a flood of new games from one visitor is slowed down', async () => {
  await halt();
  await start({});
  const from = (ip) => ({ 'content-type': 'application/json', 'x-forwarded-for': `6.6.6.6, ${ip}` });
  const tries = await Promise.all(Array.from({ length: 20 }, () => post('create', { name: 'Ivy' }, from('9.9.9.9'))));
  assert.equal(tries.filter((r) => r.status === 200).length, 12);
  assert.ok(tries.some((r) => r.status === 429 && /Wait a moment/.test(r.error)));
  assert.equal((await post('create', { name: 'Jo' }, from('8.8.4.4'))).status, 200, 'other visitors are not affected');
  const info = await (await fetch(`${BASE}/api/info`, { headers: from('9.9.9.9') })).json();
  assert.deepEqual(info.addresses, [], 'home network addresses stay private');
  // Someone who keeps trying gets back in as soon as the allowance refills.
  await Promise.all(Array.from({ length: 34 }, () => post('look', { code: 'QQQQQQ' }, from('7.7.7.7'))));
  const again = [];
  for (let i = 0; i < 16; i++) { again.push((await post('look', { code: 'QQQQQQ' }, from('7.7.7.7'))).status); await pause(200); }
  assert.ok(again.includes(429) && again.includes(404), again.join());
});
