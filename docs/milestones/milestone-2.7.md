# Milestone 2.7: pet and chat visuals

TL;DR, another redesign, more function

Goal: make the compact pet feel like a pet, not a small chat app. When you send a prompt the input goes away and a small stage pill shows the working stages Claude goes through for the prompt (Reading your prompt, Thinking, a tool step from 2.6 like "Searching the web", Writing). When the reply ends, one "Finished" card shows only that reply, with a **Reply** button that continues the same chat. The whole conversation is only shown in **View chat**.

Scope (bullets 1 to 7): visuals and behaviour of the compact box (`ui.compact` on) and the pet only. No new Claude features. Bullets 8 to 15 widen this, see their section. The only bridge change is parsing the stage events Claude Code already streams (bullet 2). With `ui.compact` off the full box keeps working as today, and the existing e2e specs keep running with compact off.

Task IDs follow `M2.7-<bullet>.<task>`. One commit per task. Run the reviewer agent once after each bullet (see CLAUDE.md). Start after Milestone 2.6: the stage pill shows 2.6's tool steps (`toolLabel`, the `working` pet state and the tool events from M2.6-2).

Look: the animated draft at https://claude.ai/artifact/GBDnJ9t2yjNfGE1bHuF5HX (timings), the Figma page "Promptling · Chat bars v2" (board `75:118`, Clay row) for the pill, input bar and chat box, and the Figma section "M2.7 · Prompt flow (documentation)" in "ClaudePet-ChatBars" (colours, radii, type): https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=48-2.

The how is in `docs/milestones/m2.7/plan.md` (modes, morphs, sizes, palette, keys per mode, files per bullet). Read it before each bullet.

**Done when** in the compact box you can type a prompt, see the input turn into a stage pill that says Thinking and then Writing (and "Searching the web" when web search is on), with the pet on its thinking or working row and no speech bubble or text on the pet; see a "Finished" card with only that reply; press Reply, send a follow-up into the same chat and get a new Finished card with only the new reply; and open View chat to see both messages and both replies. The pet stands just above the drawn bar in every state, close but never overlapping it.

The flow (pet always centered on top, no bubble on the pet in any state):

```
compose              working                      finished                      view chat
  [pet]               [pet]                         [pet]                         [pet]
[ + Ask…    (↑) ]   [ ••• Thinking  ■ ]   [ ✓ Finished          2:41 PM ]   [ whole transcript ... ]
                                          [ the newest reply only        ]   [ + Reply…         (↑) ]
                                          [        View chat  [ Reply ]  ]
```

New modes in `renderer.ts` (today `collapsed | compose | chat`):

```
collapsed   the pill (unchanged)
compose     one-line input; "Start new chat" or, after Reply, "Reply…" in the same chat
working     the stage pill, from send until the reply ends, errors or is stopped
finished    the Finished card (also Stopped or an error)
chat        View chat: the full transcript, as today
```

Sizes (drawn, without the 12px window margin): stage pill `auto x 44`, between 160 and 260 wide, centered on the anchor; Finished card `360 x` content, capped at `220`, then the reply scrolls inside it; View chat capped at `400` (bullet 5). Working and compose share the `384 x 76` window, so the input → pill change is pure CSS, like collapsed ↔ compose in 2.5.

---

## Bullet 1: stage pill while Claude works

Sending no longer grows the box into the transcript. The input morphs into a small pill that names what Claude is doing, and the pet moves down to stand just above the bar. Branch: `m2.7-1-stage-pill`.

Plan: docs/milestones/m2.7/bullet-1-stage-pill.md

- [x] **M2.7-1.1 Working mode.** Add `working` to `Mode`. In compact mode, sending from compose (or from the Reply input, bullet 4) sets `working` instead of `chat`; the text streams into `#messages` as today but stays hidden. `#bar` morphs from the `360 x 52` input to the stage pill in 250ms (same curve as 2.5; instant with reduced motion), with the input fading out and the pill's dots and label fading in. `box:fit('working', 0)` keeps the `384 x 76` window, and main accepts the new mode. Click-through stays on, with `#bar` as the only hit area.
  _Done when:_ sending in the compact box shows the pill in the same spot as the input, the window does not grow, and clicks next to the pill reach the window underneath.
- [x] **M2.7-1.2 Stage label.** A pure `stage.ts` module in the renderer: `nextStage(stage, event)` with events `send`, `text`, `end`, `error`, `stop`, returning `Thinking` after send and `Writing` once text streams. Bullet 2 adds the other stages. Labels are plain text, never HTML. The "Still working, this one is taking a while…" text after `SLOW_MS` moves into the pill as "Still thinking…".
  _Done when:_ `stage.test.ts` covers send → Thinking → Writing → end, stop and error, and the slow text.
- [x] **M2.7-1.3 Stop and leaving the pill.** The pill has a small Stop button (a new `#stop` in the pill, drawn as a square, with the text `Stop` for screen readers and specs; `#send` keeps its Send/Stop as today). Stop ends the reply as today and, until the Finished card exists (bullet 3), the pill grows into the chat box with what was written so far. Esc or a click outside while working does nothing (the pill is already small); the hotkey hides the box and keeps the reply running, and showing it again reopens on the pill, or on the chat box if the reply ended while hidden (main sends `box:restore` on hide instead of always collapsing).
  _Done when:_ Stop during a long reply ends in the chat box with the partial text, and hide → show during a reply returns to the pill.
- [x] **M2.7-1.4 Pet without bubbles, closer to the bar.** The pet shows the stage only through its sprite rows: `thinking` (row 7) while Thinking and Writing, 2.6's `working` (row 1) while a tool runs, `replied` on Finished. No speech bubble, dots, `?` or text is drawn on or next to the pet in any mode; the stage lives only in the pill. The pill label is `aria-live="polite"` and announces only when the label changes. **New:** the pet stands just above the drawn bar instead of the window's top edge: its window's bottom goes on the top of what is drawn in each mode (`drawnTop(mode)` in `bounds.ts`: 20px into the window for the pill and the stage pill, 12px for the input and the taller modes), so only the sprite's own empty rows under its feet (about 12px for Pip, as in the v2 board) separate them, and it never overlaps the bar. It moves up at once and down only after the 250ms morph. Compact off is unchanged.
  _Done when:_ `petState` tests cover the stage → row mapping, the pet window has no text or bubble element in any mode, `bounds` tests cover `drawnTop`, and by hand the pet stands about 12px above the pill, the input and the stage pill without touching them.
- [x] **M2.7-1.5 Smoke test.** `e2e/stage-pill.spec.ts` with compact on and the fake bridge: sending `/slow` (add it to `FakeBridge`: wait, then stream text slowly) shows the pill with Thinking, then Writing, the window stays `384 x 76`, `#messages` is not visible, Stop ends in the chat box, and the pet's bottom is at the drawn top in each mode. `compact.spec.ts` is updated where sending now shows the pill first; the other specs still pass.
  _Done when:_ the spec passes and `npm run e2e` is green.

## Bullet 2: working stages

The pill walks through the stages Claude goes through for a prompt, from the events Claude Code already streams, so you can see where it is. Branch: `m2.7-2-stages`.

Plan: docs/milestones/m2.7/bullet-2-stages.md

Stages, in the order they usually come (any can repeat, a stage with no event is skipped):

```
Reading your prompt   from send until Claude Code's first event (process start, session resume)
Thinking              a thinking block is streaming, or nothing has been written yet
<tool label>          a tool is running, from 2.6's toolLabel ("Searching the web", "Reading example.com", "GitHub: list issues")
Writing               reply text is streaming
```

- [x] **M2.7-2.1 Stage events from the bridge.** Extend `parseLine` in `claudeBridge.ts` to also return `{ stage: 'started' }` for the first `system` init line and `{ stage: 'thinking' }` for a `thinking` content block (with partial messages on), next to 2.6's `tool` / `toolDone` events. They reach the renderer over a new `reply:stage` channel next to `reply:chunk` and `reply:tool` (update `FakeBridge`). Record real lines from Claude Code (a prompt that thinks, one that searches) as test fixtures.
  _Done when:_ `claudeBridge.test.ts` covers the init line, a thinking block, a thinking block followed by text, and an unknown line staying `null`.
- [x] **M2.7-2.2 Full stage list.** Extend `stage.ts` with `started`, `thinking`, `tool(name, input)` and `toolDone`: send → Reading your prompt, started or thinking → Thinking, tool → a short 2.6 `toolLabel` (a new `pill` field, without the query), toolDone → Thinking, text → Writing. A tool label is shortened to fit the 260px pill (ellipsis) and never rendered as HTML.
  _Done when:_ `stage.test.ts` covers send → Reading → Thinking → Searching the web → Thinking → Writing → end, a long label, and a label holding `<script>`.
- [x] **M2.7-2.3 No flicker.** A stage stays on screen at least 600ms before the next one replaces it (queue the newest, drop the ones in between), so a fast reply doesn't flash four labels; `end` waits for the current stage's 600ms too. Pure `createStageClock({ minMs, show, now })` so it is tested with a fake clock.
  _Done when:_ tests cover three stages in 100ms showing only the first and last, and an end right after send still showing Reading for 600ms.
- [x] **M2.7-2.4 Label and pill motion.** The new label slides up and the old one slides out (180ms); the pill's width follows the label (160 to 260 wide, 200ms, centered on the anchor). The pet follows the stage only through its rows: `thinking` (row 7) for Reading, Thinking and Writing, 2.6's `working` (row 1) for a tool. Instant with reduced motion. Copy the timings from the draft.
  _Done when:_ by hand the pill matches the draft, and with reduced motion the label swaps at once.
- [x] **M2.7-2.5 Smoke test.** Add `/stages` to `fake-claude.js` (prints init, a thinking block, a web-search tool start and result, then text, with short waits). `e2e/stages.spec.ts` checks the pill shows Reading your prompt, Thinking, Searching the web and Writing in that order, then the pill leaves `working`.
  _Done when:_ the spec passes.

## Bullet 3: Finished card with only the newest reply

The reply shows on its own, small. Older messages stay saved but are not shown here. Branch: `m2.7-visuals` (one branch for all of M2.7 since 2026-12-20).

Plan: docs/milestones/m2.7/bullet-3-finished-card.md

- [x] **M2.7-3.1 Finished mode.** Add `finished` to `Mode`. When a reply ends in compact mode, the pill morphs into a card (the `#bar` element grows to `360 x` content, 225ms) that shows only the last assistant message, rendered with the existing Markdown, link filter and code-block copy buttons (reuse, don't re-render differently). Your own prompt is not shown on the card. The card's View chat button opens today's chat mode (bullet 5 restyles it); Reply comes in bullet 4.
  _Done when:_ after a two-turn chat the card shows only the second reply, with working code-block copy buttons.
- [x] **M2.7-3.2 Card size.** `box:fit('finished', height)` sizes the window to the card: `360` wide, height from the content, capped at `220`, then the reply scrolls inside the card (reuse the auto-scroll decision in `scroll.ts`, starting at the top of the reply, not the bottom). The card grows upward from the anchor like chat mode, and `roomForPet` keeps the pet on screen.
  _Done when:_ a one-line reply gives a small card, a long reply stops at 220 and scrolls, and the input position on screen never moves.
- [x] **M2.7-3.3 Card header and states.** Header: "✓ Finished" and the time (local, short). Other endings use the same card: "Stopped" (bullet 1) and errors, which show the existing friendly error text from `errors.ts` with the existing Retry. No card is shown for an empty reply; it goes back to compose.
  _Done when:_ the `/fail`, `/limit` and `/signedout` fixtures each show their message on the card, and Retry still works.
- [x] **M2.7-3.4 Leaving the card.** Esc or a click outside collapses the card to the pill (the reverse morph); the card is kept, so the hotkey and the dot on the Chat history icon (bullet 5) bring back the same card until a new chat starts. New chat on the pill still starts a fresh chat. Hiding and showing reopens on the card.
  _Done when:_ Esc → pill → hotkey returns the same card, and New chat from there starts an empty compose.
- [x] **M2.7-3.5 Smoke test.** `e2e/finished-card.spec.ts`: send, wait for the card, check only the newest reply is visible and the card height is at most `220 + 24`; send a long `/long` reply (add it to the fixture) and check it scrolls; check Esc collapses and the hotkey brings the card back. Also update the compact specs that expected the chat box after a reply (`stage-pill`, `compact`, and the compact `ask()` helpers in `tool-activity` and `approvals`).
  _Done when:_ the spec passes.

## Bullet 4: Reply continues the same chat

Each Finished card has a Reply button, and the loop repeats in the same conversation. Branch: `m2.7-visuals`.

Plan: docs/milestones/m2.7/bullet-4-reply.md

- [x] **M2.7-4.1 Reply button.** The card footer has **View chat** and **Reply** (Reply is the primary button, mockup accent colour). Reply morphs the card back into the `360 x 52` input with the placeholder "Reply…" and focus in it. The chat id is kept, so this is not a new chat (unlike New chat on the pill, which still calls `resetChat`).
  _Done when:_ Reply shows the input with "Reply…" and the cursor in it, and the chat id is unchanged.
- [x] **M2.7-4.2 Send a reply.** Enter in the Reply input sends into the same Claude session (`--resume` with the kept session id, as chat mode does today) and goes to `working`, then `finished` with only the new reply. Your message and the reply are saved to the same chat file as usual.
  _Done when:_ two turns through Reply give one chat in the Chats list with all four messages, and the second reply knows the first ("what did I just ask?").
- [x] **M2.7-4.3 Esc from Reply.** Esc in the Reply input goes back to the card (not to the pill), keeping any text you typed; a second Esc collapses to the pill. A click outside collapses straight to the pill, also keeping the text.
  _Done when:_ type, Esc, Reply shows the typed text again; Esc twice ends on the pill.
- [x] **M2.7-4.4 Hotkey in the loop.** In compact mode, the hotkey on a visible, focused card opens Reply (like the hotkey opens compose on the collapsed pill in 2.5); on the Reply input it hides the box. The decision moves into a pure `hotkeyAction()` in a new `src/main/hotkey.ts` with `hotkey.test.ts` (`onHotkey()` itself has no unit test).
  _Done when:_ hotkey on the card opens Reply, and hotkey again hides the box.
- [x] **M2.7-4.5 Smoke test.** `e2e/reply-loop.spec.ts`: send, card, Reply, send, card; check the card shows only the second reply, the `/args` echo has `--resume` with the first session id, and the chat file holds both turns.
  _Done when:_ the spec passes.

## Bullet 5: View chat, All chats and a smaller chat bar

The full transcript lives only in View chat, the right button on the pill opens the list of all chats, and the pill, input bar and chat box take the look of the Figma v2 board (Clay). Starts after bullets 3 and 4. Branch: `m2.7-visuals`.

Plan: docs/milestones/m2.7/bullet-5-view-chat.md

- [x] **M2.7-5.1 View chat.** View chat on the card opens `chat` mode: the whole conversation, scrolled to the newest message, with v2's header row (status dot, chat title, All chats, Collapse) and the Reply input at the bottom. Sending from it stays in View chat and streams there, with a small stage line under the reply. Esc, Collapse or a click outside go back to the card if the chat has one, otherwise to the pill. Reopening from the tray's Recent chats also opens View chat. Nothing else in compact mode grows into the transcript.
  _Done when:_ a three-turn chat done through Reply never shows an older message until View chat, which shows all six; a reply sent in View chat streams there; and Esc returns to the newest card.
- [x] **M2.7-5.2 All chats list.** The right button on the pill (**All chats**) always opens a new `chats` mode (225ms morph): header "Chats" with New chat, search, chats grouped Today / Yesterday / Earlier with the title, one line of the last reply (stored as `preview` in `chats.json`, empty for old chats) and the time, the current chat highlighted, ✎ Rename and 🗑 Delete on hover, max 400 tall, and "No chats yet." with Start a chat when empty. Picking a chat opens it in View chat, whose All chats icon goes back to the list. Esc clears the search first, then collapses. `+` in the input keeps opening the list.
  _Done when:_ `chats` tests cover the preview and the day groups, and the chat from 5.1 is listed under Today, search finds it, picking it opens View chat, and All chats goes back.
- [x] **M2.7-5.3 Pill buttons and the reply-ready dot.** The pill takes v2's icons (pencil for New chat, a list icon for All chats) with a custom "All chats" tooltip. A small accent dot on All chats shows when a reply finished while the box was hidden or collapsed; clicking it then opens that Finished card instead of the list, and seeing the card clears the dot. The card footer and View chat header use the same labels ("View chat", "Reply", "New chat", "All chats", "Collapse"), with `aria-label`s.
  _Done when:_ a reply that ends while collapsed shows the dot, opening the card clears it, and without the dot the button opens the list.
- [x] **M2.7-5.4 Smaller sizes and the v2 bar.** View chat and the list capped at `400` instead of `480`, the card at `220`, in one per-mode constant in main with a matching one in the renderer (replacing `MAX_BOX`). The compact box takes the v2 Clay look: input placeholder "Ask Promptling…" (and "Reply…"), a "↵ send" hint, a 34px accent send button, message text 13px, View chat radius 26 with a 1px border, code blocks in the bubble colour. With `ui.compact` off nothing changes.
  _Done when:_ View chat stops growing at 400, the full box with compact off is still 360x480, `bounds` tests cover the caps, and the pill, bar and chat box match the v2 Clay row.
- [x] **M2.7-5.5 Smoke test.** `e2e/view-chat.spec.ts`: three turns through Reply, then View chat shows all of them and the window is at most `400 + 24` tall; Esc returns to the card; the right button opens the list with the chat under Today, and picking it opens View chat; a reply while collapsed shows the dot.
  _Done when:_ the spec passes, and a hand check with `npm run dev` matches the v2 board and the draft flow.

## Bullet 6: UI tweaks from the Dec 20 Figma draft

Five tweaks to the compact box from Mauricio's 2026-12-20 Figma draft: a pill that hugs its icons, a 25% narrower New chat bar without the "↵ send" hint and with a centred bold arrow, All chats opening with the New chat morph, and no ✎ pencil on the list's rows. With `ui.compact` off nothing changes. Branch: `m2.7-ui-tweaks` from `m2.7-visuals` (3b6461e), landing on `m2.7-visuals`.

Plan: docs/milestones/m2.7/bullet-6-ui-tweaks.md

- [x] **M2.7-6.1 Tighter collapsed pill.** The pill becomes about 83 x 40 (4px padding, 6px either side of the divider, radius 20) at the same bottom-center spot; the stage pill stays 44 tall; `drawnTop()` gives 24 for the pill so the pet stays just above it.
  _Done when:_ `bounds` tests give 24 collapsed and 20 working, and by hand the pill is 83 x 40 with the pet just above it.
- [x] **M2.7-6.2 Narrower New chat bar, no hint, centred arrow.** New chat and Reply open a 270 x 52 bar (the card, View chat and the list stay 360; the window stays 384 wide); the "↵ send" hint is gone; the send arrow is a drawn SVG, centred and bolder, with Stop still a square.
  _Done when:_ the compose bar is 270 x 52 in the 384 x 76 window, no hint shows, the arrow sits centred in the orange circle, and the full box's Send is unchanged.
- [x] **M2.7-6.3 All chats opens with the New chat morph.** The pill grows into the All chats list the way it grows into the input (225ms, icons fade out, the list fades in; instant with reduced motion), with the morph timing in a pure `morph.ts`.
  _Done when:_ `morph.test.ts` covers the timings, and by hand the pill grows into the list like New chat while `+` and View chat's All chats open it as before.
- [x] **M2.7-6.4 No pencil on All chats rows.** Compact rows lose ✎ Rename; hover shows only 🗑 Delete with its confirm; a click anywhere else on a row opens the chat. The full box keeps Rename.
  _Done when:_ compact rows show no ✎, a click on a row opens View chat, and `chats.spec.ts` (full box rename) still passes.
- [x] **M2.7-6.5 Smoke test.** `e2e/ui-tweaks.spec.ts`: pill 83 x 40, compose bar 270 wide, no `#send-hint`, the arrow centred in `#send`, All chats opening with the 225ms `list-open` morph, rows without Rename, and a row click opening View chat.
  _Done when:_ the spec passes, `npm run e2e` is green, and a hand check with `npm run dev` matches the Dec 20 Figma draft.

---

## Bullet 7: resize the chat box

_Added 2026-12-20, planning only. Bullets 1-6 are built; this one comes after the UI tweaks._

You can pull the chat box taller (a vertical box) or wider (a rectangular box) by its edges, and it keeps that size next time.

Why it is custom: the compact box is one transparent, non-resizable window, and Windows can't resize transparent windows natively (see the comment in `petWindow.ts`). So the renderer draws its own grips and main sets the bounds, the same way the drag already works (`dragBox` start/move/end).

Rules:

- **Which modes:** `chat` (View chat) and `chats` (All chats) only. The pill, compose, the stage pill and the Finished card keep their sizes (the card keeps the chosen width but its 220 cap).
- **Grips:** the top edge (taller), the left and right edges (wider), and the two top corners (both). No bottom grip: the box stays anchored bottom-center (2.5 decision 7), so it grows up and out to both sides evenly, and the pet rides on top of it as `drawnTop` already does.
- **Limits:** width `360` to `720`, height `220` to the work area's height minus the pet and margins (about `80%` of the screen). The min is today's size, so nothing gets smaller than now.
- **Shapes:** free drag, plus a snap at two shapes when you get within 16px: **Tall** `360 x 640` (vertical) and **Wide** `640 x 400` (rectangular). Double-click a grip to go back to the default `360 x 400`.
- **Saved:** `ui.chatSize` `{ width, height }` in `settings.json`, read by `chatSize(s)` with the limits above (anything else falls back to `360 x 400`). Clamped again when the box opens on a smaller screen.
- **Compact off:** the full box is a normal framed window; make it `resizable` with the same min and max, nothing else.

Tasks:

- [ ] **M2.7-7.1 Size setting and limits.** `ui.chatSize` in `Settings`, a pure `chatSize(s)` and `clampChatSize(size, workArea, petHeight)` in `bounds.ts`, and `snapChatSize(size)` for the Tall/Wide snap. Replace the per-mode max `{ chat: 400, chats: 400 }` and the fixed `COMPACT_WIDTH` in main with the saved size for those two modes.
  _Done when:_ `bounds.test.ts` and `settings.test.ts` cover a missing, bad, too small, too big and on-a-small-screen size, and the snap near and far from each shape.
- [ ] **M2.7-7.2 Resize in main.** A new `box:resize` channel (`start`, `move`, `end`, plus the edge: `top`, `left`, `right`, `top-left`, `top-right`), handled like `dragBox`: main reads the cursor, keeps the anchor's bottom-center, clamps, snaps on `end`, and `setBounds` at most once per frame. The size is saved on `end` only. The pet's top follows at once (no 250ms wait while resizing).
  _Done when:_ a unit test of the pure size-from-cursor math covers each edge, and by hand dragging the top edge grows the box upward with the pet riding on top.
- [ ] **M2.7-7.3 Grips in the renderer.** Five invisible hit strips on `#bar` in `chat` and `chats` (8px edges, 16px corners) with the right `cursor` (`ns-resize`, `ew-resize`, `nesw-resize`, `nwse-resize`), added to the click-through hit area. A small grab bar (32 x 4, `--border`) shows at the top center on hover. The bar's content reflows to the new size (messages, code blocks, the list), with no morph while dragging. Double-click on a grip resets to `360 x 400`.
  _Done when:_ by hand all five grips resize the box, clicks next to the box still pass through, and the transcript reflows without a jump.
- [ ] **M2.7-7.4 Keyboard and opening at the saved size.** View chat and All chats open at the saved size (the 225/250ms morph ends at that size, not 400). `Ctrl+Alt+Up/Down/Left/Right` change the size by 40px and `Ctrl+Alt+0` resets it, for people who can't drag. Compact off: the full box gets `resizable: true` with the same min and max.
  _Done when:_ closing and reopening View chat keeps the size after a restart, and the keys resize it.
- [ ] **M2.7-7.5 Smoke test.** `e2e/resize.spec.ts` with compact on: open View chat, resize through the exported main function (as the tools-menu spec does) to Tall and to Wide, check the window bounds, the bottom-center staying put, the pet's bottom at the drawn top, and the size surviving a relaunch; a size bigger than the screen is clamped.
  _Done when:_ the spec passes and `npm run e2e` is green.

Open points (suggested defaults): the two snap shapes and their sizes; whether the Finished card should also take the chosen height (default no, it stays a short card).

## Bullets 8 to 15: the redesign (agent activity in the chat)

_Added 2026-12-23, planning only. Another redesign, with more functionality: the AI chat patterns from shadcn AI Elements (https://ui.shadcn.com/docs/ai-elements), in the Clay look. They come after bullet 7._

_Bullet 15 (added 2026-12-24, placement spec 2026-12-25) comes right after 14: the compact box becomes one fixed see-through window that stays on screen on every monitor, so nothing jumps when it changes mode._

_Bullet 14 (added 2026-12-24) comes right after 8: the collapsed pill becomes one Ask pill and the empty chat becomes a home screen with your recent chats (Figma "Ask pill + home screen · animated", node `141:117`). It is the one bullet here that changes the pill._

Thinking and tool steps get a clear line each, and once 3 or more are done they fold into one "Worked through N steps" line with a dropdown. Replies get Sources and a row of actions. The empty chat box (with starter suggestions) becomes the starting point, replacing the New chat bar and View chat. The chat gets a jump-to-latest button. Approvals sit inline in the thread. The input shows the model, the effort and how full the context is.

Scope: View chat (`chat` mode), the Finished card and the full box (`ui.compact` off). The pill, the stage pill and the pet keep working as in bullets 1 to 6. Only what Promptling's chat mode already has is drawn: thinking, web search, web fetch, connectors (MCP) and approvals. Nothing here turns on new Claude Code tools.

Look: Figma "ClaudePet-ChatBars", page "Promptling · Chat bars v2":
- board "Promptling · AI chat patterns" (node `125:117`), all 21 patterns with their states: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=125-117
- section "AI chat patterns · one message, animated" (node `130:117`), 15 Smart Animate frames, flow "AI patterns · one message". Frames 11 to 14 show the step fold: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=130-117

Icons are Lucide (ISC, already in `THIRD_PARTY_NOTICES.md`): `circle-check`, `loader-circle`, `circle-x`, `list-checks`, `chevron-right`/`chevron-down`, `globe`, `arrow-up-right`, `arrow-down`, `copy`, `check`, `refresh-ccw`, `pencil`.

**Done when** in View chat a prompt that thinks and searches the web shows "Thinking", then each search as its own line, and once the reply streams the finished steps fold into "Worked through 4 steps · 1m 20s", which opens to show each one; the reply ends with "Used N sources" and Copy / Retry actions; scrolling up shows a ↓ button; a tool that asks shows Deny / Allow inline and then becomes a "Denied …" or "Searched …" line; and the input shows the model, the effort and "N% context". A reopened chat looks the same. With `ui.compact` off the full box shows the same lines.

**Patterns left out** (they need Claude Code tools that chat mode never turns on; they come with the IDE / code milestone): Terminal, Test results, Stack trace, File tree, Plan, Queue, Task, Subagent, Checkpoint (needs session rewind), Inline citation (Claude Code text has no citation markers), Attachments (chat mode has no Read tool), Good / Bad response (no place to send the feedback).

Order: 8, 14, 15, 9, 11, 10, 12, 13. Bullets 8, 14, 15 and 9 have a full plan; bullets 10 to 13 get their plan file from the planner when each one starts, and the tasks below are the outline.

## Bullet 8: the empty chat is the starting point

The compact "New chat" bar and the separate View chat go away. New chat on the pill (and the hotkey) opens the chat box with an empty chat: "What should we build?", a one-line hint, 3 starter suggestions and the input (Figma frame 1 of "AI patterns · one message"). The reply streams in the same box, as in View chat today (Mauricio, 2026-12-23: "Stay in the chat box"). The stage pill and the Finished card only show when you collapse the box while Claude works. Branch: `m2.7-8-empty-chat`.

Plan: docs/milestones/m2.7/bullet-8-empty-chat.md

**Done when** in the compact box, New chat on the pill opens the chat box with the empty chat and its suggestions; sending (typed or a suggestion) streams the reply in that box; Esc while it works shrinks to the stage pill and the reply ends on the Finished card, whose Reply opens the chat box again; Esc when idle collapses to the pill; and no 270 x 52 New chat bar or "View chat" button is left.

- [x] **M2.7-8.1 Empty chat and suggestions.** A pure `src/renderer/suggestions.ts` (`STARTERS`, 3 short prompts) and an empty-chat block in `#messages` (title, hint, a row of suggestion buttons) that `resetChat` adds in compact mode when the chat has no messages, and the first message removes. A suggestion sends its text as typed.
  _Done when:_ `suggestions.test.ts` passes and by hand an empty compact chat shows the block, and clicking a suggestion sends it.
- [x] **M2.7-8.2 New chat opens the chat box.** `compose()` (New chat on the pill, the list's New chat and the hotkey) starts a new chat and opens `chat` mode with the empty chat; the `compose` mode, its 270 x 52 bar and its CSS are removed from the renderer (`renderer.ts`, `morph.ts`, `style.css`) and from main's `MODES`; placeholders are "Ask Promptling…" in an empty chat and "Reply…" after.
  _Done when:_ `morph.test.ts`, `bounds.test.ts` and `hotkey.test.ts` pass without `compose`, and by hand New chat opens the empty chat box at the pill's spot.
- [x] **M2.7-8.3 Card and leaving the chat box.** The Finished card loses View chat; its Reply opens the chat box with focus in the input. Esc, Collapse or a click outside while Claude works shrink to the stage pill (the reply ends on the card); when idle they collapse to the pill. A reply that ends in the chat box fills no card.
  _Done when:_ by hand Esc during `/slow` shows the stage pill and then the card, Reply on the card opens the chat box, and Esc when idle shows the pill.
- [x] **M2.7-8.4 Update the compact specs.** The e2e specs and helpers that used the compose bar or View chat (`compact`, `stage-pill`, `finished-card`, `reply-loop`, `view-chat`, `ui-tweaks`, `tool-activity`, `approvals`) follow the new flow, checking the same things where they still apply and dropping the 270 x 52 bar checks.
  _Done when:_ those specs pass.
- [x] **M2.7-8.5 Smoke test.** `e2e/empty-chat.spec.ts`: the empty chat and suggestions, a suggestion sending, the reply streaming in the box, Esc during `/slow` to the stage pill and the card, Reply back into the box, Esc to the pill, and no `#card-view`. README and `src/README.md` say "chat box" where they said View chat or New chat bar.
  _Done when:_ the spec passes and `npm run e2e` is green.

## Bullet 14: the Ask pill and home screen

The pill's two icon buttons (New chat and All chats) become one "Ask Promptling…" button, and the empty chat from bullet 8 becomes a home screen that also lists your last 3 chats and links to All chats (Figma "Ask pill + home screen · animated", node `141:117`; the send arrow from "Send arrow options", node `146:117`). Reuses bullet 8's `compose()` and `addEmpty()`, the All chats list (`openList()`, `pet.listChats()`, `pet.openChat()`) and `groups.ts`. Branch: `m2.7-14-ask-pill`.

Plan: docs/milestones/m2.7/bullet-14-ask-pill.md

**Done when** in the compact box the collapsed pill is one "Ask Promptling…" button (spark icon, about 160 x 44, no hotkey chip) that lifts slightly with a clay spark on hover; clicking it (or the hotkey) opens the empty chat, which shows "What should we build?", "Pick a starter, or type below.", the 3 starters, a "Recent" label with the last 3 other chats (title and a short time such as "2m", "Yesterday", "Mon") and "All chats →"; a recent row opens that chat in the chat box, the link opens All chats; with no saved chats only the starters show; the reply-ready dot sits on the Ask pill and clicking the pill then opens the kept card; and the send button shows Lucide `arrow-up`.

- [x] **M2.7-14.1 Home screen: Recent chats and All chats.** A pure `src/renderer/recent.ts` (`recentChats(list, currentId, n = 3)`, `ago(at, now, locale?)`) with `recent.test.ts`; `addEmpty()` in `renderer.ts` gets the hint "Pick a starter, or type below." and, under the starters, a "Recent" label, up to 3 `button.recent` rows (title and `ago` time) and a `button.all-chats-link` "All chats →", filled from `pet.listChats()` once it answers; `onMessageClick` opens a row through `pet.openChat(id)` and the link through `openList()`. No other chats: only the starters.
  _Done when:_ `recent.test.ts` passes, and by hand (with the list's New chat or the pill's New chat) the empty chat lists the last 3 other chats with short times, a row opens that chat, "All chats →" opens the list, a fresh profile shows only the starters, and the box with 3 rows fits in 400 without scrolling.
- [x] **M2.7-14.2 The Ask pill replaces the two pill buttons.** `index.html` `.pill` holds one `button#ask` (spark icon, "Ask Promptling…", the `#ready-dot`); `#new-chat`, `#view-chats`, the divider and `#all-chats-tip` go, with their CSS; `--pill-w`/`--pill-h` become 160 x 44; `renderer.ts` wires `#ask` to the dot rule, else `compose()`; `PILL_TOP` in `bounds.ts` becomes 20 with `bounds.test.ts`; `THIRD_PARTY_NOTICES.md` names `sparkle`.
  _Done when:_ `bounds.test.ts` passes with 20 for the pill, and by hand the pill is one 160 x 44 "Ask Promptling…" button with the pet just above it, a click opens the empty chat, and a reply that ends while collapsed shows the dot on it and the click then opens the card.
- [x] **M2.7-14.3 Hover lift, clay spark and the arrow-up send icon.** In `style.css`, hover or keyboard focus on the collapsed pill lifts `#bar` 2px with a stronger shadow and turns the spark `--clay-accent` (150ms, collapsed mode only); `#send`'s SVG in `index.html` becomes Lucide `arrow-up` at stroke 2.6 (`.send-arrow`), and `THIRD_PARTY_NOTICES.md` names `arrow-up` instead of `arrow-big-up-dash`.
  _Done when:_ by hand the pill lifts and its spark turns clay on hover and goes back on leave, the send button shows the plain up arrow centred in the orange circle, Stop is still a square, and `npm test` passes.
- [x] **M2.7-14.4 Update the compact specs.** Every spec that clicks `#new-chat` or `#view-chats`, checks `#ready-dot` on All chats, or pins the 83 x 40 pill and the pet 24 below the window top (`approvals`, `compact`, `empty-chat`, `finished-card`, `reply-loop`, `stage-pill`, `stages`, `tool-activity`, `ui-tweaks`, `view-chat`) uses `#ask`, the home screen's "All chats →" or `#head-chats`, 160 x 44 and 20.
  _Done when:_ those specs pass and `grep -n "new-chat\|view-chats\|all-chats-tip" e2e/` finds nothing.
- [x] **M2.7-14.5 Smoke test.** `e2e/ask-pill.spec.ts` (compact, FakeBridge): the pill (160 x 44, "Ask Promptling", no old buttons), a fresh profile's home with only the starters, then after 4 chats the home with 3 Recent rows (newest first, the current one left out, "now"), a row opening its chat, "All chats →" opening the list, the hover lift and clay spark, and the arrow-up send icon. `README.md` and `src/README.md` name the Ask pill, the Recent rows and `recent.ts`.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** the full box (`ui.compact` off), bridge or main logic apart from `PILL_TOP`, the pet, the All chats list itself, the `list-open` morph code, a hotkey chip.
**Open questions:** see the plan file (spark icon path, the now unreachable `list-open` morph, time under a minute, home screen paddings).

## Bullet 15: one fixed see-through window, kept on screen on every monitor

In compact mode the box window stops resizing per mode. It keeps one size (384 x 424), only a drag moves it, and every mode is drawn inside it, with clicks passing through the empty parts (the way users describe OpenAI's pet). Placement follows Mauricio's spec of 2026-12-25: the active monitor from `screen.getDisplayNearestPoint()` on the pill's anchor, bounds against `display.workArea` only (never over the taskbar), open above the pill by default and flip below it when the top would cross the work area, clamp x and y 8px inside the work area, one rounded `setBounds`, and the direction (`top`/`bottom`, `left`/`center`/`right`) sent to the renderer so the drawn UI sits flush with the pill. Works on monitors at negative coordinates and with mixed DPI. Branch: `m2.7-15-fixed-window`.

Plan: docs/milestones/m2.7/bullet-15-fixed-window.md

**Done when** with `ui.compact` on the box window stays 384 x 424 in every mode; dragged to the top, a side or the taskbar of any monitor, it stays 8px inside that monitor's work area, the chat box opens above the pill or (near the top) below it, and opening and closing leaves the pill on the same pixels; clicks on the transparent parts reach the app underneath, even while the app is frozen (an input shape through `win.setShape`); the pet stands on whatever is drawn; and with `ui.compact` off nothing changes.

- [x] **M2.7-15.1 Placement math.** `COMPACT_SIZE`, `SCREEN_MARGIN = 8`, `placeCompact()` (flip and clamp against the work area, rounded, with the layout), `clampAnchor()` and `surfaceRect()` in `bounds.ts`, pure, with `bounds.test.ts`.
  _Done when:_ `bounds.test.ts` passes for the middle, the top (flip), the top with the pet, both side walls, the taskbar, monitors at negative x and y, a 150% monitor, and a work area smaller than the window.
- [x] **M2.7-15.2 Main keeps one window size.** `placeBox()` uses `getDisplayNearestPoint(anchor).workArea` and `placeCompact()`, applies one rounded `setBounds` (skipped when unchanged), and sends `box:layout`; it runs at start, on every mode switch, at drag end and on display changes; `makeRoom()` goes; `onBoxLayout` and `setShape` in preload, main sets the input shape.
  _Done when:_ `npm test` passes and by hand the window stays 384 x 424 in every mode and 8px inside the work area at every edge.
- [x] **M2.7-15.3 The renderer places every surface.** `box:layout` sets `--pill-x`, `--pill-y`, `data-vertical` and `data-horizontal`; the pill sits there and the card, chat box and All chats stay flush with it, growing up or down; `holdFit` goes; `checkInside()` hit-tests every mode's drawn part; the renderer reports the input shape (the union of both rects during a morph).
  _Done when:_ by hand every mode looks as before, near the top the chat box opens below the pill with no jump, against a side it opens toward the middle, and empty parts pass clicks through.
- [ ] **M2.7-15.4 Update the compact specs.** Size checks move from the window to the drawn elements, and the window is checked to stay 384 x 424.
  _Done when:_ the 7 compact specs pass.
- [ ] **M2.7-15.5 Smoke test.** `e2e/fixed-window.spec.ts` (bounds constant; top, sides and taskbar: 8px inside, the right direction, the pill back on its pixels; click-through; input shape) and README notes.
  _Done when:_ the spec passes and `npm run e2e` is green apart from the known Linux-only failures.

## Bullet 9: step lines that fold into one

Thinking and every tool get a step line with an icon, and a run of 3 or more finished steps folds into one summary line with a dropdown (Figma frames 11 and 14). Reuses 2.6's tool lines (`showTool`, `SavedTool.at`) and 2.7's `thinking` stage event. Branch: `m2.7-9-step-folding`.

Plan: docs/milestones/m2.7/bullet-9-step-folding.md

**Done when** a reply that thinks and runs 3 tools shows each step live, then folds them into "Worked through 4 steps · <time>" once text follows or the reply ends; clicking the line opens and closes the list; and a reopened chat shows the same folded line.

- [ ] **M2.7-9.1 Save thinking and step times.** `chats.ts`: `SavedTool` gets an optional `ms` (start to done) and `Message` gets an optional `thoughts: { at, ms }[]`, both checked in `parseMessages` so old and bad files still load. `main.ts` `runReply` times each thinking block (from the `thinking` stage to the next chunk, tool or end) and each tool, and saves them.
  _Done when:_ `chats.test.ts` covers old messages without the fields, good ones, and bad `ms` / `thoughts` values being dropped, and a `/stages` reply's saved message has one thought and a tool with `ms`.
- [ ] **M2.7-9.2 Step labels and the fold rule.** A pure `src/renderer/steps.ts` with `formatDuration(ms)` ("5s", "1m 20s"), `thoughtLabel(ms?)` ("Thinking", "Thought for 5s", "Thought"), `groupLabel(count, ms?)` ("Worked through 4 steps · 1m 20s") and `foldRuns(kinds, min = FOLD_AT)` returning the `[start, end)` ranges of runs of 3 or more steps with no text between them.
  _Done when:_ `steps.test.ts` covers durations, labels, runs of 2, 3 and 5, runs split by text, and a run still running not folding.
- [ ] **M2.7-9.3 Step lines with icons, and a live thinking line.** Tool lines become step lines: a Lucide icon (spinner, check, cross) drawn with CSS masks, the label as text only (no `✓` / `✕` characters), the same `.tool.running|done|failed` classes. A `thinking` stage adds a "Thinking" step line at that spot, which becomes "Thought for Ns" when the next text or tool arrives. Reopened chats rebuild thoughts and tools in order of `at`.
  _Done when:_ `/stages` shows "Thinking", then "Thought for 1s" above the search line, `tool-activity.spec.ts` passes with the new labels, and a reopened chat shows the same lines.
- [ ] **M2.7-9.4 Fold finished runs.** When a run of finished steps reaches `FOLD_AT` and text follows (or the reply ends), its lines move into a `.steps` group: a `button.steps-summary` (`aria-expanded`, `list-checks` icon, `groupLabel`, chevron) and the hidden lines under it. Clicking toggles it, in View chat, the full box and the Finished card. Copy reply still copies only the text. Reopened chats fold the same way.
  _Done when:_ a reply with 4 steps shows one summary line that opens to the 4 lines and closes again, and a reply with 2 steps does not fold.
- [ ] **M2.7-9.5 Smoke test.** `/steps` in `fake-claude.js` (thinking, two web searches, a web fetch, then text, each about 400ms apart). `e2e/steps.spec.ts` with compact on and off: the live lines, the fold to "Worked through 4 steps", opening it, the Finished card having the same summary, and reopening the chat from All chats.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** streaming the thinking text itself, the pill and the pet, new tools.
**Open questions:** fold at 3 or at 4 finished steps? Default 3 (`FOLD_AT`, one constant).

## Bullet 10: Sources under the reply

The links Claude read or searched, listed under the reply (Figma "Sources" card). Branch: `m2.7-10-sources`.

- [ ] **M2.7-10.1 Source links from the bridge.** `parseLine` takes the URLs from WebFetch inputs and WebSearch `tool_result` content (recorded fixture from a real `claude -p` web search), as `{ sources: { url, title? }[] }`; only `http(s)` URLs pass the existing link filter.
- [ ] **M2.7-10.2 Save and merge sources.** `Message.sources?` in `chats.ts` (checked in `parseMessages`), merged in `runReply` with repeats dropped and a cap of 20.
- [ ] **M2.7-10.3 Sources line.** A pure `sources.ts` (`sourceRows(list)`: title or host, deduped) and a `.sources` step line "Used N sources" under the reply that opens to rows with a globe, title, host and ↗; links open in the browser through the existing link handler.
- [ ] **M2.7-10.4 Card and reopen.** The Finished card shows the closed Sources line too; reopened chats rebuild it; the Copy reply text has no sources in it.
- [ ] **M2.7-10.5 Smoke test.** `/tool` in the fixture returns two result links; `e2e/sources.spec.ts` checks the line, opening it, a link going through the link handler, and reopen.

## Bullet 11: reply actions and jump to latest

Actions under the reply and the ↓ button (Figma "Message" and "Chat" cards). Branch: `m2.7-11-reply-actions`.

- [ ] **M2.7-11.1 Action row.** Under each finished reply in View chat and the full box: Copy (icon turns into a check for 2s) and, on the newest reply only, Retry (re-sends the last prompt like the error Retry does). Icons have tooltips and `aria-label`s.
- [ ] **M2.7-11.2 Edit your last message.** A pencil on your newest message puts its text back in the input with focus; sending it is an ordinary new message (no rewind).
- [ ] **M2.7-11.3 Jump to latest.** A round ↓ button floats above the input when `shouldStick()` (in `scroll.ts`) is false and a reply is streaming or there is more below; clicking scrolls to the bottom and the view follows again.
- [ ] **M2.7-11.4 Actions by keyboard.** The action buttons are reachable with Tab in order, and `Ctrl+Shift+C` copies the newest reply (starter suggestions moved to bullet 8).
- [ ] **M2.7-11.5 Smoke test.** `e2e/reply-actions.spec.ts`: copy (clipboard and check icon), Retry on the newest reply only, Edit filling the input, the ↓ button showing after a scroll up during `/long` and hiding at the bottom.

## Bullet 12: approvals inline in the thread

The approval card moves into the thread at the tool's spot (Figma "Confirmation" card) and becomes a step line after the answer. Branch: `m2.7-12-inline-approvals`.

- [ ] **M2.7-12.1 Denied state.** `toolLabel` gets a `denied` label ("Denied <tool>") and the renderer a `.tool.denied` line, from the denials main already tracks (`denied` on the result, the card's answer).
- [ ] **M2.7-12.2 Card in the thread.** In View chat and the full box the existing `#approval` card renders inside the reply at the tool line's spot, with the same buttons, keys and checks in main; compact `working` keeps today's card.
- [ ] **M2.7-12.3 Card becomes a line.** After the answer the card is replaced by the tool's step line (running, then done or denied), which then folds like any other step (bullet 9).
- [ ] **M2.7-12.4 Two at once.** Two cards waiting show one at a time in order ("1 of 2" as today), each at its own tool's spot.
- [ ] **M2.7-12.5 Smoke test.** `approvals.spec.ts` gains View chat cases: the card inline, Allow giving a done line, Deny giving "Denied …", and two cards in order.

## Bullet 13: model, effort and context on the input

The input's toolbar shows the model, the effort and how full the context is (Figma "Model selector" and "Context" cards). Branch: `m2.7-13-input-controls`.

- [ ] **M2.7-13.1 Spike: effort and usage.** Check `claude --help` for an effort flag and record a `result` line with `usage` and `modelUsage` (context window). Write the answers into the bullet plan; if there is no effort flag, 5.3 drops the effort menu.
- [ ] **M2.7-13.2 Context use.** `parseLine` returns `{ usage: { used, limit } }` from the result line; a pure `context.ts` turns it into a percent and "16k / 200k"; main sends it on `reply:usage` and keeps it per chat.
- [ ] **M2.7-13.3 Model and effort menus.** Two small menus on the View chat and full-box input (Sonnet / Haiku / Opus aliases, Low / Medium / High), saved to `settings.model` and a new `settings.effort`, read on the next send like today's model.
- [ ] **M2.7-13.4 Context button.** "N% context" on the input opens a 256px card on hover or focus (10ms open, 100ms close) with "Context", "used / limit" and a bar.
- [ ] **M2.7-13.5 Smoke test.** `e2e/input-controls.spec.ts`: the menus change the args the fake claude echoes (`/args`), and a fake result with usage shows the percent and the card.

---

## Risks and open points

- **Thinking blocks only show when the model thinks.** If Claude Code streams no thinking block, the pill stays on Thinking until text or a tool arrives, which is still true.
- **Hidden streaming text.** Text still streams into `#messages` while working, only hidden, so Stop, errors and View chat keep working without a second rendering path.
- **Morph between very different shapes** (input → pill → card) may look jumpy with `width`/`height` transitions. Check in 1.1 and 3.1 at 60Hz; fall back to a fade if it does.
- **Sizes.** The card size (360 x up to 220) is confirmed for now. View chat 400 and the pill 160-260 wide are first guesses: adjust them in the Figma frames before bullet 1, and update this doc.
