# Milestone 1: the chat box shell

Goal: a minimal always-on-top chat box you can summon with a hotkey and control from a "Chats" tray icon. No Claude connection yet (that is Milestone 2): the shell uses placeholder data.

Task IDs follow `M1-<bullet>.<task>`. One commit per task. Run /ponytail-review once after each bullet (see CLAUDE.md).

**Done when** the app starts into the tray, Ctrl+, opens a draggable always-on-top box, a fake send shows the thinking indicator, New chat and Recent chats work from the tray, the box reopens where you left it, and Quit fully exits.

---

## Bullet 1: minimal always-on-top chat box ✅

- [x] **M1-1.1 Scaffold.** Electron + TypeScript with main, preload and renderer; `npm run dev` opens a window.
- [x] **M1-1.2 Chat box window.** Frameless, always on top, fixed small size, `contextIsolation` on, no `nodeIntegration`.
- [x] **M1-1.3 Minimal chat UI.** Message list, multi-line input (Enter sends, Shift+Enter new line), local echo.
- [x] **M1-1.4 Draggable header.** Header with `-webkit-app-region: drag`, controls `no-drag`, × button.
- [x] **M1-1.5 Remember position.** Save position on move to settings in `userData`, restore on launch, clamp to a visible display. Position only, not size.

## Bullet 2: "Chats" tray icon

- [x] **M1-2.1 Tray icon.** Create a `Tray` with an `.ico` asset and tooltip "Chats"; keep a module-level reference so it is not garbage-collected. Replace the current quit-on-close shortcut: closing the window (×) now hides it.
  _Done when:_ the icon appears in the notification area and × hides the box while the app keeps running.
- [x] **M1-2.2 Show/Hide.** Menu item plus tray left-click, both calling one shared `toggleWindow()` (reused by the hotkey in Bullet 3). The label reflects the current state.
  _Done when:_ left-click and the menu item both toggle the box.
- [x] **M1-2.3 New chat.** Menu item that shows the window and sends `chat:new` over IPC; the renderer clears the message list and focuses the input. Session ids are wired in M2.
  _Done when:_ New chat empties the box from any state.
- [x] **M1-2.4 Recent chats.** A stub chat index (`chats.json` in `userData`: id, title, updatedAt). Each sent message updates the current chat's entry (title = first message, truncated). A submenu lists the 10 most recent; empty state is a disabled "No recent chats". Clicking sends `chat:open` with the id. Rebuild the menu with `Menu.buildFromTemplate` whenever the index changes.
  _Done when:_ two chats survive a restart and you can switch between them from the tray.
- [x] **M1-2.5 Quit and single instance.** Quit sets an `isQuitting` flag and calls `app.quit()`; destroy the tray and unregister shortcuts on `before-quit`. Use `app.requestSingleInstanceLock()` so a second launch only shows the existing window.
  _Done when:_ Quit fully exits, and launching twice does not open a second app.

## Bullet 3: global hotkey Ctrl+,

- [x] **M1-3.1 Register the shortcut.** `globalShortcut.register('CommandOrControl+,', ...)` after `app.whenReady()`; unregister on `will-quit`.
  _Done when:_ Ctrl+, fires from any app.
- [x] **M1-3.2 Wire to toggle.** Call the shared `toggleWindow()` from M1-2.2. If the box is visible but not focused, bring it forward instead of hiding it.
  _Done when:_ Ctrl+, shows, hides and brings the box forward correctly.
- [x] **M1-3.3 Focus on show.** On show: `show()`, `focus()`, then focus the input over IPC. On hide, focus returns to the previous app. Windows may need `setAlwaysOnTop(true, 'screen-saver')` to reliably take focus.
  _Done when:_ after Ctrl+, you can type immediately.
- [x] **M1-3.4 Handle registration failure.** `register()` returns false if another app holds the key: log it and show a tray balloon so you are not silently stuck. The tray keeps working.
  _Done when:_ with another app holding Ctrl+,, a clear message appears.
- [x] **M1-3.5 Hotkey in settings.** Store the accelerator in the existing settings (default `CommandOrControl+,`) with a re-register helper, so the v0.2 settings panel only changes the value. Note which apps lose their own Ctrl+, in README "Known issues".
  _Done when:_ editing the value in settings and restarting uses the new key.

## Bullet 4: "thinking…" indicator

- [x] **M1-4.1 State model.** Renderer state `idle | thinking | error`; UI renders from state; a `setState()` helper. The indicator is a plain "thinking…" text line below the messages (no animation or theming; styling comes later).
  _Done when:_ the indicator shows only in `thinking`.
- [x] **M1-4.2 IPC contract.** Typed preload channels `reply:start`, `reply:chunk`, `reply:end`, `reply:error`, so the M2 bridge can drive the UI without UI changes.
  _Done when:_ the channels are typed and the renderer reacts to them.
- [x] **M1-4.3 Fake bridge.** A `FakeBridge` in main with the interface the real bridge will use (`send(chatId, text)` → streamed chunks): waits 1–3 s, then echoes. Supports cancel with an `AbortController`; while thinking, Send becomes Stop.
  _Done when:_ a send shows the indicator, then the echo; Stop cancels it and keeps your message.
- [x] **M1-4.4 Accessibility and edge cases.** `role="status"` / `aria-live="polite"` on the indicator; Send disabled while thinking; thinking always clears on error or New chat. While hidden and thinking, the tray tooltip reads "Chats: thinking…".
  _Done when:_ New chat or an error mid-reply leaves the box idle, and the tray tooltip updates.
