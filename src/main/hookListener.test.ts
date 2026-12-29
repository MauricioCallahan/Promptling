import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createHookListener, hookStatusLine, type HookListenerStatus } from './hookListener';
import type { HookEvent } from './hookEvent';

const TOKEN = 'a'.repeat(64);
const BODY = JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 'sess-1', cwd: '/tmp/x', tool_input: { command: 'SECRET' } });

function post(port: number, o: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {}): Promise<number | 'refused'> {
  return new Promise((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, agent: false, method: o.method ?? 'POST', path: o.path ?? '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN, ...o.headers } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', () => resolve('refused'));
    req.end(o.body ?? BODY);
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !f(); i++) await wait(10);
}

function make() {
  const events: HookEvent[] = [];
  const statuses: HookListenerStatus[] = [];
  const l = createHookListener({ onEvent: (e) => events.push(e), onStatus: (s) => statuses.push(s) });
  return { l, events, statuses };
}

test('the right token reaches the callback with only the kept fields', async () => {
  const { l, events } = make();
  const s = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(s.state, 'listening');
  assert.equal(await post(s.port!), 204);
  await until(() => events.length > 0);
  assert.deepEqual(events, [{ event: 'PreToolUse', session: 'sess-1', cwd: '/tmp/x' }]);
  await l.close();
});

// An empty 204 is no decision: Promptling only watches, the prompt stays with Claude Code.
test('a PermissionRequest gets 204 with an empty body, so no decision', async () => {
  const { l, events } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  const body = JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: 'sess-1', cwd: '/tmp/x', tool_name: 'Bash', tool_input: { command: 'SECRET' } });
  const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, agent: false, method: 'POST', path: '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN } },
      (r) => {
        let text = '';
        r.setEncoding('utf8');
        r.on('data', (c: string) => (text += c));
        r.on('end', () => resolve({ status: r.statusCode ?? 0, body: text }));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
  assert.deepEqual(res, { status: 204, body: '' });
  await until(() => events.length > 0);
  assert.deepEqual(events, [{ event: 'PermissionRequest', session: 'sess-1', cwd: '/tmp/x' }]);
  await l.close();
});

test('a wrong token gets 403, an Origin 403, GET 405, other path 404, and nothing reaches the callback', async () => {
  const { l, events } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(await post(port!, { headers: { 'X-Promptling-Token': 'b'.repeat(64) } }), 403);
  assert.equal(await post(port!, { headers: { Origin: 'http://evil.example' } }), 403);
  assert.equal(await post(port!, { method: 'GET' }), 405);
  assert.equal(await post(port!, { path: '/other' }), 404);
  assert.equal(await post(port!, { headers: { 'Content-Type': 'text/plain' } }), 415);
  await wait(50);
  assert.equal(events.length, 0);
  await l.close();
});

test('a self request is answered 204 and dropped', async () => {
  const { l, events } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(await post(port!, { headers: { 'X-Promptling-Self': '1' } }), 204);
  await wait(50);
  assert.equal(events.length, 0);
  await l.close();
});

test('a body over 64 KB is dropped', async () => {
  const { l, events } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(await post(port!, { body: 'x'.repeat(100 * 1024) }), 413);
  await wait(50);
  assert.equal(events.length, 0);
  await l.close();
});

test('a chunked body that grows past 64 KB after the 204 is dropped, and the listener keeps answering', async () => {
  const { l, events } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  const status = await new Promise<number | 'refused'>((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'POST', path: '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN, 'Transfer-Encoding': 'chunked' } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', () => {});
    const pad = 'x'.repeat(10 * 1024);
    req.write('{"hook_event_name":"PreToolUse","session_id":"sess-1","pad":"');
    for (let i = 0; i < 10; i++) req.write(pad);
    req.end('"}');
  });
  assert.equal(status, 204);
  await wait(50);
  assert.equal(events.length, 0);
  assert.equal(await post(port!), 204);
  await until(() => events.length > 0);
  assert.equal(events.length, 1);
  await l.close();
});

test('it binds 127.0.0.1 only', async () => {
  const { l } = make();
  const s = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(s.address, '127.0.0.1');
  await l.close();
});

test('off when disabled or without a token', async () => {
  const { l } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal((await l.apply({ enabled: false, port: port!, token: TOKEN })).state, 'off');
  assert.equal(await post(port!), 'refused');
  assert.equal((await l.apply({ enabled: true, port: port!, token: undefined })).state, 'off');
  assert.equal(await post(port!), 'refused');
  await l.close();
});

test('a new port moves the listener', async () => {
  const { l } = make();
  const p1 = await freePort();
  await l.apply({ enabled: true, port: p1, token: TOKEN });
  assert.equal(await post(p1), 204);
  const p2 = await freePort();
  const s = await l.apply({ enabled: true, port: p2, token: TOKEN });
  assert.equal(s.port, p2);
  assert.equal(await post(p1), 'refused');
  assert.equal(await post(p2), 204);
  await l.close();
});

test('a busy port gives busy, reported once', async () => {
  const { l, statuses } = make();
  const holder = net.createServer();
  await new Promise<void>((r) => holder.listen(0, '127.0.0.1', r));
  const port = (holder.address() as net.AddressInfo).port;
  const s = await l.apply({ enabled: true, port, token: TOKEN });
  assert.deepEqual(s, { state: 'busy', port, code: 'EADDRINUSE' });
  await l.apply({ enabled: true, port, token: TOKEN });
  assert.equal(statuses.filter((x) => x.state === 'busy').length, 1);
  await new Promise((r) => holder.close(r));
  await l.close();
});

test('close() frees the port', async () => {
  const { l } = make();
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  await l.close();
  assert.equal(l.status().state, 'off');
  const s = net.createServer();
  await new Promise<void>((r, j) => s.once('error', j).listen(port!, '127.0.0.1', r));
  await new Promise((r) => s.close(r));
});

test('a throwing onEvent leaves the listener answering', async () => {
  let n = 0;
  const l = createHookListener({
    onEvent: () => {
      n++;
      throw new Error('boom');
    },
  });
  const { port } = await l.apply({ enabled: true, port: 0, token: TOKEN });
  assert.equal(await post(port!), 204);
  await until(() => n > 0);
  assert.equal(await post(port!), 204);
  await l.close();
});

test('hookStatusLine shows only a busy or failed port, and only while on', () => {
  assert.equal(hookStatusLine({ state: 'off' }, true), undefined);
  assert.equal(hookStatusLine({ state: 'listening', port: 5000 }, true), undefined);
  assert.equal(hookStatusLine({ state: 'busy', port: 5000, code: 'EADDRINUSE' }, true), 'Port 5000 is in use: change hooks.port');
  assert.equal(hookStatusLine({ state: 'failed', port: 5000, code: 'EACCES' }, true), 'Could not listen on port 5000');
  assert.equal(hookStatusLine({ state: 'busy', port: 5000 }, false), undefined);
});
