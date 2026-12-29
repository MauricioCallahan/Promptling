import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Notification, screen, shell, systemPreferences } from 'electron';
import path from 'node:path';
import { deleteMessages, isChatId, loadChats, appendMessage, loadMessages, matches, readMessages, recent, rename, saveChats, setSession, transcriptPath, upsert, withPreview, type Chat, type SavedTool } from './chats';
import fs from 'node:fs';
import os from 'node:os';
import { FakeBridge, type Bridge } from './bridge';
import { ClaudeBridge, findClaude, readMcpList, readVersion, type ClaudeAiArgs } from './claudeBridge';
import { BridgeError, logLine, type ReplyError } from './errors';
import { asRect, clampAnchor, COMPACT_SIZE, dropAnchor, fitPosition, maxDrawnHeight, placeCompact, shapeRect, surfaceRect, type Layout, type Rect } from './bounds';
import { isWebUrl } from './links';
import { claudeAiArgs, mcpLogLines, mergeClaudeAi, parseMcpConfig, parseMcpList, resolveServers, type McpServer, type McpStatus } from './mcpConfig';
import { MODES, type Mode } from './modes';
import { alertSettings, ALERT_LEVELS, type AlertLevel, APPROVAL_MODES, approvalRules, connectorApprovals, connectorSettings, connectorsOff, DEFAULT_PET_ID, hookSettings, loadSettings, petSettings, saveSettings, TOOL_KEYS, toolSettings, uiSettings, withConnector, withTool, type ApprovalMode, type ToolKey } from './settings';
import { display, parseToolsAction, toolsMenu, toolsState, type ListState, type ToolsMenuState } from './toolsMenu';
import { ApprovalPipe, Approvals } from './approvals';
import { createPet, petCanShow, PET_SIZE, playRow, setPet, setPetEnabled, setPetTop } from './petWindow';
import { createMood, STATE_ROW, type PetState } from './petState';
import { hookState } from './hookEvent';
import { createOutside, folderName, fromPromptling, OUTSIDE_EXPIRE_MS, pickShown, sessionLines } from './outside';
import { type Alert, ALERT_STATE, type AlertKind, alertLabel, type AlertSource, type AlertTarget, alertTarget, createAlerts, isSnoozed, replySeen, SNOOZE_MS, toastText } from './alerts';
import { COLUMNS, sheetUrl, type Pet } from './petFormat';
import { initPicker, openPicker, pickerChanged, pickerWindow, type PickerItem } from './pickerWindow';
import { builtInPetsDir, ensurePetsDir, logPets, petsTmpDir, pickPet, scanPets, userPetsDir, type PetScan } from './pets';
import { installPet, readPetZip } from './petZip';
import { createHookListener, hookStatusLine, type HookListenerStatus } from './hookListener';
import { claudeConfigDir, consentText, installHooks, newHookToken, removeHooks, type HooksWrite } from './claudeHooks';
import { createTray, destroyTray, notify, popUpTray, refreshTray } from './tray';
import { migrateFromClaudePet } from './migrate';
import { hotkeyAction } from './hotkey';

// Before anything reads userData: carry the old ClaudePet folder (chats, settings, pets) and its transcripts over.
const migration = migrateFromClaudePet(
  app.getPath('appData'),
  app.getPath('userData'),
  path.join(app.getPath('appData'), app.getName()),
  process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
);
if (migration.userData !== app.getPath('userData')) app.setPath('userData', migration.userData);
if (migration.moved.length) console.log(`Moved ClaudePet data: ${migration.moved.join(', ')}`);
if (migration.error) console.error(`ClaudePet data not moved, trying again next launch: ${migration.error}`);
if (process.platform === 'win32') app.setAppUserModelId('Promptling'); // Windows shows toasts only for an app with an id (M3's installer must use the same)

let win: BrowserWindow | null = null;
let isQuitting = false;
const MAX_MESSAGE_LENGTH = 10_000;

// Compact mode (ui.compact): one fixed transparent window (COMPACT_SIZE) with everything drawn in CSS, and MARGIN of
// transparent room around the drawn part for the shadow. The renderer owns the mode and where it draws inside the window
// (main tells it with box:layout); main owns the bounds, and only a drag moves the window.
const FULL = { width: 360, height: 480 }; // the full box; settings.x/y is its top-left in both modes
const MARGIN = 12;
const BAR_HEIGHT = 52; // the smallest drawn height (one bar)
let compact = false; // read once at startup, like the hotkey
let mode: Mode = 'collapsed'; // from the renderer's last box:fit
let drawnHeight = BAR_HEIGHT; // the drawn part's height the renderer asked for
let anchor = { cx: 0, bottom: 0 }; // the pill's bottom-center on screen; only a drop moves it, never a clamp
let boxRect: Rect | undefined; // the bounds last set (a drag moves it too), so a placement is never skipped as unchanged
let layout: Layout | undefined; // where the pill sits in the window, as last sent to the renderer
let lastTop = 0; // the drawn top last given to the pet
let firstFit = true; // the compact box shows once the renderer has drawn its first mode
let openDialogs = 0; // askUser()'s native dialogs: they take focus from the box, which must not collapse for it

const petHeight = () => (petSettings(loadSettings()).enabled ? PET_SIZE.height : 0);
const sameLayout = (a: Layout | undefined, b: Layout) => !!a && a.vertical === b.vertical && a.horizontal === b.horizontal && a.pillX === b.pillX && a.pillY === b.pillY;
const sameRect = (a: Rect | undefined, b: Rect) => !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// The input shape also clips what is drawn. Windows keeps it in physical pixels from the moment it was set, so it is remembered
// (in DIP) and set again when the window's scale changes, or the pill ends up outside it: invisible on another monitor.
let boxShape: Rect | undefined;
function setBoxShape(rect: Rect): void {
  boxShape = rect;
  win?.setShape([rect]);
}

// Puts the fixed compact window on the active monitor's work area (flip, 8px clamp) with one rounded setBounds, only when the
// bounds differ. The clamp works on a local copy: only a drop changes the anchor. Returns true when the window or the layout
// changed. Not while the window is being dragged (a streaming reply sends box:fit meanwhile).
// Runs once from createWindow before the pet setting is loaded; the first box:fit runs it again before the window shows.
function placeBox(): boolean {
  if (!win || moving) return false;
  const display = screen.getDisplayNearestPoint({ x: Math.round(anchor.cx), y: Math.round(anchor.bottom) });
  const at = clampAnchor(anchor, display.workArea, petHeight());
  const { bounds, layout: next } = placeCompact(at, COMPACT_SIZE, display.workArea, petHeight());
  const layoutChanged = !sameLayout(layout, next);
  const moved = !sameRect(boxRect, bounds);
  if (layoutChanged) {
    layout = next;
    setBoxShape({ x: 0, y: 0, ...COMPACT_SIZE }); // the whole window takes clicks until the renderer reports the new rect
    win.webContents.send('box:layout', next); // before the window moves, so the pill is placed first
  }
  if (moved) {
    win.setBounds(bounds);
    const got = win.getBounds();
    if (got.width !== bounds.width || got.height !== bounds.height) win.setBounds(bounds); // mixed DPI can drift the size
    boxRect = bounds;
  }
  return layoutChanged || moved;
}

// The pet stands on the drawn part's top, centered on it. Up at once, down after the old surface has finished shrinking
// (the 250ms morph), unless the window itself moved (`now`).
function placePet(now: boolean): void {
  if (!layout) return;
  const s = surfaceRect(layout, mode, drawnHeight);
  setPetTop(s.top, s.cx, now || s.top <= lastTop ? 0 : 250);
  lastTop = s.top;
}

// The box follows the cursor while the bar, the chat box or the pet is held; the renderers only say start/move/end.
let grab: { dx: number; dy: number } | null = null; // where on the window the pointer took hold
let dragStart: { x: number; y: number } | null = null; // the cursor at 'start': a press that never moves is a click
let moving = false; // the window has followed the cursor; set on the first move, not on grab (a click on the Ask pill leaves grab set)
const DRAG_PX = 4; // a hand that slips less than this while clicking is not a drag (as on the Ask pill, renderer.ts)
function dragBox(phase: unknown): void {
  if (!win || !boxRect) return;
  const c = screen.getCursorScreenPoint();
  if (phase === 'start') {
    // A plain click sends no 'end', so a new start resets everything.
    grab = { dx: c.x - boxRect.x, dy: c.y - boxRect.y };
    dragStart = { x: c.x, y: c.y };
    moving = false;
    return;
  }
  if (!grab || !dragStart || (phase !== 'move' && phase !== 'end')) return;
  const away = Math.hypot(c.x - dragStart.x, c.y - dragStart.y) >= DRAG_PX;
  if (phase === 'move' && !away && !moving) return;
  if (away) moving = true;
  if (moving) {
    boxRect = { ...boxRect, x: c.x - grab.dx, y: c.y - grab.dy };
    win.setBounds(boxRect);
  }
  if (phase === 'end') releaseBox();
}

// Ends the drag where the window is now. Also when no 'end' will come (the box was hidden or reloaded while held):
// a drag left open would block every placement.
function releaseBox(): void {
  const dropped = moving;
  grab = null;
  dragStart = null;
  moving = false;
  if (!dropped || !layout || !boxRect) {
    if (placeBox()) placePet(true);
    return;
  }
  // Where the drawn part ended up on screen decides the new anchor, so an open box does not jump.
  const s = surfaceRect(layout, mode, drawnHeight);
  const surface = { cx: boxRect.x + s.cx, top: boxRect.y + s.top, bottom: boxRect.y + s.bottom };
  const display = screen.getDisplayNearestPoint({ x: Math.round(surface.cx), y: Math.round((surface.top + surface.bottom) / 2) });
  anchor = dropAnchor(surface, layout.vertical, COMPACT_SIZE, display.workArea, petHeight());
  placeBox();
  placePet(true);
  saveAnchor();
}

// Stored as the full box's top-left, so turning compact mode off or on keeps the bar in the same place.
const saveAnchor = () => saveSettings({ x: Math.round(anchor.cx - FULL.width / 2), y: Math.round(anchor.bottom - FULL.height) });

function createWindow(): void {
  const settings = loadSettings();
  compact = uiSettings(settings).compact;
  const { x, y } = settings;
  const saved = typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined;
  const pos = saved && fitPosition(saved, FULL, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea);
  const shape = compact
    ? { ...COMPACT_SIZE, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, show: false }
    : { ...pos, ...FULL, minWidth: 280, minHeight: 320 };
  win = new BrowserWindow({
    ...shape,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (compact) {
    const area = screen.getPrimaryDisplay().workArea;
    // The saved spot, not pos: a bar near the top puts the full box's header above the screen, and placeBox checks the pill itself.
    const full = saved ?? { x: area.x + (area.width - FULL.width) / 2, y: area.y + (area.height - FULL.height) / 2 }; // centered, like the full box
    anchor = { cx: full.x + FULL.width / 2, bottom: full.y + FULL.height };
    placeBox();
    win.setIgnoreMouseEvents(true, { forward: true }); // clicks pass through until the renderer reports the mouse over the bar
  }
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  if (compact) win.webContents.on('did-finish-load', () => {
    releaseBox();
    if (layout) win?.webContents.send('box:layout', layout); // a reload starts blank
  });

  // Links in replies open in the default browser, never inside the box.
  const openWeb = (url: string) => {
    if (isWebUrl(url)) void shell.openExternal(url);
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    openWeb(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    openWeb(url);
  });

  // Save the position once a drag settles, not on every pixel.
  const w = win;
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    if (compact) return saveAnchor();
    const [px, py] = w.getPosition();
    saveSettings({ x: px, y: py });
  };
  w.on('moved', () => {
    clearTimeout(timer);
    timer = setTimeout(save, 300);
  });
  w.on('close', (e) => {
    // × hides to the tray; only a real quit lets the window close.
    if (!isQuitting) {
      e.preventDefault();
      w.hide();
      return;
    }
    if (timer) {
      clearTimeout(timer);
      save();
    }
  });
  w.on('closed', () => (win = null));
  w.on('show', () => {
    refreshTray();
    seenCheck(); // first, so the pet does not replay an alert that showing the box just cleared
    mood.shown();
    alertsChanged();
  });
  w.on('hide', () => {
    refreshTray();
    alertsChanged();
  });
  if (!compact) return;
  // The box keeps its size in DIP, so a resize means its scale changed (another monitor, or the monitor's own setting).
  w.on('resize', () => {
    if (boxShape) setBoxShape(boxShape);
  });
  // A click anywhere outside the box (it passes through the transparent margin) takes focus away: back to the bar.
  // The pet window can't take focus, so pressing the pet (to drag) leaves the box as it is.
  w.on('blur', () => {
    if (openDialogs > 0) return;
    if (mode !== 'collapsed' && w.isVisible()) w.webContents.send('box:collapse', false); // hide() blurs first on Windows
  });
  // The renderer picks what it reopens as: the pill if a reply is still running, otherwise the bar with no morph left to play.
  w.on('hide', () => {
    releaseBox();
    w.webContents.send('box:restore');
  });
}

// focus() alone does nothing while the window is hidden in the tray, so show first.
function showWindow(): void {
  win?.show();
  win?.focus();
  win?.webContents.send('chat:focus');
}

function showAndSend(channel: string, ...args: unknown[]): void {
  if (!win) return;
  showWindow();
  win.webContents.send(channel, ...args);
}

let chats: Chat[] = [];

const workspace = path.join(app.getPath('userData'), 'workspace'); // the cwd of every claude process
const claudePath = () => findClaude(process.env, fs.existsSync, os.homedir());
const transcriptOf = (sessionId: string) => transcriptPath(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), workspace, sessionId);
// Claude Code starts the approval server as this same executable in Node mode (no separate Node needed).
const approvalPipe = new ApprovalPipe();
let shownCard: string | undefined; // the card on screen, so a repeat of it does not balloon again
const alerts = createAlerts({ now: Date.now });
function alertNow() {
  const { level, snoozeUntil } = alertSettings(loadSettings());
  return { level, snoozed: isSnoozed(snoozeUntil, Date.now()) };
}
// With Windows animations off the pet holds a still frame that looks like idle, so the chat bar takes the alert.
// PROMPTLING_REDUCED_MOTION (on/off) overrides the system for e2e, whatever the runner's own setting is.
function petStill(): boolean {
  const forced = process.env.PROMPTLING_REDUCED_MOTION;
  return forced ? forced === 'on' : systemPreferences.getAnimationSettings().prefersReducedMotion;
}
function targetOf(a: Alert | undefined): AlertTarget {
  if (!a) return 'none';
  return alertTarget(a.kind, { ...alertNow(), boxHidden: !win?.isVisible(), petShows: !petStill() && petCanShow(STATE_ROW[ALERT_STATE[a.kind]]) });
}
// Puts the most urgent alert in its one place, so call it whenever an alert, the level, the snooze, the box or the pet
// changes. The box only gets an alert meant for the bell (no id, only kind, source, label and the raise counter).
let alertExpiryTimer: NodeJS.Timeout | undefined;
function alertsChanged(): void {
  const a = alerts.current();
  const target = targetOf(a);
  if (a && target === 'toast' && !a.toasted && !a.later) {
    a.toasted = true;
    toast(a.kind, toastText(a.kind, a.source, a.where));
  }
  win?.webContents.send('alert:show', a && target === 'bell' ? { kind: a.kind, source: a.source, label: alertLabel(a.kind, a.where), n: a.n } : null);
  // The pet only moves, so the box's live region still says the words.
  if (a && target === 'pet') win?.webContents.send('alert:say', { label: alertLabel(a.kind, a.where), n: a.n });
  // An outside alert that expires (often a StopFailure with no later event) must leave the pill too.
  clearTimeout(alertExpiryTimer);
  const at = alerts.nextExpiry();
  if (at !== undefined) alertExpiryTimer = setTimeout(alertsChanged, Math.min(Math.max(at - Date.now(), 0) + 50, 2 ** 31 - 1));
  showPet(false); // an alert on the pet is held there, and let go once it is elsewhere
}
// Toasts: recorded (last 20, for alertStatus) and shown by Electron unless PROMPTLING_TOASTS=off (e2e).
const toastsShown = new Set<Notification>(); // kept until closed, so Windows keeps the click handler
let toastLog: { kind: string; title: string; body: string }[] = [];
function toast(kind: AlertKind, text: { title: string; body: string }): void {
  toastLog = [...toastLog, { kind, ...text }].slice(-20);
  if (process.env.PROMPTLING_TOASTS === 'off' || !Notification.isSupported()) return;
  const n = new Notification(text);
  toastsShown.add(n);
  n.on('click', () => {
    toastsShown.delete(n);
    onToastClick();
  });
  n.on('close', () => toastsShown.delete(n));
  n.show();
}
export function onToastClick(): void {
  openAlert();
}
// Clicked or dismissed: the alert goes, and the pet stops acting out that session.
function dropAlert(a: Alert): void {
  alerts.clear(a.id);
  if (a.source === 'outside') outside.seen(a.id.slice('outside:'.length));
  alertsChanged();
}
// Opens the current alert, for a click on the pet, the bell or a notification.
export function openAlert(): void {
  if (!win) return;
  const a = alerts.current();
  if (!a) return showWindow(); // a notification clicked after its alert was gone
  if (a.source === 'outside') {
    if (!win.isVisible()) showWindow();
    dropAlert(a);
    popUpTray(); // Promptling can't open the terminal: the tray menu lists the sessions
    return;
  }
  if (a.source === 'reply' && replyChat && shownChat !== replyChat) return void openChat(replyChat);
  showWindow();
  win.webContents.send('alert:open', a.source);
}
function raiseAlert(kind: AlertKind, source: AlertSource, id: string, where: string, until?: number, later?: boolean): void {
  alerts.raise(kind, source, id, where, until, later);
  alertsChanged();
}
export function setAlertLevel(level: unknown): void {
  if (!ALERT_LEVELS.includes(level as AlertLevel)) return;
  saveSettings({ alerts: { ...alertSettings(loadSettings()), level } });
  alertsChanged();
  refreshTray();
}
let snoozeTimer: NodeJS.Timeout | undefined;
function armSnooze(): void {
  clearTimeout(snoozeTimer);
  const { snoozeUntil } = alertSettings(loadSettings());
  if (isSnoozed(snoozeUntil, Date.now())) {
    snoozeTimer = setTimeout(() => {
      alertsChanged();
      refreshTray();
    }, snoozeUntil! - Date.now() + 50);
  }
}
export function snoozeAlerts(on: unknown): void {
  if (typeof on !== 'boolean') return;
  saveSettings({ alerts: { ...alertSettings(loadSettings()), snoozeUntil: on ? Date.now() + SNOOZE_MS : undefined } });
  armSnooze();
  alertsChanged();
  refreshTray();
}
// A reply alert is for a reply the user has not seen (see replySeen).
const onScreen = () => replySeen({ visible: !!win?.isVisible(), compact, mode, sameChat: shownChat === replyChat });
function seenCheck(): void {
  if (onScreen() && alerts.clear('reply')) alertsChanged();
}
const approvals = new Approvals(
  approvalPipe,
  { command: process.execPath, args: [path.join(__dirname, '../approval/server.js')] },
  (card) => {
    win?.webContents.send('approval:show', card ?? null);
    mood.event(card ? 'ask' : 'answer');
    if (!card) {
      if (alerts.clearSource('approval')) alertsChanged();
    } else if (card.id !== shownCard) {
      alerts.clearSource('approval');
      raiseAlert('needs-you', 'approval', `approval:${card.id}`, 'Promptling');
    }
    shownCard = card?.id;
  },
  { rules: () => approvalRules(loadSettings()) },
);
// The servers in mcp.json that are not turned off, read on every send. No file means none; a broken file keeps the last
// good list until it parses again, and says why in bridge.log (once), without the file's contents.
let knownServers: Record<string, McpServer> = {}; // everything in mcp.json (the last good list), for hiding secrets in the log
let fileProblem = ''; // the last problem with mcp.json that was logged, so a typo is logged once, not on every message
function readMcpFile(): { servers: Record<string, McpServer>; problem: string } {
  let file: string | 'missing' | { readError: string };
  try {
    file = fs.readFileSync(path.join(app.getPath('userData'), 'mcp.json'), 'utf8');
  } catch (err) {
    file = (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : { readError: (err as Error).message };
  }
  return resolveServers(file, knownServers);
}
function enabledServers(): Record<string, McpServer> {
  const { servers, problem } = readMcpFile();
  if (problem && problem !== fileProblem) logMcp(problem);
  fileProblem = problem;
  knownServers = servers;
  const connectors = connectorSettings(loadSettings());
  return Object.fromEntries(Object.entries(servers).filter(([name]) => connectors[name] !== false));
}

function logMcp(message: string): void {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'bridge.log'), `${new Date().toISOString()} mcp ${message.replace(/\s+/g, ' ').trim().slice(0, 300)}\n`);
  } catch {
    // a log that cannot be written must never break the reply
  }
}

function logHooks(message: string): void {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'bridge.log'), `${new Date().toISOString()} hooks ${message.replace(/\s+/g, ' ').trim().slice(0, 300)}\n`);
  } catch {
    // a log that cannot be written must never break anything
  }
}

// The hooks listener (bullet 1 of M2.8). Fixed log messages only: nothing from a request is ever logged.
let hookSeen = { received: 0, last: undefined as { event: string; session: string } | undefined };
let hookLogged = '';
// What the pet shows: the in-app reply (own) wins while it is not idle, else the busiest outside session.
const outside = createOutside({ now: Date.now });
let own: PetState = 'idle';
let lastKey = ''; // the row the pet was last told to play, and whether it was held
let outsideTimer: NodeJS.Timeout | undefined;
let drawnLines = '';
// The row of an alert that is on the pet, held until the alert is seen.
function heldState(): PetState | undefined {
  const a = alerts.current();
  return a && targetOf(a) === 'pet' ? ALERT_STATE[a.kind] : undefined;
}
// Never call alertsChanged() from here: it calls this.
function showPet(force: boolean): void {
  const lines = sessionLines(outside.sessions()).join('\n');
  if (lines !== drawnLines) {
    drawnLines = lines;
    refreshTray();
  }
  const held = heldState();
  const row = STATE_ROW[pickShown(own, outside.current(), held)];
  const key = `${row} ${!!held}`;
  // Restarts the row, so only when it changed, or when the in-app mood asks (which must not restart a held row).
  if (key !== lastKey || (force && !held)) {
    lastKey = key;
    playRow(row, !!held);
  }
  clearTimeout(outsideTimer);
  const at = outside.nextAt();
  if (at !== undefined) outsideTimer = setTimeout(() => showPet(false), Math.min(Math.max(at - Date.now(), 0) + 50, 2 ** 31 - 1));
}
const hookListener = createHookListener({
  // The body is reduced to event, folder name and state here; nothing from a request is logged.
  onEvent: (e) => {
    hookSeen = { received: hookSeen.received + 1, last: { event: e.event, session: e.session } };
    // Layer 3 of 'Not reacting twice'; layers 1 and 2 are --setting-sources "" and the self header.
    if (fromPromptling(e, chats.map((c) => c.sessionId), workspace)) return;
    const s = hookState(e);
    if (s === undefined) return;
    // Claude Code sends this seconds after PermissionRequest for the same prompt: only now is a Windows notification worth
    // it. A dismissed alert does not come back.
    if (e.event === 'Notification' && outside.isWaiting(e.session)) {
      if (alerts.ripen(`outside:${e.session}`)) alertsChanged();
      return;
    }
    const folder = folderName(e.cwd);
    outside.event(e.session, s, e.cwd === undefined ? undefined : folder);
    const id = `outside:${e.session}`;
    const until = Date.now() + OUTSIDE_EXPIRE_MS;
    if (s === 'waiting') raiseAlert('needs-you', 'outside', id, folder, until, e.event === 'PermissionRequest');
    else if (s === 'error') raiseAlert('error', 'outside', id, folder, until);
    else if (alerts.clear(id)) alertsChanged();
    showPet(false);
  },
  onStatus: (s) => {
    if (s.state === 'off') {
      outside.clear();
      if (alerts.clearSource('outside')) alertsChanged();
      showPet(false);
    }
    if (s.state === 'busy' || s.state === 'failed') {
      const key = `${s.port} ${s.code}`;
      if (key !== hookLogged) {
        hookLogged = key;
        logHooks(s.state === 'busy' ? `port ${s.port} is in use (EADDRINUSE): change hooks.port` : `could not listen on port ${s.port} (${s.code})`);
      }
    } else hookLogged = '';
    refreshTray();
  },
});
// On by default; e2e sets PROMPTLING_HOOKS_DEFAULT=off (playwright.config.ts) so no spec writes the real ~/.claude.
const hooksDefaultOn = process.env.PROMPTLING_HOOKS_DEFAULT !== 'off';
function hooksNow() {
  return hookSettings(loadSettings(), hooksDefaultOn);
}
export function applyHookSettings(): Promise<HookListenerStatus> {
  return hookListener.apply(hooksNow());
}
export function hookStatus() {
  return { ...hookListener.status(), ...hookSeen };
}
export function alertStatus() {
  const a = alerts.current();
  const { level, snoozed } = alertNow();
  const target = targetOf(a);
  const current = a ? { kind: a.kind, source: a.source, label: alertLabel(a.kind, a.where) } : null;
  return { current, target, pill: target === 'bell' ? current : null, level, snoozed, toasts: toastLog };
}
export function outsideStatus() {
  const o = outside.current();
  return { own, outside: o, shown: pickShown(own, o, heldState()), lines: sessionLines(outside.sessions()) };
}

let wroteHooks = false; // this run put them there, so quit takes them out even if the setting was turned off by hand
// Turning on writes the hooks first and saves the setting only when that worked (a failed write saves nothing, not even a
// token). If the save then fails, the hooks are taken out again, so Claude Code's file and our setting never disagree.
function installOurHooks(): HooksWrite {
  const h = hooksNow();
  const token = h.token ?? newHookToken();
  const r = installHooks(claudeConfigDir(), h.port, token);
  if (!r.ok) return r;
  wroteHooks = true;
  if (!saveSettings({ hooks: { enabled: true, port: h.port, token } })) {
    if (r.changed) removeHooks(claudeConfigDir());
    return { ok: false, reason: 'write-failed', code: 'save' };
  }
  return r;
}
function hooksProblem(r: Extract<HooksWrite, { ok: false }>, on: boolean): void {
  logHooks(`could not ${on ? 'add' : 'remove'} the hooks in Claude Code settings.json (${r.reason}${r.code ? ' ' + r.code : ''})`);
  notify(
    'Promptling',
    r.code === 'save'
      ? 'Could not save the Follow Claude Code sessions setting, so nothing was changed'
      : !on
        ? "Could not remove Promptling's hooks from your Claude Code settings.json; remove them by hand"
        : r.reason === 'write-failed'
          ? 'Could not write your Claude Code settings.json'
          : 'Promptling could not read your Claude Code settings.json, so it did not change it',
  );
}
// Bumped by every turn-off, so a "Turn on" answered after an uninstaller's --remove-hooks arrived does nothing.
let followEpoch = 0;
// No dialog here: e2e calls it. The tray's toggleFollowSessions() asks first.
export async function setFollowSessions(on: unknown): Promise<HooksWrite | undefined> {
  if (typeof on !== 'boolean') return undefined;
  let r: HooksWrite;
  if (on) {
    r = installOurHooks();
    if (!r.ok) hooksProblem(r, true);
  } else {
    followEpoch++;
    const h = hooksNow();
    r = removeHooks(claudeConfigDir());
    if (!saveSettings({ hooks: { ...h, enabled: false } })) {
      // Still on in our settings: put the hooks back, or the next start's repair would re-add them without a word.
      if (r.ok && r.changed && h.token) installHooks(claudeConfigDir(), h.port, h.token);
      r = { ok: false, reason: 'write-failed', code: 'save' };
    }
    if (!r.ok) hooksProblem(r, false);
  }
  await applyHookSettings();
  refreshTray();
  return r;
}
// Quit: Claude Code prints an error for every event while nothing listens, so the entries only exist while we run. The
// setting stays on and repairHooks() puts them back at the next start.
function removeHooksOnExit(): void {
  if (!wroteHooks && !hooksNow().enabled) return;
  const r = removeHooks(claudeConfigDir());
  if (!r.ok) logHooks(`could not remove the hooks on quit (${r.reason}${r.code ? ' ' + r.code : ''})`);
}
// Startup: puts missing or stale entries back (writes nothing when they are right). On a first run (no hooks setting yet)
// this is what turns the default on, and a balloon says so once.
export function repairHooks(): HooksWrite | 'off' {
  if (!hooksNow().enabled) return 'off';
  const firstRun = loadSettings().hooks === undefined;
  const r = installOurHooks();
  if (!r.ok) hooksProblem(r, true); // the setting stays as it was
  else if (firstRun) {
    logHooks('following Claude Code sessions (on by default): added the hooks to Claude Code settings.json');
    notify('Promptling', 'Promptling now follows your Claude Code sessions. Untick "Follow Claude Code sessions" in the tray to turn it off.');
  } else if (r.changed) logHooks('put the hooks back in Claude Code settings.json');
  return r;
}
let followBusy = false;
async function toggleFollowSessions(): Promise<void> {
  if (followBusy) {
    refreshTray(); // Electron already flipped the tick: put it back
    return;
  }
  followBusy = true;
  try {
    const h = hooksNow();
    if (h.enabled) {
      await setFollowSessions(false);
      return;
    }
    const epoch = followEpoch;
    const { message, detail } = consentText(h.port, path.join(claudeConfigDir(), 'settings.json'));
    const { response } = await dialog.showMessageBox({ type: 'question', buttons: ['Turn on', 'Cancel'], defaultId: 0, cancelId: 1, title: 'Follow Claude Code sessions', message, detail });
    if (response === 0 && epoch === followEpoch) await setFollowSessions(true);
  } finally {
    followBusy = false;
    refreshTray();
  }
}

// The latest status of each server, from the last reply's init line. Only names and statuses are kept (and read by e2e).
// claude.ai connectors and leaked user-scope servers are kept apart: a strict run lists none and must not clear them.
const mcpState = new Map<string, McpStatus>();
let claudeAiState: McpStatus[] = [];
export const mcpStatus = (): McpStatus[] => [...mcpState.values(), ...claudeAiState];

const isOutside = (s: McpStatus): boolean => !!(s.claudeAi || s.user);

// Each reply's list replaces the last; a server that did not connect is logged once, when its status changes.
function onMcpStatus(list: McpStatus[]): void {
  const before = mcpStatus();
  mcpState.clear();
  for (const s of list) if (!isOutside(s)) mcpState.set(s.name, s);
  claudeAiState = mergeClaudeAi(claudeAiState, list);
  for (const line of mcpLogLines(before, mcpStatus(), connectorsOff(loadSettings()), knownServers)) logMcp(line);
  refreshTray(); // the menu's marks follow the latest init line
  pushToolsState();
}

// Before any run has an init line: the connector names from `claude mcp list` (no usage spent). Names and statuses
// only; an init line that arrived first wins. Its statuses never go to bridge.log: they can disagree with init (5.1 spike).
async function loadClaudeAiList(): Promise<boolean> {
  const exe = claudePath();
  if (!exe || process.env.PROMPTLING_BRIDGE === 'fake') return false;
  fs.mkdirSync(workspace, { recursive: true });
  const text = await readMcpList(exe, workspace);
  if (text === undefined) {
    console.log('Claude.ai connectors: could not read `claude mcp list`');
    return false;
  }
  const found = parseMcpList(text).filter(isOutside);
  if (!claudeAiState.length) claudeAiState = found;
  console.log(`Claude.ai connectors: ${found.map((s) => `${s.name} (${s.status})`).join(', ') || 'none'}`);
  return true;
}

// The list is read once at startup. Connectors are on by default, so a send that knows none waits for that read (so the
// first message after launch is not strict), and a failed read is tried again on the next send, so the connectors are
// never stuck off until restart. Sends share one read in flight.
let claudeAiList: Promise<boolean> | undefined;
let listState: ListState = 'ok'; // how the latest read went, for the box
let listReads = 0; // a reload starts a new read while an old one may still run: only the latest sets listState
function readClaudeAiList(): Promise<boolean> {
  if (claudeAiList) return claudeAiList;
  const read = ++listReads;
  listState = 'checking';
  claudeAiList = loadClaudeAiList()
    .catch(() => false)
    .then((ok) => {
      if (!ok) claudeAiList = undefined;
      if (read === listReads) {
        listState = ok ? 'ok' : 'failed';
        pushToolsState();
      }
      return ok;
    });
  pushToolsState();
  return claudeAiList;
}
let listProblem = false; // logged once per run of failures
async function claudeAiNow(): Promise<ClaudeAiArgs> {
  if (!claudeAiState.length) {
    const ok = await readClaudeAiList();
    // Claude Code not installed is reported by the send itself.
    if (!ok && !listProblem && claudePath()) logMcp('could not read your claude.ai connectors (`claude mcp list`); they stay off until it works');
    listProblem = !ok;
  }
  return claudeAiArgs(claudeAiState, connectorsOff(loadSettings()), Object.keys(knownServers));
}

// The Tools and connectors tray submenu. Each change validates its arguments, saves the whole `tools` or `connectors`
// object (saveSettings merges shallowly) and redraws the tray; every setting is read again on the next send.
let shownChat: string | undefined; // the chat the box last sent from or opened, for "Reset approvals for this chat"
// The tray's Reset item is enabled only with a chat, so it is redrawn whenever that changes.
function showChat(id: string | undefined): void {
  if (shownChat === id) return;
  shownChat = id;
  refreshTray();
  pushToolsState();
  seenCheck();
}
const isConnector = (name: unknown): name is string =>
  typeof name === 'string' && (Object.hasOwn(knownServers, name) || claudeAiState.some((s) => s.claudeAi && s.name === name));

export function setTool(key: unknown, on: unknown): void {
  if (!TOOL_KEYS.includes(key as ToolKey) || typeof on !== 'boolean') return;
  saveSettings({ tools: withTool(loadSettings(), key as ToolKey, on) });
  refreshTray();
  pushToolsState();
}
export function setConnector(name: unknown, on: unknown): void {
  if (!isConnector(name) || typeof on !== 'boolean') return;
  saveSettings({ connectors: withConnector(loadSettings(), name, { enabled: on }) });
  refreshTray();
  pushToolsState();
}
export function setConnectorApproval(name: unknown, mode: unknown): void {
  if (!isConnector(name) || !APPROVAL_MODES.includes(mode as ApprovalMode)) return;
  saveSettings({ connectors: withConnector(loadSettings(), name, { approval: mode as ApprovalMode }) });
  refreshTray();
  pushToolsState();
}
export function resetChatApprovals(): void {
  if (shownChat) approvals.forget(shownChat);
  refreshTray();
  pushToolsState();
}

// True for the first button (the confirming one). Parented to the box, so it opens on top of it.
async function askUser(options: Electron.MessageBoxOptions): Promise<boolean> {
  openDialogs++;
  try {
    const { response } = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
    return response === 0;
  } finally {
    openDialogs--;
  }
}

// The box's approval choice. It also draws Claude's replies, so turning on "Run without asking" needs a yes in main's own
// dialog; setConnectorApproval() stays dialog-free (e2e calls it).
async function askConnectorApproval(name: unknown, mode: unknown): Promise<void> {
  if (!isConnector(name) || !APPROVAL_MODES.includes(mode as ApprovalMode)) return;
  if (mode === 'auto' && connectorApprovals(loadSettings())[name] !== 'auto') {
    if (openDialogs > 0) return; // one question at a time; its answer redraws the box
    const yes = await askUser({
      type: 'warning',
      buttons: ['Run without asking', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Run without asking',
      message: `Let ${display(name)} run without asking?`,
      detail: `In every chat, the tools of ${display(name)} will run with no approval card.`,
    });
    if (!yes) return pushToolsState();
  }
  setConnectorApproval(name, mode);
}

function toolsMenuState(): ToolsMenuState {
  const s = loadSettings();
  return {
    tools: toolSettings(s),
    servers: Object.keys(knownServers),
    status: mcpStatus(),
    off: connectorsOff(s),
    approval: connectorApprovals(s),
    chat: shownChat,
    allowed: !!shownChat && approvals.hasAllowed(shownChat),
    list: claudeAiState.some((c) => c.claudeAi) ? 'ok' : listState,
  };
}

// The chat box's indicator and panel: names, statuses and choices only. Sent after every change and when the box loads.
function pushToolsState(): void {
  win?.webContents.send('tools:state', toolsState(toolsMenuState()));
}

// A tray click: 'tool:' and 'on:' toggle from the saved setting, not from the checkbox Electron already flipped.
function onToolsAction(id: string): void {
  const a = parseToolsAction(id);
  if (a?.kind === 'tool') setTool(a.key, !toolSettings(loadSettings())[a.key as ToolKey]);
  else if (a?.kind === 'on') setConnector(a.name, connectorsOff(loadSettings()).includes(a.name));
  else if (a?.kind === 'approval') setConnectorApproval(a.name, a.mode);
  else if (a?.kind === 'reset-chat') resetChatApprovals();
  else if (a?.kind === 'open-mcp') void openMcpJson();
  else if (a?.kind === 'reload') reloadConnectors();
}

// Creates mcp.json with no servers if it is missing (never overwriting one: flag 'wx'), then opens it.
export async function openMcpJson(): Promise<void> {
  const file = path.join(app.getPath('userData'), 'mcp.json');
  try {
    fs.writeFileSync(file, '{\n  "mcpServers": {}\n}\n', { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') return notify('Could not create mcp.json', (err as Error).message);
  }
  const failed = await shell.openPath(file);
  if (failed) notify('Could not open mcp.json', failed);
}

// Re-reads mcp.json (a parse error goes to a balloon, the error text only, and the last good servers stay), marks every
// mcp.json status unknown until the next init line, and reads the claude.ai list again so a new connector is known.
export function reloadConnectors(): void {
  const { servers, problem } = readMcpFile();
  if (problem) notify('mcp.json has a problem', problem);
  else {
    knownServers = servers;
    fileProblem = ''; // a fixed file clears the remembered problem, so a later typo is logged again
  }
  mcpState.clear();
  // The new list replaces the old one; if it can't be read (offline), the old one comes back unless a reply filled it.
  const old = claudeAiState;
  claudeAiList = undefined;
  claudeAiState = [];
  void readClaudeAiList().then((ok) => {
    if (!ok && !claudeAiState.length) claudeAiState = old;
    refreshTray();
    pushToolsState();
  });
  refreshTray();
  pushToolsState();
}

// PROMPTLING_BRIDGE=fake keeps the echo bridge for e2e tests and UI work without spending usage.
const bridge: Bridge =
  process.env.PROMPTLING_BRIDGE === 'fake'
    ? new FakeBridge()
    : new ClaudeBridge({
        exe: claudePath,
        cwd: workspace,
        sessions: {
          get: (id) => chats.find((c) => c.id === id)?.sessionId,
          set: (id, sessionId) => {
            if (chats.find((c) => c.id === id)?.sessionId === sessionId) return; // every reply repeats it
            chats = setSession(chats, id, sessionId);
            saveChats(chats);
          },
        },
        transcript: transcriptOf,
        mode: (id) => chats.find((c) => c.id === id)?.mode ?? 'chat',
        model: () => loadSettings().model,
        tools: () => toolSettings(loadSettings()),
        rules: () => approvalRules(loadSettings()),
        servers: enabledServers,
        claudeAi: claudeAiNow,
        onMcpStatus,
        approvals,
        runConfigFile: path.join(app.getPath('userData'), 'mcp-run.json'),
        instructions: () => {
          try {
            return fs.readFileSync(path.join(app.getPath('userData'), 'instructions.md'), 'utf8');
          } catch (err) {
            // No file means no custom instructions; any other error (locked, a folder) ends the reply with its message.
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
            throw new Error(`Could not read your instructions.md: ${(err as Error).message}`);
          }
        },
        promptFile: path.join(app.getPath('userData'), 'system-prompt.md'),
        // Long, because Code mode (v0.3) runs tools that print nothing for minutes; e2e sets it short.
        idleMs: Number(process.env.PROMPTLING_IDLE_MS) || 15 * 60_000,
      });
let inflight: AbortController | null = null;
let replyChat = ''; // the chat the running reply belongs to
let running: Promise<void> = Promise.resolve(); // the current runReply, so a reopen can wait for its save
const mood = createMood({ play: (s) => { own = s; showPet(true); }, visible: () => !!win?.isVisible() }); // what the pet shows about the reply

// shortcut: bridge.log grows without limit (errors only, so slowly); rotate it if it ever gets big
function logError(e: BridgeError): void {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'bridge.log'), logLine(new Date(), e.info.case, e.code, e.detail));
  } catch {
    // a log that cannot be written must never break the reply
  }
}

const MAX_TOOL_INPUT = 2000; // a saved tool keeps its input only up to this much JSON

// Streams one reply to the renderer as reply:start, reply:chunk... and reply:tool..., then reply:end or reply:error.
async function runReply(id: string, text: string): Promise<void> {
  const ac = new AbortController();
  inflight = ac;
  replyChat = id;
  refreshTray();
  const send = (channel: string, ...args: unknown[]) => win?.webContents.send(channel, ...args);
  send('reply:start');
  mood.event('send');
  if (alerts.clear('reply')) alertsChanged();
  let reply = '';
  const tools = new Map<string, SavedTool>(); // by tool id, in the order they started
  const busy = new Set<string>(); // ids of the tools running now: the pet works until the last one is done
  try {
    for await (const ev of bridge.send(id, text, ac.signal)) {
      if (typeof ev === 'string') {
        reply += ev;
        send('reply:chunk', ev);
        mood.event('text');
        continue;
      }
      // Stage events only move the pill; send() already set the pet's thinking row.
      if ('stage' in ev) {
        if (ev.stage === 'started' || ev.stage === 'thinking') send('reply:stage', ev.stage);
        continue;
      }
      send('reply:tool', ev);
      if ('tool' in ev) {
        const { name, input } = ev.tool;
        const json = JSON.stringify(input) ?? '';
        // A tool that never finishes (Stop, an error) is saved as failed.
        const t = tools.get(ev.tool.id) ?? { name, at: reply.length, isError: true };
        tools.set(ev.tool.id, { ...t, name, input: json.length > MAX_TOOL_INPUT ? undefined : input });
        busy.add(ev.tool.id);
        mood.event('tool');
      } else {
        const t = tools.get(ev.toolDone.id);
        if (t) t.isError = ev.toolDone.isError;
        busy.delete(ev.toolDone.id);
        if (!busy.size) mood.event('text');
      }
    }
    send('reply:end');
    mood.event('end');
    if ((reply.trim() || tools.size) && !onScreen()) {
      raiseAlert('ready', 'reply', 'reply', 'Promptling');
    }
  } catch (err) {
    // Stop and New chat abort on purpose: that is an ordinary end, not an error.
    if (ac.signal.aborted) {
      send('reply:end');
      mood.event('stop');
    } else {
      const e = err instanceof BridgeError ? err : new BridgeError({ case: 'unknown', message: err instanceof Error ? err.message : String(err) });
      send('reply:error', e.info);
      mood.event('error');
      if (!onScreen()) {
        raiseAlert('error', 'reply', 'reply', 'Promptling');
      }
      logError(e);
    }
  } finally {
    // Keep what streamed, even when Stop or an error cut it short; a chat deleted meanwhile stays deleted.
    if ((reply || tools.size) && chats.some((c) => c.id === id)) {
      appendMessage(id, { role: 'claude', text: reply, at: Date.now(), ...(tools.size ? { tools: [...tools.values()] } : {}) });
      if (reply.trim()) {
        chats = withPreview(chats, id, reply); // the list's line under the title
        saveChats(chats);
      }
    }
    inflight = null;
    refreshTray();
  }
}

// Shared by the tray's Recent chats and the chat list. Switching chats ends the running reply,
// and waits for it to be saved, so a reopened chat shows it and it cannot stream into the wrong chat.
async function openChat(id: string): Promise<void> {
  inflight?.abort();
  await running;
  mood.event('stop');
  showChat(id);
  showAndSend('chat:open', id);
}

let petScan: PetScan = { pets: [], skipped: [] };
let petSetting = { enabled: true, id: DEFAULT_PET_ID };
let shownPet: Pet | undefined;
let previewId: string | undefined; // the pet clicked in the open picker, shown but not saved until Done

// Shows the previewed pet, else pet.id, or the built-in pet with the reason in the log. Before the pet window exists this only picks.
function showChosenPet(): void {
  const { pet, reason } = pickPet(petScan, previewId ?? petSetting.id);
  if (reason) logPets(reason);
  shownPet = pet;
  setPet(pet);
  alertsChanged(); // the new sheet may lack the alert's row, or have it
}

// Tray → Pet → Refresh pets: picks up pets added or removed since startup.
export function refreshPets(): void {
  petScan = scanPets();
  showChosenPet();
  pickerChanged();
}

// saveSettings merges only the top level, so the whole pet object is saved each time.
function savePetSetting(patch: Partial<typeof petSetting>): void {
  petSetting = { ...petSetting, ...patch };
  saveSettings({ pet: petSetting });
}

// Tray → Pet → Hide pet.
export function togglePetHidden(): void {
  savePetSetting({ enabled: !petSetting.enabled });
  if (compact) placeBox(); // the pet's height counts in the flip
  setPetEnabled(petSettings(loadSettings()).enabled);
  if (compact) placePet(true);
  refreshTray();
}

const pickerItems = (): PickerItem[] =>
  petScan.pets.map((p) => ({ id: p.manifest.id, displayName: p.manifest.displayName, url: sheetUrl(p), columns: COLUMNS, rows: p.rows, chosen: p === shownPet }));

// From the picker or an install: only an id that is in the list (the picker's id is already checked to be a safe name).
// The pet is shown at once as a preview; only Done saves it (#14).
function choosePetById(id: string): void {
  if (!petScan.pets.some((p) => p.manifest.id === id)) return;
  previewId = id;
  showChosenPet();
  pickerChanged();
}

// The picker's Done: saves the previewed pet, if it is still installed.
function keepChosenPet(): void {
  const id = previewId;
  previewId = undefined;
  if (id && petScan.pets.some((p) => p.manifest.id === id)) savePetSetting({ id });
  showChosenPet();
}

// The picker closed any other way (X, quit): the saved pet comes back.
function dropPetPreview(): void {
  if (previewId === undefined) return;
  previewId = undefined;
  showChosenPet();
}

let installing = false;

// Checks a pet zip, asks before replacing an installed pet, installs it, and shows it in the box and the picker.
// A bad zip changes nothing and is reported in a tray balloon and pets.log.
async function installPetFromZip(zipPath: string): Promise<void> {
  if (installing) return notify('Install in progress', 'Wait for the current pet install to finish.'); // one install at a time
  installing = true;
  try {
    const read = await readPetZip(zipPath);
    const { manifest } = read;
    const parent = pickerWindow();
    const replace = fs.existsSync(path.join(userPetsDir(), manifest.id));
    if (replace) {
      const ask = { type: 'question' as const, buttons: ['Replace', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Install pet', message: 'Replace the existing pet?', detail: `"${manifest.displayName}" (${manifest.id}) is already installed.` };
      const { response } = await (parent ? dialog.showMessageBox(parent, ask) : dialog.showMessageBox(ask));
      if (response !== 0) return;
    }
    await installPet(zipPath, { petsDir: userPetsDir(), tmpRoot: petsTmpDir(), builtInDir: builtInPetsDir, replace, read });
    refreshPets();
    choosePetById(manifest.id);
    openPicker();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logPets(`Could not install ${zipPath}: ${reason}`);
    notify('Could not install the pet', reason);
  } finally {
    installing = false;
  }
}

// Picker button and tray item: choose a zip, then install it.
async function installPetDialog(): Promise<void> {
  const parent = pickerWindow();
  const opts = { title: 'Install pet from zip', properties: ['openFile' as const], filters: [{ name: 'Pet zip', extensions: ['zip', 'promptling'] }] };
  const { canceled, filePaths } = await (parent ? dialog.showOpenDialog(parent, opts) : dialog.showOpenDialog(opts));
  if (!canceled && filePaths[0]) await installPetFromZip(filePaths[0]);
}

// Removes the chat everywhere: the index, its messages, the tray, the box, and Claude Code's own transcript.
async function deleteChat(id: string): Promise<void> {
  // Only this chat's own reply is stopped and waited for (its save must not bring the messages back).
  if (inflight && replyChat === id) {
    inflight.abort();
    await running;
  }
  const chat = chats.find((c) => c.id === id);
  if (!chat) return;
  if (replyChat === id && alerts.clear('reply')) alertsChanged(); // a click must never open a deleted chat
  chats = chats.filter((c) => c !== chat);
  saveChats(chats);
  refreshTray();
  win?.webContents.send('chat:deleted', id);
  // Each file on its own, so one that is locked (antivirus, backup) does not keep the others on disk.
  const remove = (what: string, rm: () => void) => {
    try {
      rm();
    } catch (err) {
      console.error(`Could not delete the ${what} of chat ${id}:`, err);
    }
  };
  approvals.forget(id);
  if (shownChat === id) showChat(undefined);
  remove('messages', () => deleteMessages(id));
  const transcript = chat.sessionId && transcriptOf(chat.sessionId);
  if (transcript) {
    remove('transcript', () => fs.rmSync(transcript, { force: true }));
    remove('session folder', () => fs.rmSync(transcript.slice(0, -'.jsonl'.length), { recursive: true, force: true })); // the session's side folder, if any
  }
}

// Shared by the tray and (Bullet 3) the global hotkey.
export function toggleWindow(): void {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else showWindow();
}

// The global hotkey. Visible but behind another app: bring it forward instead of hiding it.
// Pressed again on the focused, collapsed compact bar: open the new chat input.
// On the focused Finished card it opens Reply.
// On a visible, focused box in `working` this hides it (toggleWindow) and the reply keeps running; showing it again returns to the pill.
export function onHotkey(): void {
  const action = hotkeyAction({ visible: !!win?.isVisible(), focused: !!win?.isFocused(), compact, mode });
  if (action === 'show') showWindow();
  else if (action === 'compose') win?.webContents.send('chat:compose');
  else if (action === 'reply') win?.webContents.send('chat:reply');
  else toggleWindow();
}

const DEFAULT_HOTKEY = 'CommandOrControl+,';
let hotkey = '';

// Swap the global shortcut; the v0.2 settings panel only needs to call this and saveSettings.
export function registerHotkey(accel: string): boolean {
  if (accel === hotkey) return true;
  let ok = false;
  try {
    ok = globalShortcut.register(accel, onHotkey);
  } catch {
    // register() throws on a malformed accelerator in settings.json
  }
  if (ok) {
    // Only drop the old key once the new one works, so a failed change keeps the old hotkey.
    if (hotkey) globalShortcut.unregister(hotkey);
    hotkey = accel;
  } else {
    console.error(`Could not register ${accel}: invalid or used by another app`);
    notify('Hotkey unavailable', `${accel} is invalid or used by another app. Use the tray icon to open Promptling.`);
  }
  return ok;
}

// Only one pet at a time: a second launch focuses the first. --remove-hooks is for the M3 uninstaller: it removes our hooks
// and never opens a window (exit code 0); a running instance is told through the lock's additionalData to turn the setting off.
const removeHooksOnly = process.argv.includes('--remove-hooks');
if (removeHooksOnly) {
  const r = removeHooks(claudeConfigDir());
  logHooks(
    r.ok
      ? r.changed
        ? 'removed the hooks (--remove-hooks)'
        : 'no hooks to remove (--remove-hooks)'
      : `--remove-hooks could not change Claude Code settings.json (${r.reason}${r.code ? ' ' + r.code : ''})`,
  );
}
if (!app.requestSingleInstanceLock(removeHooksOnly ? { removeHooks: true } : undefined)) {
  app.quit();
} else if (removeHooksOnly) {
  saveSettings({ hooks: { ...hooksNow(), enabled: false } });
  app.quit();
} else {
  // The second instance already removed the entries; this turns the setting off and stops the listener.
  app.on('second-instance', (_e, _argv, _cwd, data: unknown) => {
    if (data && typeof data === 'object' && (data as { removeHooks?: unknown }).removeHooks === true) void setFollowSessions(false);
    else showWindow();
  });
  app.whenReady().then(() => {
    const claude = claudePath();
    if (!claude) console.log('Claude Code: not installed');
    else {
      void readVersion(claude).then((v) => console.log(`Claude Code: ${claude} (${v ?? 'unknown version'})`));
    }
    chats = loadChats();
    enabledServers(); // so the tray and the indicator list the mcp.json servers before the first message
    // Without the pipe every approval request is denied (the server cannot reach main), so nothing hangs.
    approvalPipe.listen().catch((err) => console.error('Could not open the approval pipe:', err));
    // The renderer is untrusted input: check types and cap sizes before storing.
    ipcMain.on('chat:message', (_e, id: unknown, text: unknown, retry: unknown) => {
      if (!isChatId(id) || typeof text !== 'string') return;
      showChat(id);
      if (text.length > MAX_MESSAGE_LENGTH) {
        // The renderer is already waiting on a reply; without this it would stay on Stop forever.
        const error: ReplyError = { case: 'unknown', message: `Message too long (max ${MAX_MESSAGE_LENGTH.toLocaleString('en-US')} characters).` };
        win?.webContents.send('reply:error', error);
        mood.event('error');
        return;
      }
      if (inflight) return; // one reply at a time; the renderer swaps Send for Stop
      const now = Date.now();
      chats = upsert(chats, id, text, now);
      saveChats(chats);
      if (retry !== true) appendMessage(id, { role: 'user', text, at: now }); // a Retry's message is already stored
      refreshTray();
      running = runReply(id, text);
    });
    ipcMain.on('clipboard:write', (_e, text: unknown) => {
      if (typeof text === 'string' && text.length <= 1_000_000) clipboard.writeText(text);
    });
    // The box may switch a known tool or connector on or off, pick a connector's approval ('auto' only after main's own
    // dialog), reload the connectors and ask again in this chat; anything else, or from another window, is ignored.
    ipcMain.on('tools:set', (e, key: unknown, on: unknown) => {
      if (!win || e.sender !== win.webContents || typeof on !== 'boolean') return;
      if (TOOL_KEYS.includes(key as ToolKey)) setTool(key, on);
      else if (isConnector(key)) setConnector(key, on);
    });
    ipcMain.on('tools:approval', (e, name: unknown, m: unknown) => {
      if (win && e.sender === win.webContents) void askConnectorApproval(name, m);
    });
    ipcMain.on('tools:action', (e, id: unknown) => {
      if (!win || e.sender !== win.webContents) return;
      if (id === 'reload') reloadConnectors();
      else if (id === 'reset-chat') resetChatApprovals();
    });
    ipcMain.on('chat:stop', () => inflight?.abort());
    ipcMain.on('chat:new', () => showChat(undefined)); // the box started a new chat (no message yet)
    // Only the box may answer, and only the card it is showing (checked in Approvals.answer).
    ipcMain.on('approval:answer', (e, card: unknown, answer: unknown) => {
      if (win && e.sender === win.webContents && approvals.answer(card, answer)) pushToolsState(); // it may be an Allow for this chat
    });
    ipcMain.on('chat:open', (_e, id: unknown) => {
      if (isChatId(id)) void openChat(id);
    });
    ipcMain.on('chat:rename', (_e, id: unknown, title: unknown) => {
      if (!isChatId(id) || typeof title !== 'string') return;
      chats = rename(chats, id, title);
      saveChats(chats);
      refreshTray();
    });
    ipcMain.on('chat:delete', (_e, id: unknown) => {
      if (isChatId(id)) void deleteChat(id);
    });
    // Compact box: the renderer reports its mode and wanted height, and where the mouse is; main sizes and moves the window.
    ipcMain.handle('ui:compact', () => compact);
    const fromBox = (e: Electron.IpcMainEvent) => compact && !!win && e.sender === win.webContents;
    ipcMain.on('box:fit', (e, m: unknown, height: unknown) => {
      if (!fromBox(e) || !MODES.includes(m as Mode) || typeof height !== 'number' || !Number.isFinite(height)) return;
      mode = m as Mode;
      drawnHeight = Math.min(Math.max(Math.round(height), BAR_HEIGHT), maxDrawnHeight(mode));
      const changed = placeBox();
      placePet(changed);
      seenCheck();
      if (firstFit) {
        firstFit = false;
        if (layout) win!.webContents.send('box:layout', layout); // right before the first show
        win!.show();
      }
    });
    ipcMain.on('alert:click', (e) => {
      if (!win || e.sender !== win.webContents) return;
      // The bell was stale (its alert expired or moved): redraw it.
      if (targetOf(alerts.current()) !== 'bell') return alertsChanged();
      openAlert();
    });
    // The strip's Dismiss. n is the raise counter of the alert it showed: a newer one must not be dropped unseen, and an
    // approval only goes when its card is answered.
    ipcMain.on('alert:dismiss', (e, n: unknown) => {
      if (!win || e.sender !== win.webContents) return;
      const a = alerts.current();
      if (!a || n !== a.n || a.source === 'approval' || targetOf(a) !== 'bell') return alertsChanged();
      dropAlert(a);
    });
    ipcMain.on('box:mouse', (e, inside: unknown) => {
      if (fromBox(e) && typeof inside === 'boolean') win!.setIgnoreMouseEvents(!inside, { forward: true });
    });
    // Dragged in JS, not with -webkit-app-region: Windows sends no mouse events over a drag region,
    // so the renderer could never tell main to stop ignoring clicks there.
    ipcMain.on('box:drag', (e, phase: unknown) => {
      if (fromBox(e)) dragBox(phase);
    });
    // The renderer reports the drawn part's rect (window pixels); everything else in the window takes no clicks, even if the
    // renderer freezes. A bad value is ignored (the last shape stays).
    ipcMain.on('box:shape', (e, rect: unknown) => {
      const r = asRect(rect);
      if (fromBox(e) && r) setBoxShape(shapeRect(r, MARGIN, COMPACT_SIZE));
    });
    // Windows moves the box off a removed monitor by itself, and a resolution or scale change moves the work area: place it
    // again at once, from where the window really is, so the next drag or placement starts from the truth. The anchor stays
    // as the user left it, so the pill comes back when the monitor does.
    const onDisplays = () => {
      if (!compact || !win) return;
      boxRect = win.getBounds();
      if (placeBox()) placePet(true);
    };
    screen.on('display-removed', onDisplays);
    screen.on('display-added', onDisplays);
    screen.on('display-metrics-changed', onDisplays);
    ipcMain.handle('chat:load', (_e, id: unknown) => (isChatId(id) ? loadMessages(id) : []));
    ipcMain.handle('chats:list', async (_e, query: unknown) => {
      const q = typeof query === 'string' ? query.slice(0, 200) : '';
      const all = recent(chats, Infinity);
      // shortcut: reads every chat file on each search; keep messages in memory if the list gets slow
      const hits = q.trim() ? (await Promise.all(all.map(async (c) => matches(c, await readMessages(c.id), q)))).flatMap((ok, i) => (ok ? [all[i]] : [])) : all;
      return hits.map(({ id, title, updatedAt, preview }) => ({ id, title, updatedAt, ...(preview ? { preview } : {}) }));
    });
    createWindow();
    // After the box has loaded, so it is always the first window (e2e's firstWindow relies on it).
    ensurePetsDir();
    petScan = scanPets();
    petSetting = petSettings(loadSettings());
    showChosenPet();
    win?.on('session-end', removeHooksOnExit); // Windows shutdown and logout skip before-quit
    win?.webContents.on('did-finish-load', pushToolsState);
    win?.webContents.on('did-finish-load', alertsChanged);
    const petEvents = {
      change: () => {
        if (!isQuitting) alertsChanged();
      },
      click: () => {
        if (targetOf(alerts.current()) === 'pet') openAlert(); // with no alert on the pet a click does nothing
      },
    };
    win?.webContents.once('did-finish-load', () => win && createPet(win, shownPet, petSettings(loadSettings()).enabled, (p) =>void installPetFromZip(p), (phase) => compact && dragBox(phase), !compact, petEvents));
    initPicker({ list: pickerItems, choose: choosePetById, done: keepChosenPet, closed: dropPetPreview, install: () => void installPetDialog(), drop: (p) => void installPetFromZip(p) });
    // Before the tray, so a tray that fails to load can't leave the listener off; notify() keeps a balloon until the tray exists.
    repairHooks();
    void applyHookSettings();
    armSnooze();
    createTray({
      toggle: toggleWindow,
      isVisible: () => !!win?.isVisible(),
      isThinking: () => !!inflight,
      // Switching chats ends the running reply so it cannot stream into the wrong chat.
      // Waits for the reply to end, as openChat does: until then main would drop a message sent from the new chat.
      newChat: async () => {
        inflight?.abort();
        await running;
        mood.event('stop');
        showChat(undefined);
        showAndSend('chat:new');
      },
      recent: () => recent(chats),
      openChat: (id) => void openChat(id),
      choosePet: openPicker,
      installPet: () => void installPetDialog(),
      refreshPets,
      isPetHidden: () => !petSetting.enabled,
      togglePetHidden,
      toolsMenu: () => toolsMenu(toolsMenuState()),
      onToolsAction,
      followSessions: () => {
        const on = hooksNow().enabled;
        return { on, line: hookStatusLine(hookListener.status(), on), sessions: on ? sessionLines(outside.sessions()) : [] };
      },
      toggleFollowSessions: () => void toggleFollowSessions(),
      alerts: () => {
        const a = alertSettings(loadSettings());
        return { level: a.level, ...(isSnoozed(a.snoozeUntil, Date.now()) ? { snoozedUntil: a.snoozeUntil } : {}) };
      },
      setAlertLevel,
      snoozeAlerts,
    });
    // The claude.ai connectors, so they can be turned off before the first message (which would carry their tools).
    void readClaudeAiList().then(() => {
      refreshTray();
      pushToolsState();
    });
    const { hotkey: saved } = loadSettings();
    registerHotkey(typeof saved === 'string' && saved ? saved : DEFAULT_HOTKEY);
  });
  // Covers every quit path (tray menu, Windows shutdown), not just our own menu item. A running reply is stopped first
  // (its claude process tree killed, so none outlives the app) and waited for, at most 3 s, so what it streamed is
  // saved as on Stop; then the quit goes on.
  let stopping = false;
  app.on('before-quit', (e) => {
    isQuitting = true;
    if (inflight && !stopping) {
      e.preventDefault();
      stopping = true;
      inflight.abort();
      void Promise.race([running, new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
      return;
    }
    inflight?.abort();
    approvalPipe.dispose();
    removeHooksOnExit();
    void hookListener.close();
    destroyTray();
  });
  // Ctrl+C in the terminal or a closed console (npm run dev): quit the normal way. Without this Electron exits at once,
  // the claude process keeps running and holds the profile, and the next launch is refused until it ends.
  // The tree is killed right away (sync), before anything else can end the process.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(sig, () => {
      inflight?.abort();
      app.quit();
    });
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
