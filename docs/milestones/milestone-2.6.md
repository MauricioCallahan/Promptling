# Milestone 2.6: connectors and tools

Goal: let the pet do more than talk. Chats can use Claude Code's web tools and MCP connectors (your own MCP servers, and the connectors on your claude.ai account if Claude Code exposes them headless), you approve tool calls right in the chat box, and both the chat and the pet show what Claude is doing.

Scope: connectors and tools only, in **chat mode**. Code mode (v0.3) keeps using your own Claude Code setup and is not changed here. Skills stay in v0.4.

Task IDs follow `M2.6-<bullet>.<task>`. One commit per task. Run the reviewer agent once after each bullet (see CLAUDE.md). Start after Milestone 2.5 bullet 7, since bullets 1 and 3 change the same `systemPrompt()` and `buildArgs()` code.

Before starting: run Opus in plan mode once to design the tool settings, the MCP config file and the approval channel together (bullets 1, 3 and 4 all change `buildArgs`).
**Done when** you can turn on web search, ask the pet "what's the weather in Austin today?", see "Searching the web…" in the chat while the pet looks busy, and get an answer; add an MCP server to `mcp.json`, see it as connected in the tray, and use one of its tools after approving it in the chat box with Allow once; and Deny (or no answer) stops the tool without hanging the chat.

How it fits the bridge today (from `src/main/claudeBridge.ts`):

- Chat mode passes `CHAT_ONLY` = `--tools "" --setting-sources "" --strict-mcp-config --disable-slash-commands`, and `--permission-prompts none`, so any tool call is denied and `parseLine` reports "tools are off in pet chats".
- Arguments go through a shell for `.cmd` shims, so file paths are passed relative to `cwd` (no spaces), like `--system-prompt-file` today. New config files follow the same rule.
- Every message starts a new `claude -p` process, so MCP servers also start once per message. Measure that cost in bullet 4 (see Risks).

### Checked on 2026-11-24 (Claude Code 2.1.331)

Tested by running `claude -p` with Promptling's flags (stream-json, `--setting-sources ""`, `--strict-mcp-config`) on Linux with an API login. Shapes and flags are the same on Windows, but the claude.ai connector part needs your Pro login on your PC.

| Piece | Status | What was seen |
|---|---|---|
| Web tools | **Works** | `--tools WebFetch,WebSearch` puts exactly those in the `init` line's `tools`. With them also in `--allowedTools` they run with no prompt. `WebSearch` input is `{ query, mode }`, `WebFetch` is `{ url, prompt }`. |
| Tool events | **Works** | `stream_event` → `content_block_start` with `content_block: { type: "tool_use", id, name, input: {} }` (input is empty at the start), then an `assistant` message with the full `tool_use` block, then a `user` message with `{ type: "tool_result", tool_use_id, is_error, content }`. Claude can start two tools at once. |
| Approvals | **Works** | `--permission-prompt-tool mcp__<server>__<tool>` with a stdio MCP server from `--mcp-config` (needs Claude Code 2.1.199 or later). The tool gets `{ tool_name, input, tool_use_id }` and answers with one text content block holding `{"behavior":"allow","updatedInput":<input>}` or `{"behavior":"deny","message":"…"}`. A deny reaches Claude as an error `tool_result` with that message, and the `result` line lists it in `permission_denials`. The approval server's own tool is not shown to Claude. Two tools started together give two approval calls at once. |
| mcp.json servers | **Works** | `--mcp-config <file>` with `--strict-mcp-config`: the `init` line lists `mcp_servers: [{ name, status: "connected", source }]`. Per the docs, `-p` waits up to 30 s (`MCP_TIMEOUT`) for servers, bad entries show in `mcp_server_errors`, and `${VAR}` / `${VAR:-default}` expand in `command`, `args`, `env`, `url` and `headers`. |
| claude.ai connectors | **Not confirmed, unreliable** | See bullet 5. They load in `-p` with a subscription login, but `--strict-mcp-config` (which Promptling needs) turns them off, and several open bug reports say they go missing in `-p`. |

Sources: [headless docs](https://code.claude.com/docs/en/headless), [MCP docs](https://code.claude.com/docs/en/mcp), [CLI reference](https://code.claude.com/docs/en/CLI-reference), `claude --help` for 2.1.331.

Files in `%APPDATA%\Promptling` after this milestone:

```
settings.json        tools and connectors on/off, approval rules (bullets 1, 3, 4)
mcp.json             your MCP servers, same format as Claude Code's .mcp.json (bullet 4)
mcp-run.json         written on every send: the servers in use + the approval server (never edit)
system-prompt.md     unchanged: written on every send
```

---

## Bullet 1: web tools in chat (search and fetch)

The first, lowest-risk tools; they only read the web, on by Default. Branch: `m2.6-1-web-tools`.

- [x] **M2.6-1.1 Tool settings.** Add `tools?: unknown` to `Settings` and a `toolSettings(s)` helper in `settings.ts` returning `{ webSearch: boolean; webFetch: boolean }`, both `false` for a missing or bad value (like `petSettings`). Unit test in `settings.test.ts`.
  _Done when:_ a missing key, a typo, a string `"true"` and `null` all give off, and `{ "webSearch": true }` turns only search on.
- [x] **M2.6-1.2 Pass the tools to Claude Code.** Split `CHAT_ONLY` so `--tools` takes the enabled built-in tools (`WebSearch`, `WebFetch`, comma-separated, or `""` when none) and the same names go in `--allowedTools`, so they run without asking. Everything else in `CHAT_ONLY` stays. Add `tools: () => ToolSettings` to `ClaudeBridgeOptions`, read on every send like `model`. Only names from a fixed list ever become arguments.
  _Done when:_ `buildArgs` tests cover none, search only, fetch only and both, and the `/args` e2e echo shows the right flags after editing `settings.json`, with no restart.
- [x] **M2.6-1.3 Pet prompt.** Replace the "You have no tools in this chat" sentence in `PET_PROMPT` with one that is true whatever is turned on, because Claude Code keeps a chat's first prompt on resume: "Use a tool only when it clearly helps; if you need one that isn't available, say so plainly." Update the test in `claudeBridge.test.ts`.
  _Done when:_ an old chat reopened after turning web search on can search, and a chat with tools off still says plainly that it can't browse.
- [x] **M2.6-1.4 Denied tool message.** A denial for a tool that is off now says which setting turns it on (for example "Web search is off. Turn it on in Tools and connectors."), and a denial for anything else keeps today's message. Pure function in `errors.ts` with a test.
  _Done when:_ the `/deny` fixture with `WebFetch` shows the new message and with `Bash` shows the old one.
- [x] **M2.6-1.5 Smoke test.** `e2e/web-tools.spec.ts` with the fake claude CLI: with no `tools` setting, `/args` has `--tools ""`; with `webSearch` on, it has `--tools WebSearch` and the reply ends normally. By hand with real Claude: ask something that needs today's news.
  _Done when:_ the spec passes and a real search answer shows in the compact box.

## Bullet 2: tool activity in the chat and the pet

Show what Claude is doing while it uses tools, before adding tools that can change things. Branch: `m2.6-2-tool-activity`.

- [x] **M2.6-2.1 Parse tool events.** Extend `parseLine` to return `{ tool: { id, name, input } }` for a `tool_use` block and `{ toolDone: { id, isError } }` for the matching `tool_result` in the next `user` message (shapes in the table at the top). Show the activity line on `content_block_start` (name only, its `input` is still empty) and fill in the label from the full `assistant` message. Track tools by `id`, since two can run at once. Unknown shapes stay `null`. Record real lines from Claude Code (a web search and an MCP call) as test fixtures.
  _Done when:_ tests cover a tool start, a result, an error result, and a line with text and a tool in the same message.
- [x] **M2.6-2.2 Friendly labels.** A pure `toolLabel(name, input)` module in the renderer: `WebSearch` → "Searching the web for "…"", `WebFetch` → "Reading example.com", `mcp__<server>__<tool>` → "<Server>: <tool in words>" (e.g. "GitHub: list issues"). Inputs are shortened to one line and never rendered as HTML.
  _Done when:_ tests cover each built-in tool, an MCP name with underscores, a long query and an input holding `<script>`.
- [x] **M2.6-2.3 Activity lines in the chat.** While a tool runs, a small grey line with a spinner shows its label inside the reply; when it finishes it turns into a quiet "✓ Searched the web" (or "✕ … failed") line that stays in the transcript. Bridge events reach the renderer over the same IPC as text chunks (`Bridge.send` yields a typed event, not only strings; update `FakeBridge` too). Saved chats keep the lines (add an optional `tools` list to `Message`, old files still load).
  _Done when:_ a search shows the spinner line, then the done line, and reopening the chat shows it again.
- [x] **M2.6-2.4 Pet shows work.** Add a `working` pet state while a tool runs, mapped to `running-right` (row 1), back to `thinking` when text streams again. Missing row falls back to `thinking`, then idle. Update the state table in the README.
  _Done when:_ `petState` tests cover thinking → working → thinking → replied, and a pet with only an idle row still works.
- [x] **M2.6-2.5 Smoke test.** Add a `/tool` command to `e2e/fixtures/fake-claude.js` that prints a tool start, waits, prints the result and then text. `e2e/tool-activity.spec.ts` checks the activity line appears, turns into the done line, and the pet state sequence.
  _Done when:_ the spec passes in both the compact and the full box.

## Bullet 3: approve tool calls in the chat box

Today the hidden process denies anything that would ask. This bullet gives Claude Code a way to ask you. Branch: `m2.6-3-approvals`.

Approach (checked on 2026-11-24, see the table at the top): Claude Code's `--permission-prompt-tool mcp__claudepet__approve` calls an MCP tool with `{ tool_name, input, tool_use_id }` and expects one text content block holding `{"behavior":"allow","updatedInput":…}` or `{"behavior":"deny","message":"…"}`. Promptling ships a tiny stdio MCP server (`src/approval/server.ts`, started by Claude Code as `Promptling.exe` with `ELECTRON_RUN_AS_NODE=1`, so no separate Node is needed) that forwards each request to the main process over a named pipe and waits for your answer. The other option, the Agent SDK's control protocol (`--input-format stream-json` with `--permission-prompt-tool stdio`), works but is undocumented (open request [#111046](https://github.com/anthropics/claude-code/issues/111046)), so don't use it.

Two changes to today's bridge come with this:
- Drop `--permission-prompts none` whenever the approval tool is passed. The default, `host`, is what sends prompts to the tool.
- `parseLine` turns any `permission_denials` entry into an error today. A tool you denied must not fail the reply: Claude gets the deny message and carries on, so only a denial that no rule or card answered (a tool that is turned off) keeps the error from M2.6-1.4.

- [x] **M2.6-3.1 Approval server.** The stdio MCP server with one tool (`approve`), and a pipe listener in main (`\\.\pipe\claudepet-<random>`, the name and a one-time token passed to the server through its env in the run config). A pure `decide()` module turns your answer into Claude Code's reply shape. Requests from anything without the token are refused.
  _Done when:_ a unit test drives the server over stdio and gets allow and deny replies, and a wrong token gets deny.
- [x] **M2.6-3.2 Run config.** On every send, write `mcp-run.json` (next to `system-prompt.md`, passed relative to `cwd` with `--mcp-config`) holding the approval server, and pass `--permission-prompt-tool mcp__claudepet__approve` in place of `--permission-prompts none` when anything can ask. `--strict-mcp-config` stays, so no other MCP config is picked up.
  _Done when:_ `buildArgs` tests cover with and without approvals, and `/args` shows both flags.
- [x] **M2.6-3.3 Approval card.** A card in the chat (above the input, also in the compact box, which grows to fit it): "Claude wants to <label>" using `toolLabel`, a "Details" toggle showing the input as plain text, and **Allow once**, **Allow for this chat** and **Deny** buttons. Enter = Allow once, Esc = Deny. If the box is hidden, the tray balloon says Claude is waiting and the hotkey opens straight to the card.
  Claude can ask for two tools at once, so cards queue and show one at a time ("1 of 2").
  _Done when:_ a request shows the card with the cursor on Allow once, each button sends the right answer, two requests at once show one after the other, and the reply carries on.
- [x] **M2.6-3.4 Rules and timeout.** "Allow for this chat" is kept per chat in memory (not saved). Settings get `tools.approval`: `"ask"` (default) or per-tool rules like `{ "WebFetch": "allow", "mcp__github__create_issue": "ask" }`; a pure `ruleFor(name, rules)` decides allow / ask / deny before any card shows. No answer within 5 minutes, Stop, New chat or Quit answer deny, so the process never hangs. Set the approval server's `timeout` in `mcp-run.json` above 5 minutes so Claude Code's own MCP tool timeout never fires first. The pet shows `waiting` (row 6) while a card is open.
  _Done when:_ tests cover the rule lookup (exact name, `mcp__server` for a whole server, unknown = ask), the timeout and Stop, and the pet state.
- [x] **M2.6-3.5 Smoke test.** The fake claude CLI gets an `/approve` command that starts the approval server from `mcp-run.json` like Claude Code would and calls `approve`. `e2e/approvals.spec.ts` checks Allow once, Deny, Allow for this chat (the second call shows no card) and Stop while the card is open.
  _Done when:_ the spec passes and no process or pipe is left after Quit.

## Bullet 4: your own MCP servers (mcp.json)

Branch: `m2.6-4-mcp-servers`.

- [x] **M2.6-4.1 mcp.json format.** `%APPDATA%\Promptling\mcp.json` uses Claude Code's `.mcp.json` shape (`{ "mcpServers": { "<name>": { "command", "args", "env" } | { "type": "http" | "sse", "url", "headers" } } }`) so examples from MCP server READMEs paste in. `parseMcpConfig(text)` returns the servers or a clear error; names must be safe (`[a-z0-9_-]`, not `claudepet`); unknown fields are kept and passed through. Document it in the README with one stdio and one http example.
  _Done when:_ tests cover a valid file, bad JSON, a bad name, the reserved name and an empty file.
- [x] **M2.6-4.2 Turn servers on and off.** Settings get `connectors: { "<name>": { "enabled": boolean } }` (default on for servers in `mcp.json`). Enabled servers are copied into `mcp-run.json` with the approval server. Their tools are allowed through `--allowedTools mcp__<name>` only when the approval rules say `allow`; otherwise they go through the approval card.
  _Done when:_ disabling a server leaves it out of `mcp-run.json`, so Claude never sees its tools (no denial message: it can't call them).
- [x] **M2.6-4.3 Server status.** Read the `mcp_servers` list (name and status) and `mcp_server_errors` (name, type, message) from the `system` / `init` line, keep the latest status per server in main, and log failed ones with Claude Code's reason. An http server that needs an OAuth sign-in can't sign in from a hidden `-p` run: show "Sign in once with `claude mcp login <name>`" for it. Secrets in `env` and `headers` are never logged or sent to the renderer (prefer `${VAR}` references in `mcp.json` over pasted tokens).
  _Done when:_ a server with a wrong command shows as failed with a reason in the log, an invalid entry shows its `mcp_server_errors` message, and the log holds no env values.
- [x] **M2.6-4.4 Startup cost.** Measure time to first text with zero, one and three stdio servers (servers start on every message today). Write the numbers in this doc. If one server adds more than about 2 s, note it as a risk for "keep one Claude Code process per conversation" (Roadmap risks) rather than fixing it here.
  _Done when:_ the numbers are written down here.
  **Measured 2026-11-24** (Claude Code 2.1.331, haiku, Promptling's chat flags, approval server always in the config; time from spawn to the first text delta; 3 runs per cell, two rounds, medians): 0 extra servers 4.36 s and 4.48 s; 1 server 4.30 s and 4.06 s; 3 servers 3.79 s and 4.32 s. Every server connected. The differences are inside the run-to-run noise (about 0.5 s), so a stdio server that starts instantly (the echo fixture, plain Node) adds no measurable time. Not measured: servers that start slowly (`npx` downloads, Python with heavy imports). `-p` waits up to 30 s for servers, so one slow server delays every message by its start time. Risk noted for "keep one Claude Code process per conversation"; nothing to fix here.
- [x] **M2.6-4.5 Smoke test.** A tiny test MCP server fixture (`e2e/fixtures/echo-mcp.js`, one `echo` tool) in a test `mcp.json`. `e2e/mcp-servers.spec.ts` checks the run config holds it, status reads connected from the fake init line, and turning it off removes it. By hand with real Claude: one real server (see the scope question below).
  _Done when:_ the spec passes and a real server's tool runs from the pet after approval.

## Bullet 5: connectors from your claude.ai account

The connectors you already set up on claude.ai (Gmail, Google Drive, Calendar and so on) would be the easiest to use, if headless Claude Code with your Pro login exposes them. This bullet starts with a spike, and is dropped (moved to v0.4) if the spike fails. Branch: `m2.6-5-claude-ai-connectors`.

**Done when** the spike's result is written in the plan file, and either it says yes and a connector set up on claude.ai shows in Promptling's server status marked "from claude.ai", stays off until you turn it on in `settings.json`, and once on answers a Gmail (or Drive) question from the pet after the approval card "Claude wants to use Gmail (claude.ai): …"; or it says no and the bullet is moved to v0.4 with 5.2 to 5.5 not built.

Plan: `docs/milestones/m2.6/bullet-5-claude-ai-connectors.md` (spike steps and results, assumed mechanism, open questions, worker manifest).

- [x] **M2.6-5.1 Spike.** On your PC with your Pro login, run Promptling's chat flags with and without `--strict-mcp-config` (and `--setting-sources ""`), on three different days. Write down whether the claude.ai connectors load and their status, the input tokens, whether a connector tool really answers, what else loads, and what `--disallowedTools` removes. Steps in the plan file.
  _Done when:_ the plan file says yes (with flags and token numbers) or no (and the bullet moves to v0.4, with "add Gmail or Drive as your own MCP server in `mcp.json`" as the way to get them meanwhile).
- [x] **M2.6-5.2 List them.** If yes: read the claude.ai connector names and status from the `init` line and show them next to the `mcp.json` servers, marked "from claude.ai". Promptling never stores their tokens; they stay with Claude Code.
  _Done when:_ a connector set up on claude.ai shows in the list with its status.
- [x] **M2.6-5.3 On and off.** The same `connectors.<name>.enabled` setting covers them (default off, since they reach personal mail and files). Off ones are left out through whatever mechanism the spike found. Changed after the review: on by default, with `connectors.<name>.approval` set to `"ask"`, `"deny"` or `"auto"` (plan file, "Change after the review").
  _Done when:_ turning one on makes its tools usable, and off makes them get the "turned off" message.
- [x] **M2.6-5.4 Approval defaults.** claude.ai connector tools always go through the approval card unless you add an `allow` rule, and the card says which account it uses ("Gmail (claude.ai)").
  _Done when:_ a first Gmail search shows the card, and an `allow` rule skips it.
- [x] **M2.6-5.5 Smoke test.** The fake init line gets a claude.ai connector; `e2e/claude-ai-connectors.spec.ts` checks it lists as "from claude.ai", defaults off, and turning it on changes the run flags. By hand: search your mail from the pet.
  _Done when:_ the spec passes and a real Gmail (or Drive) question gets an answer.

## Bullet 6: Tools and connectors menu

One place to see and switch everything, without editing JSON by hand. Branch: `m2.6-6-tools-menu`.

Plan: `docs/milestones/m2.6/bullet-6-tools-menu.md` (what exists after bullet 5, five decisions with suggested defaults, worker manifest). Since bullet 5 each connector also has an approval choice (Ask first, Run without asking, Deny), which the menu sets too.

- [x] **M2.6-6.1 Tray submenu.** A **Tools and connectors** submenu in the Chats tray menu: checkboxes for Web search and Web fetch, one checkbox per connector (with a ✓ connected / ✕ failed / – unknown mark from the last status), then "Open mcp.json", "Reload connectors" and "Reset approvals for this chat". Changes save to `settings.json` with the existing atomic write.
  _Done when:_ ticking Web search in the tray makes the next message use it, and the tick survives a restart.
- [x] **M2.6-6.2 Open and reload mcp.json.** "Open mcp.json" creates the file with an empty `mcpServers` and a comment-free example in the README if missing, then opens it with `shell.openPath`. "Reload connectors" re-reads it, shows a tray balloon with any parse error, and marks connector status as unknown until the next message's `init` line updates it (that line already lists every server with its status, so no separate check is needed).
  _Done when:_ a typo in `mcp.json` shows the parse error in a balloon and the old servers stay in use.
- [x] **M2.6-6.3 Indicator in the chat box.** A small plug icon in the chat header (and the compact pill's corner) shows how many tools and connectors are on; clicking it opens the same list as a popover. Hidden when nothing is on.
  _Done when:_ the count matches the tray, and turning everything off hides the icon.
- [ ] **M2.6-6.4 README section.** "Tools and connectors": what each setting does, `mcp.json` examples, approvals (Allow once, for this chat, rules in `settings.json`), what runs on your PC versus through claude.ai, and that tool results from the web or your mail can contain instructions, which is why approvals default to ask.
  _Done when:_ someone can add a GitHub MCP server and approve its first tool from the README alone.
- [ ] **M2.6-6.5 Smoke test.** `e2e/tools-menu.spec.ts` drives the menu through the app's test hooks: toggle Web search, toggle a connector, reload with a broken `mcp.json`, and check `settings.json` and the run flags each time.
  _Done when:_ the spec passes.

---

## Risks

- **Usage.** Every enabled connector's tool definitions go out with every message. Bullet 5's spike measured about 244k input tokens per message with all 7 claude.ai connectors on and about 39k with only Gmail on (about 4k with none), so `--strict-mcp-config` stays on while every connector is off, every off connector goes in `--disallowedTools`, and show the count of enabled connectors (M2.6-6.3) so it's visible.
- **Slow replies.** MCP servers start with every message (one process per message today). Bullet 4.4 measures it; the fix is the existing "one Claude Code process per conversation" roadmap item.
- **Prompt injection.** Web pages and emails can tell Claude to do things. Approvals default to ask (claude.ai connectors too, unless set to `"auto"`), and only read-only web tools ever run without a card by default.
- **Secrets.** `mcp.json` can hold tokens. It stays in `%APPDATA%\Promptling`, is never logged, never sent to the renderer, and never copied into chats.
- **Packaged app.** Claude Code starts the approval server as `Promptling.exe dist/approval/server.js` with `ELECTRON_RUN_AS_NODE=1`. Only tested unpackaged; check it still loads from inside an asar archive once there is an installer.
- **Command line through a shell.** Every new file is passed relative to `cwd`, and only names from fixed lists or checked patterns become arguments.
- **claude.ai connectors added after startup.** Promptling disallows only the connectors it knows (from `claude mcp list` at startup and each reply's `init` line). One added on claude.ai while Promptling runs reaches one message's context (and its token cost), still behind the approval card, until the next `init` line lists it.
- **"is off" for an unanswered connector call.** If a claude.ai connector is on but its approval request gets no answer (the approval pipe is down), the denial reads "Gmail (claude.ai) is off. Turn it on in Tools and connectors.", as web tools already do. Bullet 6 can word it better once the menu exists.

## Order

1 → 2 → 3 → 4 → 5 → 6. Web tools first (read-only), then the activity display so tools are visible, then approvals before any connector that can change things, then your own servers, then claude.ai connectors (spike), and the menu last when there is something to put in it.
