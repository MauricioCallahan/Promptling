import test from 'node:test';
import assert from 'node:assert/strict';
import { asRect, clampAnchor, COMPACT_SIZE, dropAnchor, fitPosition, maxDrawnHeight, petPosition, placeCompact, roomForPet, shapeRect, surfaceRect, type Layout } from './bounds';

const size = { width: 360, height: 480 };
const main = { x: 0, y: 0, width: 1920, height: 1040 };
const left = { x: -1920, y: 0, width: 1920, height: 1040 };

test('keeps an on-screen position', () => {
  assert.deepEqual(fitPosition({ x: 100, y: 100 }, size, [main], main), { x: 100, y: 100 });
});
test('falls back to bottom-right when off the right edge', () => {
  assert.deepEqual(fitPosition({ x: 5000, y: 5000 }, size, [main], main), { x: 1544, y: 544 });
});
test('keeps a position on a second monitor that exists', () => {
  assert.deepEqual(fitPosition({ x: -1000, y: 50 }, size, [main, left], main), { x: -1000, y: 50 });
});
test('falls back when that second monitor is gone', () => {
  assert.deepEqual(fitPosition({ x: -1000, y: 50 }, size, [main], main), { x: 1544, y: 544 });
});

const pet = { width: 96, height: 104 };
test('the pet stands centered on the box top edge', () => {
  assert.deepEqual(petPosition({ x: 500, y: 300, ...size }, pet, main), { x: 632, y: 196 });
});
test('the pet is rounded to whole pixels', () => {
  assert.deepEqual(petPosition({ x: 500, y: 300, width: 361, height: 480 }, pet, main), { x: 633, y: 196 });
});
test('a box too close to the top moves down to make room for the pet', () => {
  assert.deepEqual(roomForPet({ x: 500, y: 20, ...size }, 104, main), { x: 500, y: 104, ...size });
});
test('the pet stays on screen when the box is dragged high', () => {
  assert.deepEqual(petPosition({ x: 500, y: 50, ...size }, pet, main), { x: 632, y: 0 });
});
test('the pet stays on screen when the box hangs off the left or right edge', () => {
  assert.equal(petPosition({ x: -300, y: 300, ...size }, pet, main).x, 0);
  assert.equal(petPosition({ x: 1800, y: 300, ...size }, pet, main).x, 1824);
});
test('the pet follows the box onto a second monitor at negative coordinates', () => {
  assert.deepEqual(petPosition({ x: -1000, y: 300, ...size }, pet, left), { x: -868, y: 196 });
  const above = { x: 0, y: -1080, width: 1920, height: 1040 };
  assert.deepEqual(petPosition({ x: 500, y: -1060, ...size }, pet, above), { x: 632, y: -1080 });
  assert.deepEqual(roomForPet({ x: 500, y: -1060, ...size }, 104, above), { x: 500, y: -976, ...size });
});
test('a box with room for the pet stays where it is', () => {
  assert.deepEqual(roomForPet({ x: 500, y: 104, ...size }, 104, main), { x: 500, y: 104, ...size });
  assert.deepEqual(roomForPet({ x: -1000, y: 300, ...size }, 104, left), { x: -1000, y: 300, ...size });
});
test('a box too tall for the room left under the pet shrinks to fit the screen', () => {
  assert.deepEqual(roomForPet({ x: 0, y: 0, width: 1920, height: 1040 }, 104, main), { x: 0, y: 104, width: 1920, height: 936 });
});

test('maxDrawnHeight: finished 220, chat and chats 400, the rest one bar', () => {
  assert.equal(maxDrawnHeight('finished'), 220);
  assert.equal(maxDrawnHeight('chat'), 400);
  assert.equal(maxDrawnHeight('chats'), 400);
  for (const m of ['collapsed', 'working', 'nope']) assert.equal(maxDrawnHeight(m), 52);
});
test('the pet bottom stands on the drawn top', () => {
  assert.deepEqual(petPosition({ x: 500, y: 300, ...size }, pet, main, 20), { x: 632, y: 216 });
  assert.deepEqual(petPosition({ x: 500, y: 300, ...size }, pet, main, 12), { x: 632, y: 208 });
});
test('an offset pet still clamps on screen', () => {
  assert.deepEqual(petPosition({ x: 500, y: 50, ...size }, pet, main, 20), { x: 632, y: 0 });
  assert.equal(petPosition({ x: -300, y: 300, ...size }, pet, main, 20).x, 0);
  assert.equal(petPosition({ x: 500, y: 1100, ...size }, pet, main, 20).y, 936);
});

// ---- Fixed compact window (384 x 424). The anchor is the pill's bottom-center. ----
const S = COMPACT_SIZE;
test('placeCompact: mid-screen opens above the pill, centered, unclamped', () => {
  // y = 800 + 12 - 424 = 388; x = 960 - 192 = 768; pillY = 800 - 44 - 388 = 368
  assert.deepEqual(placeCompact({ cx: 960, bottom: 800 }, S, main, 0), {
    bounds: { x: 768, y: 388, width: 384, height: 424 },
    layout: { vertical: 'bottom', horizontal: 'center', pillX: 192, pillY: 368 },
  });
});
test('placeCompact: near the top it flips below the pill', () => {
  // above would be 200 + 12 - 424 = -212; below: y = 156 - 12 = 144, pillY = 12
  assert.deepEqual(placeCompact({ cx: 960, bottom: 200 }, S, main, 0), {
    bounds: { x: 768, y: 144, width: 384, height: 424 },
    layout: { vertical: 'top', horizontal: 'center', pillX: 192, pillY: 12 },
  });
});
test('placeCompact: the pet shown makes it flip sooner', () => {
  // bottom 450: above y = 38 (38 >= 8 fits; with a 104px pet 38 - 104 < 8 flips to y = 406 - 12 = 394)
  assert.equal(placeCompact({ cx: 960, bottom: 450 }, S, main, 0).layout.vertical, 'bottom');
  assert.equal(placeCompact({ cx: 960, bottom: 450 }, S, main, 0).bounds.y, 38);
  const r = placeCompact({ cx: 960, bottom: 450 }, S, main, 104);
  assert.equal(r.layout.vertical, 'top');
  assert.equal(r.bounds.y, 394);
  assert.equal(r.layout.pillY, 12);
});
test('placeCompact: against the left wall x is 8px in and the pill is off-center', () => {
  // x = 150 - 192 = -42 -> 8; pillX = 150 - 8 = 142
  const r = placeCompact({ cx: 150, bottom: 800 }, S, main, 0);
  assert.equal(r.bounds.x, 8);
  assert.equal(r.layout.horizontal, 'left');
  assert.equal(r.layout.pillX, 142);
});
test('placeCompact: against the right wall', () => {
  // x = 1800 - 192 = 1608 > 1920 - 384 - 8 = 1528; pillX = 1800 - 1528 = 272
  const r = placeCompact({ cx: 1800, bottom: 800 }, S, main, 0);
  assert.equal(r.bounds.x, 1528);
  assert.equal(r.layout.horizontal, 'right');
  assert.equal(r.layout.pillX, 272);
});
test('placeCompact: a pill on the clampAnchor edge keeps the whole pill inside the window margin', () => {
  assert.equal(placeCompact({ cx: 100, bottom: 800 }, S, main, 0).layout.pillX, 92);
  assert.equal(placeCompact({ cx: 1820, bottom: 800 }, S, main, 0).layout.pillX, 292);
});
test('placeCompact: a work area under the taskbar (clamped bottom) keeps the window inside it', () => {
  // bottom 1020 -> y = 608 = 1040 - 424 - 8, exactly on the bottom margin
  const r = placeCompact({ cx: 960, bottom: 1020 }, S, main, 0);
  assert.equal(r.bounds.y, 608);
  assert.equal(r.layout.pillY, 1020 - 44 - 608);
});
test('placeCompact: a monitor at negative x and one at negative y', () => {
  assert.deepEqual(placeCompact({ cx: -960, bottom: 800 }, S, left, 0).bounds, { x: -1152, y: 388, width: 384, height: 424 });
  const above = { x: 0, y: -1080, width: 1920, height: 1040 };
  // y = -300 + 12 - 424 = -712 (>= -1072); pillY = -344 + 712 = 368
  const r = placeCompact({ cx: 960, bottom: -300 }, S, above, 0);
  assert.deepEqual(r.bounds, { x: 768, y: -712, width: 384, height: 424 });
  assert.equal(r.layout.pillY, 368);
  // top of that monitor (lowest allowed bottom -1080 + 64 = -1016): flips, y = (-1016 - 44) - 12 = -1072, pillY = 12
  const t = placeCompact({ cx: 960, bottom: -1016 }, S, above, 0);
  assert.equal(t.layout.vertical, 'top');
  assert.equal(t.bounds.y, -1072);
  assert.equal(t.layout.pillY, 12);
});
test('placeCompact: fractional DIP values from a 150% display come out as whole numbers', () => {
  const area = { x: 1920, y: 0, width: 1280, height: 720 };
  // x = 2560.25 - 192 = 2368.25 -> 2368; y = 500.25 + 12 - 424 = 88.25 -> 88; pillX = 192.25 -> 192; pillY = 368.25 -> 368
  assert.deepEqual(placeCompact({ cx: 2560.25, bottom: 500.25 }, S, area, 0), {
    bounds: { x: 2368, y: 88, width: 384, height: 424 },
    layout: { vertical: 'bottom', horizontal: 'center', pillX: 192, pillY: 368 },
  });
});
test('placeCompact: a work area smaller than the window keeps the left and top edge 8px in', () => {
  // y: flips (300 + 12 - 424 < 8), 256 - 12 = 244, range [8, 400 - 424 - 8] is empty -> 8; pillY = 256 - 8 = 248
  const r = placeCompact({ cx: 500, bottom: 300 }, S, { x: 0, y: 0, width: 1000, height: 400 }, 0);
  assert.deepEqual(r.bounds, { x: 308, y: 8, width: 384, height: 424 });
  assert.equal(r.layout.pillY, 248);
  // x: 150 - 192 = -42, range [8, 300 - 392] empty -> 8
  const n = placeCompact({ cx: 150, bottom: 800 }, S, { x: 0, y: 0, width: 300, height: 1040 }, 0);
  assert.equal(n.bounds.x, 8);
  assert.equal(n.layout.horizontal, 'left');
});

test('clampAnchor: a pill over the taskbar and past each edge moves onto the work area', () => {
  assert.deepEqual(clampAnchor({ cx: 960, bottom: 1040 }, main, 0), { cx: 960, bottom: 1020 });
  assert.deepEqual(clampAnchor({ cx: -50, bottom: 800 }, main, 0), { cx: 100, bottom: 800 });
  assert.deepEqual(clampAnchor({ cx: 5000, bottom: 800 }, main, 0), { cx: 1820, bottom: 800 });
  assert.deepEqual(clampAnchor({ cx: 960, bottom: 800 }, main, 0), { cx: 960, bottom: 800 });
  assert.deepEqual(clampAnchor({ cx: -5000, bottom: -5 }, left, 0), { cx: -1820, bottom: 64 });
});
test('clampAnchor: the pill top stays 20 below the top, or the pet height when the pet shows', () => {
  assert.equal(clampAnchor({ cx: 960, bottom: 5 }, main, 0).bottom, 64); // top = 20
  assert.equal(clampAnchor({ cx: 960, bottom: 5 }, main, 104).bottom, 148); // top = 104
  assert.equal(clampAnchor({ cx: 960, bottom: -1070 }, { x: 0, y: -1080, width: 1920, height: 1040 }, 104).bottom, -932);
});
test('clampAnchor: an empty range uses the lower end', () => {
  assert.deepEqual(clampAnchor({ cx: 500, bottom: 500 }, { x: 0, y: 0, width: 150, height: 50 }, 0), { cx: 100, bottom: 64 });
});

test('surfaceRect: the pill modes are the pill itself, at its own x', () => {
  const l: Layout = { vertical: 'bottom', horizontal: 'left', pillX: 142, pillY: 368 };
  assert.deepEqual(surfaceRect(l, 'collapsed', 52), { top: 368, bottom: 412, cx: 142 });
  assert.deepEqual(surfaceRect(l, 'working', 52), { top: 368, bottom: 412, cx: 142 });
});
test('surfaceRect: the others end at the pill bottom (up) or start at the pill top (down), centered in the window', () => {
  const up: Layout = { vertical: 'bottom', horizontal: 'center', pillX: 192, pillY: 368 };
  const down: Layout = { vertical: 'top', horizontal: 'center', pillX: 192, pillY: 12 };
  assert.deepEqual(surfaceRect(up, 'chat', 400), { top: 12, bottom: 412, cx: 192 });
  assert.deepEqual(surfaceRect(up, 'finished', 220), { top: 192, bottom: 412, cx: 192 });
  assert.deepEqual(surfaceRect(down, 'chat', 400), { top: 12, bottom: 412, cx: 192 });
  assert.deepEqual(surfaceRect(down, 'finished', 220), { top: 12, bottom: 232, cx: 192 });
  assert.deepEqual(surfaceRect(up, 'chats', 500), { top: 12, bottom: 412, cx: 192 }); // only a height above 400 is capped
});
test('surfaceRect: on a 672px work area the clamped window moves a 400px surface up instead of cutting it', () => {
  const short = { x: 0, y: 0, width: 1280, height: 672 };
  // flips (300 + 12 - 424 < 8): y = 244 -> clamped to 672 - 424 - 8 = 240; pillY = 256 - 240 = 16
  const { layout } = placeCompact({ cx: 640, bottom: 300 }, S, short, 0);
  assert.equal(layout.vertical, 'top');
  assert.equal(layout.pillY, 16);
  assert.deepEqual(surfaceRect(layout, 'chat', 400), { top: 12, bottom: 412, cx: 192 }); // min(16, 424 - 12 - 400) = 12
  assert.deepEqual(surfaceRect(layout, 'finished', 300), { top: 16, bottom: 316, cx: 192 }); // fits below: stays at the pill top
});

test('dropAnchor: a chat box dropped mid-screen stays put (opens upward)', () => {
  const a = dropAnchor({ cx: 960, top: 400, bottom: 800 }, 'bottom', S, main, 0);
  assert.deepEqual(a, { cx: 960, bottom: 800 });
  const { bounds, layout } = placeCompact(a, S, main, 0);
  assert.equal(bounds.y + surfaceRect(layout, 'chat', 400).top, 400);
});
test('dropAnchor: a card dropped near the top puts the pill on its top edge and gives back the same surface', () => {
  // card 100..320: its bottom edge would flip (320 + 12 - 424 < 8), so the pill goes to 100 + 44 = 144
  const a = dropAnchor({ cx: 960, top: 100, bottom: 320 }, 'bottom', S, main, 0);
  assert.deepEqual(a, { cx: 960, bottom: 144 });
  const { bounds, layout } = placeCompact(a, S, main, 0);
  assert.equal(layout.vertical, 'top');
  const s = surfaceRect(layout, 'finished', 220);
  assert.equal(bounds.y + s.top, 100);
  assert.equal(bounds.y + s.bottom, 320);
});
test('dropAnchor: a pill is the same spot from both edges', () => {
  assert.deepEqual(dropAnchor({ cx: 960, top: 756, bottom: 800 }, 'bottom', S, main, 0), { cx: 960, bottom: 800 });
  assert.deepEqual(dropAnchor({ cx: 960, top: 100, bottom: 144 }, 'top', S, main, 0), { cx: 960, bottom: 144 });
});
test('dropAnchor: a box that opened downward keeps the pill on its top edge while that still opens downward', () => {
  // 300 + 44 = 344: 344 + 12 - 424 < 8, still below the pill, although the bottom edge (700) would open upward
  assert.deepEqual(dropAnchor({ cx: 960, top: 300, bottom: 700 }, 'top', S, main, 0), { cx: 960, bottom: 344 });
  // 500 + 44 = 544: 544 + 12 - 424 >= 8 opens upward there, so the pill takes the bottom edge and the box stays put
  assert.deepEqual(dropAnchor({ cx: 960, top: 500, bottom: 900 }, 'top', S, main, 0), { cx: 960, bottom: 900 });
});

test('petPosition: the pet stands on an off-center cx', () => {
  // x = 500 + 142 - 48 = 594; y = 300 + 20 - 104 = 216
  assert.deepEqual(petPosition({ x: 500, y: 300, ...S }, pet, main, 20, 142), { x: 594, y: 216 });
  assert.deepEqual(petPosition({ x: 500, y: 300, ...S }, pet, main, 20), { x: 644, y: 216 }); // default: the box's middle (500 + 192 - 48)
});

test('shapeRect: the drawn rect grown by the margin', () => {
  assert.deepEqual(shapeRect({ x: 100, y: 200, width: 160, height: 44 }, 12, S), { x: 88, y: 188, width: 184, height: 68 });
});
test('shapeRect: fractions round outward so nothing is cut', () => {
  assert.deepEqual(shapeRect({ x: 100.4, y: 200.6, width: 160.2, height: 43.5 }, 12, S), { x: 88, y: 188, width: 185, height: 69 });
});
test('shapeRect: clamped at each edge of the window', () => {
  assert.deepEqual(shapeRect({ x: 4, y: 3, width: 100, height: 50 }, 12, S), { x: 0, y: 0, width: 116, height: 65 });
  assert.deepEqual(shapeRect({ x: 300, y: 400, width: 200, height: 100 }, 12, S), { x: 288, y: 388, width: 96, height: 36 });
  assert.deepEqual(shapeRect({ x: -50, y: -50, width: 1000, height: 1000 }, 0, S), { x: 0, y: 0, width: 384, height: 424 });
});
test('shapeRect: a rect fully outside the window is empty', () => {
  assert.equal(shapeRect({ x: 1000, y: 10, width: 50, height: 50 }, 12, S).width, 0);
  assert.equal(shapeRect({ x: 10, y: -500, width: 50, height: 50 }, 12, S).height, 0);
});

test('asRect: four finite numbers with a positive size, else undefined', () => {
  assert.deepEqual(asRect({ x: 1, y: 2, width: 3, height: 4, extra: 'x' }), { x: 1, y: 2, width: 3, height: 4 });
  for (const bad of [null, undefined, 5, 'x', [], {}, { x: 1, y: 2, width: 3 }, { x: NaN, y: 2, width: 3, height: 4 }, { x: 1, y: Infinity, width: 3, height: 4 }, { x: '1', y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 0, height: 4 }, { x: 1, y: 2, width: 3, height: -1 }]) {
    assert.equal(asRect(bad), undefined);
  }
});
