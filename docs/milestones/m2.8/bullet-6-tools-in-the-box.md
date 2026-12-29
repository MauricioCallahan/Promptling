# M2.8 Bullet 6: tools and connectors inside Promptling

**Status:** planned 2026-12-26, updated 2026-12-28 to match the Figma draft. No code written yet.

**Goal:** everything the tray's **Tools and connectors** submenu does today happens in a menu inside Promptling, opened with the **+** on the left of the expanded chat's input, and the submenu leaves the tray.

Figma draft: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=188-134 (workers can't open it: see "The draft in numbers"). Animated prototype: the "Prototype" section on the same page (node 195:372).

Decided by Mauricio:

- 2026-12-26: the menu opens from **+**; the controls leave the tray, with no shortcut left there.
- 2026-12-26: modelled on ChatGPT's + menu. Web search and Web fetch are grouped under **Tools**, laid out like Connectors.
- 2026-12-28: "Reset approvals for this chat" becomes **Ask me again in this chat** and shows only after **Allow for this chat** was used. The menu is animated.
- 2026-12-28: connectors come from your Claude account, so the menu has no **Open mcp.json**. A hand-written `mcp.json` keeps working and its servers still show in the list; `docs/tools.md` says where the file is.
- 2026-12-28: **Add connectors on claude.ai** takes its place and opens the account's connectors page in the browser.
- 2026-12-28: following Claude Code sessions is out of this bullet. Where it lives and what it is called is decided in #57; until then its tray item, session lines and alert click stay exactly as they are.

## What changes for you

| Today | After |
|---|---|
| **+** opens All chats | **+** opens the menu. All chats stays on the ☰ button in the chat header, which already opens the same list |
| The compact box can't reach tools or connectors | Both are in the menu |
| Approval choice (Ask first / Run without asking / Deny) only in the tray | On each connector's own page |
| Full box (`ui.compact: false`): the count button hides at 0 | It always shows, or with everything off there would be no way back in |

## The menu

A small card above **+**. A row with an arrow opens its page in the same spot, with a back row on top: the 360px box has no room for a second menu beside the first.

1. **Menu:** Tools ("2 on"), Connectors ("3 on", or a problem: see "Connector states"). Below a divider, only when this chat has an **Allow for this chat**: Ask me again in this chat.
2. **Tools:** Web search ("Finds pages on the web") and Web fetch ("Opens and reads a page"), each with a switch.
3. **Connectors:** one row each with a letter tile, name, status and switch. Clicking the name opens its page. Then a divider, **Add connectors on claude.ai** (a link) and **Reload connectors**. A long list scrolls between the back row and those two rows.
4. **One connector:** an On switch, then "When Claude uses <name>": Ask first, Run without asking, Deny, with a tick on the current one. It changes with the connector's state.

**Status words** replace the tray's ✓ ✕ ! marks: see "Connector states".

**Closing:** **+** again, a click elsewhere in the box, or Esc. On a page, Esc goes back one step first. An approval card that arrives closes the menu at once, so the card is never covered. The full box shows the same menu under its count button.

### Connector states

The menu follows each connector's real state (Figma: "Connector states", node 212:603). In the list, the first that applies:

| Status | When | Dot |
|---|---|---|
| Off | You switched it off | none |
| Needs sign-in on claude.ai | On, status `needs-auth` (an `mcp.json` server says "Needs sign-in") | `--clay-accent` |
| Could not connect | On, status `failed` or `invalid` | `--clay-danger` |
| Ask first / Runs without asking / Denied | On and anything else, by its approval | none |

`pending` and "not known yet" show the approval: they mean Claude has not tried it, not that something is wrong. Only the dot is coloured; the words stay `--clay-muted`, so nothing depends on colour alone.

**The Connectors row on the first menu** shows the first that applies: "N needs sign-in" ("N need sign-in" from 2) with the accent dot, "N can't connect" with the danger dot, "Checking…", "N on", "None on". Only connectors that are on count.

**A connector's own page**

- Working: the switch and the three approval choices.
- Off: the same, with the choices greyed out and disabled.
- Needs sign-in: the switch, then "<name> needs you to sign in on claude.ai. Then press Reload connectors.", a **Sign in on claude.ai** link and **Reload connectors**. No approval choices until it works. For an `mcp.json` server: "<name> needs a sign-in. Check its entry in mcp.json.", with no link.
- Could not connect: the switch, then "Promptling could not connect to <name>. Try again, or check it on claude.ai." (for an `mcp.json` server "…or check its entry in mcp.json.") and **Reload connectors**.

**The Connectors page with nothing to list**

- Reading the list (at launch and after Reload): "Checking your connectors…"
- None: "No connectors on your Claude account yet.", the **Add connectors on claude.ai** link and **Reload connectors**.
- The list could not be read: "Could not read your connectors." and **Reload connectors**.

If `mcp.json` servers are listed, the "Checking" or "Could not read" line goes under them.

**When it updates:** at launch, after every reply, after Reload, and at once when you change something. Between those it shows the last known state. If a connector's state changes while its page is open, that page changes in place.

### The draft in numbers

**The card**

- 10px from the box's left edge, its bottom 8px above the input bar. The first menu, Tools and Connectors are 280px wide; a connector's page 256px.
- White (`--surface`), 1px `--clay-line` border, radius 18px, 6px padding, shadow `0 8px 24px rgb(0 0 0 / 14%)`.
- Never taller than the room under the header: 299px in the 400px box, which fits 4 connectors.

**Rows** (radius 10px, hover `--clay-bubble`)

- Menu, approval and action rows: 36px high, 10px side padding, 10px gap, 18px icon, 13px regular label in `--clay-ink`, 12px `--clay-muted` value, 16px arrow (`--clay-muted`) or tick (`--clay-accent-fill`).
- Back row: 36px, 16px left arrow, 8px gap, 13px medium title.
- Tool and connector rows: 42px, 8px left and 10px right padding, 10px gap. Tile 24px, radius 7px, `--clay-bubble` (white when the row is hovered), holding a 14px icon or a 12px semibold first letter. Name 13px, status 11px `--clay-muted`, 1px apart. A status dot is 6px, 5px before the words (10px on the first menu).
- Notice (sign-in, could not connect, checking): 12px on 17px lines, 8px above and below, 10px at the sides, `--clay-ink` after a 6px dot, or `--clay-muted` with no dot. Greyed out rows are at 40% opacity.
- Section label: 24px high, 11px medium `--clay-muted`. Divider: 1px `--clay-line`, 4px above and below, 10px at the sides.

**Controls**

- Switch: 30x18px, radius 9px, white 14px knob 2px from the edge. On `--clay-accent-fill`, off `--clay-line`.
- **+** button: 32px circle, 18px icon. Hover `--clay-bubble`, open `--clay-line`.

**Icons** (Lucide 1.94.0, stroke 2 on a 24px grid): `wrench` Tools, `plug` Connectors, `list-restart` Ask me again, `globe` Web search, `link` Web fetch, `rotate-cw` Reload, `hand` Ask first, `zap` Run without asking, `ban` Deny, `check`, `chevron-right`, `chevron-left`, `plus`, `external-link` the claude.ai links.

### Motion

All with `--ease` (`cubic-bezier(0.2, 0, 0, 1)`).

| Action | Motion | Time |
|---|---|---|
| Open | Fades in and rises 8px | 150ms |
| Go to a page or back | The card's size changes from its bottom left corner while the rows cross-fade | 200ms |
| Close | Fades out and drops 8px | 120ms |
| Switch | The knob slides, the colour fades | 150ms |
| Row or **+** hover | Colour fades | 100ms |
| Ask me again | The row and its divider collapse | 200ms |

With reduced motion nothing animates, in the full box too.

### Not in the draft

- **Off switches get a 1px `--clay-muted` outline.** `--clay-line` on white is too faint to see for some people (it needs 3:1).
- **Keyboard:** switches are checkboxes with `role="switch"`, approval choices are a radio group, and everything else is a button. Opening a page moves focus to its back row; going back returns it to the row you came from.
- **Name clash:** a claude.ai connector shows as "Gmail". It gets " (claude.ai)" only when an `mcp.json` server has the same name.
- The connector names and counts in the draft are examples. Every one comes from main.

## Safety

- Until now main refused approval changes from the box (`tools:set` comment in `main.ts`), because the box also draws Claude's replies. The box may now ask, but **Run without asking** only takes effect after a native dialog owned by main. Ask first and Deny need no dialog.
- Main checks the sender, and every name, mode and boolean, as `tools:set` does. The state sent to the box holds names, statuses and choices only: never a URL, command, env value, path or token.
- A native dialog takes focus from the box, and the box collapses on blur. The blur handler must ignore that while one of our dialogs is open.

## Tasks

Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** the **+** opens the menu in the compact box, looking and moving like the draft; every control the tray's submenu had, except Open mcp.json, works from it; **Run without asking** asks first; the submenu is gone from the tray; following Claude Code sessions works as before; and `e2e/plus-menu.spec.ts` passes.

- [ ] **M2.8-6.1 Main's side.** `toolsState()` also gives each connector's status and approval, and whether this chat has an Allow for this chat. New checked IPC for approvals, reload and ask again, with a native dialog for Run without asking.
  _Done when:_ unit tests cover the new state and `Approvals.hasAllowed()`, and bad names, modes, actions and senders are ignored.
- [ ] **M2.8-6.2 Menu pages and icons.** Pure `src/renderer/plusMenu.ts`: state and page in, plain rows out, plus status words and back steps. The Lucide icons with their notice.
  _Done when:_ `plusMenu.test.ts` covers every page, status word, count and name clash, a connector that disappears while its page is open, and `icons.test.ts` covers the new icons.
- [ ] **M2.8-6.3 The menu on +.** Draws the rows in `#tools`, with the look and motion above. The full box's count button never hides.
  _Done when:_ it matches "The draft in numbers" and "Motion", nothing moves with reduced motion, an approval card closes it, and the specs that used **+** for All chats use `#head-chats`.
- [ ] **M2.8-6.4 Out of the tray.** Remove the tray's Tools and connectors submenu, `toolsMenu()`, `parseToolsAction()` and `openMcpJson()`. Follow Claude Code sessions, its lines and `popUpTray()` stay (#57).
  _Done when:_ nothing in `src/` still points to that submenu, and the session specs pass unchanged.
- [ ] **M2.8-6.5 Smoke test and docs.** `e2e/plus-menu.spec.ts`; README, `docs/tools.md` and `src/README.md` describe the menu.
  _Done when:_ `npm test` and `npm run e2e` pass and no doc sends you to the tray for these. (The main session runs `e2e:real`, not the worker.)

## Hand checks

- [ ] Side by side with the Figma prototype, the look and motion match.
- [ ] The Run without asking dialog appears on top of the box, and the menu is still open after answering.
- [ ] Add connectors opens the connectors page of claude.ai, and a connector added there shows after Reload.
- [ ] Sign a connector out on claude.ai: after Reload or a reply it says Needs sign-in, its link opens the right claude.ai page, and after signing in and Reload it works again.
- [ ] With 7 or more connectors the list scrolls, and Add connectors and Reload stay in place.
- [ ] With Windows animation effects off, nothing moves.

## Risks

- **Muscle memory:** **+** stops opening All chats.
- **State pushed mid-animation:** main can send a new state while a page is changing. The menu redraws the current page in place and must not restart the animation or lose focus.
- **The state can be behind:** Claude Code reports it at launch and with each reply, not live. `claude mcp list` has also said "connected" where a reply then said a sign-in was needed.
- **Hand-written rules win:** a `tools.approval` rule in `settings.json` still beats the menu's choice, as it did in the tray, and the menu does not show it.
- **A short chat:** opening the menu makes the box its full 400px, as the tools panel does today, so the card always fits.

## Out of scope

- A general settings window (v0.2), and moving Alerts, Pet or the port setting out of the tray or `settings.json`.
- Adding connectors inside Promptling: the menu links to claude.ai for that. Removing `mcp.json` support is not planned either.
- A tag in the message box for tools in use, as ChatGPT has: these switches stay on, so it would always show.
- Brand logos for connectors.
- The token cost of connectors (#39).
- Following Claude Code sessions: its place, wording and alert click (#57).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-6: tools and connectors inside Promptling",
  "branch": "m2.8-hooks",
  "base": "development",
  "based_on_commit": "341495a",
  "tasks": [
    {
      "id": "M2.8-6.1",
      "title": "Main's side",
      "type": "feature",
      "area": "main",
      "size": "L",
      "risk": "high",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/toolsMenu.ts", "action": "edit", "anchor": "ToolsMenuState, ToolsStateItem, toolsState()", "lines": "L15-22, L85-102", "why": "the new fields" },
        { "path": "src/main/toolsMenu.test.ts", "action": "edit", "anchor": "base, the toolsState tests", "lines": "L5, L68-", "why": "new cases" },
        { "path": "src/main/approvals.ts", "action": "edit", "anchor": "Approvals.forget()", "lines": "L114-117", "why": "hasAllowed() next to it" },
        { "path": "src/main/approvals.test.ts", "action": "edit", "anchor": "Allow for this chat lets the same tool through", "lines": "L154-", "why": "hasAllowed() before, after and after forget" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "blur handler in createWindow(), readClaudeAiList(), showChat(), setConnectorApproval(), resetChatApprovals(), toolsMenuState(), ipcMain 'tools:set' and 'approval:answer'", "lines": "L247-249, L664-730, L1148-1159", "why": "fill in and push the state, handlers, dialog, blur guard" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "setToolOn", "lines": "L94-100", "why": "three narrow calls" }
      ],
      "read_first": ["src/main/main.ts", "src/main/toolsMenu.ts", "src/main/approvals.ts", "src/main/outside.ts", "src/main/hookListener.ts"],
      "steps": [
        "approvals.ts: hasAllowed(chatId) is true when that chat has at least one 'Allow for this chat'.",
        "toolsMenu.ts: ToolsMenuState gains allowed: boolean. Connector items gain approval (missing = 'ask'), status ('connected' | 'failed' | 'needs-auth' | 'unknown'; 'invalid' counts as failed, pending and anything else as unknown) and claudeAi. toolsState() also returns canReset (a chat is showing and allowed) and list: 'checking' | 'ok' | 'failed'. Keep mark, label and the count as they are.",
        "main.ts list: 'checking' while readClaudeAiList() is running and no claude.ai connector is known, 'failed' when it gave false and none is known, else 'ok'. Push when it starts and when it ends; a reply's init line already pushes through onMcpStatus().",
        "main.ts: fill these in, and call pushToolsState() in showChat(), after an accepted approvals.answer(), and in resetChatApprovals(). Leave the tray items alone in this task.",
        "Add askUser(options): Promise<boolean>: counts open dialogs in a module variable, calls dialog.showMessageBox with win as parent when there is one, true for button 0, and decrements in finally. The compact blur handler returns early while the count is above 0.",
        "Add askConnectorApproval(name, mode): same validation as setConnectorApproval(); for 'auto' when the saved choice is not 'auto', askUser() first ('Run without asking' / 'Cancel', Cancel is both defaultId and cancelId, the text names the connector and says its tools will run with no card). Then setConnectorApproval(), or pushToolsState() when cancelled. The exported setConnectorApproval() stays dialog-free for e2e.",
        "IPC, each checking win && e.sender === win.webContents like 'tools:set': 'tools:approval' (name, mode); 'tools:action' (exactly 'reload' | 'reset-chat'). Anything else is ignored. Update the comment above 'tools:set'.",
        "Preload: setToolApproval(key, mode), toolsAction(id)."
      ],
      "done_when": "unit tests cover approval defaults, every status value, list, canReset and hasAllowed; every handler validates sender and arguments; 'auto' cannot be saved from the box without the dialog",
      "verify": ["npm test"],
      "commit": "M2.8-6.1: tools state and checked actions for the box"
    },
    {
      "id": "M2.8-6.2",
      "title": "Menu pages and icons",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.8-6.1"],
      "files": [
        { "path": "src/renderer/plusMenu.ts", "action": "create", "anchor": "Page, pageRows(), statusText(), backTo()", "lines": "", "why": "what each page shows, as plain data" },
        { "path": "src/renderer/plusMenu.test.ts", "action": "create", "anchor": "", "lines": "", "why": "its tests" },
        { "path": "src/renderer/icons.ts", "action": "edit", "anchor": "ICONS, iconSvg()", "lines": "", "why": "the menu's icons" },
        { "path": "src/renderer/icons.test.ts", "action": "edit", "anchor": "node data equals the asset files", "lines": "", "why": "covers the new icons" },
        { "path": "assets/icons/wrench.svg", "action": "create", "anchor": "", "lines": "", "why": "Lucide file, copied as is" },
        { "path": "assets/icons/plug.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/list-restart.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/globe.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/link.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/rotate-cw.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/hand.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/zap.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/ban.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/check.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/chevron-right.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/chevron-left.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/external-link.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/plus.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/LICENSE", "action": "edit", "anchor": "the Feather icon list", "lines": "", "why": "only if a new icon is on Lucide's Feather list and missing here" },
        { "path": "THIRD_PARTY_NOTICES.md", "action": "edit", "anchor": "## Lucide", "lines": "", "why": "name the new icons" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "", "why": "add dist/renderer/plusMenu.test.js" }
      ],
      "read_first": ["src/renderer/icons.ts", "src/renderer/icons.test.ts", "src/main/toolsMenu.ts", "THIRD_PARTY_NOTICES.md"],
      "steps": [
        "Page is 'menu' | 'tools' | 'connectors' | { connector: key }. pageRows(state, page) returns { title?, rows } with one plain object per row (kind, key, icon or letter, label, status, value, on, checked, disabled, dot, href), following 'The menu' and 'Connector states' above. backTo(page) gives the page one step up, or undefined on the menu.",
        "statusText(item) gives the words and the dot in the order of the 'Connector states' table; connectorsValue(state) gives the first menu's value and dot. Counts are 'N on'; the Tools count is web tools only and the Connectors count connectors only. Every claude.ai link is https://claude.ai/customize/connectors (from Claude's help center), one constant, so another AI's page can replace it later.",
        "Names: drop ' (claude.ai)' unless an mcp.json server has the same name, ignoring case. The tile letter is the name's first character, by code point.",
        "A { connector } page whose connector is gone from the state gives the connectors page.",
        "Take the SVG files from lucide-static 1.94.0 as published (https://unpkg.com/lucide-static@1.94.0/icons/<name>.svg; retry on a reset connection), never retyped, and add them to icons.ts the way the bells are. square-terminal needs 'rect' added to IconNode's tags."
      ],
      "done_when": "plusMenu.test.ts covers every page, each row of the 'Connector states' table and its order, each version of a connector's page for claude.ai and mcp.json, 1 and 2 problems, the three empty lists, zero counts, no connectors, the name clash and a vanished connector; icons.test.ts passes for every icon",
      "verify": ["npm test"],
      "commit": "M2.8-6.2: + menu pages and icons"
    },
    {
      "id": "M2.8-6.3",
      "title": "The menu on +",
      "type": "feature",
      "area": "renderer",
      "size": "L",
      "risk": "medium",
      "wave": 3,
      "depends_on": ["M2.8-6.2"],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#tools, #plus, #tools-button", "lines": "L14, L50-52, L74", "why": "the menu's container; + is labelled Tools and connectors with aria-expanded and aria-controls" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "ToolsState, pet.onApproval, toolsButtons to pet.onToolsState, the #plus listener", "lines": "L275-278, L591-617, L795-858, L1169", "why": "draw the pages, wire and animate them" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#tools, #plus, body[data-mode] #tools", "lines": "L10-16, L133-135, L251-252, L297-298", "why": "the draft's look and motion" },
        { "path": "e2e/ask-pill.spec.ts", "action": "edit", "anchor": "leaving All chats does not slide the pill in", "lines": "L157-168", "why": "#plus -> #head-chats" },
        { "path": "e2e/ui-tweaks.spec.ts", "action": "edit", "anchor": "+ opens All chats without a morph", "lines": "L86-96", "why": "#plus -> #head-chats, title and comment" },
        { "path": "e2e/tools-menu.spec.ts", "action": "edit", "anchor": "chat box indicator", "lines": "L162-238", "why": "switches are on the Tools and Connectors pages now; the button stays at 0" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-6-tools-in-the-box.md", "src/renderer/plusMenu.ts", "src/renderer/renderer.ts", "src/renderer/style.css", "e2e/tools-menu.spec.ts"],
      "steps": [
        "Draw pageRows() into #tools. Text through textContent only, icons through iconSvg(). Keep data-key on each switch (an <input type=checkbox role=switch>). Approval choices are a radio group named 'When Claude uses <name>'.",
        "The claude.ai links are plain <a target=_blank rel=noreferrer>: createWindow() already opens web links in the default browser, so no new IPC. Checking, sign-in and could-not notices are role=status.",
        "Changes and clicks call setToolOn, setToolApproval or toolsAction. Main answers with a new state; redraw the current page without replaying an animation and keep focus on the same control.",
        "Build the look from 'The draft in numbers' and 'Not in the draft', with the existing Clay tokens. Compact: anchored above + as described, the connector list scrolling between the back row and the last two rows. Full box: the same card under #tools-button.",
        "Build 'Motion'. For a page change, measure the old and new size, animate between them from the bottom left and cross-fade the rows, then let the size follow the content again. Set styles through element.style (the CSP allows no style attributes). Closing fades first and hides after, with a timer as a fallback, and a second open during it wins. Reduced motion: no waits at all, in the full box too.",
        "#plus calls toggleTools(plus) instead of openList and joins the buttons whose aria-expanded is set; only #tools-button shows the count. Remove the hide-at-zero and close-at-zero lines in renderTools(). Opening always starts on the first page.",
        "Esc on a page goes back one step, then closes. A pointerdown inside the box but outside the menu and its opener closes it. Focus moves as in 'Not in the draft'.",
        "At the start of pet.onApproval, when a card arrives, hide the menu at once with no fade, without moving focus away from Allow once or leaving the chat mode the card needs."
      ],
      "done_when": "the menu matches the draft's numbers and motion, reduced motion has no animation or wait, + and Esc and a click elsewhere behave as described, an approval card closes it, and with everything off the full box's button still shows 0 and opens it",
      "verify": ["npm test", "npx playwright test --project=fake e2e/tools-menu.spec.ts e2e/ask-pill.spec.ts e2e/ui-tweaks.spec.ts e2e/approvals.spec.ts"],
      "commit": "M2.8-6.3: tools and connectors menu on the + button"
    },
    {
      "id": "M2.8-6.4",
      "title": "Out of the tray",
      "type": "refactor",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "wave": 4,
      "depends_on": ["M2.8-6.3"],
      "files": [
        { "path": "src/main/tray.ts", "action": "edit", "anchor": "TrayActions, toTemplate, refreshTray()", "lines": "L5, L19-20, L32-38, L73", "why": "remove the submenu and what only it used" },
        { "path": "src/main/toolsMenu.ts", "action": "edit", "anchor": "ToolsMenuItem, MODES, ToolsAction, parseToolsAction(), toolsMenu(), statusMark()", "lines": "L1-13, L24-34, L42-83", "why": "only the state is left; keep the file name" },
        { "path": "src/main/toolsMenu.test.ts", "action": "edit", "anchor": "toolsMenu, statusMark and parseToolsAction tests", "lines": "L6-", "why": "drop tests of removed code; move dedupe and leaked-server cases to toolsState" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "onToolsAction(), openMcpJson(), refreshTray() calls, createTray() call", "lines": "L686-776, L1258-1296", "why": "dead wiring goes" },
        { "path": "e2e/tools-menu.spec.ts", "action": "edit", "anchor": "Open mcp.json creates a missing file", "lines": "L240-258", "why": "the function it tests is removed" }
      ],
      "read_first": ["src/main/tray.ts", "src/main/toolsMenu.ts", "src/main/main.ts"],
      "steps": [
        "Remove the Tools and connectors item, its two TrayActions members and toTemplate. Keep every other item in its order, Follow Claude Code sessions with its lines included, and popUpTray().",
        "Remove toolsMenu(), parseToolsAction(), ToolsMenuItem, ToolsAction, MODES, esc() and, if nothing uses it any more, statusMark() with the items' mark from toolsMenu.ts, and onToolsAction() and openMcpJson() from main.ts, with the 'Open mcp.json creates a missing file' test in e2e/tools-menu.spec.ts. mcp.json is still read as before. Grep for each name afterwards.",
        "Drop the refreshTray() calls that only served the submenu (setTool, setConnector, setConnectorApproval, resetChatApprovals, onMcpStatus, reloadConnectors, showChat, readClaudeAiList), keeping pushToolsState() in each. Keep the ones for visibility, recent chats, pets, alerts and followed sessions."
      ],
      "done_when": "grep finds no use of the removed names or tray wording for the submenu in src/, and Follow Claude Code sessions, its lines and the outside alert click work as before",
      "verify": ["npm test", "npx playwright test --project=fake e2e/bell-alerts.spec.ts e2e/one-alert.spec.ts e2e/install-hooks.spec.ts e2e/claude-code-sessions.spec.ts e2e/tools-menu.spec.ts"],
      "commit": "M2.8-6.4: tools and connectors leave the tray"
    },
    {
      "id": "M2.8-6.5",
      "title": "Smoke test and docs",
      "type": "e2e",
      "area": "e2e",
      "size": "L",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.8-6.4"],
      "files": [
        { "path": "e2e/plus-menu.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the compact menu end to end" },
        { "path": "e2e/fixtures/fake-claude.js", "action": "edit", "anchor": "the mcp list and init line statuses", "lines": "", "why": "only if a connector state can't be faked yet" },
        { "path": "e2e/tools-menu.spec.ts", "action": "edit", "anchor": "header comment", "lines": "L6-8", "why": "it says the tray calls these functions" },
        { "path": "README.md", "action": "edit", "anchor": "tools and the settings table", "lines": "L49, L79-81", "why": "the + menu, not the tray" },
        { "path": "docs/tools.md", "action": "edit", "anchor": "Tools and connectors menu, the GitHub example", "lines": "L5-67", "why": "rewrite for the + menu and its status words" },
        { "path": "src/README.md", "action": "edit", "anchor": "toolsMenu.ts and renderer rows", "lines": "L110-116", "why": "what each file does now; a row for plusMenu.ts" }
      ],
      "read_first": ["e2e/tools-menu.spec.ts", "e2e/install-hooks.spec.ts", "e2e/one-alert.spec.ts"],
      "steps": [
        "Launch compact with the fake claude CLI, FAKE_CLAUDE_AI connectors, one mcp.json server and PROMPTLING_HOOKS_DEFAULT=off. Stub dialog.showMessageBox through app.evaluate to record calls and return a chosen button.",
        "Test: + opens the menu and ☰ still opens All chats; each row opens its page and back returns with focus on that row; Esc goes back, then closes; + again and a click on the messages close it; a switch changes settings.json and the count.",
        "Test: Deny saves with no dialog; Run without asking with Cancel saves nothing and the tick stays; with the first button it saves 'auto'.",
        "Test the states with the fake CLI (it can report needs-auth and failed; extend fake-claude.js only if a state is missing): the list words, the first menu's value, the sign-in page with its link and no approval choices, the Add connectors link and its address (stub shell.openExternal), the greyed choices when off, Checking then the list after Reload, and none on the account.",
        "Test: Ask me again is absent, shows after Allow for this chat, and clicking it removes the row and brings the approval card back.",
        "Test: an approval card closes an open menu and can be answered.",
        "Test: with motion on, the card has the opening animation and ends at the page's size; with reduced motion getAnimations() is empty and the page changes at once.",
        "Test: bad values through window.pet (unknown name, bad mode, non-boolean, unknown action) change nothing.",
        "docs/tools.md: connectors from your Claude account come first (press Add connectors on claude.ai, add and sign in there, then Reload connectors). Your own servers come after: create %APPDATA%\\Promptling\\mcp.json by hand, since no button makes it any more; the GitHub example follows that.",
        "Docs: short and in the existing style. docs/claude-code-sessions.md does not change."
      ],
      "done_when": "npm test and npm run e2e pass, and no doc sends the reader to the tray for tools or connectors",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.8-6.5: + menu smoke test and docs"
    }
  ]
}
```

</details>
