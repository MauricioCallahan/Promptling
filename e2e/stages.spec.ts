import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The stage pill's labels in order, with the fake claude CLI: "/stages" thinks, searches the web, thinks again and writes.
let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true }, tools: { webSearch: true } }));
  const env = { ...process.env, PROMPTLING_CLAUDE: process.env.FAKE_CLAUDE_PATH ?? path.join(__dirname, 'fixtures', 'fake-claude.cmd') };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).toBe('collapsed');
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('the label goes Reading your prompt, Thinking, Searching the web, Thinking, Writing, then the pill leaves working', async () => {
  await page.click('#new-chat');
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const label = document.getElementById('stage-label')!;
    const record = () => {
      const text = label.querySelector('.now')?.textContent?.trim();
      if (text) w.seen.push(text);
    };
    new MutationObserver(record).observe(label, { childList: true, characterData: true, subtree: true });
    record();
  });
  await page.fill('#input', '/stages');
  await page.press('#input', 'Enter');
  await page.keyboard.press('Escape'); // leave the chat box: the stage pill shows the reply's stages
  await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).toBe('working');
  await expect.poll(() => page.evaluate(() => document.body.dataset.mode), { timeout: 30_000 }).not.toBe('working');
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  const order = seen.filter((t, i) => t !== seen[i - 1]);
  expect(order).toEqual(['Reading your prompt', 'Thinking', 'Searching the web', 'Thinking', 'Writing']);
});
