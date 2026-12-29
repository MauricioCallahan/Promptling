// What the chat box's + menu shows about tools and connectors, as plain data, so node --test can check it without Electron.
import type { McpStatus } from './mcpConfig';
import type { ApprovalMode, ToolSettings } from './settings';

export interface ToolsMenuState {
  tools: ToolSettings;
  servers: string[]; // every mcp.json server
  status: McpStatus[]; // mcpStatus(): the latest status of mcp.json servers, claude.ai connectors and leaked user servers
  off: string[]; // connectors turned off
  approval: Record<string, ApprovalMode>; // from the settings; a missing one counts as ask
  chat: string | undefined; // the chat "Ask me again in this chat" would reset
  allowed: boolean; // that chat has an "Allow for this chat"
  list: ListState;
}

// How reading the claude.ai connector list went; 'ok' as soon as any claude.ai connector is known.
export type ListState = 'checking' | 'ok' | 'failed';
export type ConnectorStatus = 'connected' | 'failed' | 'needs-auth' | 'unknown';

const CLAUDE_AI = 'claude.ai ';
export const display = (name: string) => (name.startsWith(CLAUDE_AI) ? `${name.slice(CLAUDE_AI.length)} (claude.ai)` : name);

// mcp.json servers first, then the claude.ai connectors; leaked user-scope servers are never listed.
function connectorNames(s: ToolsMenuState): string[] {
  const claudeAi = [...new Set(s.status.filter((x) => x.claudeAi).map((x) => x.name))];
  return [...s.servers, ...claudeAi.filter((n) => !s.servers.includes(n))];
}

export interface ToolsStateItem {
  key: string; // 'webSearch', 'webFetch' or a connector name: the only thing the box may send back
  label: string;
  on: boolean;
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
    { key: 'webSearch', label: 'Web search', on: s.tools.webSearch },
    { key: 'webFetch', label: 'Web fetch', on: s.tools.webFetch },
    ...connectorNames(s).map((name) => ({
      key: name,
      label: display(name),
      on: !s.off.includes(name),
      approval: Object.hasOwn(s.approval, name) ? s.approval[name] : ('ask' as const), // "constructor" is a valid server name
      status: connectorStatus(statusOf(name)),
      claudeAi: s.status.some((x) => x.claudeAi && x.name === name),
    })),
  ];
  return { count: items.filter((i) => i.on).length, items, canReset: !!s.chat && s.allowed, list: s.list };
}
