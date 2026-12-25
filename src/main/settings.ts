import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { toolPrefix } from './mcpConfig';

export interface Settings {
  x?: number;
  y?: number;
  hotkey?: string; // Electron accelerator, default CommandOrControl+,
  model?: string; // Claude Code model alias or full id, default sonnet (picker UI in v0.2)
  pet?: { enabled?: unknown; id?: unknown }; // read through petSettings; saveSettings merges shallowly, so save the whole object
  ui?: { compact?: unknown }; // read through uiSettings, once at startup
  tools?: unknown; // read through toolSettings on every send; saveSettings merges shallowly, so save the whole object
  hooks?: unknown; // { enabled, port, token }, read through hookSettings; save the whole object (bullet 2 writes it)
  alerts?: unknown; // { level, snoozeUntil }, read through alertSettings; save the whole object
  companion?: unknown; // false = just the chat bar: no pet and no alerts (the pet and alerts keep their own settings)
  connectors?: unknown; // { "<server in mcp.json or claude.ai <Name>>": { enabled, approval } }, read through connectorSettings / connectorsOff / approvalRules on every send; save the whole object
}

export type ToolSettings = { webSearch: boolean; webFetch: boolean };

export const DEFAULT_PET_ID = 'pip'; // the built-in pet in assets/pets/pip

// Pet ids become folder names under pets\: letters (any case), digits, '_', '.' and '-', wide enough for Codex pets,
// with no slash, colon or space, so an id is always one folder inside pets\. It may not start with '.' or '-',
// nor end with '.' (Windows drops a trailing dot from a folder name).
export const isPetId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9](?:[\w.-]{0,62}[\w-])?$/.test(v);

// The settings file is hand-editable: any bad value falls back to its default.
export function petSettings(s: Settings): { enabled: boolean; id: string } {
  const p = s.pet && typeof s.pet === 'object' ? s.pet : {};
  return {
    enabled: typeof p.enabled === 'boolean' ? p.enabled : true,
    id: isPetId(p.id) ? p.id : DEFAULT_PET_ID,
  };
}

// compact: the box opens as the small pet bar and grows into the chat (default); false keeps the full 360x480 box.
export function uiSettings(s: Settings): { compact: boolean } {
  const u = s.ui && typeof s.ui === 'object' ? s.ui : {};
  return { compact: typeof u.compact === 'boolean' ? u.compact : true };
}

export const DEFAULT_HOOK_PORT = 47811;
export type HookSettings = { enabled: boolean; port: number; token: string | undefined };

// The file is hand-editable. Following Claude Code sessions is on by default (Mauricio, 2026-12-21): only a real false
// turns it off, and a missing or bad value means defaultOn (e2e passes false, see playwright.config.ts). A bad port falls
// back to the default, and a token is only ever read here, never invented (no valid token means no listener).
export function hookSettings(s: Settings, defaultOn = true): HookSettings {
  const h: { enabled?: unknown; port?: unknown; token?: unknown } = isPlain(s.hooks) ? s.hooks : {};
  return {
    enabled: typeof h.enabled === 'boolean' ? h.enabled : defaultOn,
    port: typeof h.port === 'number' && Number.isInteger(h.port) && h.port >= 1024 && h.port <= 65535 ? h.port : DEFAULT_HOOK_PORT,
    token: typeof h.token === 'string' && /^[0-9a-f]{64}$/i.test(h.token) ? h.token : undefined,
  };
}

export const ALERT_LEVELS = ['all', 'needs-you', 'off'] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];

// The file is hand-editable: a bad level means 'needs-you', and snoozeUntil is only ever a finite epoch-ms number > 0.
export function alertSettings(s: Settings): { level: AlertLevel; snoozeUntil: number | undefined } {
  const a: { level?: unknown; snoozeUntil?: unknown } = isPlain(s.alerts) ? s.alerts : {};
  return {
    level: (ALERT_LEVELS as readonly unknown[]).includes(a.level) ? (a.level as AlertLevel) : 'needs-you',
    snoozeUntil: typeof a.snoozeUntil === 'number' && Number.isFinite(a.snoozeUntil) && a.snoozeUntil > 0 ? a.snoozeUntil : undefined,
  };
}

// The companion is the pet plus the alerts, so one switch can hide both and leave just the chat bar (Mauricio,
// 2026-12-24). On by default; only a real false turns it off. pet.enabled and alerts.level stay their own toggles and
// only count while the companion is on.
export function companionOn(s: Settings): boolean {
  return s.companion !== false;
}
export function companionView(s: Settings): { petShown: boolean; alertLevel: AlertLevel } {
  const on = companionOn(s);
  return { petShown: on && petSettings(s).enabled, alertLevel: on ? alertSettings(s).level : 'off' };
}

// The read-only web tools are on by default; only a real false turns one off (a typo, "false" or null leaves it on).
export function toolSettings(s: Settings): ToolSettings {
  const t: { webSearch?: unknown; webFetch?: unknown } = s.tools && typeof s.tools === 'object' ? s.tools : {};
  return { webSearch: t.webSearch !== false, webFetch: t.webFetch !== false };
}

// Which mcp.json servers the user turned off: a server is on unless its "enabled" is a real false (a typo leaves it on).
export function connectorSettings(s: Settings): Record<string, boolean> {
  const c = s.connectors && typeof s.connectors === 'object' && !Array.isArray(s.connectors) ? Object.entries(s.connectors) : [];
  return Object.fromEntries(c.map(([name, v]) => [name, (v as { enabled?: unknown } | null)?.enabled !== false]));
}

// The connectors turned off (a real false), mcp.json servers and claude.ai connectors ("claude.ai <Name>") alike:
// both are on by default, so this is the list the caller leaves out.
export function connectorsOff(s: Settings): string[] {
  return Object.entries(connectorSettings(s))
    .filter(([, on]) => !on)
    .map(([name]) => name);
}

export type ApprovalMode = 'ask' | 'deny' | 'auto';
export const APPROVAL_MODES: readonly ApprovalMode[] = ['ask', 'auto', 'deny'];
export const TOOL_KEYS = ['webSearch', 'webFetch'] as const;
export type ToolKey = (typeof TOOL_KEYS)[number];
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// The whole `tools` object to save with one web tool switched: every other key (tools.approval included) is kept.
// A current value that is not an object counts as {}; a key outside the fixed list changes nothing.
export function withTool(s: Settings, key: ToolKey, on: boolean): Record<string, unknown> {
  const cur = isPlain(s.tools) ? s.tools : {};
  return TOOL_KEYS.includes(key) && typeof on === 'boolean' ? { ...cur, [key]: on } : { ...cur };
}

// The whole `connectors` object to save with one entry changed: the other connectors and the entry's other field are kept.
// Only "enabled" (a boolean) and "approval" (ask / auto / deny) are taken from the patch.
export function withConnector(s: Settings, name: string, patch: { enabled?: boolean; approval?: ApprovalMode }): Record<string, unknown> {
  const cur = isPlain(s.connectors) ? s.connectors : {};
  const entry = isPlain(cur[name]) ? { ...(cur[name] as Record<string, unknown>) } : {};
  if (typeof patch.enabled === 'boolean') entry.enabled = patch.enabled;
  if (patch.approval && APPROVAL_MODES.includes(patch.approval)) entry.approval = patch.approval;
  return { ...cur, [name]: entry };
}

// Each connector's approval choice for the menu; a missing or unknown value counts as "ask" (the card).
export function connectorApprovals(s: Settings): Record<string, ApprovalMode> {
  const c = isPlain(s.connectors) ? Object.entries(s.connectors) : [];
  return Object.fromEntries(c.map(([name, v]) => [name, APPROVAL_MODES.find((m) => m === (v as { approval?: unknown } | null)?.approval) ?? 'ask']));
}

export type Rule = 'allow' | 'ask' | 'deny';
export type Rules = Record<string, Rule>;
const RULES: readonly unknown[] = ['allow', 'ask', 'deny'];
const NAME = /^[A-Za-z0-9][\w-]{0,127}$/;
// connectors.<name>.approval: "ask" (the card, Allow once), "deny", or "auto" (runs with no card).
const MODES = new Map<unknown, Rule>([['ask', 'ask'], ['deny', 'deny'], ['auto', 'allow']]);

// tools.approval: { "<tool or mcp__server>": "allow" | "ask" | "deny" }, plus each connector's "approval" as a rule for
// its whole tool prefix ("claude.ai Gmail" -> mcp__claude_ai_Gmail); a tools.approval rule for the same name wins.
// A name can become an --allowedTools argument through a shell, so only plain tool names are kept (letters, digits, "_"
// and "-", never starting with "-", so a flag is impossible); anything else in the file is dropped, never passed on.
export function approvalRules(s: Settings): Rules {
  const c = s.connectors && typeof s.connectors === 'object' && !Array.isArray(s.connectors) ? Object.entries(s.connectors) : [];
  const fromConnectors = c.flatMap(([name, v]) => {
    const rule = MODES.get((v as { approval?: unknown } | null)?.approval);
    const prefix = toolPrefix(name);
    return rule && prefix && NAME.test(prefix) ? [[prefix, rule] as const] : [];
  });
  const t = s.tools && typeof s.tools === 'object' ? (s.tools as { approval?: unknown }).approval : undefined;
  const fromTools = t && typeof t === 'object' && !Array.isArray(t) ? Object.entries(t).filter(([name, rule]) => NAME.test(name) && RULES.includes(rule)) : [];
  return Object.fromEntries([...fromConnectors, ...fromTools]) as Rules;
}

const file = () => path.join(app.getPath('userData'), 'settings.json');

// Valid JSON that is not an object (e.g. `null`) would crash the destructuring in main.ts.
export function parseSettings(text: string): Settings {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// A missing or corrupt file must never block launch, so fall back to {}.
export function loadSettings(): Settings {
  try {
    return parseSettings(fs.readFileSync(file(), 'utf8'));
  } catch {
    return {};
  }
}

// Merge so keys added later (e.g. the hotkey) are not overwritten.
// Write to a temp file, then rename over the real one, so a crash can't leave half a file.
// Returns false when the save failed: most callers ignore it (a lost window position is harmless), the hooks setting
// checks it because it must match what is in Claude Code's settings.json.
export function saveSettings(patch: Settings): boolean {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    const tmp = file() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ ...loadSettings(), ...patch }, null, 2));
    fs.renameSync(tmp, file());
    return true;
  } catch {
    return false;
  }
}
