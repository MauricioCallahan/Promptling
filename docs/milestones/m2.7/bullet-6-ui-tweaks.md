# Plan: Milestone 2.7, bullet 6 (UI tweaks from the Dec 20 Figma draft)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 6. The how for the whole milestone: `docs/milestones/m2.7/plan.md`.

Five small tweaks to the compact box that Mauricio asked for on 2026-12-20 and drew as a Figma draft: a pill that hugs its two icons, a 25% narrower New chat bar, no "↵ send" hint, a centred bold send arrow, All chats opening with the same morph as New chat, and no ✎ pencil on the All chats rows. Compact mode only (`ui.compact` on); with it off nothing changes. Branch: **`m2.7-ui-tweaks`**, made from `origin/m2.7-visuals` at `3b6461e` (bullets 1 to 5 done), and it lands on `m2.7-visuals` like the rest of M2.7.

**Done when** in the compact box the collapsed pill is about 83 x 40 (4px padding around the two 30px buttons, 6px either side of the divider, radius 20) at the same bottom-center spot with the pet just above it; New chat and Reply open a 270 x 52 bar (the Finished card, View chat and All chats stay 360 wide) with no "↵ send" hint and a drawn, bold arrow centred in the 34px send circle (Stop still a square); the pill's All chats button grows the pill into the list with the same morph as New chat (250ms, like New chat; it was 225ms until Mauricio asked to match them, icons fade out, the list fades in; instant with reduced motion); the All chats rows have no ✎ Rename, hover shows only 🗑 Delete with its in-row confirm, and a click anywhere else on a row opens the chat in View chat; with `ui.compact` off the box looks and works as before; and `e2e/ui-tweaks.spec.ts` passes.

## Design source

- The Figma draft Mauricio approved for implementation on 2026-12-20 (the five tweaks). Numbers used here: pill 83 x 40, radius 20, 4px padding, 6px gap either side of the 1px divider; compose bar 270 x 52, 14px text, 34px send; send icon: Lucide `arrow-big-up-dash` (ISC; Mauricio picked it on 2026-12-20), 18px, white stroke 2.25, round caps.
- 4 + 30 + 6 + 1 + 6 + 30 + 4 = 81, so the buttons sit centred in the 83 wide pill (1px slack each side, as the draft has it).

## What is there today (`3b6461e`, read for this plan)

- `src/renderer/style.css` `:root` L66-81: `--pill-w: 120px`, `--pill-h: 44px`, `--bar-w: 360px`, `--bar-h: 52px`. `--pill-h` is used by the collapsed pill (L91), the tooltip (L99) **and the working stage pill** (L125). `body[data-mode] #bar { border-radius: 22px }` (L229) only wins in `collapsed` (every other mode has a more specific rule).
- `--bar-w` sizes `#bar` in every non-collapsed mode (L118), `#form` (L104, so also View chat's Reply bar), the Finished card (L141-142).
- `#send-hint` in `src/renderer/index.html` L74; its CSS L234-235. `#send` is drawn by `body[data-mode] #send::before { content: '↑' }` (L111), a text glyph that is not optically centred; Stop is `#send.stop::before { content: '■' }` (L112). `setState()` in `renderer.ts` L103-116 sets `sendButton.textContent` (L109), which would wipe any child element.
- `src/main/bounds.ts` `PILL_TOP = 20` / `BAR_TOP = 12` and `drawnTop()` L26-33: the pet stands on the drawn top. `PILL_TOP` serves both `collapsed` and `working`. Main's window is `COMPACT_WIDTH = 384` (`main.ts` L43-46) in every mode.
- All chats: `openList()` (`renderer.ts` L914-918) calls `showList(true)` (L483-493), which sets `bar.hidden = true` (L486), then `setMode('chats')`. `setMode()` (L750-782) already gives `--morph` 225ms for `collapsed → chats` (L756), but nothing uses it: the pill vanishes, the window jumps to the list's height and `#box` only fades its background (L173). That is the missing morph.
- Rows: `renderList()` (L494-556) appends `button('rename', '✎', 'Rename')` and `button('delete', '🗑', 'Delete')` (L524) in both boxes; CSS L218-220 swaps the time for both on hover. `.open` (title + preview) already fills the row (`flex: 1`, L55), and the click handler (L568-595) opens it through `pet.openChat()`. The only other way to rename is none: `chat:rename` (`main.ts` L738) is only sent from this list; the tray has no rename.
- e2e that assert the old sizes: `e2e/compact.spec.ts` L67 (`#bar` 120 wide) and L77 (360 wide in compose); `e2e/stage-pill.spec.ts` L48 (pet gap 20 while collapsed). `e2e/chats.spec.ts` L88-98 clicks `button.rename`, but with `ui.compact: false` (L32), so it must keep passing unchanged.

## Decisions (suggested defaults; change before 6.1 starts)

1. **The stage pill stays 44 tall.** Only the collapsed pill becomes 40. A new `--stage-h: 44px` takes over `--pill-h`'s use in the working rule, and `drawnTop()` gets two pill values: `collapsed` 24 (12 margin + 52 - 40), `working` 20 as today.
2. **The window stays 384 wide** in every mode. The compose bar is 270 drawn inside it, centred, and the extra room is transparent and click-through (only `#bar` is a hit area in compose). No change in `main.ts`.
3. **Only compose is 270.** A new `--compose-w: 270px` sizes `#bar` and `#form` in `compose` (New chat and Reply). View chat's Reply bar, the Finished card and the list stay `--bar-w` 360. Card → Reply narrows sideways around the bottom-center; that is fine.
4. **The send arrow is an inline SVG** inside `#send` (the pill icons are inline SVG already; a `data:` mask may be blocked by the `default-src 'self'` CSP), with the Send/Stop text moved into a `<span class="label">` so `setState()` no longer wipes it. Specs reading `#send` text keep working.
5. **The All chats morph is a clip on `#box`**, because `chats` is a box mode (the window grows to the list) and not a bar size: from the pill's rect at the bottom-center to the full box, `var(--morph)` (250ms, the New chat speed) `var(--ease)`, only when the list opens from the collapsed pill (from `+` or View chat's All chats it opens as today). The pill's icons fade out with the existing `.pill` rule (`#bar` stays in the DOM in compact `chats`, absolutely placed at the pill's spot, transparent and `pointer-events: none`), and `#chats` fades in after 100ms, like `#form` does. The reverse (list → pill) is not part of this bullet.
6. **Rename goes away in the compact box.** The full box (`ui.compact` off) keeps ✎ Rename. In the compact list a click anywhere on a row that is not 🗑 Delete (or the Yes/No of its confirm) opens the chat.

## Tasks

- [ ] **M2.7-6.1 Tighter collapsed pill.** `style.css`: `--pill-w: 83px`, `--pill-h: 40px`, new `--stage-h: 44px` used by the working rule (L125) instead of `--pill-h`, and the collapsed radius from `calc(var(--pill-h) / 2)` (drop the `22px` override at L229). `.pill` keeps `gap: 6px` and centred 30px buttons. `bounds.ts`: `drawnTop()` returns 24 for `collapsed` (new `PILL_TOP = 24`) and 20 for `working` (new `STAGE_TOP = 20`), so the pet keeps standing just above the smaller pill. The tooltip follows the vars. Update `bounds.test.ts`, `e2e/compact.spec.ts` L67 (83) and `e2e/stage-pill.spec.ts` L48 (24), and the `collapsed` row of `plan.md`'s size table.
  _Done when:_ `npm test` passes with `drawnTop('collapsed', true) === 24` and `drawnTop('working', true) === 20`; `npm run e2e` is green; by hand the pill is 83 x 40 at the same spot, the pet stands just above it, and the stage pill is unchanged.
- [ ] **M2.7-6.2 Narrower New chat bar, no hint, centred arrow.** `style.css`: `--compose-w: 270px` for `#bar` and `#form` in `compose` only (decision 3). Remove `#send-hint` from `index.html` (L74) and its CSS (L234-235). Replace the `↑` glyph with Lucide's `arrow-big-up-dash` as an inline SVG in `#send` (`viewBox="0 0 24 24"`, its two paths, ISC notice in a comment, `stroke-width: 2.25`, round caps and joins, white, 18px), centred by the existing `place-items: center`, hidden with `ui.compact` off and while `.stop` (Stop keeps its square). The text moves into `#send .label`, set by `setState()`. Update `e2e/compact.spec.ts` L77 (270) and the `compose` row of `plan.md`'s size table.
  _Done when:_ by hand New chat and Reply open a 270 x 52 bar in the same 384 x 76 window, no "↵ send" shows, the arrow sits in the middle of the orange circle and reads bolder, Stop still shows a square in View chat, the card and View chat are still 360 wide, the full box's Send button looks as before; `npm test` and `npm run e2e` pass.
- [ ] **M2.7-6.3 All chats opens with the New chat morph.** Move the `--morph` choice out of `setMode()` into a pure `src/renderer/morph.ts`: `morphMs(from, to)` (today's rule: 225 for pill or card → `chat` / `chats` and stage pill → card, else 250) and `pillToList(from, to)` (`collapsed → chats`), with `morph.test.ts` (added to the `test` script). `setMode()` sets `--morph` from it and `body.dataset.morph = 'list'` when `pillToList`, else removes it. `showList()` leaves `#bar` shown in compact mode; CSS (decision 5): in `chats`, `#bar` sits absolutely at the pill's spot, transparent, `pointer-events: none`, `#form` hidden, so only the `.pill` fade (100ms) shows; `body[data-mode="chats"][data-morph="list"] #box` runs a `list-open` keyframe (`clip-path: inset(calc(100% - var(--pill-h)) calc(50% - var(--pill-w) / 2) 0 round calc(var(--pill-h) / 2))` to `inset(0 round <the chats box radius>)`) over `var(--morph) var(--ease)`, and `#chats` fades in over 150ms after 100ms. Reduced motion: the existing rule makes it instant.
  _Done when:_ `morph.test.ts` covers `collapsed → compose` 250, `collapsed → chats` 250 (same as New chat), `chat → chats` 250 and `pillToList` only for `collapsed → chats`; by hand at 60Hz the pill grows into the list like it grows into the input (and `+` / View chat's All chats still open it as before); with reduced motion it opens at once; `npm test` and `npm run e2e` pass.
- [ ] **M2.7-6.4 No pencil on All chats rows.** `renderList()`: in compact mode the row gets the time and 🗑 Delete only (✎ Rename stays in the full box). `style.css` L218-220: hover or focus swaps the time for Delete only. The `chatList` click handler: in compact mode a click on a row (`li[data-id]`) that hits no button and is not in its delete confirm opens the chat, the same as `.open`. Note the drop in `plan.md` (the list's row hover line, L120).
  _Done when:_ by hand the compact list rows show no ✎, hover shows only 🗑 with its Yes/No confirm, a click on the title, the preview or the row's gap opens View chat; `e2e/chats.spec.ts` (full box, rename) still passes; `npm test` and `npm run e2e` pass.
- [ ] **M2.7-6.5 Smoke test.** `e2e/ui-tweaks.spec.ts` (compact on, `PROMPTLING_BRIDGE=fake`, reduced motion except where noted): the collapsed `#bar` is 83 x 40 (±1) with a 20px radius and the pet's bottom 24 below the window top; New chat gives a 270 x 52 `#bar` in a 384 x 76 window; no `#send-hint` in the page; the arrow SVG's box centre is within 0.5px of `#send`'s centre and `#send` reads "Send"; after a send the card is 360 wide; with motion on (`emulateMedia({ reducedMotion: 'no-preference' })`, as `reply-loop.spec.ts` does) clicking `#view-chats` reaches `chats` with `--morph` 250ms and a running `list-open` animation on `#box`, the same as New chat's 250ms; the list's rows have no `button.rename`, hovering one shows only `button.delete`, and clicking its title opens View chat.
  _Done when:_ the spec passes, `npm run e2e` is green, and a hand check with `npm run dev` matches the Dec 20 Figma draft.

**Out of scope:** a reverse morph from the list back to the pill; changing the stage pill, the Finished card, View chat or the list's width; a narrower window; any rename path elsewhere (tray, View chat header); themes (#34); the full box's look.

**Open questions:**
1. Decision 1: should the stage pill also shrink to 40? Default: no, it stays 44.
2. Decision 6: with Rename gone from the compact list, a chat in the compact box can no longer be renamed (the tray has no rename; only the full box has it). Default: accept for now, and add a rename later (e.g. on View chat's title) if missed.
3. Pill width: the content is 81 wide; the draft says about 83. Default: 83, buttons centred.
4. Unrelated, seen while planning: the Finished card's ✓ (`#card-status[data-tone="ok"]::before`, `style.css` L147) uses a `data:` SVG mask under `default-src 'self'`, which Chromium may block for images. Not checked; worth a look by hand, not part of this bullet.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-6: UI tweaks from the Dec 20 Figma draft",
  "branch": "m2.7-ui-tweaks",
  "base": "m2.7-visuals",
  "based_on_commit": "3b6461e",
  "note": "All M2.7 work lands on m2.7-visuals; this branch was made from origin/m2.7-visuals at 3b6461e. Every task edits src/renderer/style.css, so the tasks run one after another. Compact mode only: every new CSS rule stays under body[data-mode], and ui.compact off must look and work as before.",
  "tasks": [
    {
      "id": "M2.7-6.1",
      "title": "Tighter collapsed pill",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ":root (--pill-w, --pill-h); working rule body[data-mode=\"working\"]:not([data-mode=\"collapsed\"]) #bar; body[data-mode] #bar { border-radius: 22px }", "lines": "L66-81, L125, L229", "why": "83 x 40 pill, radius 20, new --stage-h: 44px so the stage pill is unchanged" },
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "PILL_TOP, BAR_TOP, drawnTop()", "lines": "L26-33", "why": "collapsed 24, working 20 (new STAGE_TOP), compose and box modes 12" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "test('drawnTop: 20 for the pill modes, 12 for the others, 0 with compact off')", "lines": "L97-103", "why": "collapsed 24, working 20" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "test('opens collapsed: only the pet and the small pill')", "lines": "L67", "why": "#bar width 83" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "test('sending shows the stage pill: ...')", "lines": "L48", "why": "pet gap 24 while collapsed (L60 working stays 20)" },
        { "path": "docs/milestones/m2.7/plan.md", "action": "edit", "anchor": "size table, collapsed row", "lines": "L23", "why": "83 x 40 pill" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-6-ui-tweaks.md", "src/renderer/style.css", "src/main/bounds.ts"],
      "steps": [
        "style.css :root: --pill-w: 83px; --pill-h: 40px; add --stage-h: 44px with a comment (the working stage pill).",
        "In the working rule (L125) use var(--stage-h) for height and border-radius instead of var(--pill-h).",
        "Delete body[data-mode] #bar { border-radius: 22px; } (L229): L91 already gives calc(var(--pill-h) / 2) = 20 to the collapsed pill, and every other mode has a more specific radius. Check compose (26), finished (24), chat and chats are unchanged in the devtools.",
        "bounds.ts: PILL_TOP = 24 (12 margin + 52 slot - 40 pill), new STAGE_TOP = 20 (52 - 44); drawnTop: collapsed -> PILL_TOP, working -> STAGE_TOP, else BAR_TOP. Update the comment above it.",
        "bounds.test.ts: rename the test to say 24 for the pill, 20 for the stage pill; assert both.",
        "compact.spec.ts L67: toBe(83). stage-pill.spec.ts L48: 24 instead of 20.",
        "npm test; npm run e2e; npm run dev and look at the pill, its tooltip and the pet's spot."
      ],
      "done_when": "drawnTop gives 24 collapsed and 20 working, the pill is 83 x 40 at the same spot with the pet just above it, the stage pill is unchanged, npm test and npm run e2e pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-6.1: tighter collapsed pill"
    },
    {
      "id": "M2.7-6.2",
      "title": "Narrower New chat bar, no send hint, centred bold arrow",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.7-6.1"],
      "files": [
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ":root; body[data-mode] #form; body[data-mode]:not([data-mode=\"collapsed\"]) #bar; body[data-mode] #send, #send::before, #send.stop::before; #send-hint rules", "lines": "L66-81, L104, L110-112, L118, L234-235, L238", "why": "--compose-w 270 for compose only; drawn SVG arrow; drop the hint" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#form: #send-hint, #send", "lines": "L74-75", "why": "remove the hint; #send gets an inline SVG arrow and a span.label holding Send" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "setState(), const sendButton", "lines": "L16, L109", "why": "set the label span's text, not the button's, so the SVG stays" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "test('New chat turns the pill into the focused input ...')", "lines": "L77", "why": "#bar width 270" },
        { "path": "docs/milestones/m2.7/plan.md", "action": "edit", "anchor": "size table, compose row", "lines": "L25", "why": "270 x 52 input" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-6-ui-tweaks.md", "src/renderer/style.css", "src/renderer/index.html", "src/renderer/renderer.ts (setState, expand, openReply)"],
      "steps": [
        "style.css :root: add --compose-w: 270px (the New chat / Reply bar; --bar-w stays 360 for the card, View chat and the list).",
        "Compose only: #bar width var(--compose-w) in body[data-mode=\"compose\"] (needs to beat body[data-mode]:not([data-mode=\"collapsed\"]) #bar at L118, e.g. body[data-mode=\"compose\"]:not([data-mode=\"collapsed\"]) #bar); #form width var(--compose-w) in every mode except chat, where it stays var(--bar-w). The 384 x 76 window and main.ts do not change (decision 2).",
        "index.html: delete the #send-hint span. #send becomes <button type=\"submit\" id=\"send\"><svg class=\"send-arrow\" viewBox=\"0 0 24 24\" aria-hidden=\"true\">(Lucide arrow-big-up-dash paths)</svg><span class=\"label\">Send</span></button>.",
        "renderer.ts: const sendLabel = sendButton.querySelector('.label')!; setState sets sendLabel.textContent (Send / Stop). Nothing else reads the button's children.",
        "style.css: .send-arrow { display: none } (full box unchanged); body[data-mode] .send-arrow { display: block; width: 18px; height: 18px; fill: none; stroke: #fff; stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round }; body[data-mode] #send.stop .send-arrow { display: none }. Drop the '↑' content (L111) and keep the square only for .stop (content '■', white, 11px). Remove the two #send-hint rules (L234-235).",
        "Check expand() and openReply(): they compare bar.offsetWidth with form.offsetWidth, which are now both 270 in compose; a Reply from the 360 card still waits for the width/height transitionend.",
        "compact.spec.ts L77: toBe(270).",
        "npm test; npm run e2e; npm run dev with ui.compact true and false (the full box's Send button must look as before)."
      ],
      "done_when": "New chat and Reply open a 270 x 52 bar in the 384 x 76 window, no ↵ send hint, the arrow is centred and bolder, Stop is still a square, card / View chat / list stay 360, the full box is unchanged, npm test and npm run e2e pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-6.2: narrower New chat bar and a centred send arrow"
    },
    {
      "id": "M2.7-6.3",
      "title": "All chats opens with the New chat morph",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "risk_why": "keeps #bar in the DOM in compact chats mode; if it is not transparent and pointer-events: none it covers the last row and eats clicks",
      "wave": 3,
      "depends_on": ["M2.7-6.2"],
      "files": [
        { "path": "src/renderer/morph.ts", "action": "create", "anchor": "morphMs(), pillToList()", "lines": "", "why": "pure: which morph time and whether the pill grows into the list" },
        { "path": "src/renderer/morph.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test for both functions" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/morph.test.js after groups.test.js" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "imports; setMode(); showList()", "lines": "L1-8, L750-782 (L756), L483-493 (L486)", "why": "--morph and data-morph from morph.ts; keep #bar shown in compact chats" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "the hide rule for #form (L120-123); chats block from L198; the reduced-motion rule L160-162", "lines": "L120-123, L166, L173, L198-226", "why": "#bar at the pill spot in chats, #form hidden there, list-open keyframe, #chats fade-in" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-6-ui-tweaks.md", "src/renderer/renderer.ts (setMode, showList, openList, expand)", "src/renderer/style.css (L90-123, L160-178, L198-226)", "src/renderer/groups.test.ts (test style)"],
      "steps": [
        "morph.ts: export type Mode union like renderer's; export function morphMs(from, to): 225 | 250 with exactly today's rule from setMode L756 ((from collapsed or finished) and (to chat or chats), or working -> finished => 225; else 250). export function pillToList(from, to): boolean => from === 'collapsed' && to === 'chats'.",
        "morph.test.ts: collapsed->compose 250, collapsed->chats 225, finished->chat 225, working->finished 225, chat->chats 250, compose->chats 250; pillToList true only for collapsed->chats. Add dist/renderer/morph.test.js to package.json's test script.",
        "setMode(): document.body.style.setProperty('--morph', `${morphMs(mode, m)}ms`); if (pillToList(mode, m)) document.body.dataset.morph = 'list'; else delete document.body.dataset.morph. Do both before mode = m.",
        "showList(): messages.hidden = thinking.hidden = open; bar.hidden = open && !compact (the full box keeps hiding it).",
        "CSS: add body[data-mode=\"chats\"] #form to the hide rule at L120-123. body[data-mode=\"chats\"] #bar (more specific than L118): position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); width: var(--pill-w); height: var(--pill-h); margin: 0; background: transparent; box-shadow: none; pointer-events: none. The .pill fade-out rule (L123) already applies.",
        "CSS: @keyframes list-open { from { clip-path: inset(calc(100% - var(--pill-h)) calc(50% - var(--pill-w) / 2) 0 round calc(var(--pill-h) / 2)); } to { clip-path: inset(0 round 16px); } } (16px = the chats #box radius at L166; use whatever that rule says). body[data-mode=\"chats\"][data-morph=\"list\"] #box { animation: list-open var(--morph) var(--ease); } and body[data-mode=\"chats\"][data-morph=\"list\"] #chats { animation: list-fade 150ms linear 100ms backwards; } with @keyframes list-fade { from { opacity: 0; } }.",
        "Reduced motion: the rule at L160-162 already sets animation: none on body[data-mode] *; check it covers #box and #chats.",
        "By hand (npm run dev, motion on): pill -> list grows like pill -> input; + in the input and All chats in View chat open the list with no clip; Esc in the list still collapses; the last row is clickable; leaving the list (New chat, a row, Esc) shows #bar normally again.",
        "npm test; npm run e2e (view-chat.spec, compact.spec, chats.spec)."
      ],
      "done_when": "morph.test.ts covers the times and pillToList; the pill grows into the list in 225ms with the icons fading out and the list fading in, instant with reduced motion; other ways into the list are unchanged; npm test and npm run e2e pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-6.3: All chats opens with the New chat morph"
    },
    {
      "id": "M2.7-6.4",
      "title": "No pencil on All chats rows",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-6.3"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "renderList() row(); chatList click handler", "lines": "L524, L568-595", "why": "no Rename button in compact; a click anywhere on a compact row opens it" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "body[data-mode=\"chats\"] #chat-list li:is(:hover, :focus-within) rules", "lines": "L218-220", "why": "hover swaps the time for Delete only" },
        { "path": "docs/milestones/m2.7/plan.md", "action": "edit", "anchor": "All chats row hover line", "lines": "L120", "why": "note that M2.7-6.4 dropped ✎ Rename from the compact list" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-6-ui-tweaks.md", "src/renderer/renderer.ts (renderList, the chatList click and keydown handlers)", "e2e/chats.spec.ts L88-98"],
      "steps": [
        "row(): li.append(open, ...(compact ? [time] : [button('rename', '✎', 'Rename')]), button('delete', '🗑', 'Delete')). The full box keeps Rename; the rename branch of the click handler and the keydown handler stay for it.",
        "Click handler: let action = closest('button')?.className; if (!action && compact && li?.dataset.id && !li.querySelector('.yes')) action = 'open'; so a click on the row's gap or time opens the chat, but not the text of a delete confirm.",
        "CSS L218-220: comment 'Hover or focus swaps the time for Delete.'; li:not(:hover, :focus-within) > .delete { display: none }.",
        "plan.md L120: Rename dropped from the compact list (M2.7-6.4, 2026-12-20); Delete with its in-row confirm stays.",
        "npm test; npm run e2e (chats.spec.ts must pass unchanged: it runs the full box)."
      ],
      "done_when": "compact rows have no ✎, hover shows only 🗑 with Yes/No, a click anywhere else on a row opens View chat, the full box still renames, npm test and npm run e2e pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-6.4: no rename pencil on All chats rows"
    },
    {
      "id": "M2.7-6.5",
      "title": "UI tweaks smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-6.4"],
      "files": [
        { "path": "e2e/ui-tweaks.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the bullet's smoke test" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-6-ui-tweaks.md", "e2e/compact.spec.ts (launch, windows, mode, send)", "e2e/stage-pill.spec.ts (petGap)", "e2e/reply-loop.spec.ts L78-86 (switching reduced motion)"],
      "steps": [
        "Launch like compact.spec.ts: PROMPTLING_BRIDGE=fake, a temp --user-data-dir, compact is the default; emulateMedia reducedMotion 'reduce'; serial.",
        "Collapsed: #bar getBoundingClientRect 83 x 40 (±1), getComputedStyle borderRadius '20px'; petGap (as in stage-pill.spec) 24 ±1.",
        "New chat: #bar 270 x 52 (±1), window still 384 x 76; page.locator('#send-hint') has count 0; #send has text 'Send'; the centre of #send .send-arrow's box is within 0.5px of #send's centre on both axes. Esc.",
        "New chat, send 'hi', wait for finished; #bar width 360 (the card is unchanged). Esc to the pill.",
        "Morph: emulateMedia reducedMotion 'no-preference'; click #view-chats; mode 'chats'; body style --morph '225ms'; document.getElementById('box').getAnimations() includes one with animationName 'list-open' and duration 225. Esc to the pill; click #new-chat; --morph '250ms'. Esc; back to reducedMotion 'reduce'.",
        "Rows: open the list; #chat-list li[data-id] button.rename has count 0; hover the row: button.delete visible and no other button but .open; click the row's .title; mode becomes 'chat' and #chat-title reads 'hi'.",
        "npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-6.5: UI tweaks smoke test"
    }
  ]
}
```

</details>
