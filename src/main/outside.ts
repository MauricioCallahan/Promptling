// What Claude Code sessions outside Promptling do to the pet. Electron-free, so node --test can load it.
// Keeps only a state, a time and a folder name per session; no prompt, tool input or path is stored.
import path from 'node:path';
import type { HookEvent } from './hookEvent';
import { SETTLE_MS, type PetState } from './petState';

export const OUTSIDE_EXPIRE_MS = 10 * 60_000; // a session that never sends Stop or SessionEnd is dropped after this
const RANK: Record<PetState, number> = { waiting: 5, error: 4, working: 3, thinking: 2, replied: 1, idle: 0 };

// An alert held on the pet wins, or it would show nowhere. Else the in-app reply wins while it is not idle, so an outside
// event never interrupts it.
export function pickShown(own: PetState, outside: PetState, held?: PetState): PetState {
  return held ?? (own !== 'idle' ? own : outside);
}

export function folderName(cwd: string | undefined): string {
  const trimmed = (cwd ?? '').replace(/[\\/]+$/, '');
  let name = path.win32.basename(trimmed).replace(/[\u0000-\u001f\u007f]/g, '');
  if (name.length > 40) name = name.slice(0, 39) + '…';
  return name || 'session';
}

// Backstop for Promptling's own claude runs: a saved chat's session id, or a cwd inside the workspace folder.
export function fromPromptling(e: Pick<HookEvent, 'session' | 'cwd'>, sessionIds: Iterable<string | undefined>, workspace: string, p: path.PlatformPath = path): boolean {
  for (const id of sessionIds) if (id !== undefined && id === e.session) return true;
  if (typeof e.cwd !== 'string') return false;
  const win = p.sep === '\\';
  const norm = (s: string) => (win ? s.toLowerCase() : s);
  const rel = p.relative(norm(workspace), norm(e.cwd));
  return rel === '' || (!p.isAbsolute(rel) && rel.split(p.sep)[0] !== '..');
}

const LABEL: Record<PetState, string> = { thinking: 'thinking', working: 'working', waiting: 'waiting for you', replied: 'done', error: 'failed', idle: 'idle' };

// Tray lines: folder name and state only. '&' is left for tray.ts to escape.
export function sessionLines(list: { folder: string; state: PetState }[], max = 5): string[] {
  const lines = list.slice(0, max).map((s) => `${s.folder}: ${LABEL[s.state]}`);
  if (list.length > max) lines.push(`${list.length - max} more`);
  return lines;
}

type Entry = { state: PetState; at: number; folder: string; seen?: true }; // seen: its alert was opened

export function createOutside(o: { now: () => number; settleMs?: number; expireMs?: number; maxSessions?: number }) {
  const settleMs = o.settleMs ?? SETTLE_MS;
  const expireMs = o.expireMs ?? OUTSIDE_EXPIRE_MS;
  const maxSessions = o.maxSessions ?? 32;
  const map = new Map<string, Entry>();
  const settling = (e: Entry) => e.state === 'replied' || e.state === 'error';

  function prune(): void {
    const t = o.now();
    for (const [k, e] of map) if (t - e.at >= expireMs) map.delete(k);
  }
  function stateOf(e: Entry): PetState {
    return settling(e) && o.now() - e.at >= settleMs ? 'idle' : e.state;
  }

  return {
    event(session: string, state: PetState | 'ended', folder?: string): void {
      const old = map.get(session);
      map.delete(session);
      if (state === 'ended') return;
      map.set(session, { state, at: o.now(), folder: folder ?? old?.folder ?? 'session' });
      while (map.size > maxSessions) map.delete(map.keys().next().value as string);
    },
    isWaiting(session: string): boolean {
      prune();
      return map.get(session)?.state === 'waiting';
    },
    // The pet stops acting out a session whose alert was seen, until its next event; sessions() still says what it does.
    seen(session: string): void {
      const e = map.get(session);
      if (e) e.seen = true;
    },
    current(): PetState {
      prune();
      let best: PetState = 'idle';
      for (const e of map.values()) {
        const s = e.seen ? 'idle' : stateOf(e);
        if (RANK[s] > RANK[best]) best = s;
      }
      return best;
    },
    sessions(): { folder: string; state: PetState }[] {
      prune();
      return [...map.values()]
        .map((e) => ({ folder: e.folder, state: stateOf(e), at: e.at }))
        .sort((a, b) => RANK[b.state] - RANK[a.state] || b.at - a.at)
        .map(({ folder, state }) => ({ folder, state }));
    },
    nextAt(): number | undefined {
      prune();
      let min: number | undefined;
      const t = o.now();
      for (const e of map.values()) {
        const times = [e.at + expireMs];
        if (settling(e) && t - e.at < settleMs) times.push(e.at + settleMs);
        for (const x of times) if (min === undefined || x < min) min = x;
      }
      return min;
    },
    clear(): void {
      map.clear();
    },
  };
}
