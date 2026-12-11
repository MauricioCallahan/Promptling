import test from 'node:test';
import assert from 'node:assert/strict';
import { claudeAiArgs, mcpLogLines, mergeClaudeAi, parseMcpConfig, parseMcpList, parseMcpStatus, redact, resolveServers, statusLine, toolPrefix } from './mcpConfig';

const stdio = { command: 'npx', args: ['-y', 'some-server'], env: { TOKEN: '${TOKEN}' }, extra: { keep: 1 } };
const http = { type: 'http', url: 'https://example.com/mcp', headers: { Authorization: 'Bearer ${TOKEN}' } };

test('a valid file gives its servers, with unknown fields kept as written', () => {
  assert.deepEqual(parseMcpConfig(JSON.stringify({ mcpServers: { files: stdio, 'web-api_2': http, sse: { type: 'sse', url: 'https://x.test/sse' } } })), {
    servers: { files: stdio, 'web-api_2': http, sse: { type: 'sse', url: 'https://x.test/sse' } },
  });
});
test('an empty or blank file, or an empty mcpServers, is no servers', () => {
  assert.deepEqual(parseMcpConfig(''), { servers: {} });
  assert.deepEqual(parseMcpConfig(' \n'), { servers: {} });
  assert.deepEqual(parseMcpConfig('{"mcpServers":{}}'), { servers: {} });
});
test('bad JSON gives an error that does not repeat the file', () => {
  const r = parseMcpConfig('{"mcpServers": {"x": {"command": "secret-value"');
  assert.ok('error' in r && /not valid JSON/.test(r.error));
  assert.ok(!('error' in r && r.error.includes('secret-value')));
  // V8 quotes the text around an unexpected token; a token pasted without quotes must not reach the message.
  const pasted = parseMcpConfig('{"mcpServers": {"gh": {"headers": {"Authorization": Bearer ghp_REALTOKEN123}}}}');
  assert.ok('error' in pasted);
  assert.doesNotMatch(pasted.error, /ghp|Bearer|ization/);
  const late = parseMcpConfig('{\n  "mcpServers": {\n    "a": { "command": "x" }\n    "b": {}\n  }\n}');
  assert.ok('error' in late && /^mcp\.json is not valid JSON( \(at (line \d+ column \d+|position \d+)\))?\.$/.test(late.error), 'error' in late ? late.error : '');
});
test('a file without an mcpServers object is an error', () => {
  for (const text of ['null', '[]', '5', '{}', '{"mcpServers":[]}', '{"mcpServers":"x"}']) assert.ok('error' in parseMcpConfig(text), text);
});
test('names that are unsafe or would break tool names are refused', () => {
  for (const name of ['My Server', 'Upper', 'a__b', 'a_', '-a', '', 'a&b', 'a'.repeat(65), '../x'])
    assert.match((parseMcpConfig(JSON.stringify({ mcpServers: { [name]: stdio } })) as { error: string }).error, /not allowed/, name);
});
test('promptling is reserved', () => {
  assert.match((parseMcpConfig(JSON.stringify({ mcpServers: { promptling: stdio } })) as { error: string }).error, /reserved/);
});
test('an entry with neither a command nor a url, or with bad fields, is an error naming the server', () => {
  for (const entry of [null, 'x', [], {}, { command: '' }, { command: 'x', args: 'a' }, { command: 'x', args: [1] }, { type: 'http' }, { type: 'http', url: 5 }, { type: 'ws', url: 'x' }]) {
    const r = parseMcpConfig(JSON.stringify({ mcpServers: { srv: entry } }));
    assert.ok('error' in r && r.error.includes('"srv"'), JSON.stringify(entry));
  }
});

// The mcp parts of a real init line from claude 2.1.331 (recorded 2026-11-24): echo started, "broken" has a command that
// does not exist, "needsauth" is an http server that needs OAuth, "badurl" has no url.
export const REAL_INIT = {
  type: 'system',
  subtype: 'init',
  session_id: '11111111-2222-4333-8444-555555555555',
  mcp_servers: [
    { name: 'echo', status: 'connected', source: 'dynamic' },
    { name: 'broken', status: 'failed', source: 'dynamic' },
    { name: 'needsauth', status: 'needs-auth', source: 'dynamic' },
    { name: 'promptling', status: 'connected', source: 'dynamic' },
  ],
  mcp_server_errors: [{ name: 'badurl', type: 'invalid_config', message: 'Skipped — invalid MCP server config for "badurl": url: expected string, received undefined' }],
};

test('parseMcpStatus reads the real init line: statuses by name, an invalid entry with its message, and not the approval server', () => {
  assert.deepEqual(parseMcpStatus(REAL_INIT), [
    { name: 'echo', status: 'connected' },
    { name: 'broken', status: 'failed' },
    { name: 'needsauth', status: 'needs-auth' },
    { name: 'badurl', status: 'invalid', error: REAL_INIT.mcp_server_errors[0].message },
  ]);
});
test('parseMcpStatus: no server lists is undefined, an empty list is none, odd entries are skipped', () => {
  assert.equal(parseMcpStatus({ type: 'system' }), undefined);
  assert.equal(parseMcpStatus(null), undefined);
  assert.deepEqual(parseMcpStatus({ mcp_servers: [] }), []);
  assert.deepEqual(parseMcpStatus({ mcp_servers: [null, 5, { name: 1, status: 'x' }, { name: 'a' }, { name: 'ok', status: 'connected' }], mcp_server_errors: 'x' }), [{ name: 'ok', status: 'connected' }]);
});
test('statusLine: nothing for a connected server; a reason for a failed, invalid or needs-auth one', () => {
  assert.equal(statusLine({ name: 'echo', status: 'connected' }), undefined);
  assert.match(statusLine({ name: 'broken', status: 'failed' })!, /^broken failed: .*"command" or "url"/);
  assert.match(statusLine({ name: 'needsauth', status: 'needs-auth' })!, /^needsauth needs-auth: .*"headers"/);
  assert.match(statusLine({ name: 'badurl', status: 'invalid', error: 'url: expected string' })!, /^badurl invalid: url: expected string$/);
});
test('the log holds no env or header value, even when Claude Code repeats one in its message', () => {
  const server = { command: 'x', env: { TOKEN: 's3cr3t-value', N: '1' }, headers: { Authorization: 'Bearer s3cr3t-hdr' } };
  const line = statusLine({ name: 'srv', status: 'invalid', error: 'bad value s3cr3t-value and Bearer s3cr3t-hdr in "1"' }, server)!;
  assert.ok(!line.includes('s3cr3t'));
  assert.ok(line.includes('***') && line.includes('"1"')); // a 1-character value is not masked (see the shortcut in redact)
  assert.equal(redact('no secrets here', server), 'no secrets here');
  assert.equal(redact('s3cr3t-value', undefined), 's3cr3t-value');
});

// The mcp parts of an init line without --strict-mcp-config (spike 2026-12-03, names only): connectors carry source "claudeai".
const CLAUDE_AI_INIT = {
  type: 'system',
  subtype: 'init',
  mcp_servers: [
    { name: 'echo', status: 'connected', source: 'dynamic' },
    { name: 'claude.ai Gmail', status: 'connected', source: 'claudeai' },
    { name: 'claude.ai Google Drive', status: 'needs-auth', source: 'claudeai' },
    { name: 'plugin:productivity:slack', status: 'needs-auth', source: 'plugin' },
  ],
};
// `claude mcp list` in the shape the spike recorded, with the URLs removed.
const MCP_LIST = [
  'Checking MCP server health...',
  '',
  'claude.ai Gmail: https://example.invalid/mcp - ✔ Connected',
  'claude.ai Google Drive: https://example.invalid/mcp - Connected',
  'claude.ai Notion: https://example.invalid/mcp - ! Needs authentication',
  'plugin:productivity:slack: https://example.invalid/mcp (HTTP) - ! Needs authentication',
  'plugin:productivity:gmail:  (HTTP) - - Not configured',
].join('\r\n');

test('parseMcpStatus marks claude.ai connectors and leaked servers, and leaves mcp.json entries unmarked', () => {
  assert.deepEqual(parseMcpStatus(CLAUDE_AI_INIT), [
    { name: 'echo', status: 'connected' },
    { name: 'claude.ai Gmail', status: 'connected', claudeAi: true },
    { name: 'claude.ai Google Drive', status: 'needs-auth', claudeAi: true },
    { name: 'plugin:productivity:slack', status: 'needs-auth', user: true },
  ]);
  assert.deepEqual(parseMcpStatus({ mcp_server_errors: [{ name: 'claude.ai X', message: 'bad' }] }), [{ name: 'claude.ai X', status: 'invalid', error: 'bad', claudeAi: true }]);
});
test('parseMcpList reads names and statuses, keeps no URL, skips plugin servers and other lines', () => {
  const list = parseMcpList(MCP_LIST);
  assert.deepEqual(list, [
    { name: 'claude.ai Gmail', status: 'connected', claudeAi: true },
    { name: 'claude.ai Google Drive', status: 'connected', claudeAi: true },
    { name: 'claude.ai Notion', status: 'needs-auth', claudeAi: true },
  ]);
  assert.ok(!JSON.stringify(list).includes('http'));
  assert.deepEqual(parseMcpList(''), []);
  assert.deepEqual(parseMcpList('garbage\n: - \nno colon - Connected'), []);
  assert.deepEqual(parseMcpList('mine: node x.js - Failed to connect'), [{ name: 'mine', status: 'failed', user: true }]);
});
test('mergeClaudeAi keeps the known list on a strict run, and a run that lists them replaces it', () => {
  const known = parseMcpList(MCP_LIST);
  assert.deepEqual(mergeClaudeAi(known, parseMcpStatus(REAL_INIT)!), known);
  assert.deepEqual(mergeClaudeAi(known, []), known);
  const run = parseMcpStatus(CLAUDE_AI_INIT)!;
  const merged = mergeClaudeAi(known, run);
  // Google Drive: the list said connected, the init line says needs-auth, and the init line wins
  assert.equal(merged.find((s) => s.name === 'claude.ai Google Drive')?.status, 'needs-auth');
  assert.ok(merged.every((s) => s.claudeAi || s.user));
});
test('statusLine for a claude.ai connector says from claude.ai and never mentions mcp.json', () => {
  const line = statusLine({ name: 'claude.ai Google Drive', status: 'needs-auth', claudeAi: true })!;
  assert.match(line, /^claude\.ai Google Drive \(from claude\.ai\) needs-auth: .*claude\.ai/);
  assert.ok(!/mcp\.json|"headers"|"command"/.test(line));
  assert.match(statusLine({ name: 'claude.ai Gmail', status: 'failed', claudeAi: true })!, /reconnect it on claude\.ai/);
  assert.equal(statusLine({ name: 'claude.ai Gmail', status: 'connected', claudeAi: true }), undefined);
});

test('toolPrefix maps every character outside [A-Za-z0-9_-] to an underscore, and refuses an unsafe result', () => {
  assert.equal(toolPrefix('claude.ai Gmail'), 'mcp__claude_ai_Gmail');
  assert.equal(toolPrefix('claude.ai Google Drive'), 'mcp__claude_ai_Google_Drive');
  assert.equal(toolPrefix('claude.ai Microsoft 365'), 'mcp__claude_ai_Microsoft_365');
  assert.equal(toolPrefix('a&b"c'), 'mcp__a_b_c'); // never a shell character
  for (const bad of ['', '_x', '-x']) assert.equal(toolPrefix(bad), undefined);
  assert.equal(toolPrefix('x'.repeat(200)), undefined);
});
test('claudeAiArgs: every known connector is on unless off; the off ones and user servers are disallowed', () => {
  const known = [
    { name: 'claude.ai Gmail', status: 'connected', claudeAi: true as const },
    { name: 'claude.ai Notion', status: 'connected', claudeAi: true as const },
    { name: 'claude.ai Google Drive', status: 'needs-auth', claudeAi: true as const },
    { name: 'mine', status: 'connected', user: true as const },
    { name: 'x'.repeat(200), status: 'connected', user: true as const },
  ];
  const all = ['claude.ai Gmail', 'claude.ai Notion', 'claude.ai Google Drive'];
  assert.deepEqual(claudeAiArgs(known, all), { enabled: [], disallowed: [] }); // all off: strict mode covers it
  assert.deepEqual(claudeAiArgs([], []), { enabled: [], disallowed: [] }); // none known: nothing to turn on
  assert.deepEqual(claudeAiArgs(known, ['mine', 'echo']), { enabled: all, disallowed: ['mcp__mine'] }); // a user server is never on; an unsafe name is dropped
  assert.deepEqual(claudeAiArgs(known, ['claude.ai Notion', 'claude.ai Google Drive', 'claude.ai Notion']), { enabled: ['claude.ai Gmail'], disallowed: ['mcp__claude_ai_Notion', 'mcp__claude_ai_Google_Drive', 'mcp__mine'] });
  assert.deepEqual(claudeAiArgs(known.slice(0, 3), []).disallowed, []);
});
test('claudeAiArgs never disallows a user-scope server that shares its name with an mcp.json server', () => {
  const known = [
    { name: 'claude.ai Gmail', status: 'connected', claudeAi: true as const },
    { name: 'github', status: 'connected', user: true as const },
    { name: 'mine', status: 'connected', user: true as const },
  ];
  assert.deepEqual(claudeAiArgs(known, [], ['github', 'echo']).disallowed, ['mcp__mine']);
});
test('mcpLogLines: logs mcp.json servers and connectors that are on, once per change; never off connectors or user servers', () => {
  const gmail = { name: 'claude.ai Gmail', status: 'needs-auth', claudeAi: true as const };
  const drive = { name: 'claude.ai Google Drive', status: 'needs-auth', claudeAi: true as const };
  const user = { name: 'mine', status: 'failed', user: true as const };
  const echo = { name: 'echo', status: 'failed' };
  const before = [{ ...gmail, status: 'connected' }, { ...drive, status: 'connected' }];
  const lines = mcpLogLines(before, [gmail, drive, user, echo], ['claude.ai Google Drive']);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^claude\.ai Gmail \(from claude\.ai\) needs-auth/);
  assert.match(lines[1], /^echo failed/);
  assert.deepEqual(mcpLogLines([gmail, drive, user, echo], [gmail, drive, user, echo], ['claude.ai Google Drive']), []); // no change, no line
  assert.deepEqual(mcpLogLines([], [{ ...gmail, status: 'connected' }], []), []); // connected is never logged
});

test('resolveServers: a good file replaces the list, a missing one empties it', () => {
  const old = { old: stdio };
  assert.deepEqual(resolveServers(JSON.stringify({ mcpServers: { files: stdio } }), old), { servers: { files: stdio }, problem: '' });
  assert.deepEqual(resolveServers('', old), { servers: {}, problem: '' });
  assert.deepEqual(resolveServers('missing', old), { servers: {}, problem: '' });
});

test('resolveServers: a typo or a read error keeps the last good servers and says why, without the file text', () => {
  const old = { old: stdio };
  const typo = resolveServers('{ "mcpServers": { "secret-token-abc": ', old);
  assert.equal(typo.servers, old);
  assert.match(typo.problem, /not valid JSON/);
  assert.equal(resolveServers(JSON.stringify({ mcpServers: { Bad: stdio } }), old).servers, old);
  assert.deepEqual(resolveServers({ readError: 'EBUSY' }, old), { servers: old, problem: 'could not read mcp.json: EBUSY' });
});
