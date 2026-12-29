import test from 'node:test';
import assert from 'node:assert/strict';
import { awaited, backTo, connectorsValue, CONNECTORS_URL, pageRows, statusText, type MenuItem, type MenuState, type Page, type Row } from './plusMenu.js';

const web = (webSearch = true, webFetch = true): MenuItem[] => [
  { key: 'webSearch', label: 'Web search', on: webSearch },
  { key: 'webFetch', label: 'Web fetch', on: webFetch },
];
const own = (name: string, more: Partial<MenuItem> = {}): MenuItem => ({ key: name, label: name, on: true, approval: 'ask', status: 'connected', claudeAi: false, ...more });
const ai = (name: string, more: Partial<MenuItem> = {}): MenuItem => own(`claude.ai ${name}`, { label: `${name} (claude.ai)`, claudeAi: true, ...more });
const state = (connectors: MenuItem[] = [], more: Partial<MenuState> = {}): MenuState => ({ items: [...web(), ...connectors], canReset: false, list: 'ok', ...more });

// One short line per row, so a whole page reads at a glance.
const brief = (rows: Row[]) =>
  rows.map((r) => (r.kind === 'divider' ? '---' : `${r.kind}:${r.label}`));
const rowsOf = <K extends Row['kind']>(rows: Row[], kind: K) => rows.filter((r): r is Extract<Row, { kind: K }> => r.kind === kind);

test('menu: Tools and Connectors with their counts, and no back row', () => {
  const p = pageRows(state([ai('Gmail'), ai('Notion', { on: false }), own('files')]), 'menu');
  assert.equal(p.title, undefined);
  assert.deepEqual(p.rows, [
    { kind: 'nav', key: 'tools', icon: 'wrench', label: 'Tools', value: '2 on' },
    { kind: 'nav', key: 'connectors', icon: 'plug', label: 'Connectors', value: '2 on' },
  ]);
});
test('menu: Ask me again sits below a divider only when the chat can be reset', () => {
  const rows = pageRows(state([], { canReset: true }), 'menu').rows;
  assert.deepEqual(rows.slice(2), [{ kind: 'divider' }, { kind: 'action', key: 'reset-chat', icon: 'list-restart', label: 'Ask me again in this chat' }]);
});
test('menu: zero counts say None on; the Tools count is web tools only', () => {
  const rows = pageRows({ items: [...web(false, false), own('a', { on: false })], canReset: false, list: 'ok' }, 'menu').rows;
  assert.deepEqual(rowsOf(rows, 'nav').map((r) => r.value), ['None on', 'None on']);
  assert.equal(rowsOf(pageRows(state([own('a')], { items: [...web(true, false), own('a')] }), 'menu').rows, 'nav')[0].value, '1 on');
  assert.deepEqual(connectorsValue(state()), { value: 'None on' });
});
test('the Connectors value: sign-in, then cannot connect, then Checking, then the count; only connectors that are on', () => {
  const auth = (n: string) => ai(n, { status: 'needs-auth' });
  const bad = (n: string) => own(n, { status: 'failed' });
  const v = (items: MenuItem[], list: MenuState['list'] = 'ok') => connectorsValue(state(items, { list }));
  assert.deepEqual(v([auth('a'), bad('b')], 'checking'), { value: '1 needs sign-in', dot: 'accent' });
  assert.deepEqual(v([auth('a'), auth('c')]), { value: '2 need sign-in', dot: 'accent' });
  assert.deepEqual(v([bad('b'), own('x')], 'checking'), { value: "1 can't connect", dot: 'danger' });
  assert.deepEqual(v([bad('b'), bad('c')]), { value: "2 can't connect", dot: 'danger' });
  assert.deepEqual(v([own('x')], 'checking'), { value: 'Checking…' });
  assert.deepEqual(v([own('x')], 'failed'), { value: '1 on' });
  assert.deepEqual(v([{ ...auth('a'), on: false }, { ...bad('b'), on: false }, own('x')]), { value: '1 on' });
});
test('status words: the first row of the table that applies', () => {
  const off = { on: false };
  assert.deepEqual(statusText(ai('a', { ...off, status: 'needs-auth', approval: 'deny' })), { text: 'Off' });
  assert.deepEqual(statusText(own('a', { ...off, status: 'failed' })), { text: 'Off' });
  assert.deepEqual(statusText(ai('a', { status: 'needs-auth', approval: 'auto' })), { text: 'Needs sign-in on claude.ai', dot: 'accent' });
  assert.deepEqual(statusText(own('a', { status: 'needs-auth' })), { text: 'Needs sign-in', dot: 'accent' });
  assert.deepEqual(statusText(own('a', { status: 'failed', approval: 'deny' })), { text: 'Could not connect', dot: 'danger' });
  for (const status of ['connected', 'unknown'] as const) {
    assert.deepEqual((['ask', 'auto', 'deny'] as const).map((approval) => statusText(own('a', { status, approval }))), [
      { text: 'Ask first' }, { text: 'Runs without asking' }, { text: 'Denied' },
    ]);
  }
});
test('tools page: both web tools with their icon, description and switch', () => {
  const p = pageRows({ ...state([own('webSearch')]), items: [...web(true, false), own('webSearch')] }, 'tools');
  assert.equal(p.title, 'Tools');
  assert.deepEqual(p.rows, [
    { kind: 'tool', key: 'webSearch', icon: 'globe', label: 'Web search', status: 'Finds pages on the web', on: true },
    { kind: 'tool', key: 'webFetch', icon: 'link', label: 'Web fetch', status: 'Opens and reads a page', on: false },
  ]);
});
test('connectors page: one row each, then the link and Reload', () => {
  const p = pageRows(state([own('files', { on: false }), ai('Gmail', { status: 'needs-auth' })]), 'connectors');
  assert.equal(p.title, 'Connectors');
  assert.deepEqual(p.rows.slice(0, 2), [
    { kind: 'connector', key: 'files', letter: 'f', label: 'files', status: 'Off', dot: undefined, on: false },
    { kind: 'connector', key: 'claude.ai Gmail', letter: 'G', label: 'Gmail', status: 'Needs sign-in on claude.ai', dot: 'accent', on: true },
  ]);
  assert.deepEqual(brief(p.rows.slice(2)), ['---', 'link:Add connectors on claude.ai', 'action:Reload connectors']);
  assert.equal(rowsOf(p.rows, 'link')[0].href, CONNECTORS_URL);
  assert.equal(CONNECTORS_URL, 'https://claude.ai/customize/connectors');
});
test('connectors page with nothing to list: checking, none, could not read', () => {
  const of = (list: MenuState['list']) => brief(pageRows(state([], { list }), 'connectors').rows);
  assert.deepEqual(of('checking'), ['notice:Checking your connectors…']);
  assert.deepEqual(of('ok'), ['notice:No connectors on your Claude account yet.', 'link:Add connectors on claude.ai', 'action:Reload connectors']);
  assert.deepEqual(of('failed'), ['notice:Could not read your connectors.', 'action:Reload connectors']);
});
test('connectors page: Checking and Could not read go under the mcp.json servers', () => {
  const of = (list: MenuState['list']) => brief(pageRows(state([own('files')], { list }), 'connectors').rows);
  const tail = ['---', 'link:Add connectors on claude.ai', 'action:Reload connectors'];
  assert.deepEqual(of('checking'), ['connector:files', 'notice:Checking your connectors…', ...tail]);
  assert.deepEqual(of('failed'), ['connector:files', 'notice:Could not read your connectors.', ...tail]);
  assert.deepEqual(of('ok'), ['connector:files', ...tail]);
});
test('a working connector: its switch and the three choices with a tick on the current one', () => {
  const p = pageRows(state([ai('Gmail', { approval: 'auto' })]), { connector: 'claude.ai Gmail' });
  assert.equal(p.title, 'Gmail');
  assert.deepEqual(p.rows, [
    { kind: 'switch', key: 'claude.ai Gmail', label: 'On', on: true },
    { kind: 'section', label: 'When Claude uses Gmail' },
    { kind: 'choice', key: 'ask', icon: 'hand', label: 'Ask first', checked: false, disabled: false },
    { kind: 'choice', key: 'auto', icon: 'zap', label: 'Run without asking', checked: true, disabled: false },
    { kind: 'choice', key: 'deny', icon: 'ban', label: 'Deny', checked: false, disabled: false },
  ]);
});
test('an off connector greys the choices out, whatever its status', () => {
  for (const item of [ai('a', { on: false, status: 'needs-auth' }), own('a', { on: false, status: 'failed' })]) {
    const rows = pageRows(state([item]), { connector: item.key }).rows;
    assert.deepEqual(rows.map((r) => r.kind), ['switch', 'section', 'choice', 'choice', 'choice']);
    assert.deepEqual(rowsOf(rows, 'choice').map((r) => r.disabled), [true, true, true]);
  }
});
test('needs sign-in: claude.ai has a link, mcp.json has none', () => {
  const of = (item: MenuItem) => pageRows(state([item]), { connector: item.key }).rows;
  const cloud = of(ai('Gmail', { status: 'needs-auth' }));
  assert.deepEqual(brief(cloud), ['switch:On', 'notice:Gmail needs you to sign in on claude.ai. Then press Reload connectors.', 'link:Sign in on claude.ai', 'action:Reload connectors']);
  assert.equal(rowsOf(cloud, 'link')[0].href, CONNECTORS_URL);
  assert.equal(rowsOf(cloud, 'notice')[0].dot, 'accent');
  assert.deepEqual(brief(of(own('gh', { status: 'needs-auth' }))), ['switch:On', 'notice:gh needs a sign-in. Check its entry in mcp.json.', 'action:Reload connectors']);
});
test('could not connect: the advice depends on where the connector is from', () => {
  const of = (item: MenuItem) => pageRows(state([item]), { connector: item.key }).rows;
  const cloud = of(ai('Gmail', { status: 'failed' }));
  assert.deepEqual(brief(cloud), ['switch:On', 'notice:Promptling could not connect to Gmail. Press Reload connectors, or check it on claude.ai.', 'action:Reload connectors']);
  assert.equal(rowsOf(cloud, 'notice')[0].dot, 'danger');
  assert.equal(brief(of(own('gh', { status: 'failed' })))[1], 'notice:Promptling could not connect to gh. Press Reload connectors, or check its entry in mcp.json.');
});
test('a claude.ai connector keeps " (claude.ai)" only when an mcp.json server has the same name, ignoring case', () => {
  const s = state([own('gmail'), ai('Gmail'), ai('Notion')]);
  assert.deepEqual(rowsOf(pageRows(s, 'connectors').rows, 'connector').map((r) => r.label), ['gmail', 'Gmail (claude.ai)', 'Notion']);
  const p = pageRows(s, { connector: 'claude.ai Gmail' });
  assert.equal(p.title, 'Gmail (claude.ai)');
  assert.equal(rowsOf(p.rows, 'section')[0].label, 'When Claude uses Gmail (claude.ai)');
});
test('the tile letter is one whole character', () => {
  const rows = rowsOf(pageRows(state([own('🚀 ship'), own('')]), 'connectors').rows, 'connector');
  assert.deepEqual(rows.map((r) => r.letter), ['🚀', '']);
});
test('a connector that is gone while its page is open gives the connectors page', () => {
  const s = state([own('files')]);
  for (const connector of ['claude.ai Gmail', 'webSearch']) assert.deepEqual(pageRows(s, { connector }), pageRows(s, 'connectors'));
  assert.equal(pageRows(s, { connector: 'gone' }).page, 'connectors');
  assert.deepEqual(pageRows(s, { connector: 'files' }).page, { connector: 'files' });
});
test('a connector missing while the list is being read, or could not be, is awaited; a read list without it is not', () => {
  const page: Page = { connector: 'claude.ai Gmail' };
  assert.equal(awaited(state([], { list: 'checking' }), page), true);
  assert.equal(awaited(state([], { list: 'failed' }), page), true);
  assert.equal(awaited(state([], { list: 'ok' }), page), false);
  assert.equal(awaited(state([ai('Gmail')], { list: 'checking' }), page), false);
  assert.equal(awaited(state([], { list: 'checking' }), 'connectors'), false);
});
test('back goes one step up; the menu has no step', () => {
  const pages: Page[] = ['menu', 'tools', 'connectors', { connector: 'x' }];
  assert.deepEqual(pages.map(backTo), [undefined, 'menu', 'menu', 'connectors']);
});
