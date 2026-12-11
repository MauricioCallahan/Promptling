# Milestone 2.7: pet and chat visuals

Goal: make the compact pet feel like a pet, not a small chat app. When you send a prompt the input goes away and a small stage pill shows the working stages Claude goes through for the prompt (Reading your prompt, Thinking, a tool step from 2.6 like "Searching the web", Writing). When the reply ends, one "Finished" card shows only that reply, with a **Reply** button that continues the same chat. The whole conversation is only shown in **View chat**.

Scope: visuals and behaviour of the compact box (`ui.compact` on) and the pet only. No new Claude features. The only bridge change is parsing the stage events Claude Code already streams (bullet 2). With `ui.compact` off the full box keeps working as today, and the existing e2e specs keep running with compact off.

Task IDs follow `M2.7-<bullet>.<task>`. One commit per task. Run the reviewer agent once after each bullet (see CLAUDE.md). Start after Milestone 2.6: the stage pill shows 2.6's tool steps (`toolLabel`, the `working` pet state and the tool events from M2.6-2).

Look: the animated draft at https://claude.ai/artifact/GBDnJ9t2yjNfGE1bHuF5HX (timings) and the Figma section "M2.7 · Prompt flow (documentation)" in "ClaudePet-ChatBars" (colours, radii, type): https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=48-2.

The how is in `docs/milestones/m2.7/plan.md` (modes, morphs, sizes, palette, keys per mode, files per bullet). Read it before each bullet.

**Done when** in the compact box you can type a prompt, see the input turn into a stage pill that says Thinking and then Writing (and "Searching the web" when web search is on), with the pet on its thinking or working row and no speech bubble or text on the pet; see a "Finished" card with only that reply; press Reply, send a follow-up into the same chat and get a new Finished card with only the new reply; and open View chat to see both messages and both replies.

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

Sending no longer grows the box into the transcript. The input morphs into a small pill that names what Claude is doing. Branch: `m2.7-1-stage-pill`.

- [ ] **M2.7-1.1 Working mode.** Add `working` to `Mode`. In compact mode, sending from compose (or from the Reply input, bullet 4) sets `working` instead of `chat`; the text streams into `#messages` as today but stays hidden. `#bar` morphs from the `360 x 52` input to the stage pill in 250ms (same curve as 2.5; instant with reduced motion), with the input fading out and the pill's dots and label fading in. `box:fit('working', 0)` keeps the `384 x 76` window, and main accepts the new mode. Click-through stays on, with `#bar` as the only hit area.
  _Done when:_ sending in the compact box shows the pill in the same spot as the input, the window does not grow, and clicks next to the pill reach the window underneath.
- [ ] **M2.7-1.2 Stage label.** A pure `stage.ts` module in the renderer: `nextStage(stage, event)` with events `send`, `text`, `end`, `error`, `stop`, returning `Thinking` after send and `Writing` once text streams. Bullet 2 adds the other stages. Labels are plain text, never HTML. The "Still working, this one is taking a while…" text after `SLOW_MS` moves into the pill as "Still thinking…".
  _Done when:_ `stage.test.ts` covers send → Thinking → Writing → end, stop and error, and the slow text.
- [ ] **M2.7-1.3 Stop and leaving the pill.** The pill has a small Stop button (the existing `#send` Stop, drawn as a square; keeps its `Stop` text for screen readers and specs). Stop ends the reply as today and goes to `finished` with what was written so far, marked "Stopped". Esc or a click outside while working does nothing (the pill is already small); the hotkey hides the box and keeps the reply running, and showing it again reopens on the pill, or on the card if the reply ended while hidden.
  _Done when:_ Stop during a long reply shows a "Stopped" card with the partial text, and hide → show during a reply returns to the pill.
- [ ] **M2.7-1.4 Pet without bubbles.** The pet shows the stage only through its sprite rows: `thinking` (row 7) while Thinking and Writing, 2.6's `working` (row 1) while a tool runs, `replied` on Finished. No speech bubble, dots, `?` or text is drawn on or next to the pet in any mode; the stage lives only in the pill. The pill label is `aria-live="polite"` and announces only when the label changes.
  _Done when:_ `petState` tests cover the stage → row mapping, and the pet window has no text or bubble element in any mode.
- [ ] **M2.7-1.5 Smoke test.** `e2e/stage-pill.spec.ts` with compact on and the fake claude CLI: sending `/slow` (add it to `fake-claude.js`: wait, then stream text) shows the pill with Thinking, then Writing, the window stays `384 x 76`, `#messages` is not visible, and Stop gives the Stopped card. The old specs keep compact off and still pass.
  _Done when:_ the spec passes and `npm run e2e` is green.

## Bullet 2: working stages

The pill walks through the stages Claude goes through for a prompt, from the events Claude Code already streams, so you can see where it is. Branch: `m2.7-2-stages`.

Stages, in the order they usually come (any can repeat, a stage with no event is skipped):

```
Reading your prompt   from send until Claude Code's first event (process start, session resume)
Thinking              a thinking block is streaming, or nothing has been written yet
<tool label>          a tool is running, from 2.6's toolLabel ("Searching the web", "Reading example.com", "GitHub: list issues")
Writing               reply text is streaming
```

- [ ] **M2.7-2.1 Stage events from the bridge.** Extend `parseLine` in `claudeBridge.ts` to also return `{ stage: 'started' }` for the first `system` init line and `{ stage: 'thinking' }` for a `thinking` content block (with partial messages on), next to 2.6's `tool` / `toolDone` events. They reach the renderer over the same typed IPC as text chunks (update `FakeBridge`). Record real lines from Claude Code (a prompt that thinks, one that searches) as test fixtures.
  _Done when:_ `claudeBridge.test.ts` covers the init line, a thinking block, a thinking block followed by text, and an unknown line staying `null`.
- [ ] **M2.7-2.2 Full stage list.** Extend `stage.ts` with `started`, `thinking`, `tool(name, input)` and `toolDone`: send → Reading your prompt, started or thinking → Thinking, tool → the 2.6 `toolLabel`, toolDone → Thinking, text → Writing. A tool label is shortened to fit the 260px pill (ellipsis) and never rendered as HTML.
  _Done when:_ `stage.test.ts` covers send → Reading → Thinking → Searching the web → Thinking → Writing → end, a long label, and a label holding `<script>`.
- [ ] **M2.7-2.3 No flicker.** A stage stays on screen at least 600ms before the next one replaces it (queue the newest, drop the ones in between), so a fast reply doesn't flash four labels; `end` waits for the current stage's 600ms too. Pure `createStageClock({ minMs, show, now })` so it is tested with a fake clock.
  _Done when:_ tests cover three stages in 100ms showing only the first and last, and an end right after send still showing Reading for 600ms.
- [ ] **M2.7-2.4 Label and pill motion.** The new label slides up and the old one slides out (180ms); the pill's width follows the label (160 to 260 wide, 200ms, centered on the anchor). The pet follows the stage only through its rows: `thinking` (row 7) for Reading, Thinking and Writing, 2.6's `working` (row 1) for a tool. Instant with reduced motion. Copy the timings from the draft.
  _Done when:_ by hand the pill matches the draft, and with reduced motion the label swaps at once.
- [ ] **M2.7-2.5 Smoke test.** Add `/stages` to `fake-claude.js` (prints init, a thinking block, a web-search tool start and result, then text, with short waits). `e2e/stages.spec.ts` checks the pill shows Reading your prompt, Thinking, Searching the web and Writing in that order, then the Finished card.
  _Done when:_ the spec passes.

## Bullet 3: Finished card with only the newest reply

The reply shows on its own, small. Older messages stay saved but are not shown here. Branch: `m2.7-3-finished-card`.

- [ ] **M2.7-3.1 Finished mode.** Add `finished` to `Mode`. When a reply ends in compact mode, the pill morphs into a card (the `#bar` element grows to `360 x` content, 225ms) that shows only the last assistant message, rendered with the existing Markdown, link filter and code-block copy buttons (reuse, don't re-render differently). Your own prompt is not shown on the card.
  _Done when:_ after a two-turn chat the card shows only the second reply, with working code-block copy buttons.
- [ ] **M2.7-3.2 Card size.** `box:fit('finished', height)` sizes the window to the card: `360` wide, height from the content, capped at `220`, then the reply scrolls inside the card (reuse the auto-scroll decision in `scroll.ts`, starting at the top of the reply, not the bottom). The card grows upward from the anchor like chat mode, and `roomForPet` keeps the pet on screen.
  _Done when:_ a one-line reply gives a small card, a long reply stops at 220 and scrolls, and the input position on screen never moves.
- [ ] **M2.7-3.3 Card header and states.** Header: "✓ Finished" and the time (local, short). Other endings use the same card: "Stopped" (bullet 1) and errors, which show the existing friendly error text from `errors.ts` with the existing Retry. No card is shown for an empty reply; it goes back to compose.
  _Done when:_ the `/fail`, `/limit` and `/signedout` fixtures each show their message on the card, and Retry still works.
- [ ] **M2.7-3.4 Leaving the card.** Esc or a click outside collapses the card to the pill (the reverse morph); the card is kept, so the hotkey and the dot on the Chat history icon (bullet 5) bring back the same card until a new chat starts. New chat on the pill still starts a fresh chat. Hiding and showing reopens on the card.
  _Done when:_ Esc → pill → hotkey returns the same card, and New chat from there starts an empty compose.
- [ ] **M2.7-3.5 Smoke test.** `e2e/finished-card.spec.ts`: send, wait for the card, check only the newest reply is visible and the card height is at most `220 + 24`; send a long `/long` reply (add it to the fixture) and check it scrolls; check Esc collapses and the hotkey brings the card back.
  _Done when:_ the spec passes.

## Bullet 4: Reply continues the same chat

Each Finished card has a Reply button, and the loop repeats in the same conversation. Branch: `m2.7-4-reply`.

- [ ] **M2.7-4.1 Reply button.** The card footer has **View chat** and **Reply** (Reply is the primary button, mockup accent colour). Reply morphs the card back into the `360 x 52` input with the placeholder "Reply…" and focus in it. The chat id is kept, so this is not a new chat (unlike New chat on the pill, which still calls `resetChat`).
  _Done when:_ Reply shows the input with "Reply…" and the cursor in it, and the chat id is unchanged.
- [ ] **M2.7-4.2 Send a reply.** Enter in the Reply input sends into the same Claude session (`--resume` with the kept session id, as chat mode does today) and goes to `working`, then `finished` with only the new reply. Your message and the reply are saved to the same chat file as usual.
  _Done when:_ two turns through Reply give one chat in the Chats list with all four messages, and the second reply knows the first ("what did I just ask?").
- [ ] **M2.7-4.3 Esc from Reply.** Esc in the Reply input goes back to the card (not to the pill), keeping any text you typed; a second Esc collapses to the pill. A click outside collapses straight to the pill, also keeping the text.
  _Done when:_ type, Esc, Reply shows the typed text again; Esc twice ends on the pill.
- [ ] **M2.7-4.4 Hotkey in the loop.** In compact mode, the hotkey on a visible, focused card opens Reply (like the hotkey opens compose on the collapsed pill in 2.5); on the Reply input it hides the box. Extend `onHotkey()` and its test.
  _Done when:_ hotkey on the card opens Reply, and hotkey again hides the box.
- [ ] **M2.7-4.5 Smoke test.** `e2e/reply-loop.spec.ts`: send, card, Reply, send, card; check the card shows only the second reply, the `/args` echo has `--resume` with the first session id, and the chat file holds both turns.
  _Done when:_ the spec passes.

## Bullet 5: View chat and a smaller chat bar

The full transcript lives only in View chat, and the bar's buttons and sizes match the new flow. Branch: `m2.7-5-view-chat`.

- [ ] **M2.7-5.1 View chat and Chat history.** View chat on the card opens `chat` mode: the whole conversation, as today. The right icon on the collapsed pill becomes **Chat history** (tooltip "Chat history"): it morphs (225ms) into a new `history` mode, the M2 chat list restyled to the Figma frames: header with New chat, search, chats grouped Today / Yesterday / Earlier with title, one-line last reply and time, the current chat highlighted, a ⋯ per row for Rename and Delete, max 400 tall, and a "No chats yet" card with Start a chat when empty. Picking a chat opens it in View chat, whose header gets "‹ Chats" back to the list. Reopening from the tray's Recent chats also opens View chat. Nothing else in compact mode grows into the transcript; sending from compose or Reply never opens it.
  _Done when:_ a three-turn chat done through Reply never shows an older message until View chat, which shows all six; Chat history lists it under Today, search finds it, and picking it opens View chat with ‹ Chats going back.
- [ ] **M2.7-5.2 Replying inside View chat.** Sending from the input at the bottom of View chat stays in View chat and streams there as today (you asked to see the whole chat). Esc or a click outside from View chat goes back to the card if the chat has one, otherwise to the pill.
  _Done when:_ a reply sent in View chat streams in View chat, and Esc returns to the newest card.
- [ ] **M2.7-5.3 Chat bar buttons.** The pill keeps New chat (pencil) and gets a small dot on the Chat history icon when a reply finished while the box was hidden or collapsed; clicking the icon with the dot opens that Finished card instead of the history (the dot clears once you see the card). The card footer and View chat header use the same icons and labels ("View chat", "Reply", "New chat"), with `aria-label`s, and the `+` in the input keeps opening the Chats list.
  _Done when:_ a reply that ends while collapsed shows the dot, and opening the card clears it.
- [ ] **M2.7-5.4 Smaller sizes.** Tighten the compact styles to the Figma frames: message text 13px, card padding 10/12px, View chat capped at `400` instead of `480` (`MAX_BOX` in the renderer and the cap in main, kept in one place), and the stage pill width from its label. With `ui.compact` off nothing changes.
  _Done when:_ View chat stops growing at 400, the full box with compact off is still 360x480, and `bounds` tests cover the new cap.
- [ ] **M2.7-5.5 Smoke test.** `e2e/view-chat.spec.ts`: three turns through Reply, then View chat shows all of them and the window is at most `400 + 24` tall; Esc returns to the card; a reply while collapsed shows the dot.
  _Done when:_ the spec passes, and a hand check with `npm run dev` matches the draft flow.

---

## Risks and open points

- **Thinking blocks only show when the model thinks.** If Claude Code streams no thinking block, the pill stays on Thinking until text or a tool arrives, which is still true.
- **Hidden streaming text.** Text still streams into `#messages` while working, only hidden, so Stop, errors and View chat keep working without a second rendering path.
- **Morph between very different shapes** (input → pill → card) may look jumpy with `width`/`height` transitions. Check in 1.1 and 3.1 at 60Hz; fall back to a fade if it does.
- **Sizes.** The card size (360 x up to 220) is confirmed for now. View chat 400 and the pill 160-260 wide are first guesses: adjust them in the Figma frames before bullet 1, and update this doc.
