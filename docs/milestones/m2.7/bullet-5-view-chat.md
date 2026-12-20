# Plan: Milestone 2.7, bullet 5 (View chat, All chats and a smaller chat bar)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 5. The how for the whole milestone: `docs/milestones/m2.7/plan.md`.

The full transcript lives only in View chat, the right button on the pill opens a list of all chats, and the pill, input bar and chat box take the look of the Figma v2 board. Branch: **`m2.7-visuals`** (one branch for all of M2.7 since 2026-12-20), **after bullets 3 and 4 are committed there**: View chat opens from the Finished card, goes back to it, and the reply-ready dot opens it.

**Done when** in the compact box a three-turn chat done through Reply never shows an older message until View chat, which shows all six with a header (status dot, title, All chats, Collapse) and the Reply input at the bottom, capped at 400 tall; a reply sent from View chat streams there; Esc from View chat returns to the newest card; the right button on the pill opens the All chats list (search, Today / Yesterday / Earlier, a line of the last reply under each title, rename and delete), and picking a chat opens it in View chat with a way back to the list; a reply that ends while the box is collapsed or hidden puts a dot on that button, which opens the card; the pill, input bar and chat box match the v2 Clay row; with `ui.compact` off nothing changes; and `e2e/view-chat.spec.ts` passes.

## Design source

- **Look: Figma page "Promptling · Chat bars v2"** (board `75:118`), row **Clay**, which the user is happy with:
  - Compact pill `75:140`: 120 x 44, New chat (pencil) and **All chats** (a three-line list icon), 30px round buttons with a 16px icon, a 1 x 20 divider.
  - Chat bar `75:154`: 360 x 52, `+` attach icon, placeholder "Ask Promptling…", a quiet "↵ send" hint, a 34px round accent send button.
  - Chat mode `75:171`: header row 34 tall (8px accent status dot, chat title, All chats icon, Collapse "−" icon), 1px rule, messages (user text in a `--bubble` bubble, Claude's reply as plain text, code in a `--bubble` block), 1px rule, a 52px Reply bar ("Reply…", the same `+` and send).
  - Clay tokens: surface `#faf9f5`, border `#d8d5cb`, text `#2f2c24`, accent `#c96442`, bubble `#efeae0` (added to `style.css` in bullet 1).
- **Flow and the list:** Page 1, "M2.7 · Prompt flow" (`48:2`): View chat `48:190` / `51:169` (long, cap 400, opens at the newest message, soft fade under the header), replying here `51:213`, reply-ready dot `51:229`, the list `57:129` (groups, rows with a preview line), search `57:248`, opened chat `57:280`, empty `57:314`. Per the 2026-11-23 approval, the animated draft wins over these older frames for the list's behaviour (hover ✎ / 🗑 instead of a ⋯ menu, "Chats" as the header).

## What will exist after bullets 3 and 4 (check before starting)

- Modes (`src/main/modes.ts`): `collapsed`, `compose`, `working`, `finished`, `chat`. Main sizes `finished` up to 220 and `chat` up to 480 through `maxDrawnHeight(mode)` in `bounds.ts` (bullet 3.2; 5.4 changes the numbers there); `drawnTop()` puts the pet above the drawn part.
- The Finished card (`#card` inside `#bar`: `#card-status`, `#card-time`, `#card-body`, `#card-view`, `#card-reply`), filled by `showDone()`; kept while `doneKept` until a new chat or the next send. Reply is `compose` with the renderer's `replying` flag (Esc goes back to the card). `collapse()` is now `leave(to)`. The hotkey decision is `hotkeyAction()` in `src/main/hotkey.ts` (names from the bullet 3 and 4 plans, 2026-12-20).
- `box:restore` on hide (bullet 1.3) and the renderer's per-mode restore rules (plan.md decision 9).
- Unchanged from 611de57: the chat list in `renderer.ts` (`showList()`, `renderList()`, the `chatList` click and keydown handlers, `openList()`, the `#view-chats` handler L615-620 that opens the loaded chat, else the latest, else the list), `#chats` / `#search` / `#chat-list` in `index.html`, `chats:list` in `main.ts` (L753-760, returns `{ id, title, updatedAt }`), `Chat` and `upsert()` / `recent()` / `matches()` in `src/main/chats.ts`, and `MAX_BOX = 480` in the renderer.

If bullet 3 or 4 landed differently (names of `#card`, the per-mode max, the Reply flag), a worker stops and reports blocked, and this plan's anchors get a refresh first (as the M2.6-5 plan did in #37).

## Decisions (suggested defaults; change before 5.1 starts)

1. **v2 wins for the look; the approved draft wins for behaviour.** So View chat always has v2's header row (status dot, title, All chats, Collapse), whether it was opened from the card or from the list. Its **All chats** icon is the way back to the list (it replaces the "‹ Chats" link of the draft), and **Collapse** does what Esc does (decision 9 of plan.md: back to the card if the chat has one, else the pill).
2. **The right button is "All chats"** (v2's name and icon), tooltip "All chats", `aria-label` "All chats". The milestone's "Chat history" name is dropped. It always opens the list as a new `chats` mode, except with the reply-ready dot, when it opens the waiting card.
3. **The line under each chat in the list is stored, not read on every open:** `Chat` gets an optional `preview` (the start of the last reply, plain text, up to 80 characters), set by main when a reply is saved. Old chats without it show nothing under the title. `parseChats` drops a `preview` that is not a string.
4. **User messages in View chat follow v2:** a `--bubble` bubble aligned left, with Claude's reply as plain text under it (the M2.7 Page 1 frames put it on the right; v2 is newer). One rule in `style.css`, easy to flip.
5. **One height cap per mode, in one place in main:** `{ finished: 220, chat: 400, chats: 400 }`; the renderer reads the same numbers from a constant next to `MAX_BOX` (removed). The non-compact box stays 360 x 480.
6. **Sending from View chat stays in View chat** and streams there, with a small stage line (dots and the stage label) under the reply, as in `51:213`. It reuses bullet 2's stage clock; nothing else changes in View chat while working.
7. **Esc while a reply is still streaming in View chat goes to the previous card** (Mauricio, 2026-12-20): the card's **Reply** button is dulled (`opacity .45`, no hover, `cursor: default`) and disabled (`disabled` plus `aria-disabled`) while any reply runs, so it can't be clicked or sent; when the reply ends, the card swaps to the new reply and Reply turns on again. The hotkey's `reply` action does nothing while it is disabled. So a send from View chat keeps the old card kept (`doneKept`) until the new reply ends.

## Tasks

- [ ] **M2.7-5.1 View chat.** View chat on the card opens `chat` mode (225ms morph from the card) showing the whole conversation, scrolled to the newest message, with the v2 header row (`index.html`: a new `#chat-head` inside `#box`, shown only in compact `chat` mode, with `#chat-dot`, `#chat-title` from the chat's title, `#head-chats` "All chats" and `#head-collapse` "Collapse", both with `aria-label`s) and the Reply input at the bottom (`#bar` without its own shadow, as in chat mode today). Sending from it stays in `chat` (decision 6: a stage line `#chat-stage` under the reply while working). Esc, Collapse and a click outside go back to the card if the chat has one, else the pill; while a reply is still streaming that is the previous card with a dulled, disabled Reply that turns on and shows the new reply when it ends (decision 7). Reopening from the tray's Recent chats also opens View chat. Nothing else in compact mode grows into the transcript.
  _Done when:_ a three-turn chat done through Reply never shows an older message until View chat, which shows all six; a reply sent in View chat streams there with the stage line; Esc returns to the newest card; Esc during a streaming reply shows the previous card with Reply dulled and not clickable, and the card swaps to the new reply with Reply on when it ends.
- [ ] **M2.7-5.2 All chats list.** Add `chats` to `modes.ts` and the renderer's `Mode`. `#view-chats` always opens the list as `chats` (225ms morph from the pill), sized to its content up to 400. The list is the existing `#chats` panel restyled: header "Chats" with a New chat button that opens compose, `#search` with a search icon and "Search chats…", rows grouped Today / Yesterday / Earlier by local date (one "Results" group while searching) with the title, the `preview` line (decision 3) and the time (time today, else a short date), the current chat highlighted, and hover or focus swapping the time for ✎ Rename and 🗑 Delete (the existing actions; Delete still asks in the row, No keeps focus). Empty: "No chats yet." with a Start a chat button that opens compose. Picking a row opens it in View chat; there, **All chats** goes back to the list (decision 1). Esc in the list clears the search first, then collapses. `+` in the input keeps opening the list. Main: `chats:list` returns `preview`; the reply's save in `runReply()` sets it with a new pure `withPreview(chats, id, text)` in `chats.ts`.
  _Done when:_ `chats.test.ts` covers `withPreview` (cut at 80, Markdown left as plain text, old chats without it) and a new `groupChats(list, now)` (Today / Yesterday / Earlier across midnight); and by hand the list shows the chat under Today, search finds it, picking it opens View chat, and All chats goes back.
- [ ] **M2.7-5.3 Pill buttons and the reply-ready dot.** The pill takes v2's icons: the pencil for New chat and a three-line list icon for All chats, 30px round buttons, `--bubble` on hover, and a custom tooltip "All chats" to the right of the pill on hover (shows at once, no `title`). A small dot (8px, `--accent`, 1.5px `--surface` ring, top-right of the icon) shows when a reply finished while the box was hidden or collapsed; clicking the icon with the dot opens that Finished card instead of the list, and seeing the card clears it. The card footer and the View chat header use the same labels ("View chat", "Reply", "New chat", "All chats", "Collapse") with `aria-label`s.
  _Done when:_ a reply that ends while collapsed shows the dot, clicking it opens the card and clears it, and without the dot the button opens the list.
- [ ] **M2.7-5.4 Smaller sizes and the v2 bar.** Main's per-mode cap (decision 5): `chat` and `chats` 400, `finished` 220, in one constant (bullet 3's `maxDrawnHeight()` in `bounds.ts`), with the renderer's matching constant replacing `MAX_BOX`; `bounds.test.ts` covers the caps. Restyle the compact box to v2 Clay: the input bar (placeholder "Ask Promptling…" for a new chat, "Reply…" for a reply, a "↵ send" hint that hides once you type, 34px accent send), message text 13px, View chat radius 26 with 1px `--line` border and the v2 shadow, code blocks `--bubble` radius 10, user bubbles per decision 4, the pill radius 22. With `ui.compact` off nothing changes (all rules stay under `body[data-mode]`).
  _Done when:_ View chat and the list stop growing at 400, the full box with compact off is still 360 x 480, `bounds` tests cover the caps, and side by side with the v2 Clay row the pill, bar and chat box match.
- [ ] **M2.7-5.5 Smoke test.** `e2e/view-chat.spec.ts` (compact on, fake bridge, reduced motion): three turns through Reply; the card shows only the third reply; View chat shows all six messages and the window is at most `400 + 24` tall; a reply sent in View chat stays in `chat`; Esc returns to the card; the right button opens the list with the chat under Today and its preview; search narrows it; picking it opens View chat and All chats goes back; a reply that ends while collapsed shows the dot, and clicking it opens the card. Update `e2e/compact.spec.ts` tests that used `#view-chats` to open the loaded chat (L129), and add compact-on cases to `e2e/chats.spec.ts` only if a compact path there broke.
  _Done when:_ the spec passes, `npm run e2e` is green, and a hand check with `npm run dev` matches the v2 board and the draft flow.

**Out of scope:** themes and a theme setting (issue #34; the tokens are ready for it); a summary under each list row that fits without "…" (issue #21); a Reply button on older messages; attachments behind `+` (v0.2); the full box's look.

**Open questions:** decisions 1 to 6 (decision 7 approved 2026-12-20). The biggest are 1 (v2's header in View chat, with All chats as the way back instead of "‹ Chats") and 4 (user bubbles on the left, as in v2).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-5: View chat, All chats and a smaller chat bar",
  "branch": "m2.7-visuals",
  "base": "m2.7-visuals",
  "based_on_commit": "set when bullet 4 is committed",
  "note": "Written before bullets 3 and 4 landed: anchors are symbols, line numbers are from 611de57 and will have moved. Refresh this manifest's anchors after bullet 4 merges. Stop and report blocked if #card, the per-mode height max or the Reply flag differ from 'What will exist after bullets 3 and 4'.",
  "tasks": [
    {
      "id": "M2.7-5.1",
      "title": "View chat with the v2 header",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "risk_why": "changes where streamed replies show and how Esc/blur/hide leave chat mode; a wrong rule hides a running reply",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#box, after <header>", "lines": "L10-17", "why": "#chat-head with #chat-dot, #chat-title, #head-chats, #head-collapse; #chat-stage under #messages" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "setMode(), collapse(), pet.onOpenChat(), submit handler, the card's View chat button, Escape keydown, onCollapse/onRestore", "lines": "", "why": "chat mode from the card; send in chat stays in chat; Esc/Collapse/blur back to the card or pill; title in the header" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "Chat mode block (body[data-mode=\"chat\"])", "lines": "L109-121", "why": "header row 34px, rules, stage line, fade under the header" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-5-view-chat.md", "docs/milestones/m2.7/plan.md (decision 9)", "src/renderer/renderer.ts", "src/renderer/index.html"],
      "steps": [
        "Header: shown only in body[data-mode=\"chat\"]; #chat-title gets the chat's title (keep it in a variable set by resetChat/openChat and the first message; textContent only).",
        "From the card's View chat: setMode('chat') with --morph 225ms; scroll #messages to the bottom after the box is fitted.",
        "Submit while mode === 'chat' in compact: do not switch to working; show #chat-stage (the same stage clock output) until the reply ends, then hide it.",
        "Esc, #head-collapse and onCollapse(false) in chat: if the chat has a kept card, go to finished, else collapse(). #head-chats is a no-op until 5.2.",
        "Decision 7: a send from chat mode does not clear doneKept; #card-reply.disabled = state === 'thinking' (set in setState, with aria-disabled and a .dull class: opacity .45, no hover); onReplyEnd/onReplyError in chat mode refill the kept card (showDone without changing mode) so Esc later shows the newest reply; openReply() returns early while disabled.",
        "npm test; npm run e2e."
      ],
      "done_when": "a three-turn chat through Reply shows older messages only in View chat, which shows all six; a reply sent in View chat streams there with the stage line; Esc returns to the newest card",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-5.1: View chat with a header"
    },
    {
      "id": "M2.7-5.2",
      "title": "All chats list",
      "type": "feature",
      "area": "renderer",
      "size": "L",
      "risk": "medium",
      "risk_why": "adds a field to chats.json (existing chats must still load) and reworks the list that also renames and deletes chats; L because the list restyle, grouping and the stored preview only work together",
      "wave": 2,
      "depends_on": ["M2.7-5.1"],
      "files": [
        { "path": "src/main/modes.ts", "action": "edit", "anchor": "MODES", "lines": "", "why": "add 'chats'" },
        { "path": "src/main/chats.ts", "action": "edit", "anchor": "interface Chat, parseChats(), upsert()", "lines": "L44-62, L93-98", "why": "optional preview; withPreview(chats, id, text); groupChats(list, now)" },
        { "path": "src/main/chats.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "withPreview, groupChats, an old chats.json without preview, a non-string preview dropped" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "runReply() finally block, ipcMain.handle('chats:list')", "lines": "L480-488, L753-760", "why": "store the preview when a reply is saved; return it from chats:list; per-mode max gets chats" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "listChats", "lines": "", "why": "ChatSummary type gets preview?: string" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#chats", "lines": "L18-21", "why": "header 'Chats' with #list-new, search wrapper with icon, empty state with Start a chat" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "type Mode, showList(), renderList(), chatList click/keydown, openList(), #view-chats handler, #head-chats", "lines": "", "why": "chats mode; grouped rows with preview and time; hover actions; Esc clears search first; picking opens View chat; All chats returns to the list" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#chats, #search, #chat-list rules", "lines": "L50-60", "why": "list card styles under body[data-mode=\"chats\"] only" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-5-view-chat.md", "src/main/chats.ts", "src/renderer/renderer.ts", "src/main/main.ts"],
      "steps": [
        "chats.ts: Chat gets preview?: string; parseChats keeps it only if typeof === 'string'. export function withPreview(chats, id, text): first line(s) of text with Markdown markers stripped (#, *, `, [](), >), whitespace collapsed, cut to 80 with '…'; returns a new array. export function groupChats(list, now): [{ label: 'Today' | 'Yesterday' | 'Earlier', chats }] by local calendar date of updatedAt.",
        "main.ts runReply finally: when a reply with text is saved, chats = withPreview(chats, id, reply); saveChats(chats). chats:list maps preview too.",
        "renderer: groupChats is in main; either expose the grouping through chats:list (return groups) or copy the 10-line helper into a pure src/renderer/groups.ts with its own test. Pick the renderer copy if main's list shape must stay flat for the tray.",
        "Row markup (DOM only, never innerHTML): li > button.open > (span.title, span.preview), time, button.rename, button.delete; CSS swaps time for the buttons on li:hover / li:focus-within.",
        "#view-chats: if the dot is showing (5.3) open the card, else openList() which now setMode('chats'). #head-chats in View chat: openList().",
        "Esc in #chats: if search.value, clear it and re-render; else collapse().",
        "Tests; npm test; npm run e2e (chats.spec)."
      ],
      "done_when": "chats.test.ts covers withPreview and groupChats; by hand the list shows the chat under Today, search finds it, picking opens View chat, All chats goes back",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-5.2: All chats list"
    },
    {
      "id": "M2.7-5.3",
      "title": "Pill buttons and the reply-ready dot",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.7-5.2"],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": ".pill, #view-chats", "lines": "L41-50", "why": "v2 list icon, aria-label 'All chats', tooltip span, dot span" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "onReplyEnd / onReplyError, onRestore, #view-chats handler, finished mode entry", "lines": "", "why": "set the dot when a reply ends while collapsed or hidden; clear it when the card is shown" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ".pill button, .pill svg", "lines": "L87-91", "why": "30px buttons, --bubble hover, tooltip, dot" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-5-view-chat.md", "src/renderer/renderer.ts", "src/renderer/index.html"],
      "steps": [
        "Dot: let ready = false; on reply end/error, if compact and (mode === 'collapsed' or the box is hidden) set ready and show the dot; entering finished clears it.",
        "Tooltip: a span.tip inside #view-chats, shown on :hover and :focus-visible, positioned right of the pill, white 11px on --ink, radius 6.",
        "npm test."
      ],
      "done_when": "a reply that ends while collapsed shows the dot, clicking opens the card and clears it, and without the dot the button opens the list",
      "verify": ["npm test", "npm run dev"],
      "commit": "M2.7-5.3: All chats button and reply-ready dot"
    },
    {
      "id": "M2.7-5.4",
      "title": "Smaller sizes and the v2 bar",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-5.3"],
      "files": [
        { "path": "src/main/main.ts", "action": "edit", "anchor": "the per-mode max from bullet 3, box:fit handler", "lines": "", "why": "chat and chats 400, finished 220, one constant" },
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "near drawnTop()", "lines": "", "why": "export the per-mode caps (pure) so bounds.test.ts can cover them" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "caps per mode; compact off untouched" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "MAX_BOX, PLACEHOLDER, fit()", "lines": "L530-531, L554-562", "why": "matching cap constant; 'Ask Promptling…' placeholder; hint hides once typing" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#form", "lines": "L51-55", "why": "the '↵ send' hint span" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "compact block from :root onwards", "lines": "L66-126", "why": "v2 Clay look for the bar, messages, View chat, code blocks" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-5-view-chat.md", "src/renderer/style.css", "src/main/main.ts", "src/main/bounds.ts"],
      "steps": [
        "bounds.ts: export const MODE_MAX = { finished: 220, chat: 400, chats: 400 } as const; main clamps drawnHeight with MODE_MAX[mode] ?? BAR_HEIGHT.",
        "renderer: same numbers in a const (comment: keep in step with MODE_MAX in src/main/bounds.ts); fit() uses it.",
        "CSS: every new rule under body[data-mode]; check the full box with ui.compact false looks unchanged.",
        "Tests; npm test; compare with the v2 board side by side."
      ],
      "done_when": "View chat and the list stop at 400, the compact-off box is still 360x480, bounds tests cover the caps, and the pill, bar and chat box match the v2 Clay row",
      "verify": ["npm test", "npm run e2e", "npm run dev with ui.compact true and false"],
      "commit": "M2.7-5.4: smaller sizes and the v2 chat bar"
    },
    {
      "id": "M2.7-5.5",
      "title": "View chat smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-5.4"],
      "files": [
        { "path": "e2e/view-chat.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the bullet's smoke test" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "test('View chats on the pill opens the loaded chat')", "lines": "L129-134", "why": "the right button now opens the list" },
        { "path": "e2e/chats.spec.ts", "action": "edit", "anchor": "", "lines": "", "why": "only if a compact-on path there broke" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-5-view-chat.md", "e2e/compact.spec.ts", "e2e/reply-loop.spec.ts"],
      "steps": [
        "Three turns through Reply (helpers from reply-loop.spec.ts); assertions as in the task text; window height <= 424 in chat and chats.",
        "Dot: collapse, send through the hotkey path or main's exported functions so the reply ends while collapsed, then check the dot and that clicking opens finished.",
        "npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-5.5: View chat smoke test"
    }
  ]
}
```

</details>
