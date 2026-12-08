# M2.5-6 plan: compact pet bar that grows into the chat

Branch: `m2.5-6-compact-bar` from an up-to-date `development` (pull first: M2.5-5, PR #15, is merged on GitHub). Tasks and "done when" checks are in `docs/milestones/milestone-2.5.md` (Bullet 6); this file is the how.

**Goal:** with `ui.compact` on (the default), the chat box opens as a small bar under the pet, morphs into a one-line input on New chat (the pill stretches sideways around its center, no jump), and grows upward into the full chat as the conversation gets longer, without the input bar ever moving on screen.

**Look:** the Figma file "ClaudePet-ChatBars". Each task reads its frame for colours, radii, shadow and icons:
- Collapsed pill (6.1): https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=12-2
- Input bar, compose (6.2): https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=4-2
- Chat mode draft, the drawn box above the bar (6.3): https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=26-2. It is a draft: where it differs from the sizes and behaviour in the bullet, the bullet wins.
- The "Pill to chat bar" prototype flow for the morph (decision 7).

## Design decisions (apply to every task)

1. **One window, transparent in compact mode.** The box stays the one `BrowserWindow` from `main.ts`. With `ui.compact` on it is created `transparent: true`, `backgroundColor: '#00000000'`, `hasShadow: false`, `resizable: false`, and the bar, its rounded corners and its shadow are drawn in CSS (this is how the Codex pet does it: one transparent overlay, everything animated inside it). The old reason against transparency (`petWindow.ts`: Windows can't *user*-resize transparent windows) doesn't apply, because compact windows aren't user-resizable; main still resizes them with `setBounds`, which 6.1's spike confirms. The non-compact box stays opaque with its current options.
2. **The renderer owns the mode, main owns the bounds.** The renderer has `mode: 'collapsed' | 'compose' | 'chat'` (drawn from one value, like its existing `setState`), and sets `document.body.dataset.mode`. CSS hides, shows and animates parts per mode. On every mode or content-height change it sends `box:fit(mode, height)`. Collapsed and compose share one window size (decision 5), so the collapsed ↔ compose change is pure CSS and never calls `setBounds`; only `chat` changes the window. Main validates it (mode in the set, height a finite number), picks the width for that mode, clamps the height, and calls `setBounds`. The pet window already follows every `move`/`resize`, so it needs no change.
3. **The anchor is the bottom-center of the bar.** Main keeps `anchor = { cx, bottom }` (the drawn bar's bottom edge, not the window's: the window's bottom is `bottom + MARGIN`). Every size is computed from it: `x = cx - width/2`, `y = bottom + MARGIN - height`, then passed through the existing `roomForPet` so the pet stays on screen (that is the "grows downward" case: the window is pushed down only as far as needed, and shrinks if the screen is too short). The anchor changes only when the user drags (`moved`), never because of a clamp, so collapsing returns the bar to exactly where it was.
4. **Saved position stays compatible.** `settings.x/y` keeps meaning "top-left of the full 360x480 box". In compact mode, save `x = cx - 180, y = bottom - 480`, and load `anchor = { cx: x + 180, bottom: y + 480 }` after the existing `fitPosition`. Turning `ui.compact` on or off then keeps the input bar in the same place.
5. **Sizes** (constants in `main.ts`, next to `size`). Drawn sizes: collapsed pill `120 x 44`, compose bar `360 x 52`, chat `360 x` content, capped at `480` (the current box). Around the drawn bar the window keeps a transparent `MARGIN = 12` on every side for the CSS shadow; the top margin is also the 12px gap between pet and bar from the mockup. So the window is `384 x 76` in both collapsed and compose (the collapsed pill sits centered at the bottom of it), and `384 x (content + 24)` in chat, capped at `384 x 504`. Compact windows have no `minWidth`/`minHeight` (they would block the small bar).
6. **`ui.compact` is read once at startup**, like `hotkey`. Changing it needs a restart; the v0.2 settings panel can revisit this.
7. **The morph** (copy the Figma prototype; the numbers live as CSS variables at the top of `style.css`):
   - One `#bar` element is both the pill and the input bar. It is absolutely positioned at the bottom center of the window (`left: 50%; translateX(-50%); bottom: 12px`), so it grows sideways from its center and upward from its bottom edge, matching the anchor.
   - collapsed → compose: `#bar` goes from `120 x 44`, `border-radius: 22px` to `360 x 52`, `border-radius: 26px` with `transition: width, height, border-radius 250ms cubic-bezier(0.2, 0, 0, 1)`. The pill's buttons (`#new-chat`, `#view-chats` and the divider between them) fade out over the first 100ms (`opacity`, `visibility` delayed); the `+`, `#input` and `#send` fade in from 100ms to 250ms. Focus moves to `#input` on `transitionend` (or at once with reduced motion).
   - collapsed → chat (the pill's view-chats button): 225ms, same curve. Main first grows the window to the chat size with `setBounds` (the new area is transparent, so nothing shows yet), then `#bar` morphs from the pill to `360 x 52` while the pill's buttons fade out and the drawn box and messages fade in above it. Matches the 225ms Smart Animate in the Figma prototype.
   - compose → collapsed (Esc or a click outside, decision 9): the same transition reversed.
   - chat → collapsed (Esc or a click outside): messages fade out (150ms), main shrinks the window back to `384 x 76`, then `#bar` plays compose → collapsed. The chat stays loaded; the next New chat starts a fresh one, the next Recent chats reopen lands in it.
   - compose → chat: the window grows upward with `setBounds` (instant on Windows, it has no animated resize); new messages fade in over 150ms, so the jump reads as content appearing above a bar that stays put.
   - `@media (prefers-reduced-motion: reduce)`: no transitions, states switch at once (Codex does the same for its pet).
   - Only `transform`/`opacity` would be cheaper to animate, but width and border-radius on one small element are fine; check in 6.2 that it stays smooth on a 60Hz screen.
8. **Click-through for the empty parts.** The transparent margin, and the 132px on each side of the collapsed pill, must not swallow clicks meant for windows underneath. In collapsed and compose, main calls `box.setIgnoreMouseEvents(true, { forward: true })`; the renderer listens for `mouseenter`/`mouseleave` on `#bar` (forwarded mouse moves still reach it) and sends `box:mouse(inside)`, and main flips `setIgnoreMouseEvents(!inside, { forward: true })`. In chat mode the whole drawn box is interactive, so the renderer reports `inside` for the box rect instead of `#bar`. Lessons from Codex's Windows bugs (pet hovers but can't be clicked or dragged): use only this public API, never a private input-shape API; re-send the current `inside` after every mode change, drag end and `show`, so the state can't go stale; and keep `-webkit-app-region: drag` on `#bar` only.
9. **Click outside collapses.** In compose or chat, a click anywhere outside the drawn box (on the transparent margin, which passes the click through, or on any other window or the desktop) takes the box back to collapsed with the reverse morph, like Esc. Detect it as the box window losing focus: main listens to `box.on('blur')` and, in compact mode with the last `box:fit` mode not `collapsed`, sends `box:collapse`. Exceptions: no collapse while the window is being dragged (blur doesn't fire then, but check), while a native dialog the box opened is up, or when focus moved to the pet window (clicking the pet has its own action). Unsent input text is kept, so an accidental click-out loses nothing.
10. **Reuse, don't rewrite.** `#messages`, `#form`, `#input`, `#send`, `#thinking`, `#chats`, streaming, Markdown, copy buttons and Stop all stay as they are. Compact mode adds the pill's `#new-chat` and `#view-chats` buttons, one `+` button, and CSS for `body[data-mode]`. `#send` keeps its `Send`/`Stop` text (screen readers and every existing spec rely on it); CSS draws it as a round arrow.

## Tasks

### M2.5-6.1 Collapsed bar

Scope:
- `src/main/settings.ts`: `ui?: { compact?: unknown }` in `Settings`, and `uiSettings(s): { compact: boolean }` that falls back to `true` on a missing or bad value (same pattern as `petSettings`).
- `src/main/settings.test.ts`: default, `false` honored, bad value falls back.
- **Spike first (an hour, throwaway branch):** a transparent `384 x 76` window with a CSS pill, `setIgnoreMouseEvents(true, { forward: true })` + the `box:mouse` flip, and a button that calls `setBounds` to `384 x 300`. On Windows check: clicks pass through the empty area, the pill takes clicks, it drags, `setBounds` resizes it without leftovers, and the pet window still follows. If any of that fails, fall back to the opaque window and instant resizes (no morph) and tell me before going on.
- `src/main/main.ts`: read `uiSettings` in `createWindow`; in compact mode create the transparent window (decision 1) at `384 x 76` at the anchor (decisions 3-5), `resizable: false`. `ipcMain.on('box:mouse')` validates a boolean and calls `setIgnoreMouseEvents` (decision 8). `ipcMain.handle('ui:compact')` answers the renderer. `ipcMain.on('box:fit')` validates and resizes (only in compact mode; ignore it otherwise). The `moved` save converts the anchor (decision 4).
- `src/main/bounds.ts`: `compactBounds(anchor, size, petHeight, area): Rect` = centered rect from the anchor, then `roomForPet`.
- `src/main/bounds.test.ts`: centered on the anchor, grows upward, pushed down near the top so the pet fits, shrinks on a short screen, uses the anchor's display on a second monitor.
- `src/preload/preload.ts`: `isCompact(): Promise<boolean>`, `fitBox(mode, height)`, `setMouseInside(inside)`, and `onCollapse(cb)` (see 6.5).
- `src/renderer/index.html` + `renderer.ts`: wrap the bar parts in `#bar`; `#new-chat` button (pencil icon, `aria-label="New chat"`), a divider, and a `#view-chats` button (chats icon, `aria-label="View chats"`; wired in 6.3); `body.dataset.mode = 'collapsed'` when compact; `mouseenter`/`mouseleave` on `#bar` → `setMouseInside`.
- `src/renderer/style.css`: in compact mode `html, body` are `background: transparent` with no border. `#bar` is the `120 x 44` pill from decision 7 (mockup colors and shadow). `body[data-mode="collapsed"]` shows only the pill's buttons, hides `header`, `#messages`, `#chats`, `#thinking`, and the input parts of `#form` (`opacity: 0; visibility: hidden`, not `display: none`, so 6.2 can fade them). `#bar` is `-webkit-app-region: drag`, its buttons `no-drag`.
- **Every existing e2e spec** (`bridge`, `chat-only`, `chat-ui`, `chats`, `errors`, `pet`, `pet-format`, `pets`) writes `{ "ui": { "compact": false } }` into its profile's `settings.json` before launch, merged with the settings it already writes. Without this they break the moment the default flips.
- `README.md`: document `"ui": { "compact": false }` next to the `hotkey` note (docs/ is local-only, public settings go in the README).

Risk: `pet.spec` measures the pet against the box; it runs with compact off, so its numbers don't change.

Verify: `npm test`; `npm run e2e` (all old specs still green with compact off); by hand: the hotkey shows only the pet and the small pill, the pill drags, the pet follows, and clicks next to the pill reach the window underneath.

### M2.5-6.2 New chat input

Scope:
- `renderer.ts`: `#new-chat` click → `mode = 'compose'`, focus `#input`. Esc in `#input` (when the chat list is closed) → `mode = 'collapsed'`. In compose, `#input` is one row with the placeholder "Start new chat" (the renderer sets the placeholder on every mode change; chat mode uses "Reply…", see 6.3); Enter already sends. Add a `+` button (`aria-label="Chats"`) left of the input that calls the existing `showList(true)`; while the list is open the renderer sends `chat` mode at the max height so the list has room, and the list's own Esc goes back to compose (the existing `chatsPanel` keydown handler already closes the list; make sure Esc there does not also collapse).
- `main.ts`: extract the hotkey callback into an exported `onHotkey()` (so e2e can call it, like `togglePetHidden`). In compact mode, a hotkey press while the box is visible, focused and `collapsed` sends `chat:compose` instead of hiding. Main knows the mode from the last valid `box:fit`.
- `preload.ts`: `onCompose(cb)`.
- `style.css`: compose layout (`+`, input, round send arrow), focus rings kept, and the morph from decision 7: the transition on `#bar`, the staggered fades, and the `prefers-reduced-motion` override. No `setBounds` here: collapsed and compose are the same window size.
- `renderer.ts`: focus `#input` on `#bar`'s `transitionend` for `width` (or at once when `matchMedia('(prefers-reduced-motion: reduce)')` matches).

Verify: `npm test`; by hand: New chat stretches the pill into the input bar around its center with no jump and the cursor ends up in it, Esc shrinks it back the same way, the hotkey from the bar opens compose, and with Windows' "Show animations" off both switch at once.

### M2.5-6.3 Grow with the conversation

Scope:
- `renderer.ts`: sending from compose calls `resetChat(newId)` first (a new chat, no greeting bubble in compact mode, since it would make the box taller for nothing), then the existing send, and switches to `chat` mode. A `ResizeObserver` on `#messages` content (and on reply flushes) recomputes the wanted height and sends `box:fit` only when it changed. Measure the bottom of the last message (`offsetTop + offsetHeight`) plus the form and `#thinking`, not `messages.scrollHeight`, which never drops below the current box.
- `main.ts`: clamp the drawn height to `[52, 480]` and add the `2 * MARGIN` for the window; past the cap `#messages` scrolls with the existing `shouldStick` logic.
- `renderer.ts`: in chat mode `#input`'s placeholder is "Reply…" (the bullet's conversation state).
- `style.css`: in chat mode the drawn box (messages above `#bar`) is styled from the Chat mode draft frame (26-2), by default the same background, radius and shadow as the bar; new `.msg` elements fade in over 150ms (decision 7), off with reduced motion.
- `renderer.ts`: `#view-chats` click → `chat` mode with the 225ms morph (decision 7). It shows the current chat if one is loaded, otherwise the most recent saved chat; with no saved chats it opens the Chats list. Hotkey and Esc behave as in any chat.
- `style.css`: `body[data-mode="chat"]` shows `#messages`, `#thinking`, `#form`; header stays hidden (Esc and the hotkey replace × here; × stays in the non-compact box).

Risk: a `setBounds` per streamed frame. The renderer sends only on change and `flush` already runs once per frame, so at most one resize per frame; check it doesn't flicker.

Verify: `npm test`; by hand with the fake bridge: view chats from the pill morphs into the last chat, a short exchange gives a small window, `/long` stops at 480 and scrolls, and a streaming reply follows the bottom.

### M2.5-6.4 Pet and position

Scope:
- `main.ts` / `bounds.ts`: every `box:fit` goes through `compactBounds` from the anchor (decision 3). Dragging in any mode updates the anchor from the window's bottom-center on `moved`.
- `petWindow.ts`: `makeRoom` runs on `moved`/`resized` and would fight a programmatic resize. Confirm whether `setBounds` emits `resized` on Windows; if it does, skip `makeRoom` in compact mode (where `compactBounds` already applies `roomForPet`).
- `bounds.test.ts`: collapse after a pushed-down expansion returns to the anchor; anchor at the very top of a monitor keeps the pet visible in every mode.

Verify: `npm test`; by hand: expand and collapse at mid-screen and the input bar doesn't move; drag the bar to the top of a monitor, expand, and the pet stays visible; collapse and the bar is back where it was.

### M2.5-6.5 Behaviour and tests

Scope:
- `main.ts`: on the box's `show` event, send `box:collapse` before anything else, so hide → show reopens collapsed. `box.on('blur')` sends `box:collapse` in compose/chat mode, except when the newly focused window is the pet's (`BrowserWindow.getFocusedWindow()` after a tick) (decision 9). `showAndSend` sends `chat:open` / `chat:new` after `show()`, so a reopen from Recent chats lands in `chat` mode and the tray's New chat in `compose`.
- `renderer.ts`: `onCollapse` → `mode = 'collapsed'` (reverse morph from decision 7), keeping `chatId`, the messages and any unsent `#input` text. `onOpenChat` → `chat` mode (after the history renders, so the first `box:fit` has the right height). `onNewChat` → `compose`.
- New `e2e/compact.spec.ts` (fake bridge, compact on): collapsed (only the bar, small bounds) → New chat (input focused, width 360) → Esc → collapsed → New chat → send `hi` → `chat` mode with the reply, taller window, same bottom edge → `/long` caps at 480 and scrolls → Esc → collapsed at the same bottom-center → hide/show via `toggleWindow` → still collapsed → Recent chats reopen (`openChat`) → straight into `chat` mode → Esc → View chats on the pill → `chat` mode with the same chat. `onHotkey()` from collapsed opens compose. A run with the anchor at the top of the work area checks the pet stays on screen. The spec sets `prefers-reduced-motion: reduce` (`page.emulateMedia`) so it doesn't wait on animations, and checks that the window bounds are identical in collapsed and compose (the morph is CSS only). A blur step (focus another window from the test, e.g. a second `BrowserWindow`, or call the exported blur handler) from compose and from chat lands back in collapsed with the same bottom-center. It can't check that clicks pass through; that stays a by-hand check, along with clicking the desktop next to the box.

Risk: the IPC order between `box:collapse` and `chat:open` is assumed (one `webContents`, sent in order). The spec's reopen step is the check.

Verify: `npm test`, `npm run e2e`, and the bullet's "done when".

## After the bullet

`npm run e2e`, then `/ponytail-review` over `git diff development...HEAD`, then the review commit and the PR `M2.5-6: compact pet bar that grows into the chat`, per CLAUDE.md. This is the last 2.5 bullet, so then the `development` → `production` PR and tag.

## Not in this bullet

- Attachments behind `+` (v0.2 with image pasting).
- Changing `ui.compact` without a restart (v0.2 settings panel).
- User resizing of the compact window (its size follows the content).
- An animated window resize for compose → chat (Windows has none; a per-frame `setBounds` loop risks flicker).
