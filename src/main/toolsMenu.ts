// The "Tools and connectors" tray submenu as plain data, so node --test can check it without Electron.
// tray.ts turns it into a real menu and maps each action id to main.
import type { McpStatus } from './mcpConfig';
import type { ApprovalMode, ToolSettings } from './settings';

export interface ToolsMenuItem {
  label?: string;
  type?: 'checkbox' | 'radio' | 'separator';
  checked?: boolean;
  enabled?: boolean;
  action?: string; // 'tool:<key>', 'on:<name>', 'approval:<name>:<mode>', 'open-mcp', 'reload', 'reset-chat'
  submenu?: ToolsMenuItem[];
}

export interface ToolsMenuState {
  tools: ToolSettings;
  servers: string[]; // every mcp.json server
  status: McpStatus[]; // mcpStatus(): the latest status of mcp.json servers, claude.ai connectors and leaked user servers
  off: string[]; // connectors turned off
  approval: Record<string, ApprovalMode>; // from the settings; a missing one counts as ask
  chat: string | undefined; // the chat "Reset approvals" would reset
  allowed: boolean; // that chat has an "Allow for this chat"
  list: ListState;
}

// How reading the claude.ai connector list went; 'ok' as soon as any claude.ai connector is known.
export type ListState = 'checking' | 'ok' | 'failed';
export type ConnectorStatus = 'connected' | 'failed' | 'needs-auth' | 'unknown';

// connected, failed, needs sign-in, or unknown or pending
export function statusMark(status: string | undefined): string {
  return status === 'connected' ? '✓' : status === 'failed' ? '✕' : status === 'needs-auth' ? '!' : '–';
}

// '&' marks an accelerator in Windows menus; double it to show a literal one.
const esc = (t: string) => t.replace(/&/g, '&&');
const CLAUDE_AI = 'claude.ai ';
export const display = (name: string) => (name.startsWith(CLAUDE_AI) ? `${name.slice(CLAUDE_AI.length)} (claude.ai)` : name);

const MODES: [ApprovalMode, string][] = [['ask', 'Ask first'], ['auto', 'Run without asking'], ['deny', 'Deny']];

// mcp.json servers first, then the claude.ai connectors; leaked user-scope servers are never listed.
function connectorNames(s: ToolsMenuState): string[] {
  const claudeAi = [...new Set(s.status.filter((x) => x.claudeAi).map((x) => x.name))];
  return [...s.servers, ...claudeAi.filter((n) => !s.servers.includes(n))];
}

export type ToolsAction =
  | { kind: 'tool'; key: string }
  | { kind: 'on'; name: string }
  | { kind: 'approval'; name: string; mode: string }
  | { kind: 'open-mcp' | 'reload' | 'reset-chat' };

// An action id back into what it asks for. A name can hold ':' and spaces ("claude.ai Gmail"), so an approval's mode is
// the part after the last ':'. Anything else is undefined; main still checks the key, name and mode before saving.
export function parseToolsAction(id: string): ToolsAction | undefined {
  if (id === 'open-mcp' || id === 'reload' || id === 'reset-chat') return { kind: id };
  const cut = id.indexOf(':');
  const kind = id.slice(0, cut);
  const arg = id.slice(cut + 1);
  if (cut <= 0 || !arg) return undefined;
  if (kind === 'tool') return { kind, key: arg };
  if (kind === 'on') return { kind, name: arg };
  if (kind !== 'approval') return undefined;
  const last = arg.lastIndexOf(':');
  return last > 0 && last < arg.length - 1 ? { kind, name: arg.slice(0, last), mode: arg.slice(last + 1) } : undefined;
}

export function toolsMenu(s: ToolsMenuState): ToolsMenuItem[] {
  const statusOf = (name: string) => s.status.find((x) => x.name === name)?.status;
  const names = connectorNames(s);
  const connectors: ToolsMenuItem[] = names.map((name) => ({
    label: esc(`${statusMark(statusOf(name))} ${display(name)}`),
    submenu: [
      { label: 'On', type: 'checkbox', checked: !s.off.includes(name), action: `on:${name}` },
      { type: 'separator' },
      ...MODES.map(([mode, label]): ToolsMenuItem => ({ label, type: 'radio', checked: (s.approval[name] ?? 'ask') === mode, action: `approval:${name}:${mode}` })),
    ],
  }));
  return [
    { label: 'Web search', type: 'checkbox', checked: s.tools.webSearch, action: 'tool:webSearch' },
    { label: 'Web fetch', type: 'checkbox', checked: s.tools.webFetch, action: 'tool:webFetch' },
    ...(connectors.length ? [{ type: 'separator' } as ToolsMenuItem, ...connectors] : []),
    { type: 'separator' },
    { label: 'Open mcp.json', action: 'open-mcp' },
    { label: 'Reload connectors', action: 'reload' },
    { label: 'Reset approvals for this chat', action: 'reset-chat', enabled: !!s.chat },
  ];
}

export interface ToolsStateItem {
  key: string; // 'webSearch', 'webFetch' or a connector name: the only thing the box may send back
  label: string;
  on: boolean;
  mark: string; // '' for the web tools
  approval?: ApprovalMode; // these three: connectors only
  status?: ConnectorStatus;
  claudeAi?: boolean;
}

// An invalid entry could not connect; pending, never tried and anything else say nothing is wrong yet.
const connectorStatus = (status: string | undefined): ConnectorStatus =>
  status === 'connected' || status === 'needs-auth' ? status : status === 'failed' || status === 'invalid' ? 'failed' : 'unknown';

// What the chat box shows: names, statuses and choices only (no URLs, commands, env or error text). The count is the web tools that are
// on plus the connectors that are not off, whatever their status; leaked user-scope servers never count.
export function toolsState(s: ToolsMenuState): { count: number; items: ToolsStateItem[]; canReset: boolean; list: ListState } {
  const statusOf = (name: string) => s.status.find((x) => x.name === name)?.status;
  const items: ToolsStateItem[] = [
    { key: 'webSearch', label: 'Web search', on: s.tools.webSearch, mark: '' },
    { key: 'webFetch', label: 'Web fetch', on: s.tools.webFetch, mark: '' },
    ...connectorNames(s).map((name) => ({
      key: name,
      label: display(name),
      on: !s.off.includes(name),
      mark: statusMark(statusOf(name)),
      approval: Object.hasOwn(s.approval, name) ? s.approval[name] : ('ask' as const), // "constructor" is a valid server name
      status: connectorStatus(statusOf(name)),
      claudeAi: s.status.some((x) => x.claudeAi && x.name === name),
    })),
  ];
  return { count: items.filter((i) => i.on).length, items, canReset: !!s.chat && s.allowed, list: s.list };
}
