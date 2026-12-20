# M2.7 plan: stage pill, Finished card, Reply loop and View chat

Covers all five bullets of `docs/milestones/milestone-2.7.md`. The tasks and "done when" checks are in that file; this file is the how. Each bullet still gets its own branch from an up-to-date `development` (`m2.7-1-stage-pill` … `m2.7-5-view-chat`), as CLAUDE.md says. Start after Milestone 2.6 is merged, because bullet 2 reuses its `toolLabel` and the tool events.

**Per-bullet plans** (2026-12-18): `bullet-1-stage-pill.md`, `bullet-2-stages.md`, `bullet-3-finished-card.md` (2026-12-20), `bullet-4-reply.md` (2026-12-20) and `bullet-5-view-chat.md` in this folder hold the tasks and worker manifests. Since 2026-12-20 all five bullets go on one branch, `m2.7-visuals`, not one branch per bullet. Where they differ from this file (the Figma v2 board for the look, the pet standing just above the bar, "All chats" instead of "Chat history", `reply:stage`), they win.

**Goal:** in the compact box (`ui.compact` on), sending a prompt morphs the input into a small stage pill, the pill walks through the working stages, the reply ends on a small Finished card with only that reply, Reply continues the same chat, and the full transcript only shows in View chat. One `#bar` element morphs through every state, as in 2.5, and the pet never shows a bubble.

**Look:**
- Animated draft, with the motion and every timing: https://claude.ai/artifact/GBDnJ9t2yjNfGE1bHuF5HX. Copy the motion from here.
- Figma "ClaudePet-ChatBars", section "M2.7 · Prompt flow (documentation)": https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=48-2. Copy colours, radii, padding and type from here. The prototype flow "M2.7 prompt flow" plays the loop.
  - Components: Stage pill `48-6`, Finished card `48-14`, Input bar `48-36`.
  - Frames: Compose `48-37`, Working stages `48-51` / `48-64` / `48-77` / `48-90`, Finished `48-103`, Reply `48-121`, Finished (reply) `48-148`, View chat `48-190`.
- Where the draft and Figma differ, Figma wins for the look and the draft wins for timing. Where either differs from `milestone-2.7.md`, the milestone doc wins for behaviour.
- **Approved 2026-11-23:** the new chat flow and View chat as drawn in the draft, including the "All chats (right button)" steps. For View chat and the chat list, the draft wins over the older Figma frames (`51-…`, `52-…`, `57-…`).

## Design decisions (apply to every bullet)

1. **Modes.** `Mode` grows from `collapsed | compose | chat` to six (`chats` arrives in bullet 5), in `renderer.ts` and in `MODES` in `main.ts` (keep the two lists the same; a test checks `main.ts`'s list against the renderer's type through a shared `modes.ts`, so they can't drift):

   | Mode | Drawn bar | Window (with the 12px margin) | Shows |
   |---|---|---|---|
   | `collapsed` | `83 x 40` pill | `384 x 76` | New chat, View chats (dot, bullet 5) |
   | `chats` (bullet 5) | `360 x` content, max `400` | `384 x (h + 24)` | "Chats" header, search, every chat grouped by day |
   | `compose` | `270 x 52` input | `384 x 76` | `+`, input ("Start new chat" or "Reply…"), send |
   | `working` | `160–260 x 44` stage pill | `384 x 76` | dots, stage label, Stop |
   | `finished` | `360 x` content, max `220` | `384 x (h + 24)` | header, newest reply, View chat, Reply |
   | `chat` | `360 x` content, max `400` | `384 x (h + 24)` | the whole transcript and the Reply input |

   `collapsed`, `compose` and `working` share one window size, so morphs between them are CSS only and never call `setBounds`. Only `finished`, `chat` and `chats` change the window.

2. **One bar, layered contents.** `#bar` stays the one element that morphs (`width`, `height`, `border-radius`, anchored bottom-center as in 2.5 decision 7). Inside it, each mode's contents are a layer pinned to the bar's bottom-center at its own final size (`.pill`, `#form`, new `#stage`, new `#card`, and the chat box), so nothing reflows while the bar changes size. The old layer fades out over 0–120ms, the new one fades in over 100–250ms (`opacity` plus delayed `visibility`, as 2.5 does for `.pill` and `#form`). The bar clips (`overflow: hidden`), so a large layer is revealed as the bar grows.

3. **Motion** (CSS variables at the top of `style.css`, next to `--morph` and `--ease`; one curve for everything, `cubic-bezier(0.2, 0, 0, 1)`):

   | Change | Time |
   |---|---|
   | pill → input, input → stage pill, card → Reply input | 250ms |
   | stage pill → card, card → View chat, pill → View chat (2.5) | 225ms |
   | stage label swap: new label slides up from below, old one slides up and out | 180ms |
   | stage pill width change when the label changes | 200ms |
   | new message fade-in in View chat (2.5) | 150ms |
   | `prefers-reduced-motion: reduce` | all instant (the 2.5 override already covers `body[data-mode] *`) |

   For `finished` and `chat`, main grows the window first (instant on Windows; the new area is transparent), then the bar morphs into it, the same order 2.5 uses for pill → chat. Going back down, the contents fade out first (150ms), then the window shrinks, then the bar morphs, as `collapse()` does today.

4. **Stage pill width comes from its label.** The renderer measures the label (a hidden `span` with the same font) and sets `--stage-w = clamp(160px, label + 102px, 260px)` (dots 18, gaps 20, Stop 28, padding 24, plus 12 slack). A label too long for 260 gets an ellipsis. The pill stays centered on the anchor, so it grows to both sides.

5. **Card height.** Measured like `chatHeight()`: header + reply + actions + padding, then capped at 220 by the renderer and again by main (`drawnHeight` clamp per mode). The reply area scrolls inside the card when capped, starting at its top. `box:fit('finished', h)` and `box:fit('chat', h)` share the same clamp code in main with a per-mode max (`{ finished: 220, chat: 400 }`); `FULL.height` (480) stays for the non-compact box only.

6. **Palette.** Replace the placeholder tokens in `style.css` (`--surface: #fff`, the grey `--shadow`, `#send` `#222`) with the Figma values, in one place at the top of the compact block:
   `--surface #faf9f5`, `--line #d8d5cb`, `--muted #73726c`, `--ink #292e30`, `--accent #c96442`, `--soft #efeae0` (your bubble), `--code #f0ede6`, `--ok #5f7f55` (Finished), shadow `0 8px 24px rgb(0 0 0 / 10%)` plus a 1px `--line` border. Radii: pill 22, input 26, card 24, View chat 26. Type: Inter 14/20 for messages and the label (Medium 500 for the label), 12/16 for the card header, Roboto Mono 12/18 for code. These apply to the compact box only; the full box keeps its look.

7. **The pet never shows text.** Stages reach the pet only as rows, decided in main where `mood` lives (`mood.event('send')` today): `thinking` (row 7) for Reading, Thinking and Writing, 2.6's `working` (row 1) while a tool runs, `replied` on Finished. Nothing is added to `pet.html` or `pet.ts` except the state mapping; the pet window gets no text or bubble element (bullet 1.4 checks this).

8. **Hit areas for click-through.** `checkInside()` reports the drawn part per mode: `#bar` in `collapsed`, `compose` and `working`; the card in `finished`; the chat box in `chat`. Re-sent after every mode change, as today.

9. **Keys and clicks per mode** (one table, so bullets 1, 3, 4 and 5 agree):

   | In | Esc | Click outside | Hotkey | Hide → show |
   |---|---|---|---|---|
   | `collapsed` | nothing | nothing | the kept card if one is waiting, else `compose` | `collapsed` |
   | `compose` (new chat) | `collapsed` | `collapsed` | hides | `collapsed` |
   | `compose` (Reply) | back to `finished` | `collapsed` | hides | `finished` |
   | `working` | nothing | nothing | hides, reply keeps running | `working`, or `finished` if it ended |
   | `finished` | `collapsed` | `collapsed` | opens Reply | `finished` |
   | `chat` | `finished` if the chat has a card, else `collapsed` | same as Esc | hides | the mode it came from |
   | `chats` | clears the search, then `collapsed` | `collapsed` | hides | `collapsed` |
   | `chat` opened from `chats` | back to `chats` (same as ‹ Chats) | `collapsed` | hides | `chat` |

   Unsent input text is kept in every case. Today `w.on('hide')` always sends `box:collapse(true)`; change it to send `box:restore(true)` and let the renderer pick from this table.

10. **Reuse, don't rewrite.** Streaming still goes into `#messages`, hidden while `working`, so Stop, Retry, errors and View chat work with no second rendering path. The card shows a clone of the last `.msg.assistant` node's rendered HTML (already sanitized by `markdown.ts` and link-filtered), re-wired for the code-block copy buttons with the existing `codeBlocks.ts` helper. `#send` keeps its `Send`/`Stop` text for screen readers and specs.

## Bullets

### Bullet 1: stage pill (`m2.7-1-stage-pill`)

Files: `src/renderer/modes.ts` (new, the shared list), `renderer.ts`, `style.css`, `index.html` (`#stage` with `.dots`, `#stage-label` `aria-live="polite"`, and the pill's Stop wired to the existing stop path), `src/renderer/stage.ts` + `stage.test.ts` (new), `src/main/main.ts` (`MODES` from `modes.ts`, `w.on('hide')` → restore), `src/main/petState.ts` + test (stage → row), `e2e/fixtures/fake-claude.js` (`/slow`), `e2e/stage-pill.spec.ts`.

Order inside the bullet: modes and the morph first (1.1, CSS only, check smoothness at 60Hz), then `stage.ts` (1.2), Stop and hide/show (1.3, decision 9 rows for `working`), pet rows (1.4), spec (1.5).

Risk: `send()` today switches to `chat` (`if (compact) setMode('chat')`). That line becomes `setMode('working')`; `resetChat` for a new chat stays.

### Bullet 2: working stages (`m2.7-2-stages`)

Files: `src/main/claudeBridge.ts` + test (`parseLine` returns `{ stage: 'started' | 'thinking' }`), the typed reply IPC from 2.6 (`reply:event`), `FakeBridge`, `stage.ts` (full list + `createStageClock`, 600ms minimum), `style.css` (label slide, `--stage-w` transition), `fake-claude.js` (`/stages`), `e2e/stages.spec.ts`.

Record real stream lines first (a prompt that thinks, one that searches) and save them as fixtures before writing `parseLine` changes.

### Bullet 3: Finished card (`m2.7-3-finished-card`)

Files: `index.html` (`#card`: header with status and time, `#card-reply`, actions), `renderer.ts` (`finished` mode, card fill from the last assistant message, height measure), `style.css` (card layer, scroll inside `#card-reply`), `main.ts` (per-mode max height, decision 5), `bounds.test.ts` (finished cap), `fake-claude.js` (`/long` exists from 2.5; reuse), `e2e/finished-card.spec.ts`.

Error and Stopped cards reuse `#card` with the status text and colour swapped (`--ok` for Finished, `--muted` for Stopped, the existing error colour for errors) and the existing Retry button moved into the card's actions.

### Bullet 4: Reply loop (`m2.7-4-reply`)

Files: `renderer.ts` (Reply → `compose` with `replying = true`, so Esc goes back to `finished` and `send()` skips `resetChat`), `main.ts` (`onHotkey()` on a focused card opens Reply), `main.test.ts` or the existing hotkey test, `e2e/reply-loop.spec.ts`.

### Bullet 5: View chat, all chats and the smaller bar (`m2.7-5-view-chat`)

Files: `renderer.ts` (the `chats` mode, View chat entry points, Esc and ‹ Chats, send inside View chat stays in `chat`), `index.html` (restyled `#chats` header with New chat, the View chat header, the pill's dot and tooltip), `style.css` (decision 6 sizes and the list styles below), `main.ts` (per-mode max 400 for `chat` and `chats`), `bounds.test.ts`, `e2e/view-chat.spec.ts`, `e2e/chats.spec.ts` (compact-on cases).

Follow the draft's steps 12–20 ("View chat: the whole conversation" and "All chats (right button)").

**View chat** (from the Finished card's View chat button):
- The whole conversation in a `360 x` content box, radius 26, capped at 400, then `#messages` scrolls; it opens scrolled to the newest message. Your messages are `--soft` bubbles on the right (radius 14), Claude's replies are plain text on the left, code blocks `--code` with radius 10.
- The Reply input sits at the bottom of the same box (the `360 x 52` input without its own border or shadow).
- No header when opened from the card. Esc or a click outside goes back to the card (decision 9).
- A reply sent from View chat streams in place, as today.

**All chats** (the right button on the collapsed pill, `#view-chats`):
- Today `#view-chats` opens the loaded chat, else the latest chat, else the list (`renderer.ts`, the `view-chats` click handler), and the full list only opens from `+` (`openList()`). Change `#view-chats` to always open the list, as a new `chats` mode. The one exception: with the reply-ready dot showing, it opens the waiting Finished card instead.
- Hover: the icon gets a `--soft` background (radius 18) and a dark tooltip "View chats" (11px Medium, white on `#292e30`, radius 6) to the right of the pill. Use the `title`-free custom tooltip so it shows at once.
- Click: the pill morphs (250ms, the same as New chat) into the list card: `360 x` content, radius 24, capped at 400, header and search fixed, the list scrolls under them.
- Header: "Chats" (13 Semi Bold) and a New chat pencil (28px round button) that opens compose.
- Search: the existing `#search`, restyled (`--soft` fill, radius 10, search icon, placeholder "Search chats…"). It keeps the 150ms debounce and `pet.listChats(query)`. With a query, the groups become one "Results" group and the matching text is wrapped in `<b>` (built with DOM nodes, never `innerHTML` from chat text). No match shows "No matching chats.".
- Rows: grouped Today / Yesterday / Earlier (10px uppercase `--muted` labels, by local date of `updatedAt`). Each row: title (13 Medium, Semi Bold for the current chat), one line of chat text under it (12 `--muted`, single line, ellipsis for now; a fitted summary is issue #21), and the time on the right (11 `--muted`; time today, else short date). The current chat has a `--soft` fill, hover a lighter one. Row padding 7/8/7/10, radius 12.
- Row hover swaps the time for 🗑 Delete (26px round button); ✎ Rename was dropped from the compact list in M2.7-6.4 (2026-12-20), a click anywhere on the row opens the chat. Delete asks "Delete this chat?" with Yes (red, `#b3412a`) and No (outlined) inside the row, as today; No keeps focus.
- Picking a row opens the chat in View chat (225ms) with a header: "‹ Chats" (accent, 12 Medium), the title (12 Semi Bold) and "· N messages" (12 `--muted`), a 1px `--line` rule under it. ‹ Chats goes back to the list.
- Empty: "No chats yet." in the list, as today.
- `listChats` needs the line of chat text for each row: add the start of the last assistant message (plain text, first ~80 characters) to the list entries in `chats.ts`, read from the saved chat. Old chats without it show nothing under the title.

**Reply-ready dot:** 8px, `--accent` with a 1.5px `--surface` ring, top-right of the View chats icon, shown when a reply finished while the box was hidden or collapsed, cleared once the card is seen.

## Verify (every bullet)

`npm test`; `npm run e2e` (all 2.5 specs still pass with compact off; `compact.spec.ts` is updated where the flow changed on purpose, for example sending no longer opens `chat`); by hand with `npm run dev`, side by side with the draft: each morph matches its timing, nothing jumps, the input never moves on screen, the pet has no bubble, and Windows' "Show animations" off makes everything instant.

## Not in this milestone

- Changing how the pet looks (new sprite rows or a new character).
- Attachments behind `+` (v0.2).
- Animated window resizes (Windows has none; the bar morph hides the jump).
- A Reply button on older messages (only the newest reply has one).
- A summary under each chat in the list that fits one line without "..." (issue #21).
