# Plan: Milestone 2.7, bullet 3 (Finished card with only the newest reply)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 3. The how for the whole milestone: `docs/milestones/m2.7/plan.md` (decisions 2, 3, 5, 8, 9 and 10 apply here).

When a reply ends in the compact box, the stage pill morphs into a small card that shows only that reply. Older messages stay saved and in `#messages`, but are not shown here. Branch: **`m2.7-visuals`** (one branch for all of M2.7, per Mauricio 2026-12-20), on top of bullets 1 and 2 (head `09742ff` when this was written).

**Done when** in the compact box, after a two-turn chat, the pill turns into a card with "✓ Finished" and the time, only the second reply (rendered as in the chat, with working Copy buttons on code blocks) and a View chat button; a one-line reply gives a small card, a long one stops at 220 and scrolls inside the card from its top; Stop gives a "Stopped" card with what was written, and an error gives its friendly text with Retry on the card; Esc or a click outside collapses the card to the pill, and the hotkey or hide → show brings the same card back until a new chat starts; the bar never moves on screen; and `e2e/finished-card.spec.ts` passes.

## Design source

- Figma Page 1, "M2.7 · Prompt flow" (`48:2`): component **Finished card** `48:14` (360 x 116 for a one-line reply), frames Finished `48:103` and Finished (reply) `48:148`.
  - Padding 17 left/right, 15 top, 13 bottom. Header row 16 tall: a 13px check icon and "Finished" (12/16, `--ok`), the time right-aligned (12/16, `--clay-muted`).
  - 10px gap, then the reply (14/20, `--clay-ink`), then 10px, then the actions row (32 tall, right-aligned, 8px gap): **View chat** (92 x 32, outlined, `--clay-line` border) and **Reply** (65 x 32, filled `--clay-accent`, white text; bullet 4 adds it).
  - Radius 24, `--clay-surface`, 1px `--clay-line` border, the v2 shadow.
- Motion from the animated draft: stage pill → card 225ms; card → pill: contents fade out 150ms, then the window shrinks and the bar morphs back (as chat → collapsed does today).

## What exists after bullets 1 and 2 (head 09742ff)

- `src/main/modes.ts`: `MODES = ['collapsed', 'compose', 'working', 'chat']`, checked against the renderer's `type Mode` by `modes.test.ts`.
- **Main** (`src/main/main.ts`): `fitBox()` uses `drawnHeight` only for `chat`, else `BAR_HEIGHT`; `box:fit` clamps `drawnHeight` to `FULL.height` (480). `drawnTop(mode, compact)` in `bounds.ts` (20 for collapsed/working, 12 for the rest). `w.on('blur')` sends `box:collapse(false)` unless collapsed; `w.on('hide')` sends `box:restore`. `onHotkey()` sends `chat:compose` on a visible, focused, collapsed box.
- **Renderer** (`src/renderer/renderer.ts`):
  - `onReplyEnd` / `onReplyError` set `ending = true` and push `end` / `error` through the stage clock; `finishEnding()` calls `endWorking()`, which today does `expand('chat')` when the mode is still `working`.
  - Errors are added to `#messages` as a `.msg.claude` with the text, an optional link and an optional `button.retry`; `#messages`' click listener handles Retry and code Copy (`codeToCopy`).
  - `collapse()` fades out only from `chat` (`body.leaving`, 150ms). `pet.onCollapse` ignores a blur while working or while an approval card waits. `pet.onRestore` keeps `working`, else collapses instantly. `pet.onCompose` → `compose()` (new chat).
  - `fit()` sends `pet.fitBox(mode, height)` with `height` only for `chat` (`chatHeight()`, or `MAX_BOX` with a panel open). `checkInside()` and the drag handler use `#box` in chat mode, `#bar` otherwise.
  - Name clash to avoid: `card` / `Card` already mean the **approval** card. Use `done` names for the Finished card in code (`doneCard`, `showDone()`), and `#card` only as the element id.
- **Approvals** switch the compact box to `chat` (`onApproval`), and a reply that ends there stays in `chat` today. **Changed here (Mauricio, 2026-12-20):** once the last approval is answered (`onApproval(null)`) and the reply is still running, the box goes back to the stage pill (`working`), so it ends on the Finished card like every other reply.

## Decisions (suggested defaults; change before 3.1 starts)

1. **The card is a layer inside `#bar`** (plan.md decision 2): `#card` holds `.card-head` (`#card-status`, `#card-time`), `#card-body` and `.card-actions` (`#card-view`). `#bar` grows to `360 x --card-h` with radius 24 in `finished`; the other layers fade out as they do today. So `checkInside()` and the drag handler keep using `#bar` in `finished`, and the existing "not on `.msg`" rule keeps the reply text selectable.
2. **The card body is a clone** of the last `.msg.claude` in `#messages` (plan.md decision 10): `cloneNode(true)`, so the rendered Markdown, tool lines, Copy buttons and an error's Retry come along with no second render. One click listener on `#card-body` reuses `codeToCopy` and the Retry path. The clone drops the `title` attribute and the `msg` animation class.
3. **No View chat look changes here.** `#card-view` opens today's `chat` mode (bullet 5 restyles it); Esc from there collapses as today. The Reply button comes in bullet 4.
4. **Status per ending**, from a pure helper in a new `src/renderer/card.ts`: `end` → "Finished" with the check icon and `--ok` (`#5f7f55`); `stop` → "Stopped", `--clay-muted`, no icon; `error` → "Couldn't reply", `#b3412a`. The renderer remembers which ending it was (`stopped` set by the two Stop paths, `error` by `onReplyError`, cleared by `send()`).
5. **No card for an empty reply** (Stop before any text, or a reply with no text and no tools): the renderer shows the chat box as today (`expand('chat')`), so the prompt is visible; bullet 4.2 changes this to the Reply input.
6. **The card is kept** (`doneKept = true`) until a new chat starts (`resetChat`) or the next send. While kept: `onCompose` (the hotkey on the collapsed pill) reopens the card instead of a new chat; `onRestore` from `finished` stays on the card; the pill's New chat button still starts a fresh chat.
7. **One per-mode height cap in main**, as a pure `maxDrawnHeight(mode)` in `bounds.ts`: `finished` 220, `chat` 480 (bullet 5 lowers it to 400), others `BAR_HEIGHT`. `fitBox()` uses `drawnHeight` for `chat` and `finished`; `box:fit` clamps with `maxDrawnHeight`. The renderer has a matching `CARD_MAX = 220`.
8. **Approvals return to the pill** (approved 2026-12-20): `onApproval(null)` in compact mode with `state === 'thinking'` and `mode === 'chat'` (opened for the card) calls `setMode('working')`; the stage clock keeps its label, so the pill shows the current stage again.

## Tasks

- [ ] **M2.7-3.1 Finished mode.** Add `finished` to `MODES` and to the renderer's `Mode` and `PLACEHOLDER` (`''`). Markup per decision 1. `endWorking()`: when the mode is still `working` and the newest `.msg.claude` came from this reply and has text or tool lines, fill the card (decision 2) and `setMode('finished')`; else `expand('chat')` (decision 5). `setMode` uses `--morph: 225ms` for `working → finished`. CSS: `body[data-mode="finished"] #bar` takes `width: var(--bar-w); height: var(--card-h); border-radius: 24px` with the Clay surface, border and shadow; `#card` is pinned to the bar's bottom-center at its own size and fades in with the 100ms delay like the other layers; every other layer is hidden in `finished`, as in `working`. `#card-view` → `expand('chat')`. After the last approval is answered while the reply runs, go back to `working` (decision 8), so that reply ends on the card too. Pet: nothing to add (`mood.event('end')` already plays `replied`).
  _Done when:_ after a two-turn chat the card shows only the second reply, its code blocks' Copy buttons copy, View chat shows both turns, and `modes.test.ts` passes with the new mode.
- [ ] **M2.7-3.2 Card size.** Renderer: `cardHeight()` measures `.card-head`, `#card-body`'s `scrollHeight`, the actions and the paddings, caps the total at `CARD_MAX`, sets `--card-h` and sends `pet.fitBox('finished', h)`; `#card-body` gets `max-height` from the leftover space and `overflow-y: auto`, and is scrolled to its top when filled. Main: `maxDrawnHeight(mode)` in `bounds.ts` (decision 7), used by `fitBox()` and `box:fit`; `drawnTop('finished')` is 12 (already true for any non-pill mode). The window grows first, then the bar morphs into it (plan.md decision 3), as chat does.
  _Done when:_ `bounds.test.ts` covers `maxDrawnHeight` for each mode; by hand a one-line reply gives a card about 116 tall, `/long` stops at 220 and scrolls from the top, and the bar's bottom edge never moves on screen.
- [ ] **M2.7-3.3 Card header and states.** `card.ts`: `doneStatus(ending)` (decision 4) and `doneTime(at, locale?)` (short local time, "2:41 PM"), with `card.test.ts`. The renderer sets `#card-status` (text and a `data-tone` for the colour) and `#card-time` with `textContent` only. Stop (form Stop and the pill's `#stop`) and errors now end on the card when there is something to show (decision 5); the error's Retry inside the card resends through the existing `send(lastText, true)`, which goes back to `working`.
  _Done when:_ `card.test.ts` covers each ending and the time format; by hand Stop during `/slow` gives a "Stopped" card with the partial text, `/fail` gives "Couldn't reply" with its text, and an error that offers Retry (network, timeout) keeps a working Retry on the card.
- [ ] **M2.7-3.4 Leaving the card.** `collapse()` fades out from `finished` too (`body.leaving` hides `#card` over 150ms, then `setMode('collapsed')`). **The window shrinks after the bar, not before** (the bar is the card here, so shrinking the window first would cut off its top for the 250ms morph): when leaving `finished`, `fit()` holds the smaller size until `#bar`'s `height` `transitionend` (at once with reduced motion). **Hiding is not a click outside:** on Windows `hide()` blurs the box first, which sends `box:collapse(false)` and would collapse the card before `box:restore`. Main's `blur` handler only sends it while the window is still visible (`w.isVisible()`), and `onRestore` cancels a pending leave (`leaving++`) and shows the card again when `doneKept`. Esc and a click outside (`onCollapse(false)`) collapse it. Decision 6: `doneKept`, `onCompose` reopens the kept card (`setMode('finished')` with the same content and height), `onRestore` keeps `finished` (and a reply that ended while hidden is already on the card), and `resetChat` and `send()` clear it. Tray's New chat and the pill's New chat still go to an empty compose.
  _Done when:_ by hand Esc → pill → hotkey shows the same card; hide → show from the card shows the card; New chat from the pill gives an empty compose and the hotkey then opens compose, not the old card.
- [ ] **M2.7-3.5 Smoke test.** New `e2e/finished-card.spec.ts` (compact on, fake bridge, reduced motion): send `one`, then from View chat send `two`, wait for `finished`; `#card-body` holds `two` and not `one`; the window is at most `220 + 24` tall and its bottom edge is where the bar was; `/long` gives a card whose body scrolls (`scrollHeight > clientHeight`, `scrollTop` 0); `/md` copies a code block from the card; Esc collapses to `collapsed`, `onHotkey` brings `finished` back with the same text; hide → show keeps `finished`; `/slow` + Stop gives "Stopped"; `/fail` gives "Couldn't reply" with its text (and a Retry that goes back to `working`, if that error offers one). Update the specs that expected `chat` after a reply in the compact box: `e2e/stage-pill.spec.ts` (Stop and "reply ends while hidden" now end on the card), `e2e/compact.spec.ts` (sending, `/long` height, Esc, hide/show and View chats now start from the card; the window cap there is 244 instead of 504 until View chat), and the compact `ask()` helpers in `e2e/tool-activity.spec.ts` and `e2e/approvals.spec.ts` (from `finished`, click `#card-view` so the next message goes into the same chat; a later tool-activity test needs both turns in one chat).
  _Done when:_ the new spec passes and `npm run e2e` is green.

**Out of scope:** the Reply button and the loop (bullet 4); View chat's look, the reply-ready dot and the All chats list (bullet 5); a card for replies sent from View chat (bullet 5).

**Open questions:** decisions 1 to 7 (decision 8 approved 2026-12-20). The ones that change what you see: 4 (the "Couldn't reply" wording and colours) and 5 (an empty reply opens the chat box until bullet 4).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-3: Finished card with only the newest reply",
  "branch": "m2.7-visuals",
  "base": "m2.7-visuals",
  "based_on_commit": "09742ff",
  "note": "Bullets 1 and 2 are already on this branch. Go by symbol, not line number. Use 'done' names in code (doneCard, showDone, doneKept): 'card'/'Card' already mean the approval card. Stop and report blocked if endWorking(), collapse(), onRestore or fitBox() differ from 'What exists after bullets 1 and 2'.",
  "tasks": [
    {
      "id": "M2.7-3.1",
      "title": "Finished mode",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "risk_why": "changes where every compact reply ends; a wrong check leaves the box on the pill or hides a reply",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/modes.ts", "action": "edit", "anchor": "MODES", "lines": "L3", "why": "add 'finished'" },
        { "path": "src/main/modes.test.ts", "action": "edit", "anchor": "list check", "lines": "", "why": "only if it lists the modes by hand" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#bar, after #stage", "lines": "", "why": "#card with .card-head (#card-status, #card-time), #card-body, .card-actions (#card-view)" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "type Mode, PLACEHOLDER, setMode(), endWorking()", "lines": "", "why": "finished mode, fill the card from the last .msg.claude clone, 225ms from working" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "after the #stage rules", "lines": "", "why": "finished #bar size and look, #card layer, hide other layers in finished" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-3-finished-card.md", "docs/milestones/m2.7/plan.md", "src/renderer/renderer.ts", "src/renderer/style.css"],
      "steps": [
        "modes.ts: MODES = ['collapsed', 'compose', 'working', 'finished', 'chat'].",
        "index.html inside #bar after #stage: <div id=\"card\" class=\"compact-only\"><div class=\"card-head\"><span id=\"card-status\"></span><time id=\"card-time\"></time></div><div id=\"card-body\"></div><div class=\"card-actions\"><button type=\"button\" id=\"card-view\">View chat</button></div></div>.",
        "renderer: let replyEl: HTMLElement | null remembered when this reply's bubble is created (addReply in flush/onReplyTool) or the error bubble is added; showDone(): body.replaceChildren(clone of replyEl without title), setMode('finished'). endWorking(): if (!compact || mode !== 'working') return; replyEl has text or .tool ? showDone() : expand('chat').",
        "setMode: --morph 225ms also for working -> finished.",
        "CSS: body[data-mode=\"finished\"] #bar { width: var(--bar-w); height: var(--card-h, 116px); border-radius: 24px; background: var(--clay-surface); box-shadow: 0 8px 24px rgb(0 0 0 / 10%), 0 0 0 1px var(--clay-line); }. #card: position absolute, left 50%, bottom 0, width var(--bar-w), translateX(-50%), padding 15px 17px 13px, flex column, gap 10px; hidden (opacity 0, visibility hidden) outside finished with the same transitions as #stage. Add finished to the rule that hides #messages, #chats, #thinking, #approval; hide #form and .pill in finished.",
        "#card-view click -> expand('chat').",
        "onApproval: when c is null, compact, state === 'thinking' and the box went to chat for the card (remember approvalFrom = mode before it), setMode('working').",
        "npm test."
      ],
      "done_when": "after a two-turn chat the card shows only the second reply with working Copy buttons, View chat shows both turns, modes.test.ts passes",
      "verify": ["npm test", "npm run dev with ui.compact on: send twice"],
      "commit": "M2.7-3.1: Finished card mode"
    },
    {
      "id": "M2.7-3.2",
      "title": "Card size",
      "type": "feature",
      "area": "main+renderer",
      "size": "S",
      "risk": "medium",
      "risk_why": "window bounds: a wrong cap moves the bar on screen or cuts the card",
      "wave": 2,
      "depends_on": ["M2.7-3.1"],
      "files": [
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "after drawnTop()", "lines": "", "why": "maxDrawnHeight(mode): finished 220, chat 480, else 52" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "after the drawnTop test", "lines": "", "why": "maxDrawnHeight per mode" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "fitBox(), ipcMain.on('box:fit')", "lines": "", "why": "use drawnHeight for chat and finished; clamp with maxDrawnHeight" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "fit(), showDone()", "lines": "", "why": "cardHeight(), --card-h, CARD_MAX, scroll body to top" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#card-body", "lines": "", "why": "overflow-y auto, max-height from --card-body-max" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-3-finished-card.md", "src/main/bounds.ts", "src/main/main.ts (fitBox, box:fit)", "src/renderer/renderer.ts (fit)"],
      "steps": [
        "bounds.ts: export function maxDrawnHeight(mode: string): number { return mode === 'finished' ? 220 : mode === 'chat' ? 480 : 52 } (480 = FULL.height; keep a comment that bullet 5 lowers chat to 400).",
        "main.ts fitBox: const tall = mode === 'chat' || mode === 'finished'; height = (tall ? drawnHeight : BAR_HEIGHT) + 2 * MARGIN. box:fit: drawnHeight = Math.min(Math.max(Math.round(height), BAR_HEIGHT), maxDrawnHeight(m)).",
        "renderer: const CARD_MAX = 220. cardHeight(): fixed = head + actions + paddings + gaps (read from the DOM once filled); h = Math.min(fixed + body.scrollHeight, CARD_MAX); set --card-h = h px and --card-body-max = (h - fixed) px. fit(): in finished send cardHeight(). showDone(): after filling, body.scrollTop = 0.",
        "npm test."
      ],
      "done_when": "bounds.test.ts covers maxDrawnHeight; a one-line reply gives a ~116 card, /long stops at 220 and scrolls from the top, the bar does not move",
      "verify": ["npm test", "npm run dev: '/long' in the compact box"],
      "commit": "M2.7-3.2: card sized to its reply, capped at 220"
    },
    {
      "id": "M2.7-3.3",
      "title": "Card header and states",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.7-3.2"],
      "files": [
        { "path": "src/renderer/card.ts", "action": "create", "anchor": "", "lines": "", "why": "doneStatus(ending), doneTime(at, locale?)" },
        { "path": "src/renderer/card.test.ts", "action": "create", "anchor": "", "lines": "", "why": "each ending, time format" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "form submit Stop path, stopButton click, onReplyError, send(), showDone(), #card-body click", "lines": "", "why": "remember the ending, fill status and time, Copy and Retry inside the card" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#card rules", "lines": "", "why": "header type 12/16, tones by data-tone, check icon, action buttons" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-3-finished-card.md", "src/renderer/renderer.ts", "src/renderer/stage.test.ts (test style)"],
      "steps": [
        "card.ts: export type Ending = 'end' | 'stop' | 'error'; doneStatus(e) -> { text: 'Finished' | 'Stopped' | \"Couldn't reply\", tone: 'ok' | 'muted' | 'error' }; doneTime(at, locale?) -> new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }).",
        "renderer: let ending: Ending = 'end'; set 'stop' in both Stop paths, 'error' in onReplyError, reset in send(). showDone(): status.textContent / dataset.tone from doneStatus, time.textContent = doneTime(Date.now()).",
        "#card-body click: same as the #messages listener (Retry -> send(lastText, true); Copy -> codeToCopy). Factor the listener body into one function used by both.",
        "CSS: .card-head 12/16 flex space-between; [data-tone=ok] color #5f7f55 with a ::before check; muted var(--clay-muted); error #b3412a. .card-actions flex end gap 8; #card-view 32 tall, padding 0 15, radius 16, 1px var(--clay-line), transparent.",
        "npm test."
      ],
      "done_when": "card.test.ts covers each ending and the time; Stop during /slow gives Stopped with the partial text; /fail gives Couldn't reply with its text; a Retry on the card resends",
      "verify": ["npm test", "npm run dev: '/slow' then Stop, '/fail'"],
      "commit": "M2.7-3.3: card header, Stopped and error cards"
    },
    {
      "id": "M2.7-3.4",
      "title": "Leaving and reopening the card",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "medium",
      "risk_why": "Esc, blur, hide and the hotkey all route through collapse/onRestore/onCompose; a wrong rule loses the card or opens a stale one",
      "wave": 4,
      "depends_on": ["M2.7-3.3"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "collapse(), pet.onCollapse, pet.onRestore, pet.onCompose, resetChat(), send(), Escape keydown", "lines": "", "why": "fade out from finished, keep the card, hotkey and hide/show reopen it; shrink the window after the bar" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "w.on('blur')", "lines": "", "why": "no box:collapse when the blur comes from hide()" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "body.leaving rules", "lines": "", "why": "body.leaving #card fades over 150ms" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-3-finished-card.md", "docs/milestones/m2.7/plan.md (decision 9)", "src/renderer/renderer.ts"],
      "steps": [
        "collapse(): fade out when mode is 'chat' or 'finished' (body.leaving, 150ms), else setMode('collapsed') at once. Leaving finished: setMode first, then fit() waits for #bar's height transitionend before sending the smaller size (at once with reduced motion), so the window never cuts the shrinking card.",
        "main.ts w.on('blur'): send box:collapse only if w.isVisible() (hide() blurs first on Windows). onRestore: leaving++ (cancel a pending fade) and, when doneKept, setMode('finished') instantly.",
        "let doneKept = false: true in showDone(); false in resetChat() and send().",
        "pet.onCompose(() => (doneKept ? setMode('finished') : compose())); the #new-chat button keeps calling compose().",
        "pet.onRestore: return (no change) when mode is 'working' or 'finished'.",
        "npm test."
      ],
      "done_when": "Esc -> pill -> hotkey shows the same card; hide -> show keeps the card; New chat gives an empty compose and the hotkey then opens compose",
      "verify": ["npm test", "npm run dev: Esc, hotkey, tray hide/show"],
      "commit": "M2.7-3.4: leaving and reopening the Finished card"
    },
    {
      "id": "M2.7-3.5",
      "title": "Finished card smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-3.4"],
      "files": [
        { "path": "e2e/finished-card.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the card flow" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "Stop and 'reply ends while hidden' tests", "lines": "", "why": "now end on the card" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "sending, long reply, Esc, hide/show, View chats tests", "lines": "L91-140", "why": "replies now end on the card (cap 244)" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": "ask()", "lines": "", "why": "from finished, click #card-view (same chat), not #new-chat" },
        { "path": "e2e/approvals.spec.ts", "action": "edit", "anchor": "ask() / send helper", "lines": "", "why": "from finished, click #card-view (same chat), not #new-chat" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-3-finished-card.md", "e2e/stage-pill.spec.ts", "e2e/compact.spec.ts"],
      "steps": [
        "finished-card.spec.ts: launch like stage-pill.spec.ts (fake bridge, compact on, reduced motion). Cases: two turns (second from View chat) -> card has 'two' only; window height <= 244 and bottom edge unchanged; /long scrolls from top; /md Copy in the card; Esc -> collapsed, onHotkey -> finished with the same text; hide -> show keeps finished; /slow + Stop -> 'Stopped'; /fail -> \"Couldn't reply\" with the error text (and Retry back to working if that error offers it).",
        "Update the listed specs; keep their intent, change only the mode they wait for and the heights.",
        "npm test; npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-3.5: Finished card smoke test"
    }
  ]
}
```

</details>
