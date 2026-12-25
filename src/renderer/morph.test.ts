import test from 'node:test';
import assert from 'node:assert/strict';
import { morphMs, pillToList, surfaceTop, drawnRect, union, slide, type Mode, type Layout } from './morph.js';

test('morph times', () => {
  assert.equal(morphMs('collapsed', 'chats'), 250);
  assert.equal(morphMs('finished', 'chats'), 250);
  assert.equal(morphMs('collapsed', 'chat'), 225);
  assert.equal(morphMs('finished', 'chat'), 225);
  assert.equal(morphMs('working', 'finished'), 225);
  assert.equal(morphMs('chat', 'chats'), 250);
  assert.equal(morphMs('finished', 'collapsed'), 250);
});
test('only the collapsed pill grows into the list', () => {
  const modes: Mode[] = ['collapsed', 'working', 'finished', 'chat', 'chats'];
  for (const from of modes) for (const to of modes) assert.equal(pillToList(from, to), from === 'collapsed' && to === 'chats');
});

const bottom: Layout = { vertical: 'bottom', horizontal: 'center', pillX: 192, pillY: 368 };
const topL: Layout = { vertical: 'top', horizontal: 'center', pillX: 192, pillY: 12 };

test('a surface grows up from the pill, or down from it, and stays inside the margin', () => {
  assert.equal(surfaceTop(bottom, 44), 368);
  assert.equal(surfaceTop(bottom, 400), 12); // flush with the pill's bottom
  assert.equal(surfaceTop(bottom, 116), 296);
  assert.equal(surfaceTop(topL, 400), 12); // flush with the pill's top
  assert.equal(surfaceTop({ ...topL, pillY: 200 }, 100), 200);
  assert.equal(surfaceTop({ ...topL, pillY: 200 }, 400), 12); // short screen: moved up, not cut
  assert.equal(surfaceTop({ ...bottom, pillY: 12 }, 100), 12); // never above the margin
});
test('the drawn rect of each mode', () => {
  assert.deepEqual(drawnRect(bottom, 'collapsed', 44, 160), { x: 112, y: 368, width: 160, height: 44 });
  assert.deepEqual(drawnRect({ ...bottom, pillX: 92 }, 'collapsed', 44, 160), { x: 12, y: 368, width: 160, height: 44 });
  assert.deepEqual(drawnRect(bottom, 'working', 44, 200), { x: 92, y: 368, width: 200, height: 44 });
  assert.deepEqual(drawnRect({ ...bottom, pillX: 92 }, 'working', 44, 200), { x: 12, y: 368, width: 200, height: 44 }); // kept inside the left margin
  assert.deepEqual(drawnRect({ ...bottom, pillX: 292 }, 'working', 44, 200), { x: 172, y: 368, width: 200, height: 44 }); // and the right
  assert.deepEqual(drawnRect(bottom, 'working', 44, 400), { x: 12, y: 368, width: 400, height: 44 }); // wider than the window: left edge in
  for (const mode of ['finished', 'chat', 'chats'] as const) assert.deepEqual(drawnRect(bottom, mode, 120, 160), { x: 12, y: 292, width: 360, height: 120 });
  assert.deepEqual(drawnRect(topL, 'chat', 400, 160), { x: 12, y: 12, width: 360, height: 400 });
});
test('union holds both rects', () => {
  const a = { x: 112, y: 368, width: 160, height: 44 };
  const b = { x: 12, y: 12, width: 360, height: 400 };
  assert.deepEqual(union(a, b), { x: 12, y: 12, width: 360, height: 400 });
  assert.deepEqual(union(a, a), a);
  assert.deepEqual(union({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 30, width: 5, height: 5 }), { x: 0, y: 0, width: 25, height: 35 });
});
test('which morphs the input bar rides the box edge for', () => {
  const modes: Mode[] = ['collapsed', 'working', 'finished', 'chat', 'chats'];
  for (const from of modes) {
    for (const to of modes) {
      const want = to === 'chat' && ['collapsed', 'working', 'finished'].includes(from) ? 'open' : from === 'chat' && (to === 'collapsed' || to === 'working') ? 'close' : undefined;
      assert.equal(slide(from, to), want, `${from} -> ${to}`);
    }
  }
});
