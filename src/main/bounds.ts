export interface Rect { x: number; y: number; width: number; height: number }

const HEADER_MID = 20; // grab point: middle of the 40px-ish header strip
const MARGIN = 16;

// Keep the saved spot only if the header's centre is on some screen,
// otherwise the window could open unreachable (no taskbar button, no tray yet).
export function fitPosition(
  saved: { x: number; y: number },
  size: { width: number; height: number },
  workAreas: Rect[],
  primary: Rect,
): { x: number; y: number } {
  const px = saved.x + size.width / 2;
  const py = saved.y + HEADER_MID;
  const visible = workAreas.some(
    (a) => px >= a.x && px < a.x + a.width && py >= a.y && py < a.y + a.height,
  );
  if (visible) return saved;
  return {
    x: primary.x + primary.width - size.width - MARGIN,
    y: primary.y + primary.height - size.height - MARGIN,
  };
}

// Where the drawn part starts inside the box window: the compact window's 12px margin (BAR_TOP), plus the gap in
// the pill modes because the pill sits at the bottom of the 52px slot: 8 for the 44px collapsed pill (PILL_TOP) and the 44px stage pill (STAGE_TOP). Compact off: the box fills the window.
export const PILL_TOP = 20;
export const STAGE_TOP = 20;
export const BAR_TOP = 12;
export function drawnTop(mode: string, compact: boolean): number {
  if (!compact) return 0;
  if (mode === 'collapsed') return PILL_TOP;
  return mode === 'working' ? STAGE_TOP : BAR_TOP;
}

// The tallest the drawn part may be in a mode (the renderer asks for its content's height, main clamps it). The finished
// card stops at 220; chat and the All chats list stop at 400 (the full box with compact off stays 480); the pill modes are one bar.
// Keep in step with MODE_MAX in src/renderer/renderer.ts.
export const MODE_MAX: Readonly<Record<string, number>> = { finished: 220, chat: 400, chats: 400 };
export function maxDrawnHeight(mode: string): number {
  return MODE_MAX[mode] ?? 52;
}

// The pet stands centered on the box, its bottom edge `top` below the window top (the drawn part's top);
// clamped so a box dragged past an edge never hides it.
// `cx` is the pet's centre inside the box (default: the box's middle; the pill's x when it sits off-center against a wall).
export function petPosition(box: Rect, pet: { width: number; height: number }, area: Rect, top = 0, cx = box.width / 2): { x: number; y: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return {
    x: clamp(Math.round(box.x + cx - pet.width / 2), area.x, area.x + area.width - pet.width),
    y: clamp(box.y + top - pet.height, area.y, area.y + area.height - pet.height),
  };
}

// An anchor left on a monitor that is gone moves onto the nearest one's work area; one on a screen stays put
// (even over the taskbar), so a bar the user placed never jumps.
export function anchorOnScreen(anchor: { cx: number; bottom: number }, width: number, display: { bounds: Rect; workArea: Rect }): { cx: number; bottom: number } {
  const b = display.bounds;
  if (anchor.cx >= b.x && anchor.cx < b.x + b.width && anchor.bottom > b.y && anchor.bottom <= b.y + b.height) return anchor;
  const a = display.workArea;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return { cx: clamp(anchor.cx, a.x + width / 2, a.x + a.width - width / 2), bottom: clamp(anchor.bottom, a.y, a.y + a.height) };
}

// The compact box window: bottom-centered on the anchor, so it grows upward and sideways around the bar,
// then moved down (never the anchor itself) if the pet would not fit above it.
export function compactBounds(anchor: { cx: number; bottom: number }, size: { width: number; height: number }, petHeight: number, area: Rect): Rect {
  const box = { x: Math.round(anchor.cx - size.width / 2), y: Math.round(anchor.bottom - size.height), ...size };
  return roomForPet(box, petHeight, area);
}

// Where the box must go so the pet standing on it fits below the top of the screen.
// A box too tall for what is left shrinks, so its input never ends up below the screen.
export function roomForPet(box: Rect, petHeight: number, area: Rect): Rect {
  const y = Math.max(box.y, area.y + petHeight);
  return { x: box.x, y, width: box.width, height: y === box.y ? box.height : Math.min(box.height, area.y + area.height - y) };
}

// ---- The fixed compact window: one size in every mode, kept inside the active monitor's work area. ----
// The anchor is the PILL's bottom-center on screen (not the window's bottom). All numbers are DIP.
export const COMPACT_SIZE = { width: 384, height: 424 }; // the 400 chat cap plus the 12px shadow margin twice
export const SCREEN_MARGIN = 8;
export const PILL_W = 160;
export const PILL_H = 44;
const SURFACE_MAX = 400;

export type Layout = { vertical: 'top' | 'bottom'; horizontal: 'left' | 'center' | 'right'; pillX: number; pillY: number };

const clampTo = (v: number, lo: number, hi: number) => (hi < lo ? lo : Math.min(Math.max(v, lo), hi)); // empty range: lower end

// Opens above the pill (window bottom 12px under the pill's bottom); flips below (window top 12px above the pill's top)
// when the window plus the pet would cross the top margin. Then x and y are clamped 8px inside the work area.
export function placeCompact(
  anchor: { cx: number; bottom: number },
  size: { width: number; height: number },
  area: Rect,
  petHeight: number,
): { bounds: Rect; layout: Layout } {
  const pillTop = anchor.bottom - PILL_H;
  let vertical: Layout['vertical'] = 'bottom';
  let y = anchor.bottom + BAR_TOP - size.height;
  if (y - petHeight < area.y + SCREEN_MARGIN) {
    vertical = 'top';
    y = pillTop - BAR_TOP;
  }
  const x0 = anchor.cx - size.width / 2;
  const x = clampTo(x0, area.x + SCREEN_MARGIN, area.x + area.width - size.width - SCREEN_MARGIN);
  y = clampTo(y, area.y + SCREEN_MARGIN, area.y + area.height - size.height - SCREEN_MARGIN);
  const bounds = { x: Math.round(x), y: Math.round(y), width: Math.round(size.width), height: Math.round(size.height) };
  const horizontal: Layout['horizontal'] = x === x0 ? 'center' : x > x0 ? 'left' : 'right';
  const halfPill = PILL_W / 2 + BAR_TOP;
  return {
    bounds,
    layout: {
      vertical,
      horizontal,
      pillX: Math.round(clampTo(anchor.cx - bounds.x, halfPill, bounds.width - halfPill)),
      pillY: Math.round(clampTo(pillTop - bounds.y, BAR_TOP, bounds.height - BAR_TOP - PILL_H)),
    },
  };
}

// A dropped pill moves onto the work area: the whole pill and its shadow inside the 8px margin, and its top at
// least max(8 + 12, petHeight) below the top so the pet fits above it.
export function clampAnchor(anchor: { cx: number; bottom: number }, area: Rect, petHeight: number): { cx: number; bottom: number } {
  const side = SCREEN_MARGIN + BAR_TOP + PILL_W / 2;
  return {
    cx: clampTo(anchor.cx, area.x + side, area.x + area.width - side),
    bottom: clampTo(
      anchor.bottom,
      area.y + PILL_H + Math.max(SCREEN_MARGIN + BAR_TOP, petHeight),
      area.y + area.height - SCREEN_MARGIN - BAR_TOP,
    ),
  };
}

// Where a drawn part sits inside the COMPACT_SIZE window, in window pixels (`cx` is its middle). Pill modes (collapsed,
// working) are the pill itself; the others are `height` tall (capped at 400), flush with the pill's bottom (grows up)
// or top (grows down), then shifted, never cut, to stay inside the 12px margin.
// Keep in step with the surface rules in src/renderer/style.css.
export function surfaceRect(layout: Layout, mode: string, height: number): { top: number; bottom: number; cx: number } {
  if (mode === 'collapsed' || mode === 'working') return { top: layout.pillY, bottom: layout.pillY + PILL_H, cx: layout.pillX };
  const h = Math.min(height, SURFACE_MAX);
  let top = layout.vertical === 'bottom' ? layout.pillY + PILL_H - h : layout.pillY;
  top = Math.max(Math.min(top, COMPACT_SIZE.height - BAR_TOP - h), BAR_TOP);
  return { top, bottom: top + h, cx: COMPACT_SIZE.width / 2 };
}

// The anchor after dropping a window whose drawn part (`surface`, on screen) is where the user let go, so an open
// box does not jump: the pill goes to the surface's bottom edge if that opens upward, else to its top edge.
export function dropAnchor(
  surface: { cx: number; top: number; bottom: number },
  size: { width: number; height: number },
  area: Rect,
  petHeight: number,
): { cx: number; bottom: number } {
  const bottomEdge = clampAnchor({ cx: surface.cx, bottom: surface.bottom }, area, petHeight);
  if (placeCompact(bottomEdge, size, area, petHeight).layout.vertical === 'bottom') return bottomEdge;
  return clampAnchor({ cx: surface.cx, bottom: surface.top + PILL_H }, area, petHeight);
}
