import { expect, type ElectronApplication, type Page } from '@playwright/test';

// Moves the compact window to the half of the screen without the computer's real mouse. With the real mouse inside the window's
// rectangle but outside its input shape, Windows answers every move a test makes with "the mouse left", so nothing stays hovered.
// It is the app's own drag, with a cursor that jumps sideways once: at (0, 0) for 'start', then at (dx, 0).
export async function moveAwayFromMouse(app: ElectronApplication, page: Page): Promise<void> {
  const boxX = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.getBounds().x);
  const from = await boxX();
  const dx = await app.evaluate(({ screen }, x) => {
    const real = screen.getCursorScreenPoint;
    const cursor = real.call(screen);
    const { workArea: area } = screen.getPrimaryDisplay();
    const left = area.x + area.width * (cursor.x < area.x + area.width / 2 ? 0.75 : 0.25) - 384 / 2;
    const by = Math.round(left - x);
    let calls = 0; // start, move, end: then the real cursor is back
    screen.getCursorScreenPoint = () => {
      if (++calls === 3) screen.getCursorScreenPoint = real;
      return { x: calls === 1 ? 0 : by, y: 0 };
    };
    return by;
  }, from);
  await page.evaluate(() => {
    const { pet } = window as unknown as { pet: { dragBox(phase: 'start' | 'move' | 'end'): void } };
    for (const phase of ['start', 'move', 'end'] as const) pet.dragBox(phase);
  });
  await expect.poll(async () => Math.abs((await boxX()) - (from + dx))).toBeLessThanOrEqual(1); // Windows rounds at 125%, 150%... scaling
}
