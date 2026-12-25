export type Mode = 'collapsed' | 'working' | 'finished' | 'chat' | 'chats';

// The chat box opens in 225ms from the pill or the card (the Figma prototype), and so does the stage pill turning into
// the card; every other morph takes 250ms, including the pill growing into All chats (like every other morph).
export function morphMs(from: Mode, to: Mode): 225 | 250 {
  return ((from === 'collapsed' || from === 'finished') && to === 'chat') || (from === 'working' && to === 'finished') ? 225 : 250;
}

// All chats grows out of the collapsed pill, like the input does; from anywhere else it opens as a plain box.
export function pillToList(from: Mode, to: Mode): boolean {
  return from === 'collapsed' && to === 'chats';
}

// ---- Where the drawn part sits inside the fixed compact window (384 x 424), in window pixels. ----
// Keep in step with surfaceRect() in src/main/bounds.ts and the #box / #bar rules in style.css.
export type Layout = { vertical: 'top' | 'bottom'; horizontal: 'left' | 'center' | 'right'; pillX: number; pillY: number };
export type Rect = { x: number; y: number; width: number; height: number };
const WINDOW_W = 384;
const WINDOW_H = 424;
const MARGIN = 12; // the transparent room around the drawn part
const PILL_W = 160;
const PILL_H = 44;

// The top of a surface `h` tall: flush with the pill's bottom (grows up) or its top (grows down), then shifted, never cut,
// to stay inside the margin.
export function surfaceTop(layout: Layout, h: number): number {
  const top = layout.vertical === 'bottom' ? layout.pillY + PILL_H - h : layout.pillY;
  return Math.max(Math.min(top, WINDOW_H - MARGIN - h), MARGIN);
}

// What is drawn in `mode`: the pill, the stage pill (`stageW` wide, kept inside the margin), or the 360px-wide surface `h` tall.
export function drawnRect(layout: Layout, mode: Mode, h: number, stageW: number): Rect {
  if (mode === 'collapsed') return { x: layout.pillX - PILL_W / 2, y: layout.pillY, width: PILL_W, height: PILL_H };
  if (mode === 'working') {
    const x = Math.max(Math.min(layout.pillX - stageW / 2, WINDOW_W - MARGIN - stageW), MARGIN);
    return { x, y: layout.pillY, width: stageW, height: PILL_H };
  }
  return { x: MARGIN, y: surfaceTop(layout, h), width: WINDOW_W - 2 * MARGIN, height: h };
}

// The smallest rect holding both.
export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

// The chat box opens from the pill or the card and closes back to a pill; with the box growing down from the pill, its
// input bar has to ride the box's bottom edge while it does (style.css, data-slide).
export function slide(from: Mode, to: Mode): 'open' | 'close' | undefined {
  if (to === 'chat' && (from === 'collapsed' || from === 'working' || from === 'finished')) return 'open';
  if (from === 'chat' && (to === 'collapsed' || to === 'working')) return 'close';
  return undefined;
}
