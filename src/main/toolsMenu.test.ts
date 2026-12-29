import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsState, ToolsMenuState } from './toolsMenu';

const base: ToolsMenuState = { tools: { webSearch: true, webFetch: false }, servers: [], status: [], off: [], approval: {}, chat: undefined, allowed: false, list: 'ok' };

test('toolsState lists a connector once, after the mcp.json servers', () => {
  const gmail = { name: 'claude.ai Gmail', status: 'connected', claudeAi: true as const };
  const st = toolsState({ ...base, servers: ['echo'], status: [gmail, gmail] });
  assert.deepEqual(st.items.slice(2).map((i) => i.key), ['echo', 'claude.ai Gmail']);
});
test('toolsState does not list leaked user-scope servers', () => {
  const st = toolsState({ ...base, status: [{ name: 'leaky', status: 'connected', user: true }] });
  assert.equal(JSON.stringify(st).includes('leaky'), false);
});

test('toolsState counts web tools on plus connectors not off, whatever their status', () => {
  const st = toolsState({
    ...base,
    servers: ['echo'],
    off: ['claude.ai Notion'],
    status: [
      { name: 'claude.ai Gmail', status: 'failed', claudeAi: true },
      { name: 'claude.ai Notion', status: 'connected', claudeAi: true },
      { name: 'leaky', status: 'connected', user: true },
    ],
  });
  assert.equal(st.count, 3); // web search, echo, Gmail
  assert.deepEqual(st.items.map((i) => [i.key, i.label, i.on]), [
    ['webSearch', 'Web search', true],
    ['webFetch', 'Web fetch', false],
    ['echo', 'echo', true],
    ['claude.ai Gmail', 'Gmail (claude.ai)', true],
    ['claude.ai Notion', 'Notion (claude.ai)', false],
  ]);
});
test('toolsState is 0 with everything off, and its web tools carry only a key, a label and on', () => {
  const st = toolsState({ ...base, tools: { webSearch: false, webFetch: false }, servers: ['a'], off: ['a'] });
  assert.equal(st.count, 0);
  assert.deepEqual(Object.keys(st.items[0]).sort(), ['key', 'label', 'on']);
});
test('toolsState gives each connector its approval, status and where it is from; a missing approval is ask', () => {
  const st = toolsState({
    ...base,
    servers: ['files', 'constructor'],
    status: [
      { name: 'files', status: 'failed', error: 'secret' },
      { name: 'claude.ai Gmail', status: 'needs-auth', claudeAi: true },
    ],
    approval: { files: 'deny', 'claude.ai Gmail': 'auto' },
  });
  assert.deepEqual(st.items.slice(2).map((i) => [i.key, i.approval, i.status, i.claudeAi]), [
    ['files', 'deny', 'failed', false],
    ['constructor', 'ask', 'unknown', false],
    ['claude.ai Gmail', 'auto', 'needs-auth', true],
  ]);
  assert.equal(JSON.stringify(st).includes('secret'), false);
  for (const web of st.items.slice(0, 2)) assert.deepEqual([web.approval, web.status, web.claudeAi], [undefined, undefined, undefined]);
});
test('toolsState statuses: invalid counts as failed; pending, anything else and none as unknown', () => {
  const of = (status?: string) => toolsState({ ...base, servers: ['a'], status: status === undefined ? [] : [{ name: 'a', status }] }).items[2].status;
  assert.deepEqual(['connected', 'failed', 'invalid', 'needs-auth', 'pending', 'odd', '', undefined].map(of), ['connected', 'failed', 'failed', 'needs-auth', 'unknown', 'unknown', 'unknown', 'unknown']);
});
test('toolsState canReset needs a chat that is showing and has an Allow for this chat; list passes through', () => {
  const reset = (chat: string | undefined, allowed: boolean) => toolsState({ ...base, chat, allowed }).canReset;
  assert.deepEqual([reset('c', true), reset('c', false), reset(undefined, true), reset(undefined, false)], [true, false, false, false]);
  for (const list of ['checking', 'ok', 'failed'] as const) assert.equal(toolsState({ ...base, list }).list, list);
});
