import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Processes running now with this name and a command line like the pattern (PowerShell's own line never has the name).
const running = (name: string, like: string) =>
  Number(execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='${name}'" | Where-Object { $_.CommandLine -like '${like}' }).Count`], { encoding: 'utf8' }).trim());
// The approval server is Promptling.exe (electron.exe here) in Node mode; the fake claude runs under node.
const servers = () => running('electron.exe', '*approval*server.js*');
const fakeClaudes = () => running('node.exe', '*fake-claude.js*');

// Approvals with the fake claude CLI: "/approve WebFetch [Bash]" calls those tools at once and asks through
// Promptling's approval server, the way claude does. WebFetch has an ask rule so the server is passed.
test.describe.configure({ mode: 'serial' });

for (const compact of [false, true]) {
  test.describe(compact ? 'compact box' : 'full box', () => {
    let app: ElectronApplication;
    let page: Page;
    let profile: string;

    test.beforeAll(async () => {
      profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
      fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact }, tools: { approval: { WebFetch: 'ask' } } }));
      const env = { ...process.env, PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd') };
      delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
      delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE; // set when run from inside VS Code; the app itself must start as Electron
      app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
      page = await app.firstWindow();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (compact) await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).toBe('collapsed');
      else await expect(page.locator('#messages .msg.claude').last()).toHaveText(/Promptling/);
    });
    test.afterAll(async () => {
      await app?.close();
      fs.rmSync(profile, { recursive: true, force: true });
    });

    // Sprite rows (see STATE_ROW): 6 waiting, 1 working, 0 idle.
    const row = () => app.windows().find((p) => p.url().endsWith('pet.html'))?.evaluate(() => document.getElementById('pet')!.dataset.row);
    const card = () => page.locator('#approval');
    const reply = () => page.locator('#messages .msg.claude').last();
    // The reply has ended and, in the compact box, the stage pill has had its last 600ms and left.
    const idle = async () => {
      await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
      await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).not.toBe('working');
    };
    const ask = async (text: string) => {
      // From the Finished card, Reply keeps the same chat; from the pill, New chat starts one.
      const m = compact ? await page.evaluate(() => document.body.dataset.mode) : 'chat';
      if (m === 'finished') await page.click('#card-reply');
      else if (m !== 'chat') await page.click('#new-chat');
      await page.fill('#input', text);
      await page.press('#input', 'Enter');
    };

    test('a request shows the card with the cursor on Allow once, and Enter allows it', async () => {
      await ask('/approve WebFetch');
      await expect(card()).toBeVisible();
      await expect(page.locator('#approval-title')).toHaveText('Claude wants to read example.com');
      await expect(card().locator('[data-answer="once"]')).toBeFocused();
      await expect(page.locator('#approval-input')).toBeHidden();
      await page.click('#approval-details');
      await expect(page.locator('#approval-input')).toContainText('"url": "https://example.com"');
      await card().locator('[data-answer="once"]').focus();
      await page.keyboard.press('Enter');
      await expect(card()).toBeHidden();
      await expect(reply().locator('.part')).toHaveText('WebFetch: ran');
      await idle();
    });

    test('Deny reaches Claude as the tool error and the reply carries on, with no error', async () => {
      await ask('/approve WebFetch');
      await card().locator('[data-answer="deny"]').click();
      await expect(card()).toBeHidden();
      await expect(reply().locator('.part')).toHaveText(/^WebFetch: denied \(The user denied this tool call\. The user prefers a one-sentence acknowledgement/);
      await expect(reply().locator('.tool.failed')).toHaveCount(1);
      await idle();
      await expect(page.locator('#messages .msg.claude', { hasText: 'tools are off' })).toHaveCount(0);
    });

    test('Esc on the card denies', async () => {
      await ask('/approve WebFetch');
      await expect(card().locator('[data-answer="once"]')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(reply().locator('.part')).toHaveText(/denied/);
      await idle();
      if (compact) expect(await page.evaluate(() => document.body.dataset.mode)).toBe('chat'); // Esc did not also collapse: ask() sends from the chat box, so the reply ends there
    });

    // The two calls reach Promptling in either order, so the test follows whichever card comes first.
    test('two requests at once show one after the other', async () => {
      await ask('/approve WebFetch Bash');
      const titles = ['Claude wants to read example.com', 'Claude wants to use Bash'];
      await expect(page.locator('#approval-count')).toHaveText('1 of 2');
      const first = (await page.locator('#approval-title').textContent())!;
      expect(titles).toContain(first);
      await card().locator('[data-answer="once"]').click();
      await expect(page.locator('#approval-count')).toHaveText('2 of 2');
      await expect(page.locator('#approval-title')).toHaveText(titles.find((t) => t !== first)!);
      await expect(card().locator('[data-answer="once"]')).toBeFocused(); // a new card takes the cursor again
      await card().locator('[data-answer="once"]').click();
      await expect(card()).toBeHidden();
      await expect(reply().locator('.part')).toHaveText('WebFetch: ran; Bash: ran');
      await idle();
    });

    test('the pet waits while the card is open, and Stop closes the card with no error', async () => {
      await ask('/approve WebFetch');
      await expect(card()).toBeVisible();
      await expect.poll(row).toBe('6');
      await page.click('#send'); // reads Stop while the reply runs
      await expect(card()).toBeHidden();
      await idle();
      await expect.poll(row).toBe('0');
      await expect(page.locator('#messages .msg.claude', { hasText: /tools are off|Web fetch is off/ })).toHaveCount(0);
    });

    // Last but one: the chat remembers the answer for the rest of the run.
    test('Allow for this chat: the next call of the same tool in this chat shows no card', async () => {
      await ask('/approve WebFetch');
      await card().locator('[data-answer="chat"]').click();
      await expect(reply().locator('.part')).toHaveText('WebFetch: ran');
      await idle();
      await ask('/approve WebFetch'); // a card would hold the reply until it is answered
      await expect(reply().locator('.part')).toHaveText('WebFetch: ran');
      await idle();
      await expect(card()).toBeHidden();
    });

    test('with the box hidden, the hotkey opens straight to the waiting card', async () => {
      await ask('/approve Bash'); // Bash still asks
      await expect(card()).toBeVisible();
      await page.focus('#input'); // the cursor elsewhere, so the hotkey has to move it
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.hide());
      if (compact) await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).toBe('chat'); // hiding keeps the chat box as it was
      await app.evaluate(({}, f) => process.mainModule!.require(f).onHotkey(), path.resolve('dist/main/main.js'));
      await expect(card().locator('[data-answer="once"]')).toBeFocused();
      if (compact) expect(await page.evaluate(() => document.body.dataset.mode)).toBe('chat');
      await card().locator('[data-answer="deny"]').click();
      await idle();
    });

    test('Quit with a card open leaves no approval server or claude running', async () => {
      await ask('/approve Bash'); // Bash still asks
      await expect(card()).toBeVisible();
      expect(servers()).toBeGreaterThan(0);
      expect(fakeClaudes()).toBeGreaterThan(0);
      await app.close();
      await expect.poll(servers, { timeout: 15_000 }).toBe(0);
      await expect.poll(fakeClaudes, { timeout: 15_000 }).toBe(0);
    });
  });
}
