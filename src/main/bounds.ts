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

export const BAR_TOP = 12; // the compact window's transparent margin around the drawn part (room for the shadow)

// The tallest the drawn part may be in a mode (the renderer asks for its content's height, main clamps it). The finished
// card stops at 220; chat and the All chats list stop at 400 (the full box with compact off stays 480); the pill modes are one bar.
// Keep in step with MODE_MAX in src/renderer/renderer.ts.
export const MODE_MAX: Readonly<Record<string, number>> = { finished: 220, chat: 400, chats: 400 };
export function maxDrawnHeight(mode: string): number {
  return MODE_MAX[mode] ?? 52;
}

// The pet stands on the box, its bottom edge `top` below the window top (the drawn part's top);
// clamped so a box dragged past an edge never hides it.
// `cx` is the pet's centre inside the box (default: the box's middle; the pill's x when it sits off-center against a wall).
export function petPosition(box: Rect, pet: { width: number; height: number }, area: Rect, top = 0, cx = box.width / 2): { x: number; y: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return {
    x: clamp(Math.round(box.x + cx - pet.width / 2), area.x, area.x + area.width - pet.width),
    y: clamp(box.y + top - pet.height, area.y, area.y + area.height - pet.height),
  };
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
// box does not jump: the pill keeps the edge it had (`vertical`: the bottom edge of a box that opened upward, the top edge of
// one that opened downward) while the box still opens that way there, else it takes the other edge.
export function dropAnchor(
  surface: { cx: number; top: number; bottom: number },
  vertical: Layout['vertical'],
  size: { width: number; height: number },
  area: Rect,
  petHeight: number,
): { cx: number; bottom: number } {
  const edge = (v: Layout['vertical']) => clampAnchor({ cx: surface.cx, bottom: v === 'bottom' ? surface.bottom : surface.top + PILL_H }, area, petHeight);
  const same = edge(vertical);
  return placeCompact(same, size, area, petHeight).layout.vertical === vertical ? same : edge(vertical === 'bottom' ? 'top' : 'bottom');
}

// The input shape for a drawn rect (window pixels): grown by `margin` for the shadow, rounded outward so nothing is cut,
// and clamped to the window. A rect fully outside the window gives an empty rect (nothing takes clicks).
export function shapeRect(rect: Rect, margin: number, size: { width: number; height: number }): Rect {
  const clamp = (v: number, hi: number) => Math.min(Math.max(v, 0), hi);
  const x0 = clamp(Math.floor(rect.x - margin), size.width);
  const y0 = clamp(Math.floor(rect.y - margin), size.height);
  const x1 = clamp(Math.ceil(rect.x + rect.width + margin), size.width);
  const y1 = clamp(Math.ceil(rect.y + rect.height + margin), size.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

// The renderer's rect from IPC: an object with four finite numbers and a positive width and height, else undefined.
export function asRect(v: unknown): Rect | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { x, y, width, height } = v as Record<string, unknown>;
  if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  if ((width as number) <= 0 || (height as number) <= 0) return undefined;
  return { x: x as number, y: y as number, width: width as number, height: height as number };
}
