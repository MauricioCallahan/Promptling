# How the code fits together

A map of `src/` for anyone changing Promptling. For using it, see the [main README](../README.md).

## The big picture

```mermaid
flowchart LR
  subgraph renderer["Renderer (pages)"]
    chat["Chat box<br/>renderer.ts"]
    petpage["Pet<br/>pet.ts"]
    picker["Pet picker<br/>picker.ts"]
  end

  subgraph main["Main process"]
    app["main.ts<br/>windows, tray, IPC"]
    bridge["claudeBridge.ts"]
    approvals["approvals.ts"]
    store[("%APPDATA%\Promptling<br/>chats, settings, pets")]
  end

  subgraph cc["Claude Code (hidden)"]
    cli["claude -p"]
    server["approval MCP server<br/>approval/server.ts"]
  end

  chat <-->|preload.ts| app
  petpage <-->|petPreload.ts| app
  picker <-->|pickerPreload.ts| app
  app --> bridge
  app <--> store
  bridge -->|prompt on stdin| cli
  cli -->|stream-json reply| bridge
  cli -->|before a tool| server
  server <-->|named pipe + one-time token| approvals
  approvals -->|card| chat
```

1. You type in the chat box. `renderer.ts` sends the text to main through the narrow API that `preload.ts` exposes.
2. `main.ts` hands it to the bridge. `claudeBridge.ts` starts `claude -p` in `%APPDATA%\Promptling\workspace`, writes the prompt to stdin and reads `--output-format stream-json` back. Reply text and tool activity flow to the renderer as they arrive, and the pet changes state (`petState.ts`).
3. When Claude wants a tool that needs asking, Claude Code calls the `approve` tool of the approval MCP server. That server is Promptling's own exe running as plain Node. It forwards the question over a named pipe to `approvals.ts` in main, which checks your rules and, if needed, shows a card in the chat box. The answer goes back the same way.
4. When the reply ends, the chat is saved (`chats.ts`). Claude Code keeps its own transcript, so reopening a chat resumes the same session.

Everything Claude-specific sits behind the `Bridge` interface in `main/bridge.ts`. That is where another AI provider would plug in.

## `main/`: the Electron main process

**App shell**

| File | What it does |
|---|---|
| `main.ts` | Entry point. Creates the windows and tray, registers the hotkey, wires IPC, and connects the bridge, approvals and chats. |
| `tray.ts` | The **Chats** tray icon and its menu (show/hide, new chat, recent chats, pet, quit). |
| `petWindow.ts` | The pet window, which sits centered on top of the chat box and moves with it. |
| `pickerWindow.ts` | The **Choose pet…** window. Only one is open at a time. |
| `bounds.ts` | Keeps the saved window position on a screen, and places the pet on the box's top edge. In compact mode it also places the fixed box window: on the active monitor, opening above the pill or below it when there is no room, always 8px inside the work area. |

**Talking to Claude**

| File | What it does |
|---|---|
| `bridge.ts` | The `Bridge` interface any reply source implements, plus `FakeBridge` for tests and e2e. |
| `claudeBridge.ts` | The real bridge. Finds `claude`, builds its arguments, runs it and parses the stream. |
| `errors.ts` | Turns Claude Code failures (not installed, not signed in, usage limit, no network…) into plain words. |

**Chats and settings**

| File | What it does |
|---|---|
| `chats.ts` | The chat list (`chats.json`) and each chat's messages (`chats\<id>.json`). |
| `settings.ts` | Reads `settings.json`. Every value has a safe default if the file holds something unexpected. |
| `migrate.ts` | Moves data from the old ClaudePet folder on first launch after the rename. |

**Pets**

| File | What it does |
|---|---|
| `pets.ts` | Lists built-in, installed and Codex pets. Logs bad ones to `pets.log`. |
| `petFormat.ts` | Validates `pet.json` and the sprite sheet ([docs/pet-format.md](../docs/pet-format.md)). |
| `petZip.ts` | Checks a pet zip without unpacking it, then installs it. |
| `petState.ts` | The pet's mood machine (idle, thinking, working, waiting, replied, error) and which sprite row each one plays. |
| `hookEvent.ts` | Checks and parses a hook request from Claude Code, and maps each event to a pet state. |
| `hookListener.ts` | The listener on 127.0.0.1 that receives those requests. |
| `claudeHooks.ts` | Adds and removes Promptling's hooks in Claude Code's `settings.json`. |
| `outside.ts` | Claude Code sessions outside Promptling: priority, merge with the in-app state, tray lines. |
| `alerts.ts` | The alerts: which one is most urgent, and where it shows (the pet, the chat bar, a Windows notification or nowhere). |

**Tools**

| File | What it does |
|---|---|
| `approvals.ts` | Approval rules, the pending cards, the 5-minute timeout, and the named pipe the approval server talks to. |
| `mcpConfig.ts` | Reads and checks your `mcp.json`. |
| `toolsMenu.ts` | What the chat box's **+** menu is told about tools and connectors: names, statuses and choices only. |
| `links.ts` | Only lets `http(s)` links from a reply open in the browser. |

## `approval/`: the approval MCP server

| File | What it does |
|---|---|
| `server.ts` | A tiny stdio MCP server with one tool, `approve`. Claude Code starts it, and it relays each call to main over the pipe. Node only, no Electron. |
| `decide.ts` | Shapes the answer Claude Code expects. Anything that isn't a clear allow becomes a deny. |

## `preload/`: the bridges between pages and main

Each page gets only the calls it needs, never `ipcRenderer` itself. `preload.ts` serves the chat box, `petPreload.ts` the pet (file drops only), and `pickerPreload.ts` the picker.

## `renderer/`: the pages

`renderer.ts` only wires the chat box to the DOM. In compact mode (`ui.compact`) the box is in one of five modes: `collapsed` (the pill), `chat` (the chat box, which starts as a home screen: starters, recent chats and All chats), `working` (the stage pill), `finished` (the reply card) and `chats` (All chats). In compact mode the box is one fixed 384 x 424 see-through window that only a drag moves. Main works out where the pill sits in it and sends that to the page (`box:layout`); the renderer draws every mode inside the window, and reports the part it drew (`box:shape`) so clicks anywhere else reach the app underneath. The logic lives in small pure modules, each with a test next to it:

| File | What it does |
|---|---|
| `markdown.ts` | Renders a reply's Markdown and sanitizes it with DOMPurify. Replies are untrusted. |
| `codeBlocks.ts` | Adds the Copy button to code blocks. |
| `scroll.ts` | Decides whether to keep following a growing reply. |
| `toolLabel.ts` | The text of a tool activity line and of the approval card. |
| `suggestions.ts` | The starter prompts in an empty chat. |
| `recent.ts` | The recent chats on the home screen and their short times. |
| `sprite.ts` | Steps through a sprite sheet row frame by frame. |
| `plusMenu.ts` | What each page of the **+** menu shows, as plain rows. |
| `icons.ts` | The bell and **+** menu icons (Lucide, ISC) as fixed SVG data, built without HTML. |
| `alertView.ts` | Checks an alert from main and picks its words, icon and button. |

`pet.ts` and `picker.ts` drive the pet and picker pages. The `.html` and `.css` files sit next to them.

## Conventions

- **Testable without Electron.** Logic that can avoid importing `electron` does, so `node --test` can load it. Every such module has a `*.test.ts` beside it. Add new test files to the `test` script in `package.json`.
- **Smoke tests.** `e2e/` launches the real app with `FakeBridge` (no real Claude) through Playwright: `npm run e2e`.
- **Real Claude.** `npm run test:real` and `npm run e2e:real` use your signed-in Claude Code.

## Where data lives

All in `%APPDATA%\Promptling\`:

| Path | What |
|---|---|
| `settings.json` | Your settings ([main README](../README.md#settings)). |
| `mcp.json` | Your MCP servers ([docs/tools.md](../docs/tools.md)). |
| `chats.json`, `chats\` | Chat list and messages. |
| `pets\` | Installed pets. |
| `workspace\` | The folder every `claude` process runs in. Claude Code keeps the transcripts under `~\.claude\projects\` for this folder. |
| `bridge.log`, `pets.log` | Errors from Claude Code and MCP servers, and pets that failed to load. |
