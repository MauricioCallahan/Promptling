import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Drawings and colours of the compact box that were there in the code but not on screen: the Finished check (a data: image the
// CSP blocked), the list's search icon (display: none won) and the full box's grey bubble behind the card's reply.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;
const blocked: string[] = [];
const mode = () => page.evaluate(() => document.body.dataset.mode);

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true }, pet: { enabled: false } }));
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  page = await app.firstWindow();
  page.on('console', (m) => void (/Content Security Policy/.test(m.text()) && blocked.push(m.text())));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(mode).toBe('collapsed');
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

const toWorking = async () => {
  await page.fill('#input', '/slow');
  await page.press('#input', 'Enter');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('working');
};

test('the Finished card draws its check and has no grey block behind the reply', async () => {
  await page.click('#ask');
  await toWorking();
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(page.locator('#card-status')).toHaveText('Finished');
  await expect(page.locator('.card-check')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#card-body > *')!).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

test('a stopped reply has no check', async () => {
  await page.click('#card-reply');
  await toWorking();
  await page.waitForTimeout(2200); // some words are in, so Stop leaves a card
  await page.click('#stop');
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-status')).toHaveText('Stopped');
  await expect(page.locator('.card-check')).toBeHidden();
});

test('All chats shows the search icon and a drawn bin, and nothing was blocked by the CSP', async () => {
  await page.click('#card-reply');
  await page.click('#head-chats');
  await expect.poll(mode).toBe('chats');
  await expect(page.locator('#search-wrap svg')).toBeVisible();
  // Again until it holds: when the input shape changes over the computer's real mouse, Windows sends one real move, which ends this hover.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await page.hover('#chat-list li[data-id]');
    await expect(page.locator('#chat-list li[data-id] .delete svg')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible();
  expect(blocked).toEqual([]);
});

// With motion on: when the bar starts to shrink, the input's parts are gone and its corners are round, so nothing is cut through.
test('closing the chat fades the input out before the bar shrinks', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#list-new');
  await expect.poll(mode).toBe('chat');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById('form')!).opacity)).toBe('1');
  const atMorph = page.evaluate(() => new Promise<{ mode?: string; opacity: number; radius: number }>((done) => {
    new MutationObserver((_, o) => {
      o.disconnect();
      const bar = getComputedStyle(document.getElementById('bar')!);
      done({ mode: document.body.dataset.mode, opacity: Number(getComputedStyle(document.getElementById('form')!).opacity), radius: parseFloat(bar.borderTopLeftRadius) });
    }).observe(document.body, { attributeFilter: ['data-mode'] });
  }));
  await page.click('#head-collapse');
  const seen = await atMorph;
  expect(seen.mode).toBe('collapsed');
  // Close to 0 and 26; the slack is for a slow machine. Without the fade they are 1 and 0.
  expect(seen.opacity).toBeLessThan(0.5);
  expect(seen.radius).toBeGreaterThan(10);
});
