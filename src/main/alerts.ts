// The alerts: which one is the most urgent, and the one place it shows (the pet, the chat bar, a Windows notification or
// nowhere). Electron-free, so node --test can load it. Ids (they hold card and session ids) stay in main; labels and toast
// texts are fixed text plus a folder name from folderName, never a prompt, tool input, path or reply text.
import type { PetState } from './petState';
import type { AlertLevel } from './settings';

export type AlertKind = 'needs-you' | 'error' | 'ready';
export type AlertSource = 'approval' | 'reply' | 'outside';
export interface Alert {
  id: string;
  kind: AlertKind;
  source: AlertSource;
  where: string; // 'Promptling', or the outside session's folder name
  n: number; // raise counter, newest is highest
  until?: number; // epoch ms: dropped from then on
  toasted?: true; // it has had its one Windows notification
  later?: true; // no Windows notification yet: a prompt just shown may be answered at once
}

const RANK: Record<AlertKind, number> = { 'needs-you': 3, error: 2, ready: 1 };
export const SNOOZE_MS = 60 * 60_000;

// The row the pet plays for each kind.
export const ALERT_STATE: Record<AlertKind, PetState> = { 'needs-you': 'waiting', error: 'error', ready: 'replied' };

export type AlertTarget = 'pet' | 'bell' | 'toast' | 'none';
// petShows: the pet is on screen and can play this kind's row. With the box hidden the pet hides too, so the box comes first.
export function alertTarget(kind: AlertKind, o: { level: AlertLevel; snoozed: boolean; boxHidden: boolean; petShows: boolean }): AlertTarget {
  if (o.level === 'off' || o.snoozed) return 'none';
  if (o.boxHidden) return kind === 'needs-you' || o.level === 'all' ? 'toast' : 'none';
  return o.petShows ? 'pet' : 'bell';
}

// Whether the user can see a reply that ended: not behind a hidden box, the pill or the All chats list, and in an open
// chat only its own.
export function replySeen(o: { visible: boolean; compact: boolean; mode: string; sameChat: boolean }): boolean {
  if (!o.visible || (o.compact && (o.mode === 'collapsed' || o.mode === 'chats'))) return false;
  return !o.compact || o.mode === 'chat' ? o.sameChat : true;
}

export const AI_NAME = 'Claude'; // the AI behind the chat bar, never the model name
const PHRASE: Record<AlertKind, string> = { 'needs-you': 'needs you', ready: 'has a reply ready', error: 'stopped' };
export const alertLabel = (kind: AlertKind, where: string): string => `${AI_NAME} in ${where} ${PHRASE[kind]}`;

export function toastText(kind: AlertKind, source: AlertSource, where = 'session'): { title: string; body: string } {
  if (source === 'approval') return { title: 'Claude is waiting', body: 'Claude wants to use a tool. Open Promptling to allow or deny it.' };
  if (source === 'outside') {
    return kind === 'error'
      ? { title: 'Claude Code stopped', body: `${where} stopped on an error.` }
      : { title: 'Claude Code needs you', body: `${where} is waiting for your answer.` };
  }
  return kind === 'error'
    ? { title: "Claude couldn't reply", body: 'Open Promptling to see what went wrong.' }
    : { title: 'Claude replied', body: 'Your reply is ready in Promptling.' };
}

export function createAlerts(o: { now: () => number }) {
  const map = new Map<string, Alert>();
  let counter = 0;
  return {
    // true only when the id is new or its kind changed (that is a new alert: it rings and can notify again)
    raise(kind: AlertKind, source: AlertSource, id: string, where: string, until?: number, later?: boolean): boolean {
      const old = map.get(id);
      if (old && old.kind === kind) {
        old.where = where;
        old.until = until;
        return false;
      }
      map.set(id, { id, kind, source, where, n: ++counter, ...(until === undefined ? {} : { until }), ...(later ? { later: true } : {}) });
      return true;
    },
    // The alert may notify now. True when it was waiting to.
    ripen(id: string): boolean {
      const a = map.get(id);
      if (!a?.later) return false;
      delete a.later;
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
    // The earliest until still ahead, so main can route again when an alert runs out (nothing else would).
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
