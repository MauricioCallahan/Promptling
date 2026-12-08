# Plan: Milestone 2.6, bullet 5 (connectors from your claude.ai account)

Checklist and ticks: `docs/milestones/milestone-2.6.md`, bullet 5.

The connectors you already set up on claude.ai (Gmail, Google Drive, Calendar and so on) would be the easiest to use, if headless Claude Code with your Pro login exposes them. This bullet starts with a spike, and is dropped (moved to v0.4) if the spike fails. Branch: `m2.6-5-claude-ai-connectors`.

**Done when** the spike's result is written in this file, and either it says yes and a connector set up on claude.ai shows in Promptling's server status marked "from claude.ai", stays off until you turn it on in `settings.json`, and once on answers a Gmail (or Drive) question from the pet after the approval card "Claude wants to use Gmail (claude.ai): …"; or it says no and the bullet is moved to v0.4 with 5.2 to 5.5 not built.

## What is known

- **They do load in `-p`.** The MCP docs say connectors from claude.ai are available automatically when Claude Code is signed in with a claude.ai account (not with an API key or a `claude setup-token` token). Issue reports show them in the `init` line's `mcp_servers` as `connected` in `claude -p` runs on Windows ([#102804](https://github.com/anthropics/claude-code/issues/102804)). Their tools are named `mcp__claude_ai_<Name>__<tool>`.
- **Promptling's flags turn them off.** `--strict-mcp-config` removes them ([#106413](https://github.com/anthropics/claude-code/issues/106413), [#103798](https://github.com/anthropics/claude-code/issues/103798)), and one report says `--setting-sources ""` also leaves them out ([#102804](https://github.com/anthropics/claude-code/issues/102804)). There is no flag to load only claude.ai connectors. Getting them means dropping `--strict-mcp-config`, which also lets in MCP servers from your own Claude Code setup.
- **They are flaky headless.** Open bugs: tools missing in every `-p` run for some accounts since 2026-11-01 ([#106630](https://github.com/anthropics/claude-code/issues/106630)), sometimes zero tools ([#96106](https://github.com/anthropics/claude-code/issues/96106)), connectors wrongly reported as needing sign-in ([#89604](https://github.com/anthropics/claude-code/issues/89604)), and a race where the first turn starts before the list arrives ([#102804](https://github.com/anthropics/claude-code/issues/102804); `MCP_CONNECTION_NONBLOCKING=0` helps).
- **They are expensive.** Every connector's tool definitions are sent with every message. One account measured about 429,000 input tokens for a one-line `claude -p` question, and 2,854 with `--strict-mcp-config` ([#106413](https://github.com/anthropics/claude-code/issues/106413)). On Pro that eats usage fast. A bare name in `--disallowedTools` removes tools from the context, so turned-off connectors must be listed there.

## Assumed mechanism for 5.2 to 5.5

To be confirmed by 5.1; 5.2 to 5.5 all depend on it and are re-planned if the spike finds otherwise. While no claude.ai connector is turned on, chat mode keeps today's flags, so nothing changes by default. When at least one is on, `buildArgs` drops `--strict-mcp-config` but keeps `--setting-sources ""` (so your own hooks, plugins and permission rules stay out of pet chats), and passes `--disallowedTools` with `mcp__<prefix>` for every claude.ai connector that is off and every user-scope server that leaks in, so their tools never reach the context. The list of connectors comes from `claude mcp list` (run once at startup, spends no usage) and from each reply's `init` line. If the spike says no, the 5.1 commit moves this bullet to v0.4: `ROADMAP.md` (the claude.ai connectors line under Milestone 2.6, L53, and the v0.4 row, L77), `docs/milestones/milestone-2.6.md` (its goal line, bullet 5 intro, Risks ("Usage") and Order); 5.2 to 5.5 are then not built.

## Tasks

- **M2.6-5.1 Spike.** On your PC with your Pro login (Claude Code 2.1.333, `claude auth status` shows the claude.ai login), from an empty folder as cwd (like Promptling's `%APPDATA%\Promptling\workspace`), run one message with Promptling's chat flags (`buildArgs` and `CHAT_ONLY` in `src/main/claudeBridge.ts`), on haiku:
  ```
  echo Reply with ok. | claude -p --output-format stream-json --verbose --include-partial-messages --permission-prompts none --model haiku --tools "" --setting-sources "" --strict-mcp-config --disable-slash-commands
  ```
  Variants: **A** as above (today's flags); **B** without `--strict-mcp-config` but with `--setting-sources ""` (tests the [#102804](https://github.com/anthropics/claude-code/issues/102804) claim); **C** without both. If B or C lists no claude.ai connectors, retry it with `MCP_CONNECTION_NONBLOCKING=0`. **D** `claude mcp list` from the same folder: does it list the claude.ai connectors and user-scope servers with a status, and how long does it take.
  Write down under Spike results, for each of A to C: the `init` line's `mcp_servers` (name, status, `source`) and `mcp_server_errors`, the number of `mcp__` tools per server in the `init` line's `tools`, and the `result` line's `usage` (input, cache creation and cache read tokens) and `duration_ms`. Then, on a variant that lists them: whether a connector tool really answers (ask it to search your mail, with `--allowedTools mcp__claude_ai_Gmail`; write yes or no and the tool name, nothing from the mail), what else loads without `--strict-mcp-config` (your own user-scope servers and plugins), and what `--disallowedTools mcp__claude_ai_<Name>` does for one connector (gone from `tools`, and how far the tokens drop). Also write the exact name forms: the server name in `mcp_servers` (e.g. `claude.ai Gmail`) and the tool prefix (e.g. `mcp__claude_ai_Gmail`). Run it on three different days, because of the bugs above. The results hold no email address, org id or mail content (the repo is shared).
  Yes means B lists the connectors as `connected` and a Gmail call answers on all three days. Only C working counts as no: dropping `--setting-sources ""` lets your own hooks, plugins and permission allow rules into pet chats, and an allow rule there would skip the approval card.
  _Done when:_ this file says yes (with flags and token numbers) or no (and the bullet moves to v0.4, with "add Gmail or Drive as your own MCP server in `mcp.json`" as the way to get them meanwhile).
- **M2.6-5.2 List them.** If yes: read the claude.ai connector names and status from the `init` line and show them next to the `mcp.json` servers, marked "from claude.ai". Promptling never stores their tokens; they stay with Claude Code. The tray menu is bullet 6, so "show" here means what exists today: `mcpStatus()` in `main.ts` (what e2e reads) lists them after the `mcp.json` servers with `claudeAi: true`, and `bridge.log` gets one line when one is not connected, with a claude.ai reason instead of the `mcp.json` one. `parseMcpStatus` (`mcpConfig.ts`) marks them by the marker the spike found (`source` or the `claude.ai ` name prefix) and marks leaked user-scope servers apart; a new pure `parseMcpList(text)` reads `claude mcp list`, which main runs once at startup (`readMcpList`, next to `readVersion`), so the list is known before any connector is on. A run with `--strict-mcp-config` lists no connectors, so it never clears the known list.
  _Done when:_ a connector set up on claude.ai shows in the list with its status.
- **M2.6-5.3 On and off.** The same `connectors.<name>.enabled` setting covers them (default off, since they reach personal mail and files). Off ones are left out through whatever mechanism the spike found. Assumed: `claudeAiSettings(s)` in `settings.ts` turns one on only for a real `enabled: true`, keyed by the name `mcpStatus()` shows (e.g. `"claude.ai Gmail"`); a pure `claudeAiArgs(known, on)` gives the names that are on and the safe `mcp__<prefix>` names to disallow; `buildArgs` drops `--strict-mcp-config` and adds `--disallowedTools` only when one is on; `ClaudeBridge.send` starts the approval session when one is on, so its tools reach the card instead of being denied; `deniedMessage` says "Gmail (claude.ai) is off. Turn it on in Tools and connectors."; a short README paragraph says how to turn one on and what it costs.
  _Done when:_ turning one on makes its tools usable, and off makes them get the "turned off" message.
- **M2.6-5.4 Approval defaults.** claude.ai connector tools always go through the approval card unless you add an `allow` rule, and the card says which account it uses ("Gmail (claude.ai)"). `ruleFor` already asks for any MCP tool without a rule, and claude.ai connectors never reach `--allowedTools` (`allowedServers` only gets `mcp.json` names), so this is tests plus `toolLabel`: `mcp__claude_ai_<Name>__<tool>` becomes "<Name> (claude.ai): <tool in words>".
  _Done when:_ a first Gmail search shows the card, and an `allow` rule skips it.
- **M2.6-5.5 Smoke test.** The fake init line gets a claude.ai connector; `e2e/claude-ai-connectors.spec.ts` checks it lists as "from claude.ai", defaults off, and turning it on changes the run flags. By hand: search your mail from the pet. The fake claude also answers `claude mcp list` with the same connectors, and lists them on the `init` line only without `--strict-mcp-config`, like the real one.
  _Done when:_ the spec passes and a real Gmail (or Drive) question gets an answer.

## Spike results

Setup: Claude Code 2.1.335, login type claude.ai (Pro). Run from an empty folder under `%TEMP%`, haiku, Promptling's chat flags (without approvals). Tokens are input / cache creation / cache read. "Connectors" are the `claude.ai ...` servers with `source: "claudeai"`; the account has 9 (7 connected, 2 needs-auth, one of those a custom one; Google Drive is one of the 2).

| Day | Date | Variant | Servers listed in `init` (status) | `mcp__` tools per server | Tokens (in / cache create / cache read) | duration_ms | Gmail call | Disallow effect |
|---|---|---|---|---|---|---|---|---|
| 1 | 2026-12-03 | A (today's flags) | none | none (0 tools) | 2 / 3,499 / 649 | 2,383 | n/a | n/a |
| 1 | 2026-12-03 | B (no `--strict-mcp-config`, `--setting-sources ""`) | 9 connectors, 7 `pending`, 2 `needs-auth`; no errors | none (0 tools; race, tools not ready in turn 1) | 2 / 707 / 3,441 | 1,936 | not run | not run |
| 1 | 2026-12-03 | B + `MCP_CONNECTION_NONBLOCKING=0` | 9 connectors, 7 `connected`, 2 `needs-auth` (Google Drive and one custom); no errors | Claude_Docs 8, Figma 51, Gmail 31, Google_Calendar 9, Microsoft_365 36, Notion 77, Wispr_Flow 29 (241 tools total) | 2 / 242,464 / 0 | 2,980 | yes, tool `mcp__claude_ai_Gmail__search_threads` (with `--allowedTools mcp__claude_ai_Gmail`; tokens 4 / 4,811 / 480,541, 4,417 ms) | `--disallowedTools mcp__claude_ai_Notion`: Notion 77 -> 0 (241 -> 164 tools), input 242k -> 148k. Disallowing all but Gmail: 31 tools, 2 / 7,000 / 31,575, 1,213 ms |
| 1 | 2026-12-03 | C (no `--strict-mcp-config`, no `--setting-sources ""`) | the 9 connectors, 7 `connected`, 2 `needs-auth`, plus 10 plugin servers (`source: "plugin"`): 5 `needs-auth`, 5 `failed` | same 241 tools as above (plugin servers add none) | 2 / 245,003 / 0 | 3,535 | not run | not run |
| 2 | 2026-12-06 | A (today's flags) | none | none (0 tools) | 2 / 3,499 / 649 | 4,201 | n/a | n/a |
| 2 | 2026-12-06 | B (no `--strict-mcp-config`, `--setting-sources ""`) | 9 connectors, 4 `connected`, 3 `pending`, 2 `needs-auth`; no errors | Claude_Docs 8, Gmail 31, Google_Calendar 9, Notion 77 (125 tools; race, only some ready in turn 1) | 2 / 3,569 / 140,023 | 4,552 | not run | not run |
| 2 | 2026-12-06 | B + `MCP_CONNECTION_NONBLOCKING=0` | 9 connectors, 7 `connected`, 2 `needs-auth` (Google Drive and one custom); no errors | same 241 tools as day 1 | 2 / 244,186 / 0 | 5,267 | yes, tool `mcp__claude_ai_Gmail__search_threads` (with `--allowedTools mcp__claude_ai_Gmail`; tokens 4 / 5,258 / 483,987, 6,121 ms) | `--disallowedTools mcp__claude_ai_Notion`: Notion 77 -> 0 (241 -> 164 tools), input 244k -> 149k. Disallowing all but Gmail: 31 tools, 2 / 7,000 / 31,575, 3,148 ms |
| 2 | 2026-12-06 | C (no `--strict-mcp-config`, no `--setting-sources ""`) | the 9 connectors, 7 `connected`, 2 `needs-auth`, plus 11 plugin servers: 6 `needs-auth`, 5 `failed` (with `MCP_CONNECTION_NONBLOCKING=0`: 10, one `failed` one missing) | same 241 tools (plugin servers add none) | 2 / 246,917 / 0 | 5,865 | not run | not run |
| 3 | 2026-12-07 | A (today's flags) | none | none (0 tools) | 2 / 3,499 / 649 | 4,366 | n/a | n/a |
| 3 | 2026-12-07 | B (no `--strict-mcp-config`, `--setting-sources ""`) | 9 connectors, 8 `pending`, 1 `needs-auth`; no errors | none (0 tools; race, as on day 1) | 2 / 707 / 3,441 | 2,864 | not run | not run |
| 3 | 2026-12-07 | B + `MCP_CONNECTION_NONBLOCKING=0` | 9 connectors, 7 `connected`, 2 `needs-auth` (Google Drive and one custom); no errors | same 241 tools as days 1 and 2 | 2 / 244,185 / 0 | 6,658 | yes, tool `mcp__claude_ai_Gmail__search_threads` (with `--allowedTools mcp__claude_ai_Gmail`; tokens 4 / 4,845 / 483,986, 8,543 ms) | `--disallowedTools mcp__claude_ai_Notion`: Notion 77 -> 0 (241 -> 164 tools), input 244k -> 149k. Disallowing all but Gmail: 31 tools, 2 / 6,999 / 31,575, 5,918 ms |
| 3 | 2026-12-07 | C (no `--strict-mcp-config`, no `--setting-sources ""`) | the 9 connectors, 7 `connected`, 2 `needs-auth`, plus 10 plugin servers: 6 `needs-auth`, 4 `failed` | same 241 tools (plugin servers add none) | 2 / 246,724 / 0 | 8,422 | not run | not run |

Variant D (`claude mcp list`, day 1): about 4.8 s. It lists all 9 claude.ai connectors with a status, then the plugin servers. Line shape (URL removed): `claude.ai Gmail: <url> - Connected`, `claude.ai Google Drive: <url> - ! Needs authentication`, `plugin:productivity:slack: <url> (HTTP) - ! Needs authentication`, `plugin:productivity:gmail:  (HTTP) - - Not configured`; first line is `Checking MCP server health...`. Statuses seen: `Connected`, `! Needs authentication`, `- Not configured`. No user-scope servers (`claude mcp add -s user`) exist on this account, so none were seen.

Name forms (day 1): server name in `mcp_servers` is `claude.ai Gmail` (also `claude.ai Google Drive`, `claude.ai Google Calendar`, `claude.ai Microsoft 365`); marker is `source: "claudeai"` (plugin servers have `source: "plugin"` and a `plugin:<plugin>:<name>` name); tool prefix is `mcp__claude_ai_Gmail` (non-alphanumerics become `_`: `claude.ai Google Drive` -> `mcp__claude_ai_Google_Drive`, `claude.ai Microsoft 365` -> `mcp__claude_ai_Microsoft_365`); tool name seen: `mcp__claude_ai_Gmail__search_threads`.

What else loads without `--strict-mcp-config` (day 1): with `--setting-sources ""` (B) only the claude.ai connectors; without it (C) also 10 plugin servers, none connected so no tools. Not yet seen: user-scope servers.

Day 1 findings against 'Assumed mechanism': B does work with `--setting-sources ""` (the #102804 claim that it leaves them out did not hold), but only with `MCP_CONNECTION_NONBLOCKING=0`: without it the first turn starts with all connectors `pending` and no tools (the race). With it, cost is about 242k input tokens per message for 7 connected connectors, against about 4k for A. `--disallowedTools` with the bare `mcp__claude_ai_<Name>` removes the tools and the tokens as assumed. Promptling would need to set `MCP_CONNECTION_NONBLOCKING=0` in the child environment (not in the assumed mechanism); `claude mcp list` works for the startup list.

Day 2 (2026-12-06, Claude Code 2.1.335, same login, same chat flags): same as day 1 for A, B with `MCP_CONNECTION_NONBLOCKING=0`, the Gmail call and `--disallowedTools`. Differences: B without it got 4 of 7 connectors `connected` in turn 1 (day 1: none), so the race is partial, not all or nothing, and still needs the variable; C without it had all 7 connected. Variant D: about 4.0 s, same line shape (now with a `✔` before `Connected`), but it listed Google Drive as `Connected` while every `init` line the same evening said `needs-auth`, so `claude mcp list` and `init` can disagree on status ([#89604](https://github.com/anthropics/claude-code/issues/89604)); 5.2 should let the `init` status win once a run has one.

Day 3 (2026-12-07, Claude Code 2.1.335, same login, same chat flags): same as days 1 and 2 for A, B with `MCP_CONNECTION_NONBLOCKING=0`, the Gmail call and `--disallowedTools`. B without the variable again started with every connector `pending` and no tools. Variant D: about 7.6 s, same line shape, and again Google Drive `Connected` there but `needs-auth` on every `init` line.

**Verdict: yes.** On all three days B (`--setting-sources ""`, no `--strict-mcp-config`) with `MCP_CONNECTION_NONBLOCKING=0` listed the 7 signed-in connectors as `connected` and a Gmail call answered through `mcp__claude_ai_Gmail__search_threads`. Cost with all 7 on: about 244k input tokens per message (A: about 4k); with only Gmail on (the rest in `--disallowedTools`): about 39k.

Corrections to 'Assumed mechanism' for 5.2 to 5.5 (re-check them before 5.2 starts):
1. `ClaudeBridge` must set `MCP_CONNECTION_NONBLOCKING=0` in the child's environment whenever a connector is on. Without it the first turn sees none, or only some, of the tools (0 on days 1 and 3, 4 of 7 on day 2).
2. Marker: `source: "claudeai"` on the `init` line; name `claude.ai <Name>`; tool prefix `mcp__claude_ai_<Name>` with every character outside `[A-Za-z0-9_-]` mapped to `_`. Confirmed on all three days.
3. `claude mcp list` (4 to 8 s) lists the connectors, but its status can disagree with `init` (Google Drive on days 2 and 3). Use it only for the startup list of names; once a run has an `init` line, its status wins.
4. With `--setting-sources ""` only claude.ai connectors leak in; no user-scope servers exist on this account, so their handling stays untested.
5. Turned-off connectors must go in `--disallowedTools` as bare `mcp__claude_ai_<Name>`: confirmed to remove both the tools and their tokens.

**Change after the review (2026-12-08, your decision):** claude.ai connectors are on by default, like `mcp.json` servers; `"enabled": false` turns one off. Each connector (and each `mcp.json` server) also takes `"approval": "ask" | "deny" | "auto"`, which becomes an approval rule for its tool prefix (`auto` is `allow`); a `tools.approval` rule for the same prefix wins. Cost: with the spike account's seven connected connectors, every message carries about 244k input tokens until some are turned off. `npm run e2e:real` turns every connector off in its own profile.

**Out of scope:** the Tools and connectors tray submenu, the chat box indicator, "Reload connectors" and the README "Tools and connectors" section (bullet 6); code mode; signing in to a connector from Promptling or storing any connector token; keeping one Claude Code process per conversation; claude.ai connectors in `npm run e2e:real` (needs a claude.ai login with connectors); any change to how `mcp.json` servers are listed, enabled or allowed.

**Open questions:**
1. Resolved by the spike: connectors worked on all three days with `MCP_CONNECTION_NONBLOCKING=0`, so the verdict is yes.
2. Resolved by the spike: B works, so C is not needed.
3. `claude mcp list` does list the connectors, but its status can disagree with `init` (Google Drive on days 2 and 3). Decision: keep the startup list for names only; once a run has an `init` line, its status wins.
4. Resolved in 5.3: a connector's settings key is its name as Claude Code lists it (`"claude.ai Gmail"`), the same name `mcpStatus()` and the log show and the bullet 6 menu will write; it can never clash with an `mcp.json` name (those are lowercase, with no dot or space).
5. Resolved in 5.3: user-scope servers still start (as processes) without `--strict-mcp-config`; accepted, with their tools disallowed. The spike account had none, so none was seen to be slow or to have side effects.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.6-5: connectors from your claude.ai account",
  "branch": "m2.6-5-claude-ai-connectors",
  "base": "development",
  "based_on_commit": "222ac9c",
  "note": "5.1 is done: the spike says yes (see 'Spike results'). 5.2 to 5.5 follow 'Assumed mechanism' plus the five corrections under the verdict (notably MCP_CONNECTION_NONBLOCKING=0 and init status winning over `claude mcp list`). A worker stops and reports blocked only if the code or the spike results differ from those.",
  "tasks": [
    {
      "id": "M2.6-5.1",
      "title": "Spike: claude.ai connectors in headless Claude Code",
      "type": "docs",
      "area": "docs",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "docs/milestones/m2.6/bullet-5-claude-ai-connectors.md", "action": "edit", "anchor": "## Spike results", "lines": "", "why": "write the results table and the verdict under 5.1; on yes, confirm or correct 'Assumed mechanism' (marker, name forms, flags)" },
        { "path": "docs/milestones/milestone-2.6.md", "action": "edit", "anchor": "## Risks / - **Usage.**", "lines": "L149", "why": "replace 'Keep --strict-mcp-config on unless bullet 5's spike says otherwise' with the measured cost (yes) or drop the claude.ai part (no)" },
        { "path": "docs/milestones/milestone-2.6.md", "action": "edit", "anchor": "Goal: (L3), ## Bullet 5 intro, ## Order", "lines": "L3, L113, L158", "why": "only if no: say claude.ai connectors moved to v0.4" },
        { "path": "ROADMAP.md", "action": "edit", "anchor": "### Milestone 2.6 '**claude.ai connectors:**' line and the v0.4 table row", "lines": "L53, L77", "why": "only if no: move the claude.ai connectors line to the v0.4 row, with 'add Gmail or Drive as your own MCP server in mcp.json' meanwhile" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-5-claude-ai-connectors.md", "docs/milestones/milestone-2.6.md", "src/main/claudeBridge.ts"],
      "steps": [
        "Check the setup: `claude --version` (expect 2.1.333) and `claude auth status` (expect the claude.ai login). Write down only the version and the login type, never the email or org.",
        "Make an empty folder (e.g. %TEMP%\\promptling-spike) and run everything from it as cwd, like Promptling's %APPDATA%\\Promptling\\workspace (main.ts `workspace`, L169).",
        "Write a small summary script in the session scratchpad (not the repo) that reads stream-json from stdin and prints only: init `mcp_servers` (name, status, source), `mcp_server_errors` (name, type), the count of init `tools` per `mcp__<prefix>__`, `permission_denials` tool names, and the result `usage` (input_tokens, cache_creation_input_tokens, cache_read_input_tokens) and `duration_ms`. It never prints text deltas, tool inputs or tool results.",
        "Variant A: `echo Reply with ok. | claude -p --output-format stream-json --verbose --include-partial-messages --permission-prompts none --model haiku --tools \"\" --setting-sources \"\" --strict-mcp-config --disable-slash-commands | node <script>` (these are Promptling's chat flags from `buildArgs` L183-209 and `CHAT_ONLY` L157, without approvals).",
        "Variant B: the same without `--strict-mcp-config`. Variant C: without `--strict-mcp-config` and without `--setting-sources \"\"`. If B or C lists no claude.ai connector, run it again with MCP_CONNECTION_NONBLOCKING=0 set and record both.",
        "Variant D: time `claude mcp list` from the same folder; record whether it lists the claude.ai connectors and user-scope servers with a status, and the line shape with every URL and id removed.",
        "On a variant that lists the connectors (B if it does, else C): ask 'Search my Gmail for any message from this week and answer only yes or no.' with `--allowedTools mcp__claude_ai_Gmail` (use the prefix seen in `tools`). Record yes/no, the tool name used and the usage, nothing from the mail.",
        "On the same variant add `--disallowedTools mcp__claude_ai_<Name>` for one connector: record that its tool count is 0 and the input-token drop.",
        "Record the exact name forms: the `mcp_servers` name of a connector (e.g. `claude.ai Gmail`), its `source` value, and its tool prefix (e.g. `mcp__claude_ai_Gmail`); and what else loads without --strict-mcp-config (user-scope servers by count, plugins).",
        "Repeat on two more days. Write one results table under '## Spike results' in docs/milestones/m2.6/bullet-5-claude-ai-connectors.md (date, Claude Code version, variant, connectors listed and status, mcp tools per server, tokens, duration, Gmail yes/no, disallow effect) and the verdict: yes only if B lists them as connected and a Gmail call answers on all three days.",
        "Yes: update 'Assumed mechanism' with the confirmed marker, name forms and flags (or list what differs, so 5.2 to 5.5 are re-planned before they start) and the Risks 'Usage' line. No: move the bullet to v0.4 in ROADMAP.md L53 and L77, docs/milestones/milestone-2.6.md's goal line, bullet 5 intro, Risks and Order, and mark 5.2 to 5.5 as moved.",
        "Before committing, search the diff for '@', 'org' and any mail subject or sender: none may be in it."
      ],
      "done_when": "the plan file says yes (with flags and token numbers from three days) or no (and the bullet is moved to v0.4 in ROADMAP.md and docs/milestones/milestone-2.6.md), with no email address, org id or mail content anywhere in the diff",
      "verify": ["npm test", "git diff development -- docs ROADMAP.md holds no '@' address, org id or mail content"],
      "commit": "M2.6-5.1: claude.ai connector spike results"
    },
    {
      "id": "M2.6-5.2",
      "title": "List claude.ai connectors next to the mcp.json servers",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.6-5.1"],
      "files": [
        { "path": "src/main/mcpConfig.ts", "action": "edit", "anchor": "McpStatus", "lines": "L11-17", "why": "add optional `claudeAi?: true` and `user?: true` (a user-scope server that leaked in)" },
        { "path": "src/main/mcpConfig.ts", "action": "edit", "anchor": "parseMcpStatus()", "lines": "L19-34", "why": "mark entries by the marker the spike recorded (source value or `claude.ai ` name prefix); still drop RESERVED" },
        { "path": "src/main/mcpConfig.ts", "action": "edit", "anchor": "statusLine()", "lines": "L43-53", "why": "a claude.ai connector that is not connected gets a claude.ai reason (reconnect it on claude.ai / flaky in hidden runs), never the mcp.json 'command or url' text, and says 'from claude.ai'" },
        { "path": "src/main/mcpConfig.ts", "action": "edit", "anchor": "parseMcpList() (create), mergeClaudeAi() (create)", "lines": "after statusLine, ~L54", "why": "pure parser for `claude mcp list` output (names and statuses only, no URLs or commands kept); pure merge: a list with no claude.ai or user entries (a strict run) keeps the known ones" },
        { "path": "src/main/mcpConfig.test.ts", "action": "edit", "anchor": "REAL_INIT", "lines": "L40-62", "why": "add a CLAUDE_AI_INIT and a `claude mcp list` sample in the shapes the spike recorded (names only, no ids or URLs), with tests after the parseMcpStatus tests" },
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "readVersion()", "lines": "L34-41", "why": "add `readMcpList(exe, cwd)` next to it, same execFile pattern (`command()`, args ['mcp','list'], cwd, timeout from the spike's timing, default 30_000, resolves undefined on error)" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "mcpState / mcpStatus()", "lines": "L218-220", "why": "keep claude.ai and user entries in their own map; mcpStatus() lists mcp.json servers first, then claude.ai ones" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "onMcpStatus()", "lines": "L222-233", "why": "route marked entries through mergeClaudeAi; log status changes with statusLine as today" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "app.whenReady() / readVersion call", "lines": "L509-515, imports L7 and L11", "why": "with the real bridge only, mkdir workspace and run readMcpList once; fill the claude.ai map; console.log names and statuses only" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-5-claude-ai-connectors.md", "src/main/mcpConfig.ts", "src/main/mcpConfig.test.ts", "src/main/main.ts"],
      "steps": [
        "Read the 5.1 results and the five corrections under the verdict in docs/milestones/m2.6/bullet-5-claude-ai-connectors.md first; if the marker (`source: \"claudeai\"`, name `claude.ai <Name>`) or the `claude mcp list` line shape differ from them, stop and report blocked.",
        "mcpConfig.ts: extend McpStatus; in parseMcpStatus set `claudeAi: true` for a claude.ai connector and `user: true` for any other server whose source is not Promptling's own run config, using the recorded values.",
        "mcpConfig.ts: statusLine gives claude.ai entries their own detail text; unchanged for mcp.json entries (existing tests must still pass).",
        "mcpConfig.ts: add parseMcpList(text): McpStatus[] for the recorded `claude mcp list` shape, mapping its status words to connected / failed / needs-auth, marking claudeAi / user, and keeping nothing but name and status. Unknown lines are skipped.",
        "mcpConfig.ts: add mergeClaudeAi(known, list): the claude.ai and user entries of list if it has any, else known. A status from an `init` line always wins over one from `claude mcp list` (the spike saw Google Drive Connected in the list but needs-auth in every init); the list only supplies names and a first status before any run.",
        "claudeBridge.ts: add readMcpList next to readVersion; only fixed arguments, never user text.",
        "main.ts: a claudeAiState map filled by onMcpStatus through mergeClaudeAi and by readMcpList at startup (only when CLAUDEPET_BRIDGE is not 'fake' and claude is found); mcpStatus() returns mcp.json entries then claude.ai entries. Never store or log URLs, tokens or env values.",
        "Tests in mcpConfig.test.ts: the recorded init marks the connector and leaves mcp.json entries unmarked; parseMcpList reads the recorded output and holds no URL; mergeClaudeAi keeps the known list on a strict run's list; an init status beats a list status (Google Drive: list says connected, init says needs-auth); statusLine for a needs-auth claude.ai connector does not mention mcp.json."
      ],
      "done_when": "a connector set up on claude.ai shows in the list with its status: unit tests on the recorded shapes pass, and `npm run dev` logs the claude.ai connectors with their status at startup",
      "verify": ["npm test", "npm run dev: startup log lists the claude.ai connectors with status and no URL"],
      "commit": "M2.6-5.2: list claude.ai connectors next to the mcp.json servers"
    },
    {
      "id": "M2.6-5.3",
      "title": "Turn claude.ai connectors on and off (default off)",
      "type": "feature",
      "area": "bridge",
      "size": "M",
      "risk": "high",
      "risk_why": "changes what loads into pet chats: without --strict-mcp-config, user-scope servers start, and a wrong --disallowedTools list would let off connectors' tools (and their token cost) through",
      "wave": 3,
      "depends_on": ["M2.6-5.1", "M2.6-5.2"],
      "files": [
        { "path": "src/main/settings.ts", "action": "edit", "anchor": "Settings.connectors, connectorSettings()", "lines": "L13, L46-50", "why": "add claudeAiSettings(s): names whose enabled is a real true (default off); update the connectors comment" },
        { "path": "src/main/settings.test.ts", "action": "edit", "anchor": "test('a connector is off only for a real enabled: false; anything else leaves it on')", "lines": "L59-62", "why": "add claudeAiSettings tests after it" },
        { "path": "src/main/mcpConfig.ts", "action": "edit", "anchor": "after parseMcpList / mergeClaudeAi (added in 5.2)", "lines": "end of file", "why": "add toolPrefix(name) and claudeAiArgs(known, on)" },
        { "path": "src/main/mcpConfig.test.ts", "action": "edit", "anchor": "end of file", "lines": "after the 5.2 tests", "why": "tests for toolPrefix and claudeAiArgs" },
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "CHAT_ONLY, buildArgs()", "lines": "L155-157, L181-209", "why": "new `claudeAi?: { enabled: string[]; disallowed: string[] }`; with enabled names in chat mode drop --strict-mcp-config, keep --setting-sources \"\", add --disallowedTools" },
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "ClaudeBridgeOptions, ClaudeBridge.send()", "lines": "L123-139, L255-267", "why": "add `claudeAi?: () => {...}` read on every send (chat mode only); start the approval session (L263) when a connector is on; pass to buildArgs (L267)" },
        { "path": "src/main/claudeBridge.test.ts", "action": "edit", "anchor": "test('buildArgs with approvals asks through the approval tool instead of denying'), test('an MCP server runs without a card only when ...'), test('a chat with an enabled server writes it into mcp-run.json ...')", "lines": "L130-139, L175-218, import L6", "why": "buildArgs and send tests for claude.ai connectors" },
        { "path": "src/main/errors.ts", "action": "edit", "anchor": "deniedMessage()", "lines": "L22-27", "why": "mcp__claude_ai_<Name>__... gives '<Name> (claude.ai) is off. Turn it on in Tools and connectors.'" },
        { "path": "src/main/errors.test.ts", "action": "edit", "anchor": "test('deniedMessage names the setting for a web tool ...')", "lines": "L83-87", "why": "add the claude.ai case; Bash keeps the old message" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "new ClaudeBridge({...}), settings import", "lines": "L236-270, L12", "why": "wire `claudeAi: () => claudeAiArgs(<claude.ai state from 5.2>, claudeAiSettings(loadSettings()))`" },
        { "path": "README.md", "action": "edit", "anchor": "## Your MCP servers", "lines": "L102-115", "why": "short paragraph: claude.ai connectors are off; turn one on with \"connectors\": { \"claude.ai Gmail\": { \"enabled\": true } }; each one on adds its tools to every message (usage); its tools ask first; rules use mcp__claude_ai_Gmail" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-5-claude-ai-connectors.md", "src/main/claudeBridge.ts", "src/main/settings.ts", "src/main/mcpConfig.ts"],
      "steps": [
        "Read the 5.1 results and the five corrections under the verdict; if the flags that work differ from them, stop and report blocked.",
        "claudeBridge.ts send: when a connector is on (chat mode only), set MCP_CONNECTION_NONBLOCKING=0 in the child's environment, and only then, so the first turn waits for the connectors and sees their tools (the spike saw 0 of 7, 0 of 7 and 4 of 7 tools without it). Test: set when one is on, absent when none is.",
        "settings.ts: claudeAiSettings(s) returns the names in `connectors` whose `enabled === true`; a missing key, {}, \"true\", null, a non-object `connectors` all give none. connectorSettings is unchanged (mcp.json servers stay on by default).",
        "mcpConfig.ts: toolPrefix(name) = 'mcp__' + the name with every character outside [A-Za-z0-9_-] replaced by '_' (the mapping 5.1 confirmed, e.g. 'claude.ai Gmail' -> 'mcp__claude_ai_Gmail'); undefined unless the result matches /^mcp__[A-Za-z0-9][\\w-]{0,127}$/, because it becomes a shell argument.",
        "mcpConfig.ts: claudeAiArgs(known, on) -> { enabled: known claude.ai names in on; disallowed: toolPrefix of known claude.ai names not on, plus of every known user-scope server, unsafe names dropped }; both empty when nothing is on (strict mode covers it).",
        "claudeBridge.ts buildArgs: in chat mode with claudeAi.enabled.length, push CHAT_ONLY without '--strict-mcp-config' and, if disallowed is not empty, '--disallowedTools', disallowed.join(','). With nothing on the args are exactly today's. Code mode ignores it. claude.ai names never go into --allowedTools.",
        "claudeBridge.ts send: read this.opts.claudeAi?.() once (chat mode only); start the approval session when enabled is not empty too, so a connector tool reaches the card and is not denied by --permission-prompts none; pass it to buildArgs.",
        "errors.ts deniedMessage: a tool matching /^mcp__claude_ai_(.+?)__/ says '<Name with _ as spaces> (claude.ai) is off. Turn it on in Tools and connectors.'.",
        "main.ts: wire the option; README: the paragraph above, with the measured cost (about 39k input tokens per message with only Gmail on, about 244k with all seven, about 4k with none).",
        "Tests: settings (only a real true); toolPrefix (dot and space mapped, an unsafe result is undefined); claudeAiArgs (none on, one on, a user server disallowed); buildArgs (none on equals today's args, one on drops only --strict-mcp-config, keeps --setting-sources \"\", --disallowedTools lists the off ones, nothing claude.ai in --allowedTools even with an allow rule); send with only a connector on writes mcp-run.json and passes --permission-prompt-tool; deniedMessage claude.ai case."
      ],
      "done_when": "turning one on makes its tools usable, and off makes them get the \"turned off\" message: buildArgs with nothing on equals today's args, with Gmail on has no --strict-mcp-config and lists the off connectors in --disallowedTools, and deniedMessage('mcp__claude_ai_Gmail__search_threads') gives 'Gmail (claude.ai) is off. Turn it on in Tools and connectors.'",
      "verify": ["npm test", "npm run e2e (chat-only.spec.ts and mcp-servers.spec.ts still see --strict-mcp-config)"],
      "commit": "M2.6-5.3: turn claude.ai connectors on and off, off by default"
    },
    {
      "id": "M2.6-5.4",
      "title": "Approval defaults and the 'Gmail (claude.ai)' label",
      "type": "feature",
      "area": "approval",
      "size": "S",
      "risk": "medium",
      "risk_why": "the card is the only gate on tools that read personal mail and files",
      "wave": 2,
      "depends_on": ["M2.6-5.1"],
      "files": [
        { "path": "src/renderer/toolLabel.ts", "action": "edit", "anchor": "toolLabel() mcp branch", "lines": "L47-52", "why": "before the generic mcp branch: mcp__claude_ai_<Name>__<tool> -> '<Name> (claude.ai): <tool in words>'" },
        { "path": "src/renderer/toolLabel.test.ts", "action": "edit", "anchor": "test('an MCP tool shows the server and the tool in words')", "lines": "L22-26", "why": "L24 expects 'Claude ai Gmail: search threads' today; change to 'Gmail (claude.ai): search threads' and add Google_Drive and ask cases" },
        { "path": "src/main/approvals.test.ts", "action": "edit", "anchor": "test('ruleFor: a rule for a whole MCP server ...'), test('an allow or deny rule answers at once, with no card')", "lines": "L13-20, L108-120", "why": "claude.ai tool with no rule asks and shows a card; mcp__claude_ai_Gmail allow answers with no card; a per-tool ask beats the server allow" },
        { "path": "src/main/approvals.ts", "action": "edit", "anchor": "ruleFor()", "lines": "L12-18", "why": "not expected to change; listed only in case a 5.4 test proves ruleFor wrong for claude.ai names" }
      ],
      "read_first": ["docs/milestones/m2.6/bullet-5-claude-ai-connectors.md", "src/renderer/toolLabel.ts", "src/renderer/toolLabel.test.ts", "src/main/approvals.ts", "src/main/approvals.test.ts"],
      "steps": [
        "Read the 5.1 results for the tool prefix form; if it is not mcp__claude_ai_<Name>, stop and report blocked.",
        "toolLabel.ts: add a branch for /^mcp__claude_ai_(.+?)__(.+)$/ before the generic mcp one: server label = Name with '_' as spaces (case kept) + ' (claude.ai)'; the rest as the generic branch (short(), running/done/failed/ask).",
        "toolLabel.test.ts: update L24 to 'Gmail (claude.ai): search threads'; add 'mcp__claude_ai_Google_Drive__search' -> 'Google Drive (claude.ai): search' and the ask 'use Gmail (claude.ai): search threads'.",
        "approvals.test.ts: ruleFor('mcp__claude_ai_Gmail__search_threads', {}) is 'ask'; with { mcp__claude_ai_Gmail: 'allow' } it is 'allow'; with that plus { mcp__claude_ai_Gmail__send_message: 'ask' } the send tool asks. Using the existing setup/request helpers: no rule shows a card with that toolName; an allow rule answers { allow: true } with no card.",
        "Do not change approvals.ts unless a test shows it is wrong; if so, change only ruleFor and say why in the report."
      ],
      "done_when": "a first Gmail search shows the card, and an allow rule skips it: the approvals tests pass, and the card label for mcp__claude_ai_Gmail__search_threads is 'use Gmail (claude.ai): search threads'",
      "verify": ["npm test"],
      "commit": "M2.6-5.4: claude.ai connector tools ask first, labelled Gmail (claude.ai)"
    },
    {
      "id": "M2.6-5.5",
      "title": "Smoke test: claude.ai connectors",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.6-5.2", "M2.6-5.3", "M2.6-5.4"],
      "files": [
        { "path": "e2e/fixtures/fake-claude.js", "action": "edit", "anchor": "top of file (args) and the init line in the stdin 'end' handler", "lines": "L1-7, L12-17", "why": "`mcp list` args print the FAKE_CLAUDE_AI connectors in the recorded shape and exit before reading stdin; the init line adds them (in the recorded marker/source) only when --strict-mcp-config is absent" },
        { "path": "e2e/claude-ai-connectors.spec.ts", "action": "create", "anchor": "new spec, same setup as e2e/mcp-servers.spec.ts L1-54", "lines": "", "why": "lists as from claude.ai, defaults off, on changes the run flags, card label, allow rule" }
      ],
      "read_first": ["e2e/mcp-servers.spec.ts", "e2e/approvals.spec.ts", "e2e/fixtures/fake-claude.js", "docs/milestones/m2.6/bullet-5-claude-ai-connectors.md"],
      "steps": [
        "fake-claude.js: if args start with 'mcp','list', print one line per name in FAKE_CLAUDE_AI (comma-separated, e.g. 'claude.ai Gmail,claude.ai Google Drive') in the shape 5.1 recorded, all connected, and exit 0 without waiting for stdin.",
        "fake-claude.js: on the init line, when FAKE_CLAUDE_AI is set and --strict-mcp-config is not in args, add those connectors to mcp_servers with the recorded source/marker; with --strict-mcp-config, list none (like the real one). Without MCP_CONNECTION_NONBLOCKING=0 in its environment they show as pending with no tools; with it, connected (the race the spike saw).",
        "Spec setup as mcp-servers.spec.ts (fake-claude.cmd via CLAUDEPET_CLAUDE, own --user-data-dir, full box) plus FAKE_CLAUDE_AI in env.",
        "Test 1: expect.poll on mcpStatus() (app.evaluate require of dist/main/main.js) until both connectors show with claudeAi: true and status connected.",
        "Test 2 (default off): /args has --strict-mcp-config and no --disallowedTools.",
        "Test 3: write settings.json connectors { 'claude.ai Gmail': { enabled: true } }; /args has no --strict-mcp-config, keeps --setting-sources '', --disallowedTools is 'mcp__claude_ai_Google_Drive', and --permission-prompt-tool is mcp__claudepet__approve.",
        "Test 4: '/approve mcp__claude_ai_Gmail__search_threads' shows #approval-title 'Claude wants to use Gmail (claude.ai): search threads'; Allow once gives 'mcp__claude_ai_Gmail__search_threads: ran'. Then with tools.approval { mcp__claude_ai_Gmail: 'allow' } the same command shows no card and runs.",
        "Test 5: turning it off again brings --strict-mcp-config back and the child no longer gets MCP_CONNECTION_NONBLOCKING=0. With it on, the init line shows the connector connected (not pending).",
        "By hand (npm run dev, real Claude, your Pro login): turn Gmail on in settings.json, ask the pet about your newest email, Allow once, get an answer."
      ],
      "done_when": "the spec passes and a real Gmail (or Drive) question gets an answer",
      "verify": ["npm test", "npm run e2e", "npm run dev: a real Gmail question answered after Allow once"],
      "commit": "M2.6-5.5: claude.ai connectors smoke test"
    }
  ]
}
```

</details>
