// What each page of the + menu shows, as plain rows, so node --test can check it without a DOM.
// renderer.ts draws the rows; a title means the page has a back row with that title on top.
import type { IconName } from './icons.js';

// What main sends on tools:state (toolsState() in src/main/toolsMenu.ts). Web tools have none of the last three.
export interface MenuItem {
  key: string;
  label: string;
  on: boolean;
  approval?: 'ask' | 'auto' | 'deny';
  status?: 'connected' | 'failed' | 'needs-auth' | 'unknown';
  claudeAi?: boolean;
}
export interface MenuState {
  items: MenuItem[];
  canReset: boolean;
  list: 'checking' | 'ok' | 'failed';
}

export type Page = 'menu' | 'tools' | 'connectors' | { connector: string };
export type Dot = 'accent' | 'danger';

export type Row =
  | { kind: 'nav'; key: 'tools' | 'connectors'; icon: IconName; label: string; value: string; dot?: Dot } // opens a page
  | { kind: 'tool'; key: string; icon: IconName; label: string; status: string; on: boolean } // with a switch
  | { kind: 'connector'; key: string; letter: string; label: string; status: string; dot?: Dot; on: boolean } // switch; the name opens its page
  | { kind: 'switch'; key: string; label: string; on: boolean }
  | { kind: 'choice'; key: 'ask' | 'auto' | 'deny'; icon: IconName; label: string; checked: boolean; disabled: boolean }
  | { kind: 'action'; key: 'reload' | 'reset-chat'; icon: IconName; label: string }
  | { kind: 'link'; icon: IconName; label: string; href: string }
  | { kind: 'notice'; label: string; dot?: Dot }
  | { kind: 'section'; label: string }
  | { kind: 'divider' };

// The account's connectors page (from Claude's help center).
export const CONNECTORS_URL = 'https://claude.ai/customize/connectors';

const SUFFIX = ' (claude.ai)';
const TOOLS: Record<string, [icon: IconName, about: string]> = {
  webSearch: ['globe', 'Finds pages on the web'],
  webFetch: ['link', 'Opens and reads a page'],
};
const CHOICES = [
  ['ask', 'hand', 'Ask first'],
  ['auto', 'zap', 'Run without asking'],
  ['deny', 'ban', 'Deny'],
] as const;
const APPROVAL_WORDS = { ask: 'Ask first', auto: 'Runs without asking', deny: 'Denied' };

const isConnector = (i: MenuItem) => i.claudeAi !== undefined;
const onCount = (items: MenuItem[]) => {
  const n = items.filter((i) => i.on).length;
  return n ? `${n} on` : 'None on';
};

// A claude.ai connector is plain "Gmail", unless an mcp.json server has that name too.
function connectors(state: MenuState): MenuItem[] {
  const all = state.items.filter(isConnector);
  const own = new Set(all.filter((i) => !i.claudeAi).map((i) => i.label.toLowerCase()));
  return all.map((i) => {
    if (!i.claudeAi || !i.label.endsWith(SUFFIX)) return i;
    const name = i.label.slice(0, -SUFFIX.length);
    return own.has(name.toLowerCase()) ? i : { ...i, label: name };
  });
}

export function statusText(item: MenuItem): { text: string; dot?: Dot } {
  if (!item.on) return { text: 'Off' };
  if (item.status === 'needs-auth') return { text: item.claudeAi ? 'Needs sign-in on claude.ai' : 'Needs sign-in', dot: 'accent' };
  if (item.status === 'failed') return { text: 'Could not connect', dot: 'danger' };
  return { text: APPROVAL_WORDS[item.approval ?? 'ask'] };
}

// The first menu's Connectors row. Only connectors that are on count.
export function connectorsValue(state: MenuState): { value: string; dot?: Dot } {
  const all = state.items.filter(isConnector);
  const count = (status: MenuItem['status']) => all.filter((i) => i.on && i.status === status).length;
  const signIn = count('needs-auth');
  if (signIn) return { value: `${signIn} ${signIn === 1 ? 'needs' : 'need'} sign-in`, dot: 'accent' };
  const failed = count('failed');
  if (failed) return { value: `${failed} can't connect`, dot: 'danger' };
  return { value: state.list === 'checking' ? 'Checking…' : onCount(all) };
}

export function backTo(page: Page): Page | undefined {
  if (page === 'menu') return undefined;
  return typeof page === 'string' ? 'menu' : 'connectors';
}

const addLink: Row = { kind: 'link', icon: 'external-link', label: 'Add connectors on claude.ai', href: CONNECTORS_URL };
const reload: Row = { kind: 'action', key: 'reload', icon: 'rotate-cw', label: 'Reload connectors' };

function menuRows(state: MenuState): Row[] {
  const rows: Row[] = [
    { kind: 'nav', key: 'tools', icon: 'wrench', label: 'Tools', value: onCount(state.items.filter((i) => !isConnector(i))) },
    { kind: 'nav', key: 'connectors', icon: 'plug', label: 'Connectors', ...connectorsValue(state) },
  ];
  if (state.canReset) rows.push({ kind: 'divider' }, { kind: 'action', key: 'reset-chat', icon: 'list-restart', label: 'Ask me again in this chat' });
  return rows;
}

function toolRows(state: MenuState): Row[] {
  return state.items.flatMap((i): Row[] => {
    if (isConnector(i) || !Object.hasOwn(TOOLS, i.key)) return [];
    const [icon, about] = TOOLS[i.key];
    return [{ kind: 'tool', key: i.key, icon, label: i.label, status: about, on: i.on }];
  });
}

function connectorRows(state: MenuState): Row[] {
  const rows = connectors(state).map((i): Row => {
    const { text, dot } = statusText(i);
    const letter = [...i.label][0] ?? ''; // by code point, so an emoji stays whole
    return { kind: 'connector', key: i.key, letter, label: i.label, status: text, dot, on: i.on };
  });
  const listed = rows.length > 0;
  if (state.list === 'checking') rows.push({ kind: 'notice', label: 'Checking your connectors…' });
  else if (state.list === 'failed') rows.push({ kind: 'notice', label: 'Could not read your connectors.' });
  else if (!listed) rows.push({ kind: 'notice', label: 'No connectors on your Claude account yet.' });
  if (listed) return [...rows, { kind: 'divider' }, addLink, reload];
  if (state.list === 'checking') return rows;
  return state.list === 'failed' ? [...rows, reload] : [...rows, addLink, reload];
}

function oneConnectorRows(item: MenuItem): Row[] {
  const rows: Row[] = [{ kind: 'switch', key: item.key, label: 'On', on: item.on }];
  if (item.on && item.status === 'needs-auth') {
    const label = item.claudeAi
      ? `${item.label} needs you to sign in on claude.ai. Then press Reload connectors.`
      : `${item.label} needs a sign-in. Check its entry in mcp.json.`;
    rows.push({ kind: 'notice', label, dot: 'accent' });
    if (item.claudeAi) rows.push({ kind: 'link', icon: 'external-link', label: 'Sign in on claude.ai', href: CONNECTORS_URL });
    rows.push(reload);
  } else if (item.on && item.status === 'failed') {
    const where = item.claudeAi ? 'it on claude.ai' : 'its entry in mcp.json';
    rows.push({ kind: 'notice', label: `Promptling could not connect to ${item.label}. Press Reload connectors, or check ${where}.`, dot: 'danger' }, reload);
  } else {
    rows.push({ kind: 'section', label: `When Claude uses ${item.label}` });
    for (const [key, icon, label] of CHOICES) rows.push({ kind: 'choice', key, icon, label, checked: (item.approval ?? 'ask') === key, disabled: !item.on });
  }
  return rows;
}

// Reload drops the claude.ai list and reads it again: until that has worked, a missing connector is not a gone one, and
// its page stays as it is drawn.
export function awaited(state: MenuState, page: Page): boolean {
  return typeof page !== 'string' && state.list !== 'ok' && !state.items.some((i) => i.key === page.connector);
}

// The page given back is the one the rows are for: a connector that is gone gives the connectors page.
export function pageRows(state: MenuState, page: Page): { page: Page; title?: string; rows: Row[] } {
  if (page === 'menu') return { page, rows: menuRows(state) };
  if (page === 'tools') return { page, title: 'Tools', rows: toolRows(state) };
  if (page !== 'connectors') {
    const item = connectors(state).find((i) => i.key === page.connector);
    if (item) return { page, title: item.label, rows: oneConnectorRows(item) };
  }
  return { page: 'connectors', title: 'Connectors', rows: connectorRows(state) };
}
