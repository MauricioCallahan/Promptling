import test from 'node:test';
import assert from 'node:assert/strict';
import { parseToolsAction, statusMark, toolsMenu, toolsState, ToolsMenuItem, ToolsMenuState } from './toolsMenu';

const base: ToolsMenuState = { tools: { webSearch: true, webFetch: false }, servers: [], status: [], off: [], approval: {}, chat: undefined, allowed: false, list: 'ok' };
const find = (items: ToolsMenuItem[], label: string) => items.find((i) => i.label === label);

test('marks: connected, failed, needs sign-in, anything else unknown', () => {
  assert.deepEqual(['connected', 'failed', 'needs-auth', 'pending', 'invalid', undefined].map(statusMark), ['✓', '✕', '!', '–', '–', '–']);
});
test('web tools are checkboxes that follow the settings', () => {
  const m = toolsMenu(base);
  assert.deepEqual([m[0], m[1]], [
    { label: 'Web search', type: 'checkbox', checked: true, action: 'tool:webSearch' },
    { label: 'Web fetch', type: 'checkbox', checked: false, action: 'tool:webFetch' },
  ]);
  assert.equal(m.some((i) => i.submenu), false); // no connectors, no connector rows
});
test('each connector is a submenu with a mark, an On checkbox and approval radios; none set is Ask first', () => {
  const m = toolsMenu({
    ...base,
    servers: ['files', 'broken'],
    status: [
      { name: 'files', status: 'connected' },
      { name: 'broken', status: 'failed' },
      { name: 'claude.ai Gmail', status: 'needs-auth', claudeAi: true },
      { name: 'claude.ai Notion', status: 'connected', claudeAi: true },
    ],
    off: ['claude.ai Notion'],
    approval: { 'claude.ai Gmail': 'auto', files: 'deny' },
  });
  const files = find(m, '✓ files')!;
  assert.deepEqual(files.submenu!.map((i) => [i.label, i.checked, i.action]), [
    ['On', true, 'on:files'],
    [undefined, undefined, undefined],
    ['Ask first', false, 'approval:files:ask'],
    ['Run without asking', false, 'approval:files:auto'],
    ['Deny', true, 'approval:files:deny'],
  ]);
  assert.ok(find(m, '✕ broken'));
  const gmail = find(m, '! Gmail (claude.ai)')!;
  assert.equal(gmail.submenu![0].checked, true);
  assert.equal(gmail.submenu!.find((i) => i.checked && i.type === 'radio')!.action, 'approval:claude.ai Gmail:auto');
  const notion = find(m, '✓ Notion (claude.ai)')!;
  assert.equal(notion.submenu![0].checked, false);
  assert.equal(notion.submenu!.find((i) => i.checked && i.type === 'radio')!.label, 'Ask first');
});
test('a server in mcp.json with no status yet is unknown; a connector is listed once', () => {
  const m = toolsMenu({ ...base, servers: ['echo'], status: [{ name: 'claude.ai Gmail', status: 'connected', claudeAi: true }, { name: 'claude.ai Gmail', status: 'connected', claudeAi: true }] });
  assert.ok(find(m, '– echo'));
  assert.equal(m.filter((i) => i.label === '✓ Gmail (claude.ai)').length, 1);
});
test('leaked user-scope servers are not listed', () => {
  const m = toolsMenu({ ...base, status: [{ name: 'leaky', status: 'connected', user: true }] });
  assert.equal(JSON.stringify(m).includes('leaky'), false);
});
test('an ampersand in a name is doubled', () => {
  assert.ok(find(toolsMenu({ ...base, servers: ['a&b'] }), '– a&&b'));
});
test('Reset approvals is disabled without a chat; Open and Reload are always there', () => {
  const tail = (chat?: string) => toolsMenu({ ...base, chat }).slice(-3);
  assert.deepEqual(tail().map((i) => [i.action, i.enabled ?? true]), [['open-mcp', true], ['reload', true], ['reset-chat', false]]);
  assert.equal(tail('abc')[2].enabled, true);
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
  assert.deepEqual(st.items.map((i) => [i.key, i.label, i.on, i.mark]), [
    ['webSearch', 'Web search', true, ''],
    ['webFetch', 'Web fetch', false, ''],
    ['echo', 'echo', true, '–'],
    ['claude.ai Gmail', 'Gmail (claude.ai)', true, '✕'],
    ['claude.ai Notion', 'Notion (claude.ai)', false, '✓'],
  ]);
});
test('toolsState is 0 with everything off, and carries nothing but names and marks', () => {
  const st = toolsState({ ...base, tools: { webSearch: false, webFetch: false }, servers: ['a'], off: ['a'] });
  assert.equal(st.count, 0);
  assert.deepEqual(Object.keys(st.items[0]).sort(), ['key', 'label', 'mark', 'on']);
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
test('parseToolsAction reads every action id the menu makes, names with spaces and colons included', () => {
  assert.deepEqual(parseToolsAction('tool:webSearch'), { kind: 'tool', key: 'webSearch' });
  assert.deepEqual(parseToolsAction('on:claude.ai Gmail'), { kind: 'on', name: 'claude.ai Gmail' });
  assert.deepEqual(parseToolsAction('approval:claude.ai Gmail:auto'), { kind: 'approval', name: 'claude.ai Gmail', mode: 'auto' });
  assert.deepEqual(parseToolsAction('approval:a:b:deny'), { kind: 'approval', name: 'a:b', mode: 'deny' });
  for (const id of ['open-mcp', 'reload', 'reset-chat'] as const) assert.deepEqual(parseToolsAction(id), { kind: id });
  for (const id of ['', ':', 'tool:', 'on:', 'approval:x', 'approval:x:', 'approval::ask', 'nope:x', 'reloads', ':x'])
    assert.equal(parseToolsAction(id), undefined, id);
  // Every action the menu builds parses back.
  const menu = toolsMenu({ ...base, servers: ['echo'], status: [{ name: 'claude.ai Gmail', status: 'connected', claudeAi: true }], chat: 'c' });
  const ids = (items: ToolsMenuItem[]): string[] => items.flatMap((i) => [...(i.action ? [i.action] : []), ...ids(i.submenu ?? [])]);
  for (const id of ids(menu)) assert.ok(parseToolsAction(id), id);
});
