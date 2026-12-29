// What the chat bar shows for an alert from main: the pill's words and icon, and the open chat box's strip. No DOM, so
// node --test can load it.
import type { IconName } from './icons.js';

export type AlertKind = 'needs-you' | 'error' | 'ready';
export type AlertView = { kind: AlertKind; source: 'approval' | 'reply' | 'outside'; label: string; n: number };

const MAX_LABEL = 120;
export const PILL_TEXT: Record<AlertKind, string> = { 'needs-you': 'Needs you', ready: 'Reply ready', error: 'Reply failed' };
export const ALERT_ICON: Record<AlertKind, IconName> = { 'needs-you': 'bell-ring', ready: 'bell-dot', error: 'triangle-alert' };

// null for no alert, and for anything that is not one. A very long label is cut.
export function parseAlert(a: unknown): AlertView | null {
  if (!a || typeof a !== 'object') return null;
  const { kind, source, label, n } = a as Partial<Record<keyof AlertView, unknown>>;
  if (kind !== 'needs-you' && kind !== 'error' && kind !== 'ready') return null;
  if (source !== 'approval' && source !== 'reply' && source !== 'outside') return null;
  if (typeof label !== 'string' || typeof n !== 'number' || !Number.isFinite(n)) return null;
  return { kind, source, label: label.slice(0, MAX_LABEL), n };
}

// The strip's button, or null for no strip: an approval's card is already in the chat box.
export function stripAction(a: AlertView): 'Open' | 'Dismiss' | null {
  if (a.source === 'approval') return null;
  return a.kind === 'ready' ? 'Open' : 'Dismiss';
}
