// The word the compact stage pill shows while Claude works, and how wide the pill is for it.
// Plain strings and numbers only: the renderer sets the label with textContent.
export type StageEvent = 'send' | 'started' | 'thinking' | { tool: string } | 'toolDone' | 'text' | 'slow' | 'end' | 'error' | 'stop';

export const READING = 'Reading your prompt';
export const THINKING = 'Thinking';
export const WRITING = 'Writing';
export const SLOW = 'Still thinking…';

// null means no stage: nothing is running.
export function nextStage(stage: string | null, e: StageEvent): string | null {
  if (typeof e === 'object') return e.tool.trim() || THINKING; // a tool step names itself
  switch (e) {
    case 'send':
      return READING;
    case 'started':
      return stage === READING ? THINKING : stage; // the init line only moves the first stage on
    case 'thinking':
    case 'toolDone':
      return stage === null ? null : THINKING; // the caller sends toolDone once the last running tool is done
    case 'text':
      return WRITING;
    case 'slow':
      return stage === THINKING ? SLOW : stage; // a reply that is already writing is not stuck
    default:
      return null; // end, error, stop
  }
}

// Pill width: the label plus the dots, the Stop button and the padding, kept between 160 and 260px.
export function stageWidth(labelPx: number): number {
  const px = Number.isFinite(labelPx) ? Math.round(labelPx) : 0;
  return Math.min(260, Math.max(160, px + 102));
}

// The ids of the tools running now, like main's `busy` set. start() and done() say what the pill should do:
// start -> true when it is a new tool, done -> true when that was the last one running.
export function createToolCount(): { start(id: string): boolean; done(id: string): boolean; has(id: string): boolean; clear(): void } {
  const ids = new Set<string>();
  return {
    start: (id) => !ids.has(id) && !!ids.add(id),
    done: (id) => ids.delete(id) && ids.size === 0,
    has: (id) => ids.has(id),
    clear: () => ids.clear(),
  };
}

// Keeps each stage on screen for at least minMs. push(label) shows it now if the current one has had its time, else
// queues it (only the newest queued label is kept, the ones between are dropped). push(null) is the end of the reply:
// it waits the same way, then show(null). flush() (Stop, an error) drops the wait and shows the newest at once.
export interface StageClockOptions {
  minMs: number;
  show: (label: string | null) => void;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
}
export function createStageClock(o: StageClockOptions): { push(label: string | null): void; flush(): void; reset(): void } {
  let shown: string | null = null; // what show() last got; null also before the first stage
  let shownAt = 0;
  let queued: { label: string | null } | null = null;
  let timer: unknown = null;
  const cancel = (): void => {
    if (timer !== null) o.clearTimer(timer);
    timer = null;
  };
  const display = (label: string | null): void => {
    queued = null;
    cancel();
    if (label === shown) return; // already there: its time keeps counting
    shown = label;
    shownAt = o.now();
    o.show(label);
  };
  return {
    push(label) {
      const waited = o.now() - shownAt;
      if (shown === null || waited >= o.minMs) return display(label); // nothing to keep on screen, or it has had its time
      queued = { label };
      if (timer === null)
        timer = o.setTimer(() => {
          timer = null;
          if (queued) display(queued.label);
        }, o.minMs - waited);
    },
    flush() {
      if (queued) display(queued.label);
      else cancel();
    },
    reset() {
      queued = null;
      cancel();
      shown = null;
    },
  };
}
