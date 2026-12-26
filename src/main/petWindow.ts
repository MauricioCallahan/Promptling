import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import { petPosition, roomForPet } from './bounds';
import { COLUMNS, holdDurations, playableRow, ROWS, sheetUrl, type Pet } from './petFormat';

export const PET_SIZE = { width: 96, height: 104 }; // half a 192x208 sprite frame; a size setting comes in v0.2

// Module-level, like the tray, so main only has to call createPet once.
let pet: BrowserWindow | null = null;
let sprite: Pet | undefined;
let shown = true; // pet.enabled: "Hide pet" in the tray turns it off
let owner: BrowserWindow | null = null; // the chat box the pet stands on
let ready = false; // the pet page has loaded and can take a sheet
let top = 0; // where the drawn part starts inside the box window (compact: from surfaceRect; otherwise the box fills it)
let cx: number | undefined; // the drawn part's middle inside the box window; undefined = the window's middle
let moveTimer: ReturnType<typeof setTimeout> | undefined;
let current = 0; // the row the pet state wants (see STATE_ROW)
let holding = false; // that row is held for an alert, so it keeps repeating

function place(box: BrowserWindow): void {
  const b = box.getBounds();
  // Compact: the screen the drawn part is on, not the one holding most of the (mostly empty) window.
  const display = cx === undefined ? screen.getDisplayMatching(b) : screen.getDisplayNearestPoint({ x: Math.round(b.x + cx), y: Math.round(b.y + top) });
  pet?.setBounds({ ...petPosition(b, PET_SIZE, display.workArea, top, cx), ...PET_SIZE });
}

// Moves the pet to stand on a new drawn top and middle, at once or after delayMs (a bar still shrinking); a newer call cancels a pending one.
export function setPetTop(t: number, middle: number, delayMs = 0): void {
  clearTimeout(moveTimer);
  const go = () => {
    top = t;
    cx = middle;
    if (owner) place(owner);
  };
  if (delayMs > 0) moveTimer = setTimeout(go, delayMs);
  else go();
}

// Compact off only (the compact window keeps its place, placeBox() counts the pet). Only once a drag or resize ends: moving the box inside Windows' drag loop makes it jitter.
// Runs before main's debounced save, so the saved spot is the snapped one.
function makeRoom(box: BrowserWindow): void {
  const b = box.getBounds();
  const r = roomForPet(b, PET_SIZE.height, screen.getDisplayMatching(b).workArea);
  if (r.y !== b.y) box.setBounds(r);
}

// A window of its own: the box would have to be transparent to hold the pet, and Windows can't resize transparent windows.
// shortcut: the whole 96x104 rectangle takes clicks, even transparent pixels; add setIgnoreMouseEvents hit-testing if it gets in the way
// Without a valid pet the window keeps the placeholder picture. A disabled pet's window exists but stays hidden.
// on.change: the pet appeared, disappeared, loaded or broke, so main has to route its alert again. on.click: a press on
// the pet that did not drag.
export function createPet(box: BrowserWindow, chosen: Pet | undefined, enabled: boolean, onDrop: (zipPath: string) => void, onDrag: (phase: unknown) => void, makesRoom: boolean, on: { change: () => void; click: () => void }): void {
  sprite = chosen;
  shown = enabled;
  owner = box;
  pet = new BrowserWindow({
    ...PET_SIZE,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false, // dragging the pet must leave the focus in the chat input
    webPreferences: {
      preload: path.join(__dirname, '../preload/petPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  pet.loadFile(path.join(__dirname, '../renderer/pet.html'));
  pet.webContents.on('will-navigate', (e) => e.preventDefault()); // a file dropped on the pet must not replace its page
  pet.webContents.once('did-finish-load', () => {
    ready = true;
    setPet(sprite);
    on.change();
  });
  pet.webContents.on('render-process-gone', () => {
    ready = false;
    on.change();
  });
  pet.on('show', () => on.change());
  pet.on('hide', () => on.change());
  if (makesRoom) makeRoom(box); // a saved spot from before the pet existed may be too high
  place(box);
  box.on('move', () => place(box));
  box.on('resize', () => place(box));
  if (makesRoom) {
    box.on('moved', () => makeRoom(box));
    box.on('resized', () => makeRoom(box));
  }
  // The pet is shown and hidden with the box (Show/Hide, hotkey, ×), and never on its own.
  box.on('show', () => {
    place(box);
    if (shown) pet?.showInactive();
  });
  box.on('hide', () => pet?.hide());
  // A delayed move (setPetTop) must not reach a box that is gone: quitting within 250ms of a collapse crashed.
  box.on('closed', () => {
    clearTimeout(moveTimer);
    owner = null;
  });
  // Quit closes every window by itself, the pet included; this only drops the dead reference.
  pet.on('closed', () => (pet = null));
  pet.once('ready-to-show', () => {
    if (shown && box.isVisible()) pet?.showInactive();
  });
  // Holding the pet drags the box it stands on (compact mode); place() then moves the pet with it.
  ipcMain.on('pet:drag', (e, phase: unknown) => {
    if (e.sender === pet?.webContents) onDrag(phase);
  });
  ipcMain.on('pet:click', (e) => {
    if (e.sender === pet?.webContents) on.click();
  });
  // A pet zip dropped on the pet; the window stays unfocusable.
  ipcMain.on('pet:drop', (e, zipPath: unknown) => {
    if (e.sender === pet?.webContents && typeof zipPath === 'string' && zipPath) onDrop(zipPath);
  });
}

// Swaps the sheet and replays the current state on it; before the page has loaded, its load handler does it.
export function setPet(p: Pet | undefined): void {
  sprite = p;
  if (!p || !pet || !ready) return;
  pet.webContents.send('pet:sheet', { url: sheetUrl(p), columns: COLUMNS, rows: p.rows });
  playRow(current, holding);
}

// The pet still only shows while the box does.
export function setPetEnabled(on: boolean): void {
  shown = on;
  if (on && owner?.isVisible()) {
    place(owner);
    pet?.showInactive();
  } else pet?.hide();
}

// Whether the pet can act out a row right now: on screen, its page loaded, and a sheet that has the row (not idle instead).
export function petCanShow(row: number): boolean {
  return !!pet && ready && !!sprite && pet.isVisible() && playableRow(row, sprite.rows) === row;
}

// Plays one row of the sheet (0 = idle, see ROWS); a row the sheet doesn't have plays idle instead.
// Kept even with no pet yet, so the state shows once the page loads or the pet is swapped. With hold, a row that plays
// once (waving, failed) repeats after a rest.
export function playRow(row: number, hold = false): void {
  current = row;
  holding = hold;
  if (!sprite || !pet || !ready) return;
  const r = playableRow(row, sprite.rows);
  const { durations, loop } = ROWS[r];
  const repeat = hold && !loop;
  pet.webContents.send('pet:play', { row: r, durations: repeat ? holdDurations(durations) : durations, loop: loop || repeat });
}
