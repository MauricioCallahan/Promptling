# Tools and MCP servers

What Claude may use in a Promptling chat, how it asks you first, and how to add your own MCP servers. The [main README](../README.md#tools) has the short version.

## How asking differs from Claude Code

In a terminal, Claude Code asks you itself before it uses a tool. In Promptling, Claude Code runs hidden in the background, so it can't ask you there. Instead it hands every permission question to Promptling, which shows it as a card in the chat box. Your rules in `settings.json` are checked before any card shows.

A few things follow from that:

- **Web search and web fetch don't ask.** They only read the web, so they run without a card unless a rule says otherwise. Turn either off with `"tools": { "webSearch": false }` or `"webFetch": false`.
- **No answer means no.** A question that can't reach a card, or a card nobody answers, is denied. A chat never hangs waiting for you.
- **Your Claude Code setup isn't used.** Pet chats don't load your own Claude Code settings, permission rules or MCP servers. Promptling's rules and `mcp.json` (below) are the only ones that apply.

## Tool approvals

Web search and web fetch run without asking. Any other tool Claude wants to use in a pet chat shows a card above the input: **Allow once**, **Allow for this chat** (until Promptling quits) or **Deny**. Enter allows once and Esc denies. While a card is open the pet waits, and if the box is hidden a tray message says Claude is waiting. A card with no answer after 5 minutes is denied, as are open cards when you press Stop, start a new chat or quit. A tool you or a rule deny never fails the reply: Claude is told and carries on.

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
