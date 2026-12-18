# Plan: Milestone 2.6, bullet 6 (Tools and connectors menu)

Checklist and ticks: `docs/milestones/milestone-2.6.md`, bullet 6.

One place to see and switch every tool and connector, without editing `settings.json` by hand. Branch: `m2.6-6-tools-menu`, from `development` at 80d4970 (bullet 5, PR #40, merged), since every task reads bullet 5's claude.ai connector state.

**Done when** ticking Web search or a connector in the tray changes the next message's run flags and survives a restart; a connector's approval can be set to Ask first, Run without asking or Deny from the tray; "Reload connectors" with a typo in `mcp.json` shows the parse error in a balloon while the old servers stay in use; the chat box shows how many tools and connectors are on and hides that when none are; `docs/tools.md` explains it all; and `e2e/tools-menu.spec.ts` passes.

## What exists after bullet 5

- **Settings** (`src/main/settings.ts`): `tools.webSearch` and `tools.webFetch` (on unless a real `false`, `toolSettings`), `tools.approval` rules (`approvalRules`), and `connectors.<name>.enabled` (on unless a real `false`, `connectorSettings` and `connectorsOff`) plus `connectors.<name>.approval` (`"ask"` / `"deny"` / `"auto"`, turned into a rule for the tool prefix by `approvalRules`). Every setting is read on every send. `saveSettings` merges **shallowly**, so `tools` and `connectors` must be saved whole.
- **State in main** (`src/main/main.ts`): `mcpStatus()` lists the `mcp.json` servers (`mcpState`, from each reply's `init` line), then the claude.ai connectors and leaked user-scope servers (`claudeAiState`, from `claude mcp list` at startup and `init` lines). `knownServers` holds every `mcp.json` server. `enabledServers()` re-reads `mcp.json` on every send, and a broken file means **no** servers (logged once to `bridge.log`). `readClaudeAiList()` runs `claude mcp list` once at startup, shared with sends, and retries after a failure.
- **Tray** (`src/main/tray.ts`): `refreshTray()` rebuilds the whole menu from `TrayActions`; `notify()` shows a balloon. e2e reaches main through exported functions (`app.evaluate` + `require('dist/main/main.js')`, as `onHotkey` and `mcpStatus` are used today).
- **Approvals** (`src/main/approvals.ts`): "Allow for this chat" lives in `Approvals.allowedInChat`, memory only; `approvals.forget(chatId)` clears one chat (used on delete, `main.ts` L509). Main does not track which chat the box shows: the id arrives with each `chat:message`.
- **Chat box** (`src/renderer/index.html`, `renderer.ts`, `style.css`): a header with the title and the Chats and close buttons, the compact pill (`.pill`, new chat and view chats), and the `#chats` panel with `aria-expanded` on its button. The preload (`src/preload/preload.ts`) exposes narrow callbacks only.
- **Docs**: the README's "Tools" section is short and points to `docs/tools.md` ("Tool approvals", "Your MCP servers"). `deniedMessage` (`src/main/errors.ts`) already says "Turn it on in Tools and connectors."
- **Cost** ([#39](https://github.com/MauricioCallahan/Promptling/issues/39)): each connector that is on adds its tool definitions to every message (about 244k input tokens with seven claude.ai connectors). This bullet does not change that; the indicator and the menu make it visible and quick to turn connectors off.

## Decisions (suggested defaults; change before 6.1 starts)

1. **Menu shape.** Electron can't make a submenu row a checkbox, so each connector is a submenu: its label is a status mark and its name ("✓ Gmail (claude.ai)", "✓ files"), and it holds an **On** checkbox, a separator, and three radio items **Ask first** / **Run without asking** / **Deny** (`approval` `"ask"` / `"auto"` / `"deny"`; none set counts as Ask first). Web search and Web fetch are plain checkboxes. Marks: ✓ connected, ✕ failed, ! needs sign-in, – unknown or pending.
2. **Which chat "Reset approvals for this chat" resets.** The chat the box last sent from or opened: main keeps `shownChat`, set on `chat:message` and `chat:open`, cleared on New chat. The item is disabled when there is none.
3. **A broken `mcp.json` on Reload keeps the old servers**, as the milestone asks. This changes bullet 4's rule (a broken file means none): `enabledServers()` keeps the last good server list and uses it until the file parses again. The error still goes to `bridge.log` once, and Reload also shows it in a balloon.
4. **The indicator's count** is web tools on plus connectors on (`mcp.json` servers not off, plus claude.ai connectors known and not off), whatever their status. Leaked user-scope servers never count.
5. **The popover** shows the same list as the tray, with working On checkboxes, through one new validated IPC call. The approval choice stays in the tray only, so the chat box can never switch a connector to Run without asking.

## Tasks

- **M2.6-6.1 Tray submenu.** Pure helpers in `settings.ts`: `withTool(s, key, on)` and `withConnector(s, name, patch)` return the whole new `tools` or `connectors` object to save. They keep every other key (`tools.approval` included), treat a non-object as `{}`, and only take keys from fixed lists. A new electron-free `src/main/toolsMenu.ts` holds `toolsMenu(state)`: the menu template as plain data (labels, `type`, `checked`, `enabled`, an action id per item), built from tool settings, `mcpStatus()`, `knownServers` and the connector settings, unit tested. Main exports `setTool(key, on)`, `setConnector(name, on)`, `setConnectorApproval(name, mode)` and `resetChatApprovals()`; each validates its arguments, saves with `saveSettings`, and calls `refreshTray()`. `tray.ts` maps the action ids to those functions and adds the **Tools and connectors** submenu after **Pet**. The tray also rebuilds after every `onMcpStatus`, so marks follow the latest `init` line.
  _Done when:_ ticking Web search in the tray changes the next message's `--tools`, the tick survives a restart, and setting Gmail to Run without asking writes `"approval": "auto"` and runs its tool with no card.
- **M2.6-6.2 Open and reload mcp.json.** "Open mcp.json" creates `%APPDATA%\Promptling\mcp.json` with `{ "mcpServers": {} }` if it is missing (never overwriting one), then `shell.openPath`, with a balloon if that fails. "Reload connectors" (exported `reloadConnectors()`): re-reads `mcp.json`; on a parse error shows it in a balloon (the error text only, never the file's contents) and keeps the last good servers (decision 3); marks every `mcp.json` status unknown until the next `init` line; and drops and re-reads the claude.ai list (`claudeAiList = undefined; claudeAiState = []; readClaudeAiList()`), so a connector added on claude.ai after startup is known. Then `refreshTray()`.
  _Done when:_ a typo in `mcp.json` shows the parse error in a balloon and the old servers stay in the next run's `mcp-run.json`, and fixing the file and reloading brings the new list in.
- **M2.6-6.3 Indicator in the chat box.** Main pushes `tools:state` (`{ count, items: [{ key, label, on, mark }] }`, names and marks only) to the renderer after every settings change from the menu, every `onMcpStatus` and every `did-finish-load`. A plug button in the header, before Chats, and in the compact pill's corner shows the count ("3", `aria-label` "3 tools and connectors on"). It is hidden when the count is 0. Clicking it toggles a `#tools` panel shaped like `#chats` (`aria-expanded`, Esc closes, focus returns to the button) listing the items with their mark and an On checkbox. A checkbox calls `window.pet.setToolOn(key, on)`, which goes over a new `tools:set` IPC channel. Main checks that the key is `webSearch`, `webFetch` or a name in `knownServers` or the claude.ai state, and that `on` is a boolean (the renderer is untrusted input), then calls `setTool` / `setConnector`.
  _Done when:_ the count matches the tray, turning everything off hides the button, and a `tools:set` with an unknown name or a non-boolean changes nothing.
- **M2.6-6.4 Docs: Tools and connectors.** `docs/tools.md` gets a "Tools and connectors menu" section at the top, covering:
  - what each item does;
  - the marks;
  - the approval choices and how they map to `connectors.<name>.approval` and `tools.approval` rules;
  - Open and Reload, and that a broken file keeps the old servers;
  - the chat box indicator;
  - what runs on your PC (`mcp.json` servers) versus through claude.ai (connectors, whose sign-in stays with Claude Code);
  - the usage cost of connectors that are on (link #39);
  - that results from the web or your mail can contain instructions, which is why approvals default to ask.

  It ends with a worked example: add a GitHub MCP server to `mcp.json`, Reload, and approve its first tool with Allow once. The README "Tools" section gains one sentence pointing at the menu. The README Settings table says the menu writes `tools` and `connectors`.
  _Done when:_ someone can add a GitHub MCP server and approve its first tool from `docs/tools.md` alone.
- **M2.6-6.5 Smoke test.** `e2e/tools-menu.spec.ts` uses the fake CLI with an `mcp.json` (the echo fixture) and `FAKE_CLAUDE_AI`, and drives the exported main functions:
  - toggle Web search off and on: check `settings.json` and `/args` `--tools`;
  - turn a claude.ai connector off: `--disallowedTools`;
  - set it to Run without asking: `/approve` runs with no card;
  - Reset approvals for this chat after Allow for this chat: the card shows again;
  - Reload with a broken `mcp.json`: the old server stays in `mcp-run.json`;
  - in the chat box, the indicator count, hidden at 0, and a popover checkbox changing `settings.json`.
  _Done when:_ the spec passes.

**Out of scope:** solving the token cost (#39); a settings window (v0.2 roadmap); editing `mcp.json` entries from the menu; signing in to a connector from Promptling; code mode; "one Claude Code process per conversation".

**Open questions:** the five decisions above.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.6-6: Tools and connectors menu",
  "branch": "m2.6-6-tools-menu",
  "base": "development",
  "based_on_commit": "80d4970",
  "note": "PR #40 is merged (80d4970). Follow 'Decisions' unless the user changed them. A worker stops and reports blocked if the code differs from 'What exists after bullet 5'.",
  "tasks": [
    {
      "id": "M2.6-6.1",
      "title": "Tools and connectors tray submenu",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "writes settings.json from a menu: a shallow merge that drops tools.approval or connectors would lose the user's rules",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/settings.ts", "action": "edit", "anchor": "toolSettings() / connectorSettings()", "lines": "L42-60", "why": "add withTool(s, key, on) and withConnector(s, name, patch) that return the whole object to save" },
        { "path": "src/main/settings.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "withTool keeps tools.approval; withConnector keeps the other connectors and the other field; bad current values become {}" },
        { "path": "src/main/toolsMenu.ts", "action": "create", "anchor": "", "lines": "", "why": "pure toolsMenu(state) -> menu template data with action ids; electron types only via import type" },
        { "path": "src/main/toolsMenu.test.ts", "action": "create", "anchor": "", "lines": "", "why": "marks per status, approval radio from settings (none = Ask first), reset disabled without a chat, user-scope servers absent" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/toolsMenu.test.js to the npm test list" },
        { "path": "src/main/tray.ts", "action": "edit", "anchor": "TrayActions, refreshTray() template", "lines": "L5-17, L42-51", "why": "add toolsMenu() and onToolsAction(id) to TrayActions; insert the submenu after Pet" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "onMcpStatus(), createTray({...}), ipcMain 'chat:message' / 'chat:open', newChat", "lines": "L239-245, L572-606, L649-666", "why": "export setTool/setConnector/setConnectorApproval/resetChatApprovals; track shownChat; refreshTray after onMcpStatus; wire the tray" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-6-tools-menu.md", "src/main/settings.ts", "src/main/tray.ts", "src/main/main.ts", "src/main/approvals.ts"],
      "steps": [
        "settings.ts: withTool(s, key: 'webSearch' | 'webFetch', on) returns { ...currentToolsObject, [key]: on } (non-object current = {}); withConnector(s, name, { enabled?: boolean; approval?: 'ask' | 'deny' | 'auto' }) returns the whole connectors object with that one entry merged. Callers pass the result to saveSettings({ tools }) / saveSettings({ connectors }).",
        "toolsMenu.ts: toolsMenu({ tools, servers, claudeAi, off, approval, chat }) returns items { label, type?, checked?, enabled?, action?, submenu? } with action ids like 'tool:webSearch', 'on:<name>', 'approval:<name>:auto', 'open-mcp', 'reload', 'reset-chat'. Label marks: connected ✓, failed ✕, needs-auth !, else –. claude.ai labels as '<Name> (claude.ai)'. '&' doubled.",
        "main.ts: export setTool, setConnector, setConnectorApproval, resetChatApprovals; each validates (key in a fixed list, name in knownServers or claudeAiState, mode in ask/deny/auto), saves the whole object, refreshTray(). shownChat set on chat:message and chat:open, cleared on newChat; resetChatApprovals calls approvals.forget(shownChat).",
        "tray.ts: build the 'Tools and connectors' submenu from actions.toolsMenu(), mapping each action id to actions.onToolsAction(id) (open-mcp and reload are no-ops until 6.2).",
        "Tests for withTool/withConnector and toolsMenu; npm test."
      ],
      "done_when": "ticking Web search in the tray changes the next message's --tools and survives a restart; Gmail set to Run without asking writes approval 'auto'",
      "verify": ["npm test", "npm run dev: tick Web search off in the tray, send a message, see the flag in bridge.log or the fake /args"],
      "commit": "M2.6-6.1: Tools and connectors tray submenu"
    },
    {
      "id": "M2.6-6.2",
      "title": "Open and reload mcp.json",
      "type": "feature",
      "area": "main",
      "size": "S",
      "risk": "medium",
      "risk_why": "changes bullet 4's broken-file rule (decision 3) and must never show or log the file's contents",
      "wave": 2,
      "depends_on": ["M2.6-6.1"],
      "files": [
        { "path": "src/main/main.ts", "action": "edit", "anchor": "enabledServers(), readClaudeAiList(), tools action handler from 6.1", "lines": "L202-220, L267-283", "why": "keep the last good servers on a parse error; export openMcpJson() and reloadConnectors()" },
        { "path": "src/main/mcpConfig.test.ts", "action": "edit", "anchor": "parseMcpConfig tests", "lines": "", "why": "only if a pure helper is added for the last-good rule" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-6-tools-menu.md", "src/main/main.ts", "src/main/mcpConfig.ts"],
      "steps": [
        "enabledServers: remember the last parsed server list; on a parse or read error (not ENOENT) return the last good list filtered by connectorSettings, still logging the problem once.",
        "openMcpJson: if the file does not exist write '{\\n  \"mcpServers\": {}\\n}\\n' (flag 'wx' so an existing file is never overwritten), then shell.openPath; a non-empty result string goes to notify().",
        "reloadConnectors: run the parse; on error notify('mcp.json has a problem', <parse error only>); clear mcpState so statuses show unknown; claudeAiList = undefined, claudeAiState = [], void readClaudeAiList().then(refreshTray); refreshTray().",
        "Wire 'open-mcp' and 'reload' action ids."
      ],
      "done_when": "a typo in mcp.json shows the parse error in a balloon and the old servers stay in the next mcp-run.json; fixing it and reloading brings the new list in",
      "verify": ["npm test", "npm run e2e (mcp-servers.spec.ts still passes)"],
      "commit": "M2.6-6.2: open and reload mcp.json from the tray"
    },
    {
      "id": "M2.6-6.3",
      "title": "Tools indicator in the chat box",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "risk_why": "a new IPC channel lets the untrusted renderer change settings; it must only toggle known names",
      "wave": 3,
      "depends_on": ["M2.6-6.1"],
      "files": [
        { "path": "src/main/toolsMenu.ts", "action": "edit", "anchor": "after toolsMenu()", "lines": "", "why": "add toolsState(state) -> { count, items } (pure, tested)" },
        { "path": "src/main/toolsMenu.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "count rules (decision 4)" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "ipcMain handlers, onMcpStatus(), setTool/setConnector", "lines": "L572-640", "why": "push tools:state; handle tools:set with validation" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "contextBridge.exposeInMainWorld('pet', {...})", "lines": "L6-95", "why": "onToolsState(cb) and setToolOn(key, on)" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "<header>, .pill, #chats", "lines": "L11-22, L36-44", "why": "#tools-button in the header and the pill, #tools panel" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "chatsButton / showList()", "lines": "L319-410", "why": "render the count and the panel the same way as the chats panel" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "header button, .pill, #chats", "lines": "L4-8, L47, L79-83", "why": "button and panel styles" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-6-tools-menu.md", "src/renderer/renderer.ts", "src/renderer/index.html", "src/preload/preload.ts", "src/main/main.ts"],
      "steps": [
        "toolsState: count = web tools on + mcp.json servers not off + claude.ai connectors known and not off; items carry key, label, on, mark (no URLs, commands or env).",
        "main.ts: send tools:state on did-finish-load, after each setTool/setConnector/reload and each onMcpStatus. ipcMain.on('tools:set', (e, key, on)): only from win.webContents, typeof on === 'boolean', key in ['webSearch','webFetch'] or a known connector name; otherwise ignore.",
        "Renderer: the button text is the count, aria-label '<n> tools and connectors on', hidden at 0; the panel uses textContent only, Esc closes and returns focus, aria-expanded on the button.",
        "Test toolsState in node; the UI is covered in 6.5."
      ],
      "done_when": "the count matches the tray, turning everything off hides the button, and tools:set with an unknown name or a non-boolean changes nothing",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.6-6.3: tools and connectors indicator in the chat box"
    },
    {
      "id": "M2.6-6.4",
      "title": "Docs: Tools and connectors",
      "type": "docs",
      "area": "docs",
      "size": "S",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.6-6.1", "M2.6-6.2", "M2.6-6.3"],
      "files": [
        { "path": "docs/tools.md", "action": "edit", "anchor": "# Tools and MCP servers", "lines": "L1-5", "why": "new 'Tools and connectors menu' section and the GitHub server walk-through" },
        { "path": "README.md", "action": "edit", "anchor": "## Tools, ## Settings table (connectors row)", "lines": "L47-53, L67", "why": "one sentence pointing at the menu; the menu writes tools and connectors" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-6-tools-menu.md", "docs/tools.md", "README.md"],
      "steps": [
        "Write the section as listed in 6.4, matching the menu labels exactly as 6.1 built them.",
        "Walk-through: a GitHub MCP server entry with ${GITHUB_TOKEN}, Reload, ask the pet, Allow once."
      ],
      "done_when": "someone can add a GitHub MCP server and approve its first tool from docs/tools.md alone",
      "verify": ["npm test"],
      "commit": "M2.6-6.4: document the Tools and connectors menu"
    },
    {
      "id": "M2.6-6.5",
      "title": "Smoke test: Tools and connectors menu",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.6-6.1", "M2.6-6.2", "M2.6-6.3"],
      "files": [
        { "path": "e2e/tools-menu.spec.ts", "action": "create", "anchor": "same setup as e2e/claude-ai-connectors.spec.ts L1-55", "lines": "", "why": "drive the exported main functions and the chat box indicator" }
      ],
      "read_first": ["e2e/claude-ai-connectors.spec.ts", "e2e/mcp-servers.spec.ts", "e2e/fixtures/fake-claude.js", "docs/milestones/m2.6/bullet-6-tools-menu.md"],
      "steps": [
        "Setup: fake-claude.cmd via PROMPTLING_CLAUDE, own --user-data-dir, mcp.json with the echo fixture, FAKE_CLAUDE_AI with two connectors.",
        "Call the exports through app.evaluate(require('dist/main/main.js')) and check settings.json and /args after each, as listed in 6.5.",
        "Indicator: the count text, hidden at 0, and a panel checkbox changing settings.json."
      ],
      "done_when": "the spec passes",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.6-6.5: Tools and connectors menu smoke test"
    }
  ]
}
```

</details>
