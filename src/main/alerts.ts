// The bell alerts: which one is the most urgent, when the pill shows it and when a toast goes out. Electron-free, so
// node --test can load it. Ids (they hold card and session ids) stay in main; labels and toast texts are fixed text plus
// a folder name from folderName, never a prompt, tool input, path or reply text.
import type { AlertLevel } from './settings';

export type AlertKind = 'needs-you' | 'error' | 'ready';
export type AlertSource = 'approval' | 'reply' | 'outside';
export interface Alert {
  id: string;
  kind: AlertKind;
  source: AlertSource;
  label: string;
  n: number; // raise counter, newest is highest
  until?: number; // epoch ms: dropped from then on
}

const RANK: Record<AlertKind, number> = { 'needs-you': 3, error: 2, ready: 1 };
export const SNOOZE_MS = 60 * 60_000;

export const LABEL = {
  approval: 'Claude needs you: allow a tool',
  ready: 'Reply ready: open it',
  error: 'Reply failed: open it',
} as const;

export const outsideLabel = (kind: 'needs-you' | 'error', folder: string): string =>
  kind === 'needs-you' ? `Claude Code in ${folder} needs you` : `Claude Code in ${folder} stopped on an error`;

export function toastText(kind: AlertKind, source: AlertSource, folder = 'session'): { title: string; body: string } {
  if (source === 'approval') return { title: 'Claude is waiting', body: 'Claude wants to use a tool. Open Promptling to allow or deny it.' };
  if (source === 'outside') {
    return kind === 'error'
      ? { title: 'Claude Code stopped', body: `${folder} stopped on an error.` }
      : { title: 'Claude Code needs you', body: `${folder} is waiting for your answer.` };
  }
  return kind === 'error'
    ? { title: "Claude couldn't reply", body: 'Open Promptling to see what went wrong.' }
    : { title: 'Claude replied', body: 'Your reply is ready in Promptling.' };
}

export function createAlerts(o: { now: () => number }) {
  const map = new Map<string, Alert>();
  let counter = 0;
  return {
    // true only when the id is new or its kind changed (that is what rings and toasts)
    raise(kind: AlertKind, source: AlertSource, id: string, label: string, until?: number): boolean {
      const old = map.get(id);
      if (old && old.kind === kind) {
        old.label = label;
        old.until = until;
        return false;
      }
      map.set(id, { id, kind, source, label, n: ++counter, ...(until === undefined ? {} : { until }) });
      return true;
    },
    clear(id: string): boolean {
      return map.delete(id);
    },
    clearSource(source: AlertSource): boolean {
      let any = false;
      for (const [id, a] of map) if (a.source === source) any = map.delete(id) || any;
      return any;
    },
    current(): Alert | undefined {
      const now = o.now();
      let best: Alert | undefined;
      for (const [id, a] of map) {
        if (a.until !== undefined && a.until <= now) {
          map.delete(id);
          continue;
        }
        if (!best || RANK[a.kind] > RANK[best.kind] || (RANK[a.kind] === RANK[best.kind] && a.n > best.n)) best = a;
      }
      return best;
    },
    // The earliest until still ahead, so main can redraw the pill when an alert runs out (nothing else would).
    nextExpiry(): number | undefined {
      let at: number | undefined;
      for (const a of map.values()) if (a.until !== undefined && (at === undefined || a.until < at)) at = a.until;
      return at;
    },
  };
}

// A hand-edited far-future snoozeUntil is ignored: at most an hour (and a minute of slack) ahead counts.
export function isSnoozed(until: number | undefined, now: number): boolean {
  return until !== undefined && until > now && until - now <= SNOOZE_MS + 60_000;
}

export function pillAlert<T>(a: T | undefined, level: AlertLevel, snoozed: boolean): T | undefined {
  return level === 'off' || snoozed ? undefined : a;
}

export function shouldToast(kind: AlertKind, o: { level: AlertLevel; snoozed: boolean; hidden: boolean }): boolean {
  return o.level !== 'off' && !o.snoozed && o.hidden && (kind === 'needs-you' || o.level === 'all');
}
