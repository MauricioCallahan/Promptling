# Promptling: MVP plan and roadmap

_Draft for review, 2026-11-06_

## Goal

Promptling is a desktop companion for Windows. It floats above your other windows and lets you chat with Claude from anywhere, without opening the Claude app or a browser. Later it will also connect to VS Code and to Claude's tools and connectors.

## How it works

```
You ──▶ Pet window (Electron) ──▶ Claude Code (hidden, in the background) ──▶ Claude
          pet icon + chat box         your Pro login, conversation memory
```

- **The pet** is an Electron app written in TypeScript. It's a transparent, frameless window that stays on top of other windows and shows the chat box with the pet icon sitting on top of it.
- **The bridge** is one module in the app that starts the `claude` command-line program in headless mode. It streams the reply back to the pet as JSON and resumes the same session for follow-up messages. Nothing else in the app talks to Claude directly, so an API-key option can be added later as a second bridge without changing the rest of the app.
- **Requirements:** Windows 10 or 11, Claude Code installed and signed in with your Claude Pro account, and Node.js.

## MVP (v0.1): chat with Claude from the desktop

### Milestone 1: the chat box shell
- A minimal chat box: a small frameless window that stays on top of other windows. You can drag it, and it remembers its position. The pet icon is added in Milestone 2.5.
- A **"Chats"** tray icon whose menu holds:
  - **Show/Hide**: toggles the chat box.
  - **New chat**: starts a fresh conversation.
  - **Recent chats**: your latest conversations from the pet. Click one to reopen it.
  - **Quit**
- Global hotkey **Ctrl+,** toggles the chat box. It can be changed in settings (v0.2).
- A small "thinking…" indicator in the chat box while Claude is replying.

### Milestone 2: chat
- Chat bubble with an input box, replies that stream in as they're written, Markdown rendering, and a copy button on code blocks.
- The bridge starts Claude Code, streams replies, keeps the session id so the conversation continues, and supports New chat.
- Tools are turned off, so the pet can only chat.
- Clear messages for common errors: Claude Code not installed, not signed in, usage limit reached, or no network.
- **Previous chats:** every conversation started in the pet is saved locally in `%APPDATA%\Promptling`, with its title, date and Claude Code session id. A chat list inside the chat box lets you search and reopen any of them. Reopening a chat shows its messages and continues the same Claude conversation. You can also rename or delete chats.

### Milestone 2.5: pet icons
- A **pet icon** sits centered on top of the chat box, like a Codex pet, and moves with it. This is the pet's character: it shows what Claude is doing (idle, thinking, replied, error) by switching rows of its sprite sheet.
- **Pet package format**, modeled on Codex Pets: a pet is a folder holding a small `pet.json` (id, display name, description, sprite sheet path) and one sprite sheet (an 8-column grid of 192x208 frames, one row per state). Fields the loader doesn't know are ignored.
- Pets are installed under `%APPDATA%\Promptling\pets\<id>\` (one folder per pet, named after its id). Promptling ships with one or more built-in pets in `assets/pets/`, and a visual picker lets you switch between them.
- **Install from a zip:** drop a Codex-style pet zip onto the pet, or use "Install pet from zip…", and it is checked, unpacked into the pets folder and shown.
- The chosen pet is saved in settings, and the pet falls back to the default built-in pet if a package is missing or broken.
- **Compact pet bar (Codex style), last in 2.5 once the pets work:** the box opens small, as the pet on a pill with New chat and View chats buttons. New chat morphs it into a one-line "Start new chat" input, View chats morphs it straight into the last chat, and the window grows into the full chat as you and Claude talk.

### Milestone 2.6: connectors and tools
Only connectors and tools, in chat mode (Code mode in v0.3 keeps your own Claude Code setup). Details in `docs/milestones/milestone-2.6.md`.
- **Web tools:** turn on web search and web fetch for pet chats in settings. Off by default, so chats stay tool-free until you choose.
- **Tool activity:** the chat shows a small line while a tool runs ("Searching the web…") that stays as a done line, and the pet switches to a busy row while it works.
- **Approvals in the chat box:** when Claude wants to use a tool, a card asks **Allow once**, **Allow for this chat** or **Deny**, and the pet waits with you. No answer means deny, so a chat never hangs. Rules in `settings.json` can always allow a tool.
- **Your own MCP servers:** add servers to `%APPDATA%\Promptling\mcp.json` in Claude Code's `.mcp.json` format and turn each on or off.
- **claude.ai connectors:** use the connectors already on your claude.ai account (Gmail, Drive, Calendar) if headless Claude Code exposes them. Starts with a spike; moves to v0.4 if it can't work.
- **Tools and connectors menu:** a tray submenu and a small indicator in the chat box to see and switch everything, plus "Open mcp.json" and "Reload connectors".

### Milestone 2.7: pet and chat visuals
Only how the pet and the compact chat look and behave, no new Claude features. Details in `docs/milestones/milestone-2.7.md`; animated draft in the Figma palette at https://claude.ai/artifact/GBDnJ9t2yjNfGE1bHuF5HX.
- **Stage pill:** sending a prompt turns the input into a small pill with Stop. The pet shows the stage only through its sprite rows, with no bubble or text on the pet.
- **Working stages:** the pill walks through the stages Claude goes through for the prompt (Reading your prompt, Thinking, a 2.6 tool step like "Searching the web", Writing), from the events Claude Code already streams, each shown long enough not to flicker.
- **Finished card:** when the reply ends, a small card (360 wide, up to about 220 tall, then it scrolls) shows only that reply, marked Finished, Stopped or with the error.
- **Reply:** a Reply button on the card opens the input again and sends into the same chat, and the loop repeats.
- **View chat and a smaller bar:** the whole conversation only shows in View chat (capped at 400 tall instead of 480), and the pill shows a dot when a reply finished while it was collapsed.

### Milestone 3: ship it
- Windows installer built with electron-builder (NSIS), plus a setting to start the pet with Windows.
- README covering setup: installing Claude Code, signing in, and installing the pet.
- GitHub Actions build on `windows-latest` and unit tests for the bridge.

**The MVP is done when** you can install the pet, press the hotkey, see the pet icon on top of the chat box, ask Claude something, get a streamed answer, ask a follow-up in the same conversation, reopen an older chat from the Chats tray menu, and hide the pet again, all without opening the Claude app.

## Roadmap after the MVP

| Version | Theme | Highlights |
|---|---|---|
| v0.2 | Comfort | Settings panel (hotkey, pet size, model picker, custom instructions), a reply detail setting (`detail`: concise, normal or detailed; concise by default for the compact box; tasks in `docs/milestones/v0.2-reply-detail.md`), a notification when a reply is ready while the pet is hidden, pasting images |
| v0.3 | VS Code | A Chat/Code toggle per chat, as in the Claude app (Code mode: tools on, your Claude Code setup, a project folder the chat keeps, since Claude Code stores sessions per folder). Point Claude Code at your open workspace, use the IDE integration, let the pet see your current file and selection, approve edits from the bubble |
| v0.4 | Skills | Claude Code skills in pet chats (web tools, MCP servers and connectors moved to Milestone 2.6) |
| v0.5 | More pets | More ways to add pets on top of the Milestone 2.5 pet icons and zip install: our own `npx` pet installer (a name like `promptling-pets`, working like `npx codex-pets add`; until then the existing `codex-pets` tool works with `CODEX_HOME` set to `%APPDATA%\Promptling`), `Promptling.exe --install-pet <url or file>`, a `promptling://` install link, and an optional voice |
| Later | Reach | API-key bridge, macOS build, an "open in Claude app" button |

## Risks and how we handle them

- **Slow replies from starting Claude Code for every message.** Keep one Claude Code process running per conversation instead.
- **Usage limits.** Pet chats share your Pro limits with the Claude app, so the pet will say clearly when a limit is hit.
- **Sharing the pet.** Signing in with a Pro account is fine for personal use, but if the pet is shared publicly it would need an API-key bridge.

## Decisions
- **Framework:** Electron with TypeScript.
- **Hotkey:** Ctrl+, (this overrides the settings shortcut in apps like VS Code while the pet is running; it can be changed in v0.2).
- **Pet character = pet icons:** the MVP starts as a minimal chat box, and Milestone 2.5 gives it its character as a pet icon. v0.5 adds more ways to install pets and extras, not a separate character.
