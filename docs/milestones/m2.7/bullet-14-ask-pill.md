# Plan: Milestone 2.7, bullet 14 (the Ask pill and home screen)

## Context

After bullet 8 the collapsed pill still has two icon buttons: New chat (pencil, `#new-chat`) and All chats (list, `#view-chats`, with the reply-ready dot and an "All chats" tooltip). Mauricio approved a new start in Figma "ClaudePet-ChatBars" (file `HTnMMqGS3EOUU6k7f6Qh57`), section "Ask pill + home screen · animated" (node `141:117`) and "Send arrow options" (node `146:117`, option two): one **Ask pill** that opens the empty chat, and the empty chat becomes a **home screen** that also lists your recent chats. It reuses bullet 8's `compose()` and `addEmpty()`, the All chats list (`openList()`, `pet.listChats()`, `pet.openChat()`) and the list's time logic in `groups.ts`.

Goal: in compact mode the pill is one "Ask Promptling…" button that opens the empty chat, and the empty chat shows the starters, your last 3 chats and a link to All chats.

**Done when** in the compact box the collapsed pill is one "Ask Promptling…" button (spark icon, about 160 x 44, no hotkey chip) that lifts slightly with a clay spark on hover; clicking it (or the hotkey) opens the empty chat, which shows "What should we build?", "Pick a starter, or type below.", the 3 starters, a "Recent" label with the last 3 other chats (title and a short time such as "2m", "Yesterday", "Mon") and "All chats →"; a recent row opens that chat in the chat box, the link opens All chats; with no saved chats only the starters show; the reply-ready dot sits on the Ask pill and clicking the pill then opens the kept card; and the send button shows Lucide `arrow-up`.

The new flow (only the start changes):

```
collapsed Ask pill --click / hotkey--> chat box: home screen (starters, Recent rows, "All chats →")
Ask pill with the reply-ready dot --click--> Finished card (the kept reply)
home screen --Recent row--> chat box with that chat (through main's openChat, like the list)
home screen --All chats →--> All chats list (openList(), like #head-chats)
chat box header #head-chats --> All chats list (unchanged)
```

Decisions:
- The Ask pill is one `button#ask` inside `.pill` (`aria-label="Ask Promptling"`, visible text "Ask Promptling…"). `#new-chat`, `#view-chats`, the divider and `#all-chats-tip` are removed. No hotkey chip.
- Drawn size 160 x 44 (`--pill-w: 160px`, `--pill-h: 44px`, radius 22), the same height as the stage pill. The window stays 384 x 76; only `PILL_TOP` in `bounds.ts` changes, from 24 to 20 (`12 + 52 - 44`), so the pet still stands just above the pill. `morph.ts` has no sizes and does not change.
- Click: `!readyDot.hidden && doneKept ? setMode('finished') : compose()` (the old `#view-chats` dot rule, else New chat). The hotkey (`pet.onCompose`) is unchanged.
- Recent rows: `pet.listChats()` (main already returns them newest first), the current chat left out, at most 3. A row click calls `pet.openChat(id)`, as a list row does. Titles are user text: `textContent` only.
- With no other saved chats there is no "Recent" label, no rows and no "All chats →" link: only the title, hint and starters.
- Time label: a pure `ago(at, now, locale?)` in a new `src/renderer/recent.ts`: under a minute "now", under an hour "Nm", the same day "Nh", the day before "Yesterday", the 5 days before that the short weekday ("Mon"), older a short date ("Dec 18", as `rowTime` does). It reuses `dayStart` from `groups.ts` (exported).
- Hover (and keyboard focus) on the pill: `#bar` moves up 2px with a stronger shadow and the spark turns `--clay-accent`, 150ms; instant with reduced motion.
- The Ask pill's spark is the Lucide `sparkle` icon and the send arrow becomes Lucide `arrow-up` (`<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>`, stroke 2.6, round caps and joins). Both are ISC, named in `THIRD_PARTY_NOTICES.md`.
- With `ui.compact` off nothing changes (no pill; `addEmpty()` only runs in compact mode).

Branch: `m2.7-14-ask-pill`, stacked on bullet 8 (base `claude/project-thread-mqa2p0` at `4eb3302`, the HEAD of the local `m2.7-8-empty-chat`). Line numbers below are from `4eb3302`.

## Tasks

- [ ] **M2.7-14.1 Home screen: Recent chats and All chats.** A pure `src/renderer/recent.ts` (`recentChats(list, currentId, n = 3)`, `ago(at, now, locale?)`) with `recent.test.ts`; `addEmpty()` in `renderer.ts` gets the hint "Pick a starter, or type below." and, under the starters, a "Recent" label, up to 3 `button.recent` rows (title and `ago` time) and a `button.all-chats-link` "All chats →", filled from `pet.listChats()` once it answers; `onMessageClick` opens a row through `pet.openChat(id)` and the link through `openList()`. No other chats: only the starters.
  _Done when:_ `recent.test.ts` passes, and by hand (with the list's New chat or the pill's New chat) the empty chat lists the last 3 other chats with short times, a row opens that chat, "All chats →" opens the list, a fresh profile shows only the starters, and the box with 3 rows fits in 400 without scrolling.
- [ ] **M2.7-14.2 The Ask pill replaces the two pill buttons.** `index.html` `.pill` holds one `button#ask` (spark icon, "Ask Promptling…", the `#ready-dot`); `#new-chat`, `#view-chats`, the divider and `#all-chats-tip` go, with their CSS; `--pill-w`/`--pill-h` become 160 x 44; `renderer.ts` wires `#ask` to the dot rule, else `compose()`; `PILL_TOP` in `bounds.ts` becomes 20 with `bounds.test.ts`; `THIRD_PARTY_NOTICES.md` names `sparkle`.
  _Done when:_ `bounds.test.ts` passes with 20 for the pill, and by hand the pill is one 160 x 44 "Ask Promptling…" button with the pet just above it, a click opens the empty chat, and a reply that ends while collapsed shows the dot on it and the click then opens the card.
- [ ] **M2.7-14.3 Hover lift, clay spark and the arrow-up send icon.** In `style.css`, hover or keyboard focus on the collapsed pill lifts `#bar` 2px with a stronger shadow and turns the spark `--clay-accent` (150ms, collapsed mode only); `#send`'s SVG in `index.html` becomes Lucide `arrow-up` at stroke 2.6 (`.send-arrow`), and `THIRD_PARTY_NOTICES.md` names `arrow-up` instead of `arrow-big-up-dash`.
  _Done when:_ by hand the pill lifts and its spark turns clay on hover and goes back on leave, the send button shows the plain up arrow centred in the orange circle, Stop is still a square, and `npm test` passes.
- [ ] **M2.7-14.4 Update the compact specs.** Every spec that clicks `#new-chat` or `#view-chats`, checks `#ready-dot` on All chats, or pins the 83 x 40 pill and the pet 24 below the window top (`approvals`, `compact`, `empty-chat`, `finished-card`, `reply-loop`, `stage-pill`, `stages`, `tool-activity`, `ui-tweaks`, `view-chat`) uses `#ask`, the home screen's "All chats →" or `#head-chats`, 160 x 44 and 20.
  _Done when:_ those specs pass and `grep -n "new-chat\|view-chats\|all-chats-tip" e2e/` finds nothing.
- [ ] **M2.7-14.5 Smoke test.** `e2e/ask-pill.spec.ts` (compact, FakeBridge): the pill (160 x 44, "Ask Promptling", no old buttons), a fresh profile's home with only the starters, then after 4 chats the home with 3 Recent rows (newest first, the current one left out, "now"), a row opening its chat, "All chats →" opening the list, the hover lift and clay spark, and the arrow-up send icon. `README.md` and `src/README.md` name the Ask pill, the Recent rows and `recent.ts`.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** the full box (`ui.compact` off), any bridge or main logic apart from `PILL_TOP`, the pet, the All chats list itself (rows, search, groups, the list's New chat), the `list-open` morph and `pillToList()` in `morph.ts` (kept as they are, see Open questions), a hotkey chip on the pill, changing what the hotkey does, `docs/milestones/m2.7/plan.md`'s mode table.

**Open questions:**
- The spark icon: Lucide `sparkle` (lucide-static 1.96.0, ISC), one path: `d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"`, stroke 2, round caps and joins.
- The `list-open` morph (`pillToList()`, `body[data-morph="list"]`) can no longer be reached from a click, since the pill no longer opens All chats. Default: keep it untouched (no list changes in this bullet) and drop only its e2e check; remove it in a later cleanup if wanted.
- Recent rows with a saved chat but no other: the current empty chat is never saved, so "no other chats" equals "no saved chats". Default: no label, no rows, no link.
- Time under a minute. Default: "now".
- Exact paddings of the home screen. Default: `.empty` top padding 40px stays without Recent rows and becomes 16px with them, rows 28px tall, so 3 rows fit under the 400 cap; match Figma node `141:117` where the worker can read it.

## What could break

- **Window size:** `chatHeight()` measures the last child of `#messages`, which is the `.empty` block, so the box grows when the rows arrive (the `MutationObserver` on `#messages` calls `refit()`). With 3 rows it must still fit under `CHAT_MAX` (400) or `#messages` scrolls; 14.1 tightens the top padding for that.
- **Async rows:** `pet.listChats()` answers after `addEmpty()` returns. If the chat changed or the first message removed the block meanwhile, nothing may be added: check `empty.isConnected` and that `chatId` is still the one asked for.
- **Opening the current chat:** the current chat is left out, so a row never hits the list's "streaming chat" special case; main's `openChat()` waits for any running reply, as for a list row.
- **XSS:** titles are user text and go in with `textContent`, like the list (`renderList()` L558-560).
- **Pet position:** `PILL_TOP` 24 → 20 moves the pet 4px up in collapsed mode, the same as the stage pill. The pill and the stage pill are now both 44 tall, so the pill → stage pill change no longer jumps.
- **Hover transform:** the lift's transition is set only for collapsed mode, so the `translateX(-50%)` that `chats` mode puts on `#bar` (style.css L129) never animates.
- **Saved chats and settings:** nothing stored changes; `chats.json` and the chat files are only read.
- **Specs:** after 14.2 the compact e2e specs that click `#new-chat` / `#view-chats` fail until 14.4 (as in bullet 8, where task 4 fixed the specs); `npm test` (unit tests) stays green after each task.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-14: the Ask pill and home screen",
  "branch": "m2.7-14-ask-pill",
  "base": "claude/project-thread-mqa2p0",
  "based_on_commit": "4eb3302",
  "tasks": [
    {
      "id": "M2.7-14.1",
      "title": "Home screen: Recent chats and All chats",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/recent.ts", "action": "create", "anchor": "recentChats(), ago()", "lines": "new", "why": "pick the 3 rows and their short time label, pure" },
        { "path": "src/renderer/recent.test.ts", "action": "create", "anchor": "node --test", "lines": "new", "why": "rows and time labels with a fixed clock" },
        { "path": "src/renderer/groups.ts", "action": "edit", "anchor": "dayStart", "lines": "L18-21", "why": "export it so recent.ts reuses the local-day logic" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/recent.test.js" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "addEmpty(), onMessageClick()", "lines": "L128-145, L244-266", "why": "new hint, Recent rows and the All chats link; their clicks" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "empty compact chat rules (#messages > .empty, .empty-hint, .starter)", "lines": "L255-262", "why": "Recent label, rows, link; tighter top padding with rows" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/groups.ts", "src/renderer/groups.test.ts", "src/renderer/style.css"],
      "steps": [
        "groups.ts: change `const dayStart` to `export const dayStart` (nothing else).",
        "recent.ts: `export function recentChats<T extends { id: string }>(list: T[], currentId: string, n = 3): T[]` returns the first n of list (main sends them newest first) whose id is not currentId, keeping order.",
        "recent.ts: `export function ago(at: number, now: number, locale?: string): string`: now - at under 60s (or in the future) -> 'now'; under 60 min -> `${minutes}m`; same local day -> `${hours}h`; dayStart(at) === the day before today -> 'Yesterday'; within the 5 days before that -> `toLocaleDateString(locale, { weekday: 'short' })` ('Mon'); older -> `toLocaleDateString(locale, { month: 'short', day: 'numeric' })` ('Dec 18').",
        "recent.test.ts (like groups.test.ts, fixed local dates, locale 'en-US'): recentChats leaves out the current id, keeps order, stops at 3, handles an empty list and fewer than 3; ago gives 'now' for 10s and for a future time, '2m', '59m', '3h' the same day, 'Yesterday' across midnight (23:50 the day before at 00:10), a weekday 3 days back, 'Dec 18' for 2 weeks back.",
        "package.json: append ` dist/renderer/recent.test.js` to the test script.",
        "renderer.ts addEmpty(): hint text 'Pick a starter, or type below.'. After `messages.append(empty)`, `const id = chatId; void pet.listChats().then((all) => { ... })`: return if `!empty.isConnected || id !== chatId`; `const rows = recentChats(all, id)`; return if none. Append `div.recent-label` 'Recent', a `div.recent-list` of `button.recent` (type=button, `dataset.id`, a `span.recent-title` with textContent = title, a `time.recent-time` with dateTime ISO and textContent = ago(updatedAt, Date.now())), then `button.all-chats-link` (type=button, text 'All chats →', aria-label 'All chats'). textContent only.",
        "renderer.ts onMessageClick(): before the starter branch, `const recent = target.closest<HTMLElement>('button.recent'); if (recent?.dataset.id) return pet.openChat(recent.dataset.id);` and `if (target.closest('button.all-chats-link')) return openList();` (openList is a hoisted function declaration).",
        "style.css: `.recent-label` like the list's group heads (11px, 500, uppercase, letter-spacing 0.02em, --clay-muted, margin-top 4px); `.recent-list` a column with 2px gaps; `.recent` a full-width 28px flex row (title left with ellipsis, 13px, --clay-ink; time right, 12px, --clay-muted), no border, transparent, radius 8px, padding 0 8px, hover and focus-visible --clay-bubble; `.all-chats-link` a plain 12px text button in --clay-muted, align-self flex-start, hover --clay-ink; `#messages > .empty:has(.recent-list) { padding-top: 16px; }`. Match Figma node 141:117 where readable.",
        "Check by hand that the box with 3 rows stays under 400 (no scrollbar in #messages); tighten paddings, not the cap."
      ],
      "done_when": "recent.test.ts passes, and by hand the empty compact chat lists the last 3 other chats with short times, a row opens that chat in the chat box, 'All chats →' opens the list, a fresh profile shows only the starters, and the box with 3 rows does not scroll",
      "verify": ["npm test"],
      "commit": "M2.7-14.1: home screen with recent chats and All chats"
    },
    {
      "id": "M2.7-14.2",
      "title": "The Ask pill replaces the two pill buttons",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 2,
      "depends_on": ["M2.7-14.1"],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": ".pill, #new-chat, #view-chats, #ready-dot, #all-chats-tip", "lines": "L61-70, L87", "why": "one #ask button holding the spark, the label and the dot; no tooltip" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "--pill-w, --pill-h, .pill button, #ready-dot, #all-chats-tip, .pill svg, .pill .divider", "lines": "L68-69, L93-102", "why": "160 x 44 pill, the #ask layout, the dot's new spot; drop the tooltip and divider rules" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "readyDot / setReady(), #new-chat listener, #view-chats listener", "lines": "L419-423, L961, L974-975", "why": "one #ask listener: the kept card when the dot shows, else compose()" },
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "PILL_TOP, drawnTop() comment", "lines": "L26-28", "why": "the 44px pill sits 8px into the 52px slot: 20, like STAGE_TOP" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "test('drawnTop: 24 for the pill, 20 for the stage pill, ...')", "lines": "L97-102", "why": "20 for the pill" },
        { "path": "THIRD_PARTY_NOTICES.md", "action": "edit", "anchor": "## Lucide", "lines": "L3-5", "why": "name the sparkle icon in the Ask pill too" }
      ],
      "read_first": ["src/renderer/index.html", "src/renderer/style.css", "src/renderer/renderer.ts", "src/main/bounds.ts"],
      "steps": [
        "index.html: replace the contents of `<div class=\"pill compact-only\">` with `<button type=\"button\" id=\"ask\" aria-label=\"Ask Promptling\">`, holding an inline Lucide `sparkle` SVG (`class=\"spark\"`, viewBox 0 0 24 24, aria-hidden, with the same ISC comment style as #send), `<span class=\"ask-label\">Ask Promptling…</span>` and `<span id=\"ready-dot\" hidden></span>`. Use exactly the `sparkle` path from the plan's open-points list (Lucide 1.96.0); do not make one up. Remove `<span id=\"all-chats-tip\">` (L87).",
        "style.css :root: `--pill-w: 160px; --pill-h: 44px;`.",
        "style.css: replace `.pill button` / `.pill button:hover` with `#ask`: display flex, align-items center, gap 8px, width 100%, height 100%, padding 0 16px, border 0, border-radius inherit, background none, color var(--clay-ink), font inherit 13px weight 500, white-space nowrap, cursor pointer, position relative. `.pill svg` becomes `#ask .spark` (16px, fill none, stroke currentColor, stroke-width 2, round caps and joins, color var(--clay-muted)). Delete `.pill .divider` and both `#all-chats-tip` rules.",
        "style.css #ready-dot: keep its look; place it on the spark's top-right corner (about top 10px, left 28px) so it reads as on the pill.",
        "renderer.ts: update the setReady() comment ('the reply-ready dot on the Ask pill'); delete the #new-chat listener (L961) and the #view-chats listener (L974-975); add `document.getElementById('ask')!.addEventListener('click', () => (!readyDot.hidden && doneKept ? setMode('finished') : compose()));` with a one-line comment.",
        "bounds.ts: `PILL_TOP = 20` and fix the comment ('8 for the 44px pill and the 44px stage pill'). bounds.test.ts: the drawnTop test expects 20 for 'collapsed' and its title says so.",
        "THIRD_PARTY_NOTICES.md: the Lucide paragraph names `sparkle` (https://lucide.dev/icons/sparkle) in the Ask pill next to the send arrow; the ISC text stays.",
        "Do not touch morph.ts, main.ts or preload: the window stays 384 x 76 and onCompose (the hotkey) is unchanged."
      ],
      "done_when": "bounds.test.ts passes with 20 for the pill, `grep -n \"new-chat\\|view-chats\\|all-chats-tip\" src` finds nothing, and by hand the pill is one 160 x 44 'Ask Promptling…' button with the pet just above it, a click opens the empty chat, and a reply that ends while collapsed shows the dot on it and the click then opens the card",
      "verify": ["npm test"],
      "commit": "M2.7-14.2: the Ask pill replaces New chat and All chats on the pill"
    },
    {
      "id": "M2.7-14.3",
      "title": "Hover lift, clay spark and the arrow-up send icon",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.7-14.2"],
      "files": [
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#bar transition rule, #ask rules, .send-arrow", "lines": "L113, L119-121, the #ask rules from 14.2", "why": "lift and shadow on hover or focus, clay spark, stroke 2.6" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#send svg.send-arrow", "lines": "L74", "why": "Lucide arrow-up instead of arrow-big-up-dash" },
        { "path": "THIRD_PARTY_NOTICES.md", "action": "edit", "anchor": "## Lucide", "lines": "L3-5", "why": "name arrow-up instead of arrow-big-up-dash" }
      ],
      "read_first": ["src/renderer/style.css", "src/renderer/index.html", "THIRD_PARTY_NOTICES.md"],
      "steps": [
        "style.css: `body[data-mode=\"collapsed\"] #bar { transition: width var(--morph) var(--ease), height var(--morph) var(--ease), border-radius var(--morph) var(--ease), transform 150ms var(--ease), box-shadow 150ms var(--ease); }` (collapsed only, so chats mode's translateX(-50%) never animates).",
        "style.css: `body[data-mode=\"collapsed\"] #bar:is(:hover, :has(#ask:focus-visible)) { transform: translateY(-2px); box-shadow: 0 6px 18px rgb(0 0 0 / 18%), 0 0 0 1px rgb(0 0 0 / 6%); }` and `#ask:is(:hover, :focus-visible) .spark { color: var(--clay-accent); }` with a `transition: color 150ms` on `.spark`. Reduced motion already turns transitions off (L165-167).",
        "index.html #send: replace the svg's two paths with `<path d=\"m5 12 7-7 7 7\" /><path d=\"M12 19V5\" />` and the comment's icon name with `arrow-up`; keep `class=\"send-arrow\"`, viewBox and aria-hidden, and the `<span class=\"label\">Send</span>`.",
        "style.css `.send-arrow` (L113): stroke-width 2.6, round caps and joins (already set).",
        "THIRD_PARTY_NOTICES.md: `arrow-big-up-dash` -> `arrow-up` (https://lucide.dev/icons/arrow-up); keep the sparkle mention and the ISC text."
      ],
      "done_when": "by hand the pill lifts 2px with a stronger shadow and its spark turns clay on hover, and goes back on leave; the send button shows the plain up arrow centred in the orange circle; Stop is still a square; npm test passes",
      "verify": ["npm test"],
      "commit": "M2.7-14.3: Ask pill hover lift and the arrow-up send icon"
    },
    {
      "id": "M2.7-14.4",
      "title": "Update the compact specs",
      "type": "test",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-14.3"],
      "files": [
        { "path": "e2e/approvals.spec.ts", "action": "edit", "anchor": "compact ask() helper", "lines": "L54", "why": "#new-chat -> #ask" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "'opens collapsed', 'hiding and showing', 'All chats on the pill', 'a click outside', 'near the top of the screen'", "lines": "L67-70, L76, L98, L130, L141-149, L156, L160, L197", "why": "#ask; the pill is 160 wide; the list opens from the home link or #head-chats" },
        { "path": "e2e/empty-chat.spec.ts", "action": "edit", "anchor": "New chat clicks", "lines": "L34-35, L79", "why": "#ask; test titles say the Ask pill" },
        { "path": "e2e/finished-card.spec.ts", "action": "edit", "anchor": "reply() helper, 'New chat drops the kept card'", "lines": "L53, L135-138", "why": "#ask" },
        { "path": "e2e/reply-loop.spec.ts", "action": "edit", "anchor": "New chat click", "lines": "L55", "why": "#ask" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "first test", "lines": "L47-50, L87", "why": "pet gap 20 on the pill; #ask" },
        { "path": "e2e/stages.spec.ts", "action": "edit", "anchor": "New chat click", "lines": "L27", "why": "#ask" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": "compact ask() helper", "lines": "L38", "why": "#ask" },
        { "path": "e2e/ui-tweaks.spec.ts", "action": "edit", "anchor": "pill size test, New chat clicks, the All chats morph test, the list rows test", "lines": "L6-7, L41-48, L51, L65, L75-99, L102-103", "why": "160 x 44, radius 22, pet 20; #ask; the list opens from the home link" },
        { "path": "e2e/view-chat.spec.ts", "action": "edit", "anchor": "three turns test, 'Esc during a streaming reply', the dot test", "lines": "L47, L75-77, L113-126", "why": "#ask; the list from the home link; the dot on the Ask pill opens the card" }
      ],
      "read_first": ["e2e/compact.spec.ts", "e2e/ui-tweaks.spec.ts", "e2e/view-chat.spec.ts", "docs/milestones/m2.7/bullet-14-ask-pill.md"],
      "steps": [
        "Run `npm run e2e` first and list the compact tests that fail after 14.1-14.3.",
        "Replace every `page.click('#new-chat')` with `page.click('#ask')` (same behaviour: compose()).",
        "Where a test opened All chats from the pill (`#view-chats` with no dot: compact L130 and L143, ui-tweaks L103, view-chat L76), click `#ask` and then `#messages .all-chats-link` (or `#head-chats` where the test is already in the chat box), then go on as before. Rename tests that say 'All chats on the pill'.",
        "view-chat's dot test (L113-126): `#ready-dot` visible, then `page.click('#ask')` opens 'finished' and the dot hides.",
        "compact 'opens collapsed' (L67-70): `#ask` visible with text 'Ask Promptling…', `#new-chat` and `#view-chats` count 0, `#bar` width 160.",
        "ui-tweaks pill test (L41-48): 160 x 44, radius '22px', pet 20 below the window top. stage-pill L49: pet gap 20 on the collapsed pill.",
        "ui-tweaks morph test (L75-99): the pill no longer opens the list, so drop the `list-open` check from the pill; keep the 225ms Ask -> chat box check and the `+` check (no list-open, bar hidden). Update the file's top comment.",
        "Keep every other check; never loosen one that still applies."
      ],
      "done_when": "those specs pass and `grep -n \"new-chat\\|view-chats\\|all-chats-tip\" e2e/` finds nothing",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-14.4: compact specs use the Ask pill"
    },
    {
      "id": "M2.7-14.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-14.4"],
      "files": [
        { "path": "e2e/ask-pill.spec.ts", "action": "create", "anchor": "_electron.launch", "lines": "new", "why": "the bullet's smoke spec" },
        { "path": "README.md", "action": "edit", "anchor": "settings table row `ui.compact`", "lines": "L62", "why": "the Ask pill and the recent chats, not New chat" },
        { "path": "src/README.md", "action": "edit", "anchor": "renderer/ modes paragraph and module table", "lines": "L104-113", "why": "the home screen; add recent.ts" }
      ],
      "read_first": ["e2e/ui-tweaks.spec.ts", "e2e/empty-chat.spec.ts", "README.md", "src/README.md"],
      "steps": [
        "Launch like ui-tweaks.spec.ts: a temp `--user-data-dir`, `PROMPTLING_BRIDGE: 'fake'`, compact on (the default; write `{ ui: { compact: true } }` to settings.json to be explicit), reduced motion on, serial mode.",
        "Pill: `getByRole('button', { name: 'Ask Promptling' })` visible with text 'Ask Promptling…'; `#new-chat`, `#view-chats`, `#all-chats-tip` count 0; `#bar` about 160 x 44; pet bottom 20 below the window top.",
        "Fresh profile: click #ask: mode chat, `.empty` with 'What should we build?', hint 'Pick a starter, or type below.', 3 `.starter`; `.recent-label`, `.recent` and `.all-chats-link` count 0.",
        "Make 4 chats: for each of 'alpha', 'beta', 'gamma', 'delta': click #ask (Esc to the pill first when needed), fill #input, Enter, wait for #send 'Send', Esc to 'collapsed'.",
        "Click #ask: `.recent .recent-title` texts are ['delta', 'gamma', 'beta'] (newest first, at most 3; the new empty chat is not listed), each `.recent-time` is 'now', `.all-chats-link` visible, and `#messages` does not scroll (scrollHeight <= clientHeight + 1) with the window at most 400 + 24 tall.",
        "Click the 'beta' row: mode chat, `#chat-title` 'beta', 2 messages.",
        "Esc, click #ask, click `.all-chats-link`: mode chats, 4 `#chat-list li[data-id]` rows.",
        "Esc to collapsed; `page.hover('#ask')`: `#bar` computed transform is `matrix(1, 0, 0, 1, 0, -2)` and `#ask .spark` computed color is `rgb(201, 100, 66)`; move the mouse away: transform 'none'.",
        "Click #ask: `#send .send-arrow path` has 2 paths with d 'm5 12 7-7 7 7' and 'M12 19V5'; the arrow is centred in #send (as ui-tweaks checks).",
        "README.md L62: '**Ask Promptling…** on it opens the chat box with a few starter suggestions and your last 3 chats, and replies stream there; ...' (keep the rest). src/README.md: the chat mode 'starts as a home screen: starters, recent chats and All chats'; add `| \\`recent.ts\\` | The recent chats on the home screen and their short times. |` to the table."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-14.5: Ask pill and home screen smoke test"
    }
  ]
}
```

</details>
