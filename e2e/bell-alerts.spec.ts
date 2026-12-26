import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// Bell alerts: a real Electron launch with the fake bridge and hooks on in a temp CLAUDE_CONFIG_DIR. Hook bodies are
// POSTed by the test; alerts and recorded toasts are read through exported main functions and the box's DOM (the tray
// cannot load on Linux). Toasts are recorded, not shown (PROMPTLING_TOASTS=off in playwright.config.ts).
test.describe.configure({ mode: 'serial' });

const MAIN = path.resolve('dist/main/main.js');
const TOKEN = 'a1b2c3d4'.repeat(8); // 64 hex chars
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const ALPHA = '/home/u/secret-path/alpha';
const BETA = '/home/u/secret-path/beta';
const SESSIONS = [A, B, C];

type Toast = { kind: string; title: string; body: string };
type View = { kind: string; source: string; label: string } | null;
type Status = { current: View; target: string; pill: View; level: string; snoozed: boolean; toasts: Toast[] };

let app: ElectronApplication;
let page: Page;
let profile: string;
let port: number;

const call = (fn: string, ...a: unknown[]) => app.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const status = () => call('alertStatus') as Promise<Status>;
const bell = () => page.locator('#alert-bell');
const ask = () => page.locator('#ask');
const pillText = () => page.locator('#ask .ask-label');
const style = (sel: string, prop: string) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s)!).getPropertyValue(p), [sel, prop]);
// What moves on the pill: the bell and its two arcs.
const moving = () => Promise.all(['#alert-bell svg', '#alert-bell .arc.left', '#alert-bell .arc.right'].map((s) => style(s, 'animation-name')));
const mode = () => page.evaluate(() => document.body.dataset.mode);
const barWidth = () => page.evaluate(() => Math.round(document.getElementById('bar')!.getBoundingClientRect().width));
const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.isVisible());
const savedLevel = () => (JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).alerts ?? {}).level;
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
};

// From the Finished card to the saved chat through All chats: reopening it leaves no kept card, so Esc goes to the pill.
const reopenFirst = async () => {
  await page.click('#card-reply');
  await page.click('#head-chats');
  await page.click('#chat-list li[data-id] button.open');
  await expect.poll(mode).toBe('chat');
};

function hook(event: string, session: string, extra: Record<string, unknown> = {}): Promise<number> {
  const body = JSON.stringify({
    session_id: session,
    transcript_path: '/home/u/.claude/projects/p/x.jsonl',
    cwd: ALPHA,
    hook_event_name: event,
    prompt: 'SECRET PROMPT',
    tool_input: { command: 'SECRET TOOL' },
    ...extra,
  });
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'POST', path: '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode!));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
const perm = (session: string, cwd = ALPHA) => hook('Notification', session, { cwd, notification_type: 'permission_prompt' });
const endSession = (s: string) => hook('SessionEnd', s);

test.beforeAll(async () => {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  port = (s.address() as net.AddressInfo).port;
  await new Promise((r) => s.close(r));
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  // The pet is off: with it on screen an alert goes to the pet, not the bell.
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true }, pet: { enabled: false }, hooks: { enabled: true, port, token: TOKEN } }));
  const env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(profile, 'claude') };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(profile, 'claude')); // never the real ~/.claude
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // On Linux the tray icon cannot load, createTray throws and main never reaches these lines, so the spec runs them itself.
  if (process.platform === 'linux') {
    await call('repairHooks');
    await call('applyHookSettings');
  }
  await expect.poll(mode).toBe('collapsed');
  await expect.poll(async () => ((await call('hookStatus')) as { state: string }).state).toBe('listening');
});

test.afterAll(async () => {
  await app?.close().catch(() => undefined);
  fs.rmSync(profile, { recursive: true, force: true });
});

test('an outside permission prompt says "Needs you" on the pill with a rocking bell, and a click clears it', async () => {
  await expect(bell()).toBeHidden();
  await expect(pillText()).toHaveText('Ask Promptling…');
  expect(await barWidth()).toBe(160);
  await perm(A, ALPHA);
  await expect(bell()).toBeVisible();
  await expect(bell()).toHaveAttribute('data-kind', 'needs-you');
  await expect(page.locator('#alert-bell svg')).toHaveAttribute('data-icon', 'bell-ring');
  await expect(page.locator('#ask .spark')).toBeHidden();
  await expect(pillText()).toHaveText('Needs you');
  await expect(ask()).toHaveAttribute('aria-label', 'Needs you: Claude in alpha needs you');
  await expect(page.locator('#stage-live')).toHaveText('Claude in alpha needs you');
  expect(await style('#bar', 'outline-style')).toBe('solid');
  expect(await style('#bar', 'outline-color')).toBe('rgb(201, 100, 66)');
  expect(await moving()).toEqual(['bell-swing', 'arc-left', 'arc-right']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await moving()).toEqual(['none', 'none', 'none']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(barWidth).toBe(160); // the alert sits inside the Ask pill
  const s = await status();
  expect(s.current?.kind).toBe('needs-you');
  expect(s.toasts).toEqual([]); // the box is visible: no toast
  await bell().click();
  await expect(bell()).toBeHidden();
  await expect(pillText()).toHaveText('Ask Promptling…');
  await expect(ask()).toHaveAttribute('aria-label', 'Ask Promptling');
  await expect(page.locator('#stage-live')).toHaveText('');
  expect(await style('#bar', 'outline-style')).toBe('none');
  expect(await mode()).toBe('collapsed'); // the click opened the alert, not a new chat
  expect((await status()).current).toBeNull();
  await endSession(A);
});

test('with the box hidden a needs-you toast is recorded, and clicking it shows the box and clears the alert', async () => {
  await call('toggleWindow');
  await expect.poll(visible).toBe(false);
  await perm(B, BETA);
  await expect.poll(async () => (await status()).toasts.length).toBe(1);
  const t = (await status()).toasts.at(-1)!;
  expect(t.kind).toBe('needs-you');
  expect(t.title).toBe('Claude Code needs you');
  expect(t.body).toContain('beta');
  await call('onToastClick');
  await expect.poll(visible).toBe(true);
  await expect.poll(async () => (await status()).current).toBeNull();
  await endSession(B);
});

test('a reply that ends on the pill shows bell-dot, and a click opens the Finished card', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#ask');
  await send('/slow first');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.keyboard.press('Escape'); // from the chat box: the stage pill, which ends on the Finished card
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await reopenFirst();
  const before = (await status()).toasts.length;
  await send('/slow x');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.click('#head-chats'); // Esc in the chat box would show the stage pill; from the list it goes to the pill
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expect(bell()).toBeVisible({ timeout: 30_000 });
  await expect(bell()).toHaveAttribute('data-kind', 'ready');
  await expect(page.locator('#alert-bell svg')).toHaveAttribute('data-icon', 'bell-dot');
  await expect(pillText()).toHaveText('Reply ready');
  await expect(ask()).toHaveAttribute('aria-label', 'Reply ready: Claude in Promptling has a reply ready');
  expect(await barWidth()).toBe(160);
  expect(await style('#bar', 'outline-style')).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await moving()).toEqual(['none', 'none', 'none']); // only "Needs you" rocks
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await bell().click();
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('word20');
  await expect(bell()).toBeHidden();
  expect((await status()).toasts.length).toBe(before); // the box is visible, level needs-you
});

test('a failed reply shows triangle-alert, and a click opens the card', async () => {
  await reopenFirst();
  await send('/fail');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.click('#head-chats'); // Esc in the chat box would show the stage pill; from the list it goes to the pill
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expect(bell()).toBeVisible({ timeout: 30_000 });
  await expect(bell()).toHaveAttribute('data-kind', 'error');
  await expect(page.locator('#alert-bell svg')).toHaveAttribute('data-icon', 'triangle-alert');
  await expect(pillText()).toHaveText('Reply failed');
  await expect(ask()).toHaveAttribute('aria-label', 'Reply failed: Claude in Promptling stopped');
  expect(await style('#ask .ask-label', 'font-weight')).toBe('700');
  expect(await barWidth()).toBe(160);
  await bell().click();
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-status')).toHaveText("Couldn't reply");
  await expect(bell()).toBeHidden();
});

test('levels and snooze', async () => {
  await page.keyboard.press('Escape'); // the bell shows on the collapsed pill only
  await expect.poll(mode).toBe('collapsed');
  await call('setAlertLevel', 'off');
  await perm(C, ALPHA);
  await expect.poll(async () => (await status()).current?.kind).toBe('needs-you');
  expect((await status()).pill).toBeNull();
  await expect(bell()).toBeHidden();
  expect(savedLevel()).toBe('off');
  await call('setAlertLevel', 'needs-you');
  await expect(bell()).toBeVisible();
  expect(savedLevel()).toBe('needs-you');
  await endSession(C);
  await expect(bell()).toBeHidden();

  // All alerts: a reply that ends while the box is hidden toasts "ready".
  await call('setAlertLevel', 'all');
  const before = (await status()).toasts.length;
  await page.click('#ask');
  await page.click('#head-chats');
  await page.click('#chat-list li[data-id] button.open');
  await expect.poll(mode).toBe('chat');
  await send('again');
  await call('toggleWindow');
  await expect.poll(visible).toBe(false);
  await expect.poll(async () => (await status()).toasts.length, { timeout: 30_000 }).toBe(before + 1);
  const t = (await status()).toasts.at(-1)!;
  expect(t.kind).toBe('ready');
  expect(t.title).toBe('Claude replied');
  expect(savedLevel()).toBe('all');
  await call('toggleWindow');
  await expect.poll(visible).toBe(true);
  await call('setAlertLevel', 'needs-you');

  // Snooze silences the toast and the bell; resuming brings the alert back.
  await page.keyboard.press('Escape'); // the chat box is still open, and the bell shows on the collapsed pill only
  await expect.poll(mode).toBe('collapsed');
  const n = (await status()).toasts.length;
  await call('snoozeAlerts', true);
  expect((await status()).snoozed).toBe(true);
  await call('toggleWindow');
  await expect.poll(visible).toBe(false);
  await perm(A, ALPHA);
  await expect.poll(async () => (await status()).current?.kind).toBe('needs-you');
  const s = await status();
  expect(s.pill).toBeNull();
  expect(s.toasts.length).toBe(n);
  await call('snoozeAlerts', false);
  const r = await status();
  expect(r.snoozed).toBe(false);
  expect(r.target).toBe('toast'); // the box is still hidden: the alert notifies now
  expect(r.pill).toBeNull();
  expect(r.toasts.length).toBe(n + 1);
  await call('toggleWindow');
  await expect.poll(visible).toBe(true);
  await expect(bell()).toBeVisible();
  expect((await status()).target).toBe('bell');
  await endSession(A);
});

test('an open chat box shows the alert as a strip: Dismiss drops it, Open brings back the chat of the reply', async () => {
  const strip = page.locator('#alert-strip');
  const text = page.locator('#strip-text');
  const action = page.locator('#strip-action');
  const boxHeight = () => page.evaluate(() => document.getElementById('box')!.getBoundingClientRect().height);
  // What the tray's New chat does: the chat box opens on an empty chat, so the last reply stays unseen.
  const trayNewChat = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.webContents.send('chat:new'));
  // A reply that ends on the pill: from the list, because Esc in the chat box shows the stage pill.
  const leaveToPill = async (kind: string) => {
    await expect(page.locator('#send')).toHaveText('Stop');
    await page.click('#head-chats');
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await expect.poll(async () => (await status()).current?.kind, { timeout: 30_000 }).toBe(kind);
  };

  await expect.poll(mode).toBe('collapsed');
  await page.click('#ask');
  await expect.poll(mode).toBe('chat');
  await expect(strip).toBeHidden();
  await perm(A, ALPHA);
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('data-kind', 'needs-you');
  await expect(text).toHaveText('Claude in alpha needs you');
  await expect(action).toHaveText('Dismiss');
  expect(await style('#alert-strip', 'background-color')).toBe('rgb(248, 233, 226)');
  expect(await style('#strip-action', 'height')).toBe('28px');
  expect(await boxHeight()).toBeLessThanOrEqual(400);
  // A Dismiss for some other alert (a stale strip) drops nothing.
  await page.evaluate(() => (window as unknown as { pet: { dismissAlert(n: number): void } }).pet.dismissAlert(-1));
  await page.waitForTimeout(300);
  expect((await status()).current?.kind).toBe('needs-you');
  await action.click();
  await expect(strip).toBeHidden();
  await expect(page.locator('#input')).toBeFocused();
  expect((await status()).current).toBeNull();
  await endSession(A);

  await send('/slow strip');
  await leaveToPill('ready');
  await trayNewChat();
  await expect.poll(mode).toBe('chat');
  await expect(text).toHaveText('Claude in Promptling has a reply ready');
  await expect(action).toHaveText('Open');
  expect(await style('#alert-strip', 'background-color')).toBe('rgb(239, 234, 224)');
  expect(await style('#strip-action', 'background-color')).toBe('rgb(184, 84, 51)');
  await action.click();
  await expect(page.locator('#chat-title')).toHaveText('/slow strip');
  await expect(page.locator('#messages')).toContainText('word20');
  await expect(strip).toBeHidden();
  expect((await status()).current).toBeNull();

  await send('/fail');
  await leaveToPill('error');
  await trayNewChat();
  await expect.poll(mode).toBe('chat');
  await expect(text).toHaveText('Claude in Promptling stopped');
  await expect(action).toHaveText('Dismiss');
  expect(await style('#alert-strip', 'background-color')).toBe('rgb(246, 227, 222)');
  expect(await style('#strip-text', 'font-weight')).toBe('700');
  await action.click();
  await expect(strip).toBeHidden();
  expect((await status()).current).toBeNull();
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
});

test('Companion off hides the pet and the alerts in one go; on brings both back', async () => {
  const petVisible = () => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('pet.html'))?.isVisible());
  const saved = () => JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).companion;
  // The bell shows on the collapsed pill only: Esc out of View chat and a kept Finished card.
  for (let i = 0; i < 3 && (await mode()) !== 'collapsed'; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await expect.poll(mode).toBe('collapsed');
  await call('togglePetHidden'); // this spec launches with the pet off
  await expect.poll(petVisible).toBe(true);
  await call('setCompanion', false);
  expect(saved()).toBe(false);
  await expect.poll(petVisible).toBe(false);
  await perm(B, BETA);
  await expect.poll(async () => (await status()).current?.kind).toBe('needs-you');
  expect((await status()).pill).toBeNull();
  await expect(bell()).toBeHidden();
  // Hidden box: still no toast while the companion is off.
  const n = (await status()).toasts.length;
  await call('toggleWindow');
  await expect.poll(visible).toBe(false);
  await perm(C, ALPHA);
  await expect.poll(async () => (await status()).current?.kind).toBe('needs-you');
  expect((await status()).toasts.length).toBe(n);
  await call('toggleWindow');
  await expect.poll(visible).toBe(true);
  await call('setCompanion', true);
  expect(saved()).toBe(true);
  await expect.poll(petVisible).toBe(true);
  // Back on the pet, so no bell; hiding the pet moves the alert to the pill.
  await expect.poll(async () => (await status()).target).toBe('pet');
  await expect(bell()).toBeHidden();
  await call('togglePetHidden');
  await expect.poll(petVisible).toBe(false);
  await expect(bell()).toBeVisible();
  expect((await status()).target).toBe('bell');
  await endSession(B);
  await endSession(C);
  await expect(bell()).toBeHidden();
});

test('nothing from a hook body or a reply reaches the alert status', async () => {
  await perm(A, ALPHA);
  await perm(B, BETA);
  await expect.poll(async () => (await status()).current?.kind).toBe('needs-you');
  const json = JSON.stringify(await status());
  expect(json).not.toContain('SECRET');
  expect(json).not.toContain('/home/u');
  expect(json).not.toContain('word20');
  for (const id of SESSIONS) expect(json).not.toContain(id);
  await expect(ask()).toHaveAttribute('aria-label', /Claude in (alpha|beta) needs you/);
  expect(await ask().getAttribute('aria-label')).not.toContain('/');
  for (const s of SESSIONS) await endSession(s);
});

// Windows only: the fake claude CLI asks through Promptling's approval server, as e2e/approvals.spec.ts does.
test.describe('hidden approval', () => {
  test.skip(process.platform !== 'win32', 'needs fake-claude.cmd and the approval server');
  test('a hidden approval toasts "Claude is waiting", and Allow clears the alert', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ui: { compact: true }, tools: { approval: { WebFetch: 'ask' } } }));
    const env = { ...process.env, PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude') };
    delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
    const win = await _electron.launch({ args: ['.', `--user-data-dir=${dir}`], env });
    try {
      const p = await win.firstWindow();
      await p.emulateMedia({ reducedMotion: 'reduce' });
      const m = () => p.evaluate(() => document.body.dataset.mode);
      const st = () => win.evaluate(({}, f) => process.mainModule!.require(f).alertStatus(), MAIN) as Promise<Status>;
      await expect.poll(m).toBe('collapsed');
      await p.click('#ask');
      await p.fill('#input', '/approve WebFetch');
      await p.press('#input', 'Enter');
      await win.evaluate(({}, f) => process.mainModule!.require(f).toggleWindow(), MAIN);
      await expect.poll(async () => (await st()).toasts.at(-1)?.title, { timeout: 30_000 }).toBe('Claude is waiting');
      expect((await st()).toasts.at(-1)!.kind).toBe('needs-you');
      await win.evaluate(({}, f) => process.mainModule!.require(f).onToastClick(), MAIN);
      await expect.poll(m).toBe('chat');
      await expect(p.locator('#approval')).toBeVisible();
      await p.click('#approval [data-answer="once"]');
      await expect.poll(async () => (await st()).current).toBeNull();
    } finally {
      await win.close().catch(() => undefined);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
