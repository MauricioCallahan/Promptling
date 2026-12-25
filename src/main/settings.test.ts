import test from 'node:test';
import assert from 'node:assert/strict';
import { alertSettings, approvalRules, companionOn, companionView, connectorApprovals, connectorSettings, connectorsOff, DEFAULT_HOOK_PORT, DEFAULT_PET_ID, hookSettings, parseSettings, petSettings, toolSettings, uiSettings, withConnector, withTool } from './settings';

test('returns a valid settings object', () => {
  assert.deepEqual(parseSettings('{"x":1,"y":2}'), { x: 1, y: 2 });
});
test('keeps a hotkey string', () => {
  assert.deepEqual(parseSettings('{"hotkey":"Alt+Space"}'), { hotkey: 'Alt+Space' });
});
test('falls back to {} for JSON that is not an object', () => {
  for (const text of ['null', '5', '"x"', '[1]']) assert.deepEqual(parseSettings(text), {});
});
test('falls back to {} for invalid JSON', () => {
  assert.deepEqual(parseSettings('{oops'), {});
});

test('the pet is on with the default pet when nothing is set', () => {
  assert.deepEqual(petSettings({}), { enabled: true, id: DEFAULT_PET_ID });
});
test('keeps a valid pet setting', () => {
  assert.deepEqual(petSettings({ pet: { enabled: false, id: 'holy-knight' } }), { enabled: false, id: 'holy-knight' });
});
test('a non-boolean pet.enabled falls back to on', () => {
  for (const enabled of ['false', 0, null]) assert.equal(petSettings({ pet: { enabled } }).enabled, true);
});
test('a bad pet.id falls back to the default pet', () => {
  for (const id of ['../x', 'x.', '', '-x', 'a'.repeat(65), 5, null]) assert.equal(petSettings({ pet: { id } }).id, DEFAULT_PET_ID);
});
test('a pet setting that is not an object falls back to the defaults', () => {
  for (const pet of [true, 'cat', null]) assert.deepEqual(petSettings({ pet } as never), { enabled: true, id: DEFAULT_PET_ID });
});

test('compact mode is on when nothing is set', () => {
  assert.deepEqual(uiSettings({}), { compact: true });
});
test('ui.compact false keeps the full box', () => {
  assert.deepEqual(uiSettings({ ui: { compact: false } }), { compact: false });
});
test('a bad ui.compact or ui falls back to compact', () => {
  for (const compact of ['false', 0, null]) assert.equal(uiSettings({ ui: { compact } }).compact, true);
  for (const ui of [false, 'x', null]) assert.equal(uiSettings({ ui } as never).compact, true);
});

test('hooks are on by default with the default port and no token when nothing is set', () => {
  assert.deepEqual(hookSettings({}), { enabled: true, port: DEFAULT_HOOK_PORT, token: undefined });
  assert.deepEqual(hookSettings({}, false), { enabled: false, port: DEFAULT_HOOK_PORT, token: undefined });
  assert.equal(DEFAULT_HOOK_PORT, 47811);
});
test('a valid hooks object is kept', () => {
  const token = 'ab12'.repeat(16);
  assert.deepEqual(hookSettings({ hooks: { enabled: true, port: 50000, token } }), { enabled: true, port: 50000, token });
  assert.equal(hookSettings({ hooks: { port: 1024 } }).port, 1024);
  assert.equal(hookSettings({ hooks: { port: 65535 } }).port, 65535);
});
test('only a real boolean hooks.enabled is read; anything else is the default', () => {
  assert.equal(hookSettings({ hooks: { enabled: false } }).enabled, false);
  assert.equal(hookSettings({ hooks: { enabled: true } }, false).enabled, true);
  for (const enabled of ['true', 'false', 1, 0, null]) {
    assert.equal(hookSettings({ hooks: { enabled } }).enabled, true);
    assert.equal(hookSettings({ hooks: { enabled } }, false).enabled, false);
  }
});
test('a bad hooks.port falls back to the default', () => {
  for (const port of ['47811', 80, 1023, 65536, 47811.5, NaN, null]) assert.equal(hookSettings({ hooks: { port } }).port, DEFAULT_HOOK_PORT);
});
test('a bad hooks.token gives no token', () => {
  for (const token of ['ab12'.repeat(15), 'ab12'.repeat(16) + 'a', 'zz'.repeat(32), 5, null]) assert.equal(hookSettings({ hooks: { token } }).token, undefined);
});
test('hooks that is not an object falls back to the defaults', () => {
  for (const hooks of [true, 'x', null, []]) assert.deepEqual(hookSettings({ hooks } as never), { enabled: true, port: DEFAULT_HOOK_PORT, token: undefined });
});

test('web tools are on when nothing is set', () => {
  assert.deepEqual(toolSettings({}), { webSearch: true, webFetch: true });
});
test('only a real false turns a web tool off', () => {
  for (const v of ['false', 0, null, true]) assert.deepEqual(toolSettings({ tools: { webSearch: v, webFetch: v } }), { webSearch: true, webFetch: true });
  assert.deepEqual(toolSettings({ tools: { websearch: false, WebFetch: false } }), { webSearch: true, webFetch: true });
});
test('a tools setting that is not an object leaves the web tools on', () => {
  for (const tools of [false, 'off', null, []]) assert.deepEqual(toolSettings({ tools }), { webSearch: true, webFetch: true });
});
test('webSearch false turns off search only', () => {
  assert.deepEqual(toolSettings({ tools: { webSearch: false } }), { webSearch: false, webFetch: true });
});

test('a connector is off only for a real enabled: false; anything else leaves it on', () => {
  assert.deepEqual(connectorSettings({ connectors: { a: { enabled: false }, b: { enabled: true }, c: { enabled: 'false' }, d: {}, e: null, f: 5 } }), { a: false, b: true, c: true, d: true, e: true, f: true });
  for (const connectors of [undefined, null, 'off', ['a'], 5]) assert.deepEqual(connectorSettings({ connectors }), {});
});
test('approval rules keep plain tool names with allow, ask or deny', () => {
  const rules = { WebFetch: 'ask', mcp__github: 'allow', mcp__github__create_issue: 'deny' };
  assert.deepEqual(approvalRules({ tools: { approval: rules } }), rules);
  assert.deepEqual(approvalRules({}), {});
});
test('approval rules keep a hyphen inside a name (mcp__my-server) but not at the start', () => {
  assert.deepEqual(approvalRules({ tools: { approval: { 'mcp__my-server': 'allow', '-x': 'allow' } } }), { 'mcp__my-server': 'allow' });
});
test('approval rules drop unsafe names and unknown values, and a bad approval setting gives none', () => {
  const bad = { 'Web Fetch': 'allow', 'x & calc': 'allow', '--dangerously-skip-permissions': 'allow', '': 'allow', WebSearch: 'yes', Bash: true, WebFetch: 'ask' };
  assert.deepEqual(approvalRules({ tools: { approval: bad } }), { WebFetch: 'ask' });
  for (const approval of ['ask', null, ['WebFetch'], 5]) assert.deepEqual(approvalRules({ tools: { approval } }), {});
});
test('a connector, claude.ai or mcp.json, is off only for a real enabled: false', () => {
  const c = { 'claude.ai Gmail': { enabled: true }, 'claude.ai Notion': { enabled: 'false' }, 'claude.ai Figma': {}, 'claude.ai Drive': null, 'claude.ai Docs': { enabled: false }, echo: { enabled: false } };
  assert.deepEqual(connectorsOff({ connectors: c }), ['claude.ai Docs', 'echo']);
  for (const connectors of [undefined, null, 'false', 5, [], {}]) assert.deepEqual(connectorsOff({ connectors }), []);
});
test('a connector approval of ask, deny or auto becomes a rule for its tool prefix; tools.approval wins', () => {
  const connectors = {
    'claude.ai Gmail': { approval: 'auto' },
    'claude.ai Google Drive': { approval: 'deny' },
    'claude.ai Notion': { approval: 'ask' },
    echo: { approval: 'auto' },
    'claude.ai Figma': { approval: 'allow' }, // not a mode: dropped
    'claude.ai Docs': { approval: 'constructor' }, // not a mode: dropped
    ['x'.repeat(200)]: { approval: 'auto' }, // unsafe prefix: dropped
    bad: null,
  };
  assert.deepEqual(approvalRules({ connectors }), {
    mcp__claude_ai_Gmail: 'allow',
    mcp__claude_ai_Google_Drive: 'deny',
    mcp__claude_ai_Notion: 'ask',
    mcp__echo: 'allow',
  });
  assert.equal(approvalRules({ connectors, tools: { approval: { mcp__claude_ai_Gmail: 'ask' } } }).mcp__claude_ai_Gmail, 'ask');
});
test('withTool changes one web tool and keeps tools.approval and the other keys', () => {
  const s = { tools: { webSearch: true, approval: { Bash: 'ask' }, other: 1 } };
  assert.deepEqual(withTool(s, 'webSearch', false), { webSearch: false, approval: { Bash: 'ask' }, other: 1 });
  assert.deepEqual(withTool(s, 'webFetch', true), { webSearch: true, webFetch: true, approval: { Bash: 'ask' }, other: 1 });
  assert.deepEqual(s.tools.webSearch, true); // the input is not changed
  for (const tools of [undefined, null, 'x', 5, []]) assert.deepEqual(withTool({ tools }, 'webFetch', false), { webFetch: false });
  assert.deepEqual(withTool({}, 'approval' as never, true), {}); // not in the fixed list
});
test('withConnector changes one entry and keeps the other connectors and the entry\'s other field', () => {
  const s = { connectors: { echo: { enabled: false, approval: 'deny' }, 'claude.ai Gmail': { approval: 'ask' } } };
  assert.deepEqual(withConnector(s, 'echo', { enabled: true }), { echo: { enabled: true, approval: 'deny' }, 'claude.ai Gmail': { approval: 'ask' } });
  assert.deepEqual(withConnector(s, 'claude.ai Gmail', { approval: 'auto' }), { echo: { enabled: false, approval: 'deny' }, 'claude.ai Gmail': { approval: 'auto' } });
  assert.deepEqual(withConnector(s, 'new', { enabled: false }).new, { enabled: false });
  assert.deepEqual(withConnector(s, 'echo', { approval: 'allow' as never }).echo, { enabled: false, approval: 'deny' }); // not a mode
  for (const connectors of [undefined, null, 'x', 5, []]) assert.deepEqual(withConnector({ connectors }, 'echo', { enabled: false }), { echo: { enabled: false } });
  assert.deepEqual(withConnector({ connectors: { echo: null } }, 'echo', { approval: 'auto' }), { echo: { approval: 'auto' } });
});
test('connectorApprovals gives ask when none or an unknown value is set', () => {
  const connectors = { a: { approval: 'auto' }, b: { approval: 'deny' }, c: {}, d: null, e: { approval: 'allow' } };
  assert.deepEqual(connectorApprovals({ connectors }), { a: 'auto', b: 'deny', c: 'ask', d: 'ask', e: 'ask' });
  assert.deepEqual(connectorApprovals({}), {});
});
test('alertSettings falls back to needs-you and no snooze', () => {
  assert.deepEqual(alertSettings({}), { level: 'needs-you', snoozeUntil: undefined });
  for (const level of ['all', 'needs-you', 'off']) assert.equal(alertSettings({ alerts: { level } }).level, level);
  for (const level of ['Off', 'off ', 1, null, []]) assert.equal(alertSettings({ alerts: { level } }).level, 'needs-you');
  for (const alerts of ['x', [], null, 5]) assert.deepEqual(alertSettings({ alerts }), { level: 'needs-you', snoozeUntil: undefined });
  for (const snoozeUntil of ['123', -5, 0, NaN, Infinity]) assert.equal(alertSettings({ alerts: { snoozeUntil } }).snoozeUntil, undefined);
  assert.equal(alertSettings({ alerts: { snoozeUntil: 1700000000000 } }).snoozeUntil, 1700000000000);
});

test('the companion is on by default; only a real false turns it off', () => {
  assert.equal(companionOn({}), true);
  assert.equal(companionOn({ companion: false }), false);
  for (const companion of [true, 'false', 0, null]) assert.equal(companionOn({ companion }), true);
});
test('companion off hides the pet and the alerts; on leaves their own toggles in charge', () => {
  assert.deepEqual(companionView({}), { petShown: true, alertLevel: 'needs-you' });
  assert.deepEqual(companionView({ companion: false, pet: { enabled: true }, alerts: { level: 'all' } }), { petShown: false, alertLevel: 'off' });
  assert.deepEqual(companionView({ pet: { enabled: false }, alerts: { level: 'all' } }), { petShown: false, alertLevel: 'all' });
  assert.deepEqual(companionView({ pet: { enabled: true }, alerts: { level: 'off' } }), { petShown: true, alertLevel: 'off' });
});
