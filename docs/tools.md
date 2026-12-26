# Tools and MCP servers

What Claude may use in a Promptling chat, how it asks you first, and how to add your own MCP servers. The [main README](../README.md#tools) has the short version.

## Tools and connectors menu

Right-click the tray icon and open **Tools and connectors**. It is the quickest way to change what Claude can use, and it writes the `tools` and `connectors` settings in `settings.json` for you.

**The items**

- **Web search** and **Web fetch**: tick to let Claude search or read the web, untick to stop it. A change applies from your next message.
- **One entry per connector**, listed after the web items: first the servers in your `mcp.json`, then the connectors from your claude.ai account (shown as, for example, `Notion (claude.ai)`). Each one opens a small menu with **On** (tick or untick) and the approval choices below.
- **Open mcp.json**: opens your `mcp.json` in your usual editor. If you don't have one yet, an empty one is created first. An existing file is never overwritten.
- **Reload connectors**: reads `mcp.json` again and asks claude.ai for your connector list again. Use it after you edit the file or add a connector on claude.ai.
- **Reset approvals for this chat**: forgets every **Allow for this chat** you gave in the chat that is showing, so its tools ask again. It is greyed out when no chat is showing.

**The marks** in front of a connector show its last known state:

| Mark | Meaning |
|---|---|
| ✓ | Connected |
| ✕ | Failed to start or connect (see `bridge.log` in the Promptling folder) |
| ! | Needs you to sign in |
| – | Not known yet. Connectors show this until Claude has been used, and again after a reload. |

**Approval choices** (what happens when Claude wants to use one of the connector's tools):

| Choice | What it does |
|---|---|
| **Ask first** | Shows the card with **Allow once**, **Allow for this chat** and **Deny**. This is the default. |
| **Run without asking** | Runs the tools with no card. |
| **Deny** | Never runs them. Claude is told and carries on. |

The choice is saved as `"approval"` (`"ask"`, `"auto"` or `"deny"`) under that connector in `settings.json`, for example `"connectors": { "claude.ai Gmail": { "approval": "auto" } }`. A rule you wrote in `tools.approval` for the same tools (for example `mcp__claude_ai_Gmail`) still wins over the menu.

**Reload and a broken file.** If `mcp.json` has a mistake when you reload, a tray message shows the problem and the servers from the last good version stay in use. Fix the file and reload again.

**The chat box indicator.** A small number next to the chat box header shows how many tools and connectors are on (the web tools that are ticked plus the connectors that are not switched off). Click it to see the list and tick or untick each one, with the same marks as the tray. Esc closes the list. With nothing on, the number is hidden. The compact bar has no indicator; use the tray menu there. A connector that is on but shows ✕ or ! still counts.

**What runs where.** Servers from your `mcp.json` run on your PC, started by Promptling. Connectors from claude.ai run through your claude.ai account, and their sign-in stays with Claude Code, so Promptling can't sign you in to one. Connect it on claude.ai first and it appears here after a reload.

**Cost.** Every connector that is on adds its tool list to every message, which uses your Claude usage. Measured: about 4k input tokens per message with none, about 39k with only Gmail, and about 244k with seven. Switch off the ones you don't need. Promptling doesn't reduce this yet; it is tracked in [issue #39](https://github.com/MauricioCallahan/Promptling/issues/39).

**Take care with what comes back.** A web page, an email or a document can contain text written to look like instructions to Claude. That is why connectors ask first by default. Think twice before you choose **Run without asking** for a connector that reads the web or your mail.

### Example: add the GitHub server and approve its first tool

This uses GitHub's own hosted MCP server. Check [GitHub's server README](https://github.com/github/github-mcp-server) if its address or sign-in has changed.

1. Create a GitHub personal access token with only the access you need, and set it in your environment as `GITHUB_TOKEN` (for example `setx GITHUB_TOKEN "your-token"` in a terminal). Don't paste the token into any file. Quit and start Promptling again so it sees the variable.
2. In the tray, choose **Tools and connectors → Open mcp.json** and make it read:

   ```json
   {
     "mcpServers": {
       "github": {
         "type": "http",
         "url": "https://api.githubcopilot.com/mcp/",
         "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" }
       }
     }
   }
   ```

3. Save, then choose **Tools and connectors → Reload connectors**. A message appears if the file has a mistake.
4. Ask the pet something that needs GitHub, such as "list my open GitHub issues". After the first message, **github** in the menu shows ✓ if it connected.
5. A card appears for the first GitHub tool Claude wants. Choose **Allow once**. To skip the card for every GitHub tool for the rest of the chat, choose **Allow Github for this chat** instead (the button uses the name in `mcp.json`).

If **github** shows ✕, check the token and look in `bridge.log`.

## How asking differs from Claude Code

In a terminal, Claude Code asks you itself before it uses a tool. In Promptling, Claude Code runs hidden in the background, so it can't ask you there. Instead it hands every permission question to Promptling, which shows it as a card in the chat box. Your rules in `settings.json` are checked before any card shows.

A few things follow from that:

- **Web search and web fetch don't ask.** They only read the web, so they run without a card unless a rule says otherwise. Turn either off with `"tools": { "webSearch": false }` or `"webFetch": false`.
- **No answer means no.** A question that can't reach a card, or a card nobody answers, is denied. A chat never hangs waiting for you.
- **Your Claude Code setup isn't used.** Pet chats don't load your own Claude Code settings, permission rules or MCP servers. Promptling's rules and `mcp.json` (below) are the only ones that apply.

## Tool approvals

Web search and web fetch run without asking. Any other tool Claude wants to use in a pet chat shows a card above the input: **Allow once**, **Allow for this chat** (until Promptling quits) or **Deny**. For a connector or MCP server the button names it, for example **Allow Gmail for this chat**, and it covers every tool of that connector, since one task often uses several (search, then read a thread). A `deny` rule for one of its tools still wins. Enter allows once and Esc denies. While a card is open the pet waits, and if the box is hidden Windows shows a notification (see Alerts in the README). With alerts Off or snoozed there is no notification, so a hidden card is denied after 5 minutes without you knowing. A card with no answer after 5 minutes is denied, as are open cards when you press Stop, start a new chat or quit. A tool you or a rule deny never fails the reply: Claude is told and carries on.

Rules in `%APPDATA%\Promptling\settings.json` decide before any card shows. A rule is `"allow"`, `"ask"` or `"deny"`, for one tool or, with `mcp__<server>`, for every tool of an MCP server:

```json
{ "tools": { "approval": { "WebFetch": "ask", "mcp__github": "allow", "mcp__github__create_issue": "ask" } } }
```

## Your MCP servers

Put your own [MCP](https://modelcontextprotocol.io) servers in `%APPDATA%\Promptling\mcp.json`, in the same shape as Claude Code's `.mcp.json`, so the example in a server's README pastes straight in. A server is a local program (`command`, `args`, `env`) or a web address (`"type": "http"` or `"sse"`, `url`, `headers`):

```json
{
  "mcpServers": {
    "files": { "command": "node", "args": ["C:\\tools\\my-server\\index.js"], "env": { "API_KEY": "${MY_API_KEY}" } },
    "notes": { "type": "http", "url": "https://example.com/mcp", "headers": { "Authorization": "Bearer ${NOTES_TOKEN}" } }
  }
}
```

On Windows, a server that starts with `npx` (a `.cmd` file, not a program) may show as `failed` in `bridge.log` (in the same folder); if it does, try `"command": "cmd", "args": ["/c", "npx", …]`. A name uses lowercase letters, digits, `-` and single `_`, and can't be `promptling`. Prefer `${VAR}` (read from your environment) over pasting a token into the file. A server whose tools ask first shows the same approval card as any other tool, and the rules above work with its name (`mcp__files`).
