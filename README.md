# Promptling

A small desktop companion for Windows that lets you chat with Claude from anywhere, without opening the Claude app or a browser. A little pet sits on your desktop; press **Ctrl+,** and a chat box opens under it.

**Not just Claude.** Promptling starts with Claude because that's what is being built now. The plan is to support other AI chats and assistants too, so your desktop pet can talk to whichever one you use. See the [Roadmap](#roadmap).

## How it works

![How Promptling works: you talk to the pet, Promptling passes your message to a hidden Claude Code, which talks to Claude and asks you before it uses a tool or connector](docs/images/how-it-works.png)

Promptling is a front end for Claude Code. It runs Claude Code in the background, signed in with your existing Claude Pro or Max plan, so you don't need an API key. Chats started in Promptling are saved on your PC and do not appear in claude.ai.

## Requirements

- Windows 10 or 11
- Node.js 20 or later
- Claude Code installed and signed in

## Getting started

A downloadable installer is in the works. For now, run Promptling from source:

```
git clone https://github.com/MauricioCallahan/Promptling.git
cd Promptling
npm install
npm run dev
```

The pet appears on your desktop, and a **Chats** icon appears in the tray. Press **Ctrl+,** (or click the tray icon) to show or hide the chat box. The tray menu also has **New chat**, your recent chats, **Pet** and **Quit**.

## Adding a pet

Promptling comes with Pip. To add another pet, use any of these:

- **Install a zip:** open the **Chats** tray menu and choose **Pet → Install pet from zip…** (or use the same button in **Pet → Choose pet…**), then pick the `.zip` or `.promptling` file. You can also drop the zip onto the pet or the picker. The pet is installed and shown at once; click **Done** in the picker to keep it. In **Choose pet…**, clicking a pet shows it right away, and only **Done** keeps it: closing the picker any other way brings back the pet you had. If it is already installed you are asked before it is replaced, and a zip that isn't a valid pet is reported in a tray message and in `pets.log`.

- **Copy its folder** into `%APPDATA%\Promptling\pets\` (the folder name must be the pet's `id`).
- **Use Codex's installer:** `npx codex-pets add <id>`. Promptling also reads Codex's pets folder (`%CODEX_HOME%\pets\`, or `%USERPROFILE%\.codex\pets\`) but never changes it.

Then open the **Chats** tray menu, choose **Pet → Refresh pets**, and pick the pet in **Pet → Choose pet…**. A folder that isn't a valid pet is skipped, and the reason is written to `%APPDATA%\Promptling\pets.log`.

### Making your own pet

The pet package format (`pet.json` and the sprite sheet layout) is described in [docs/pet-format.md](docs/pet-format.md).

## Tools

Claude can search and read the web on its own. Before it uses any other tool, a card appears above the chat input: **Allow once**, **Allow for this chat** or **Deny**. A card nobody answers is denied after 5 minutes, so a chat never hangs. You can also add your own [MCP](https://modelcontextprotocol.io) servers in `%APPDATA%\Promptling\mcp.json`. The **Tools and connectors** tray menu turns tools and connectors on or off and sets how each asks; see [docs/tools.md](docs/tools.md#tools-and-connectors-menu).

Connectors you set up on claude.ai (Gmail, Google Drive and so on) are on by default. Each one on adds its tools to every message, which costs usage: about 4k input tokens per message with none, about 39k with only Gmail, about 244k with seven. Turn one off in `settings.json` with `"connectors": { "claude.ai Notion": { "enabled": false } }`. A connector's `"approval"` decides what its tools do: `"ask"` (the default: the card, with Allow once), `"deny"`, or `"auto"` (they run with no card), for example `{ "claude.ai Gmail": { "approval": "auto" } }`. The same works for `mcp.json` servers. A `tools.approval` rule for the same tool prefix (for example `mcp__claude_ai_Gmail`) wins.

This works differently from Claude Code in a terminal, which asks you itself. See [docs/tools.md](docs/tools.md) for the details, the approval rules and the `mcp.json` format.

## Claude Code sessions

The pet also reacts to Claude Code that you run yourself, in a terminal, VS Code or JetBrains. This is on by default. To turn it off, untick **Follow Claude Code sessions** in the tray menu. See [docs/claude-code-sessions.md](docs/claude-code-sessions.md) for what is written, privacy and how to remove it.

## Alerts

A small bell on the collapsed pill tells you when something needs you. It rings when Claude needs you (a tool to allow, or a permission prompt in a Claude Code session). A dot on the bell means a reply is ready. A warning triangle means a reply failed. While the box is hidden, Windows also shows a notification. Click the bell or the notification to open what raised it.

Untick **Companion (pet and alerts)** in the tray to hide the pet and silence the bell and notifications in one go, leaving just the chat bar. Tick it again and the pet and alerts come back as their own settings say.

In the tray, **Alerts** picks All alerts, Only when Claude needs me (the default) or Off. **Snooze 1 hour** silences the bell and notifications for an hour. Notifications never show your prompts or Claude's replies.

## Settings

Settings live in `%APPDATA%\Promptling\settings.json`, which you can edit by hand (a settings panel is planned for v0.2). Restart Promptling after changing `hotkey` or `ui`. A value Promptling can't read falls back to its default.

| Setting | Default | What it does |
|---|---|---|
| `hotkey` | `"CommandOrControl+,"` | The shortcut that shows and hides the chat box, as an [Electron accelerator](https://www.electronjs.org/docs/latest/api/accelerator) (e.g. `"Alt+Space"`). Promptling claims it while it runs, so apps that use **Ctrl+,** for their own settings (for example VS Code) lose it; pick another key if that gets in the way. |
| `ui.compact` | `true` | Promptling waits as a small pill under the pet. **Ask Promptling…** on it opens the chat box with a few starter suggestions and your last 3 chats, and replies stream there; close the box while Claude works and it shrinks to a pill that names what Claude is doing, then shows the reply on a card. Set `"ui": { "compact": false }` for the full-size box. |
| `model` | `"sonnet"` | The Claude Code model alias or full model id. |
| `pet.enabled` / `pet.id` | `true` / `"pip"` | Show the pet, and which one. Usually set from **Pet → Choose pet…**. |
| `tools.webSearch` / `tools.webFetch` | `true` | Let Claude search and read the web. The **Tools and connectors** tray menu writes these. |
| `tools.approval` | none | Rules that allow, ask or deny a tool. See [docs/tools.md](docs/tools.md). |
| `connectors` | all on, tools ask | Turn an `mcp.json` server or a claude.ai connector off with `{ "<name>": { "enabled": false } }` (claude.ai ones are named `"claude.ai <Name>"`); set what its tools do with `"approval": "ask"`, `"deny"` or `"auto"`. The **Tools and connectors** tray menu writes this too. |
| `companion` | `true` | `false` shows just the chat bar: no pet, no bell, no notifications. `pet.enabled` and `alerts.level` keep their own values and count again when it is back on. Set from the tray's **Companion (pet and alerts)**. |
| `alerts.level` / `alerts.snoozeUntil` | `"needs-you"` / none | When the bell and Windows notifications show: `"all"`, `"needs-you"` (only when Claude needs you) or `"off"`. The snooze end time. Set from the tray's **Alerts** menu. |
| `hooks.enabled` / `hooks.port` | `true` / `47811` | Follow Claude Code sessions outside Promptling, and the local port it listens on. Usually set from the tray; see [docs/claude-code-sessions.md](docs/claude-code-sessions.md). |

## Roadmap

Promptling is built in milestones; [ROADMAP.md](ROADMAP.md) has the overview. Next up are pet and chat visuals (Milestone 2.7) and a Windows installer (Milestone 3), then a settings panel, VS Code, skills and more pets. Further out, Promptling will connect to more than Claude: other AI chats and assistants, behind the same pet and chat box.

## Developing

[src/README.md](src/README.md) maps the code: how the app talks to Claude Code, and what each module does.

- `npm run dev`: build and start the app.
- `npm test`: build, then run the unit tests (`node --test`).
- `npm run e2e`: Playwright smoke tests that launch the real app against a fake Claude.

## License

[MIT](LICENSE) © 2026 Mauricio Callahan

Icons from [Lucide](https://lucide.dev) (ISC) and Feather (MIT); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Promptling is an independent project and is not affiliated with or endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic. Use of Claude through Promptling is subject to Anthropic's terms.
