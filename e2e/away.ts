import { _electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A saved spot (settings.x/y) that opens the compact window on the half of the screen without the computer's real mouse. With the
// real mouse inside the window's rectangle but outside its input shape, Windows answers every move a test makes with "the mouse
// left", so nothing stays hovered. It takes a short launch, because only Electron knows the cursor and the work area in DIP.
export async function awayFromMouse(): Promise<{ x: number; y: number }> {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  const app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  await app.firstWindow();
  const { cursor, area } = await app.evaluate(({ screen }) => ({ cursor: screen.getCursorScreenPoint(), area: screen.getPrimaryDisplay().workArea }));
  await app.close();
  // Windows can hold a file for a moment after a quick close. Not rmSync: it gives up at once, whatever maxRetries says.
  await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  const cx = area.x + area.width * (cursor.x < area.x + area.width / 2 ? 0.75 : 0.25);
  const bottom = area.y + area.height - 60;
  return { x: Math.round(cx - 180), y: Math.round(bottom - 480) }; // the pill's bottom-center, as main saves it
}
