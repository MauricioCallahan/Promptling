import { app, Menu, Tray } from 'electron';
import path from 'node:path';
import type { Chat } from './chats';
import type { AlertLevel } from './settings';
import type { ToolsMenuItem } from './toolsMenu';

export interface TrayActions {
  toggle(): void;
  isVisible(): boolean;
  isThinking(): boolean;
  newChat(): void;
  recent(): Chat[];
  openChat(id: string): void;
  choosePet(): void;
  installPet(): void;
  isPetHidden(): boolean;
  isCompanionOn(): boolean;
  toggleCompanion(): void;
  togglePetHidden(): void;
  refreshPets(): void;
  toolsMenu(): ToolsMenuItem[];
  onToolsAction(id: string): void;
  followSessions(): { on: boolean; line?: string; sessions?: string[] };
  toggleFollowSessions(): void;
  alerts(): { level: AlertLevel; snoozedUntil?: number };
  setAlertLevel(level: AlertLevel): void;
  snoozeAlerts(on: boolean): void;
}

// Module-level so the Tray is not garbage-collected (the icon would vanish).
let tray: Tray | null = null;
let actions: TrayActions;

// The plain-data submenu from toolsMenu.ts as a real one; every item with an action id calls main.
const toTemplate = (items: ToolsMenuItem[]): Electron.MenuItemConstructorOptions[] =>
  items.map(({ action, submenu, ...item }) => ({
    ...item,
    ...(submenu ? { submenu: toTemplate(submenu) } : {}),
    ...(action ? { click: () => actions.onToolsAction(action) } : {}),
  }));

// Rebuild whenever state the menu shows changes (window visibility, chat list).
export function refreshTray(): void {
  if (!actions) return; // the hooks listener can report before the tray exists
  const chats = actions.recent();
  const follow = actions.followSessions();
  const al = actions.alerts();
  const levels: [string, AlertLevel][] = [['All alerts', 'all'], ['Only when Claude needs me', 'needs-you'], ['Off', 'off']];
  // Hidden while a reply is running: the tooltip is the only sign that something is happening.
  tray?.setToolTip(actions.isThinking() && !actions.isVisible() ? 'Chats: thinking…' : al.snoozedUntil ? 'Chats: alerts snoozed' : 'Chats');
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: actions.isVisible() ? 'Hide' : 'Show', click: actions.toggle },
      { label: 'New chat', click: actions.newChat },
      {
        label: 'Recent chats',
        submenu: chats.length
          ? chats.map((c) => ({
              // '&' marks an accelerator in Windows menus; double it to show a literal one.
              label: c.title.replace(/&/g, '&&'),
              click: () => actions.openChat(c.id),
            }))
          : [{ label: 'No recent chats', enabled: false }],
      },
      // One switch for the pet and the alerts together; Pet → Hide pet and Alerts below stay their own toggles.
      { label: 'Companion (pet and alerts)', type: 'checkbox', checked: actions.isCompanionOn(), click: actions.toggleCompanion },
      {
        label: 'Pet',
        submenu: [
          { label: 'Choose pet…', click: actions.choosePet },
          { label: 'Install pet from zip…', click: actions.installPet },
          { label: 'Hide pet', type: 'checkbox', checked: actions.isPetHidden(), click: actions.togglePetHidden },
          { type: 'separator' },
          { label: 'Refresh pets', click: actions.refreshPets },
        ],
      },
      { label: 'Tools and connectors', submenu: toTemplate(actions.toolsMenu()) },
      { label: 'Follow Claude Code sessions', type: 'checkbox', checked: follow.on, click: actions.toggleFollowSessions },
      ...(follow.line ? [{ label: follow.line, enabled: false }] : []),
      ...(follow.sessions ?? []).map((s) => ({ label: s.replace(/&/g, '&&'), enabled: false })),
      {
        label: 'Alerts',
        submenu: [
          ...levels.map(([label, level]) => ({ label, type: 'radio' as const, checked: al.level === level, click: () => actions.setAlertLevel(level) })),
          { type: 'separator' as const },
          al.snoozedUntil
            ? { label: `Resume alerts (snoozed until ${new Date(al.snoozedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`, click: () => actions.snoozeAlerts(false) }
            : { label: 'Snooze 1 hour', click: () => actions.snoozeAlerts(true) },
        ],
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
}

// A balloon raised before the tray exists (startup hooks repair) is kept and shown once the tray is up.
let pending: { title: string; content: string } | undefined;
export function notify(title: string, content: string): void {
  if (tray) tray.displayBalloon({ title, content });
  else pending = { title, content };
}

// Without this the icon can linger in the notification area after exit.
export function destroyTray(): void {
  tray?.destroy();
  tray = null;
}

// The tray menu under the cursor (Windows and macOS; a no-op where there is no tray).
export function popUpTray(): void {
  tray?.popUpContextMenu();
}

export function createTray(a: TrayActions): void {
  actions = a;
  tray = new Tray(path.join(__dirname, '../../assets/tray.ico'));
  tray.on('click', a.toggle);
  refreshTray();
  if (pending) {
    tray.displayBalloon(pending);
    pending = undefined;
  }
}
