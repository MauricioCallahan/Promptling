// The word the compact stage pill shows while Claude works, and how wide the pill is for it.
// Plain strings and numbers only: the renderer sets the label with textContent.
export type StageEvent = 'send' | 'text' | 'slow' | 'end' | 'error' | 'stop';

export const THINKING = 'Thinking';
export const WRITING = 'Writing';
export const SLOW = 'Still thinking…';

// null means no stage: nothing is running.
export function nextStage(stage: string | null, e: StageEvent): string | null {
  switch (e) {
    case 'send':
      return THINKING;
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
