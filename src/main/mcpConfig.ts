// mcp.json: the user's own MCP servers, in the shape of Claude Code's .mcp.json. Electron-free, so node --test can load it.
// An entry is passed to Claude Code as written (unknown fields included); only what could break the run config is checked.
export type McpServer = Record<string, unknown>;
export type McpConfig = { servers: Record<string, McpServer> } | { error: string };

// The name becomes part of a tool name (mcp__<name>__<tool>) and of an --allowedTools argument through a shell:
// no "__" (it separates the parts) and no trailing "_", and "promptling" is the approval server's own.
const NAME = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9-])?$/;
export const RESERVED = 'promptling';

// What Claude Code reports about one server on the init line of a run: connected, failed, needs-auth, or invalid
// (listed in mcp_server_errors with a message). The init line gives no reason for a failed server, only its status.
export interface McpStatus {
  name: string;
  status: string;
  error?: string;
  claudeAi?: true; // a connector from the user's claude.ai account ("claude.ai <Name>", source "claudeai"); its tokens stay with Claude Code
  user?: true; // a server from the user's own Claude Code setup that leaked into the run (not Promptling's run config)
}

const CLAUDE_AI_PREFIX = 'claude.ai ';
const OWN_SOURCE = 'dynamic'; // the source Claude Code gives servers passed with --mcp-config
const mark = (name: string, source: unknown): Pick<McpStatus, 'claudeAi' | 'user'> =>
  source === 'claudeai' || name.startsWith(CLAUDE_AI_PREFIX) ? { claudeAi: true } : typeof source === 'string' && source !== OWN_SOURCE ? { user: true } : {};

// mcp_servers and mcp_server_errors from an init line; undefined when it has neither (an older or odd shape).
// The approval server is Promptling's own and is left out.
export function parseMcpStatus(init: any): McpStatus[] | undefined {
  const servers = init?.mcp_servers;
  const errors = init?.mcp_server_errors;
  if (!Array.isArray(servers) && !Array.isArray(errors)) return undefined;
  const list = new Map<string, McpStatus>();
  for (const s of Array.isArray(servers) ? servers : []) if (typeof s?.name === 'string' && typeof s.status === 'string') list.set(s.name, { name: s.name, status: s.status, ...mark(s.name, s.source) });
  for (const e of Array.isArray(errors) ? errors : []) {
    if (typeof e?.name !== 'string') continue;
    const error = typeof e.message === 'string' ? e.message : 'invalid config';
    list.set(e.name, { ...list.get(e.name), name: e.name, status: list.get(e.name)?.status ?? 'invalid', ...(list.has(e.name) ? {} : mark(e.name, undefined)), error });
  }
  list.delete(RESERVED);
  return [...list.values()];
}

// shortcut: values under 3 characters are not masked (they would mangle the text), so a 1-2 character secret could show.
// Upgrade if a log line ever carries more than Claude Code's own message.
export function redact(text: string, server?: McpServer): string {
  const values = [server?.env, server?.headers].flatMap((o) => (o && typeof o === 'object' ? Object.values(o) : []));
  return values.filter((v): v is string => typeof v === 'string' && v.length >= 3).reduce((t, v) => t.split(v).join('***'), text);
}

// One log line for a server that is not connected, or undefined for one that is. Never holds an env or header value.
export function statusLine(s: McpStatus, server?: McpServer): string | undefined {
  if (s.status === 'connected') return undefined;
  if (s.claudeAi) {
    const why =
      s.status === 'needs-auth'
        ? 'sign in to it on claude.ai; a hidden run cannot'
        : s.status === 'pending'
          ? 'was still starting when the reply began'
          : 'reconnect it on claude.ai; connectors can fail in hidden runs';
    return `${s.name} (from claude.ai) ${s.status}: ${why}`;
  }
  const detail =
    s.status === 'needs-auth'
      ? 'needs an OAuth sign-in, which a hidden run cannot do; use a token in "headers" (with ${VAR}) instead'
      : s.status === 'failed'
        ? 'Claude Code could not start or reach it; check its "command" or "url" in mcp.json'
        : s.error ?? '';
  return redact(`${s.name} ${s.status}${detail ? `: ${detail}` : ''}`, server);
}

// `claude mcp list`: names and statuses only, never the URL or command on the line. Shapes recorded by the 5.1 spike:
//   claude.ai Gmail: <url> - Connected          (a check mark may come before Connected)
//   claude.ai Google Drive: <url> - ! Needs authentication
// plugin:... servers load only without --setting-sources "", which Promptling always passes, so they are left out.
export function parseMcpList(text: string): McpStatus[] {
  const out: McpStatus[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const cut = line.indexOf(': ');
    const dash = line.lastIndexOf(' - ');
    if (cut <= 0 || dash < cut) continue;
    const name = line.slice(0, cut);
    if (name.startsWith('plugin:') || name === RESERVED) continue;
    const word = line.slice(dash + 3).replace(/^[^A-Za-z]+/, '').toLowerCase();
    if (!word) continue;
    const status = word.startsWith('connected') ? 'connected' : word.startsWith('needs auth') ? 'needs-auth' : 'failed';
    out.push({ name, status, ...mark(name, name.startsWith(CLAUDE_AI_PREFIX) ? undefined : 'user') });
  }
  return out;
}

// The claude.ai and user entries of a run's list; a run with --strict-mcp-config lists none, so it keeps what was known.
// A status from an init line always wins over one from `claude mcp list` (the spike saw Google Drive Connected in the
// list but needs-auth in every init line), so callers pass the list only before any run has an init line.
export function mergeClaudeAi(known: McpStatus[], list: McpStatus[]): McpStatus[] {
  const own = list.filter((s) => s.claudeAi || s.user);
  return own.length ? own : known;
}

// The tool prefix Claude Code gives a server: "mcp__" and its name with every character outside [A-Za-z0-9_-] as "_"
// ("claude.ai Gmail" -> "mcp__claude_ai_Gmail"). It becomes a shell argument, so anything odd gives undefined.
export function toolPrefix(name: string): string | undefined {
  const prefix = `mcp__${name.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  return /^mcp__[A-Za-z0-9][\w-]{0,127}$/.test(prefix) ? prefix : undefined;
}

// Which claude.ai connectors are on (every known one not in off) and which tool prefixes to disallow: the ones turned off
// and every leaked user-scope server, so their tools (and token cost) never reach the context. Both empty when nothing is
// on, because --strict-mcp-config then covers it. A prefix that is also one of the user's mcp.json servers (own) is never
// disallowed: a user-scope server of the same name must not switch off the mcp.json one.
export function claudeAiArgs(known: McpStatus[], off: string[], own: string[] = []): { enabled: string[]; disallowed: string[] } {
  const enabled = [...new Set(known.filter((s) => s.claudeAi && !off.includes(s.name)).map((s) => s.name))];
  if (!enabled.length) return { enabled: [], disallowed: [] };
  const mine = new Set(own.map(toolPrefix));
  const out = known.filter((s) => (s.claudeAi && !enabled.includes(s.name)) || s.user).map((s) => toolPrefix(s.name));
  return { enabled, disallowed: [...new Set(out.filter((p): p is string => !!p && !mine.has(p)))] };
}

// The bridge.log lines for a new list of statuses: a server that is not connected and whose status changed since
// before. Only mcp.json servers and claude.ai connectors that are on (not in off) are logged; an off connector or a
// leaked user server is never used, so its status is not an error.
export function mcpLogLines(before: McpStatus[], now: McpStatus[], off: string[], servers: Record<string, McpServer> = {}): string[] {
  const was = new Map(before.map((s) => [s.name, s]));
  return now.flatMap((s) => {
    if (s.user || (s.claudeAi && off.includes(s.name))) return [];
    const w = was.get(s.name);
    if (w?.status === s.status && w.error === s.error) return [];
    const line = statusLine(s, servers[s.name]);
    return line ? [line] : [];
  });
}

const isStrings = (v: unknown): boolean => Array.isArray(v) && v.every((a) => typeof a === 'string');

function checkEntry(name: string, e: unknown): string | undefined {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return `Server "${name}" must be an object.`;
  const s = e as McpServer;
  if (s.type === 'http' || s.type === 'sse') return typeof s.url === 'string' && s.url ? undefined : `Server "${name}" needs a "url".`;
  if (s.type !== undefined && s.type !== 'stdio') return `Server "${name}" has an unknown type; use "stdio", "http" or "sse".`;
  if (typeof s.command !== 'string' || !s.command) return `Server "${name}" needs a "command" (or "type": "http" with a "url").`;
  if (s.args !== undefined && !isStrings(s.args)) return `Server "${name}": "args" must be a list of strings.`;
  return undefined;
}

// An empty file is no servers; anything wrong gives one message that names the problem, never the file's contents.
export function parseMcpConfig(text: string): McpConfig {
  if (!text.trim()) return { servers: {} };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (err) {
    // V8's message can quote part of the file (a token pasted without quotes), so only the position is kept.
    const msg = (err as Error).message;
    const at = /line \d+ column \d+/.exec(msg)?.[0] ?? /position \d+/.exec(msg)?.[0];
    return { error: `mcp.json is not valid JSON${at ? ` (at ${at})` : ''}.` };
  }
  const list = (v as { mcpServers?: unknown } | null)?.mcpServers;
  if (!list || typeof list !== 'object' || Array.isArray(list)) return { error: 'mcp.json needs an "mcpServers" object.' };
  for (const [name, entry] of Object.entries(list)) {
    if (name === RESERVED) return { error: `"${RESERVED}" is reserved for Promptling's own approval server; pick another name.` };
    if (!NAME.test(name) || name.includes('__')) return { error: `Server name "${name}" is not allowed: use lowercase letters, digits, "-" and single "_".` };
    const bad = checkEntry(name, entry);
    if (bad) return { error: bad };
  }
  return { servers: list as Record<string, McpServer> };
}

// What the servers are after reading mcp.json, given the last good list (decision: a broken file keeps the old servers).
// `file` is the text, or 'missing' for no file, or { readError } when it could not be read. A missing file or a parsed one
// replaces the list; a read or parse problem keeps `lastGood` and says why. `problem` never holds the file's contents.
export function resolveServers(file: string | 'missing' | { readError: string }, lastGood: Record<string, McpServer>): { servers: Record<string, McpServer>; problem: string } {
  if (file === 'missing') return { servers: {}, problem: '' };
  if (typeof file === 'object') return { servers: lastGood, problem: `could not read mcp.json: ${file.readError}` };
  const config = parseMcpConfig(file);
  return 'error' in config ? { servers: lastGood, problem: config.error } : { servers: config.servers, problem: '' };
}
