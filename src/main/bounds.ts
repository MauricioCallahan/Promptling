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
// the pill modes because the pill sits at the bottom of the 52px slot: 12 for the 40px collapsed pill (PILL_TOP), 8 for the 44px stage pill (STAGE_TOP). Compact off: the box fills the window.
export const PILL_TOP = 24;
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
export function petPosition(box: Rect, pet: { width: number; height: number }, area: Rect, top = 0): { x: number; y: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return {
    x: clamp(Math.round(box.x + (box.width - pet.width) / 2), area.x, area.x + area.width - pet.width),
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
