# Milestone 2.8: the pet follows your Claude Code sessions

_Draft plan, 2026-12-18 (bullet 4 added 2026-12-20). Planning only: no code has been changed._

Goal: an **optional** hooks listener, so the pet also reacts to Claude Code sessions you run yourself (terminal, VS Code, JetBrains), not only to chats in Promptling. Promptling stays a front door you talk to; this adds the "watcher" behavior that hooks-only pets have, without giving up anything.

Scope: watching only. Promptling never answers, blocks or changes anything in an outside session. No transcript reading, no prompts stored, no new chat features.

Task IDs follow `M2.8-<bullet>.<task>`. One commit per task. Run the reviewer once after each bullet (see CLAUDE.md).

**Done when** you turn on "Follow Claude Code sessions" in the tray, accept the dialog that shows what will be added to `~/.claude/settings.json`, run `claude` in a terminal, and the pet thinks while Claude works, runs while a tool runs, waits when Claude Code asks for a permission, waves when the turn ends and looks failed on an API error; a chat in Promptling still drives the pet the same way and never reacts twice; quitting Promptling leaves your terminal sessions working with no visible errors; and turning the setting off removes exactly what Promptling added and nothing else.

---

## Where it goes

Suggested: **Milestone 2.8, after 2.7 and before 3** (ship it). Reasons:

- It reuses the 2.6 pet states (`working`, `waiting`) and the 2.7 visuals, so it should come after them.
- It is a strong demo point for the M3 release ("it reacts to your terminal like a hooks pet, and you can also talk to it"), so it is worth having in v0.1.
- It is small and self-contained (three bullets, plus bullet 4 for alerts), and it is behind an opt-in setting, so it can't break the MVP.

Alternative: put it in **v0.3 (VS Code)**, since following IDE sessions fits that theme. Pick this if M3 should not slip.

## Checked on 2026-12-18 (Claude Code 2.1.352, Linux, API login)

Tested with a throwaway `CLAUDE_CONFIG_DIR` and a local Node HTTP server. Shapes are the same on Windows, but bullet 1.1 repeats the important checks on your PC with your Pro login.

| Question | Result |
|---|---|
| Can a hook call a local HTTP server? | **Yes.** `"type": "http"` with `"url": "http://127.0.0.1:<port>/hook"` POSTs the hook input as JSON. No script, no shell, no Git Bash needed. |
| What if Promptling is not running? | A refused connection is a **non-blocking** error: the session carries on (the docs say the same). Whether the interactive terminal shows a "hook error" line is **not yet checked** (task 1.1). |
| Can the hook send a secret header? | **Yes.** A literal header value (`"X-Promptling-Token": "<token>"`) arrives as written. |
| Can the hook tell Promptling which process it came from? | **Yes.** `"X-Promptling-Self": "$PROMPTLING_SELF"` with `"allowedEnvVars": ["PROMPTLING_SELF"]` sends `""` when the variable is unset and `"1"` when the claude process has it. |
| Do Promptling's own chats fire user hooks? | **No, today.** Chat mode passes `--setting-sources ""`, and with it the user-settings hooks did not run at all. Without it they did. Code mode (v0.3) will load your settings, so the self filter below is still needed. |
| Input fields | Every event has `session_id`, `transcript_path`, `cwd`, `hook_event_name` (plus `prompt_id`, `permission_mode`). `UserPromptSubmit` adds `prompt` (**your prompt text: never log or store it**). `StopFailure` adds `error` (e.g. `"authentication_failed"`) and `last_assistant_message`. Tool events add `tool_name`, `tool_input`, `tool_use_id`. |

From the [hooks reference](https://code.claude.com/docs/en/hooks): http hooks have `url`, `headers`, `allowedEnvVars`, `timeout` (seconds; default 600, so always set it), `onFailure` (default non-blocking). `Notification` matchers include `permission_prompt` and `idle_prompt`. `Stop` = turn finished, `StopFailure` = turn ended on an API error (`rate_limit`, `authentication_failed`, `billing_error`, `server_error`, …), `Interrupt` = Esc ended the turn, `SessionEnd` = session closed. Settings keys `allowedHttpHookUrls` and `disableAllHooks` can block or turn off our hooks (see Risks).

## Design

### How hooks reach Promptling: a local HTTP listener

```
claude (terminal / IDE) ──POST JSON──▶ 127.0.0.1:<port>/hook ──▶ Promptling main ──▶ pet row
                         http hook in ~/.claude/settings.json
```

- Main starts a tiny `http.createServer` on **127.0.0.1 only**, on a fixed port from settings (default `47811`, `hooks.port`). The port has to be fixed because it is written into `~/.claude/settings.json`.
- It answers every request at once with `204` (or `{}`), before doing anything else, so Claude Code never waits on the pet.
- Each hook entry sets `"timeout": 2`, so even a hung listener can't slow a session by more than 2 s.

Why not a named pipe like the approval server: a pipe needs a `command` hook that starts a process for every event (`Promptling.exe` with `ELECTRON_RUN_AS_NODE`, or Node). On Windows that runs through Git Bash or PowerShell, depending on what is installed, and costs roughly 100 to 300 ms per event. `PreToolUse` fires on every tool call, so that adds up. The http hook needs no process, no shell and no script file, and it fails quietly when Promptling is closed.

### Security of the listener

Treat every request as untrusted, like the renderer:

- Bind `127.0.0.1` only. Reject any request that has an `Origin` header (browsers always send one, Claude Code doesn't), that is not `POST /hook`, whose `Content-Type` is not `application/json`, or whose body is over 64 KB.
- Require `X-Promptling-Token` to match a random 32-byte token made when the hooks are installed (saved in `settings.json` as `hooks.token`, written literally into the hook entries). A web page can't set a custom header without a CORS preflight, which the server never approves.
- Read only `hook_event_name`, `session_id`, `cwd`, `notification_type`/matcher and `error` from the body. Drop everything else, the prompt included. Nothing from the body is ever logged, shown as HTML or passed to a shell.
- Worst case if all of that failed: someone can make the pet change rows. The listener has no other powers.

### Mapping hook events to pet states

A per-session **absolute** state, not the in-app transition table, because hook events can arrive out of order or get lost (a lost `Stop` must not leave the pet stuck):

| Hook event | Outside session state | Pet row |
|---|---|---|
| `UserPromptSubmit` | `thinking` | thinking (7) |
| `PreToolUse` | `working` | running (1) |
| `PostToolUse`, `PostToolUseFailure` | `thinking` (a failed tool is not a failed turn) | thinking (7) |
| `Notification` with `permission_prompt` | `waiting` | waiting (6) |
| `Stop` | `replied`, then settles to idle after `SETTLE_MS` | waving (3) |
| `StopFailure` | `error`, then settles | failed (5) |
| `Interrupt` | `idle` | idle (0) |
| `SessionEnd` | session removed | |
| anything else (`SessionStart`, `Notification` `idle_prompt`, subagents…) | ignored | |

Subagent tool calls arrive as normal `PreToolUse`/`PostToolUse` with an `agent_id`; they keep the session `working`/`thinking`, which is right.

**Several sessions at once:** the pet shows the most urgent one: `waiting` > `error` > `working` > `thinking` > `replied` > `idle`. A session with no event for 10 minutes is dropped (a crashed `claude` sends no `SessionEnd`).

**With a Promptling chat:** your Promptling chat always wins while it is not idle. When it is idle, the pet shows the outside sessions. So the in-app `createMood` stays as it is, and a small merge decides what to play: `show = own !== 'idle' ? own : outside`.

### Not reacting twice to Promptling's own sessions

Three layers, cheapest first:

1. **Today it can't happen:** chat mode's `--setting-sources ""` stops user hooks from loading (checked above). Keep a unit test on `buildArgs` that says so, so a later change notices.
2. **Self header:** the bridge adds `PROMPTLING_SELF=1` to the env of every `claude` it starts (`claudeBridge.ts`, next to `MCP_TOOL_TIMEOUT`). The hook entry forwards it as `X-Promptling-Self`, and the listener drops any request where it is `1`. This covers Code mode (v0.3), which will load your hooks.
3. **Backstop:** drop events whose `session_id` belongs to a saved Promptling chat, or whose `cwd` is inside `%APPDATA%\Promptling\workspace`.

### Installing into `~/.claude/settings.json` safely

**On by default** (Mauricio, 2026-12-21; it was opt-in until then): the first launch adds the hooks and shows a balloon saying how to turn it off, and only `hooks.enabled: false` turns it off. The tray's turn-on still shows the consent dialog. e2e runs with `PROMPTLING_HOOKS_DEFAULT=off` (playwright.config.ts) so no spec touches the real `~/.claude`. `settings.json` gets `hooks: { enabled, port, token }` (read through a `hookSettings(s)` helper like `petSettings`).

- **Where:** `%CLAUDE_CONFIG_DIR%\settings.json`, else `%USERPROFILE%\.claude\settings.json` (main.ts already resolves this for transcripts). User scope, so it covers every project.
- **What:** for each of `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Notification` (matcher `permission_prompt`), `Stop`, `StopFailure`, `Interrupt`, `SessionEnd`, one matcher group holding one http hook:
  ```json
  { "type": "http", "url": "http://127.0.0.1:47811/hook", "timeout": 2,
    "headers": { "X-Promptling-Token": "<token>", "X-Promptling-Self": "$PROMPTLING_SELF" },
    "allowedEnvVars": ["PROMPTLING_SELF"] }
  ```
- **How we recognize our own entries:** an http hook whose `url` is `http://127.0.0.1:<any port>/hook` and that has an `X-Promptling-Token` header. Nothing else is ever touched.
- **Merge rules (pure functions, unit tested):** `withPromptlingHooks(json, port, token)` adds our group to each event, replacing an older Promptling group, and keeps every other key, event, matcher group and hook exactly as it was, in order. `withoutPromptlingHooks(json)` removes only our hooks, then removes a group left with no hooks and an event left with no groups, and nothing else.
- **File safety:**
  - If the file doesn't exist, create it with only our hooks.
  - If it doesn't parse as a JSON object, **stop**: change nothing, and show a balloon ("Promptling could not read your Claude Code settings.json, so it did not change it").
  - Before the first write, copy it once to `settings.json.promptling-backup`.
  - Write to a temp file in the same folder, then rename it over the original.
  - Re-read the file just before writing (Claude Code or you may have changed it), and keep 2-space indentation.
  - JSON comments are not supported by Claude Code's settings.json, so we don't handle them.
- **Consent:** turning the setting on opens a dialog that lists the events, the URL, and says hooks only send event names to Promptling on this PC. Cancel changes nothing.
- **Uninstall paths:** the tray toggle off; `Promptling.exe --remove-hooks` (for the M3 NSIS uninstaller to call); and a "Remove" note in `docs/claude-code-sessions.md` for removing them by hand.
- **Repair:** at startup, if the setting is on, check our entries are still there with the current port and token; if not, put them back quietly (or show a balloon if the file can't be read).

### Tray

Under **Tools and connectors**, or as its own item: **Follow Claude Code sessions** (checkbox). When on and sessions are active, a disabled line per session: folder name and state ("promptling: working"). If the port is busy, the line says so ("Port 47811 is in use: change hooks.port") and the checkbox stays on.

---

## Bullet 1: the listener

A local HTTP listener in main (127.0.0.1 only) that checks each hook request and hands only the event name, session, cwd, notification type and error to a callback. Nothing is written to `~/.claude/settings.json` (bullet 2) and the pet does not react yet (bullet 3). Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** with `hooks.enabled`, a port and a token in `settings.json`, a `POST /hook` with the right token gets `204` at once and reaches main's callback with the prompt dropped; a bad request is refused and changes nothing; a self request is dropped; turning it off stops it and quitting frees the port; and `e2e/hooks-listener.spec.ts` passes.

Plan: docs/milestones/m2.8/bullet-1-hooks-listener.md

- [x] **M2.8-1.1 Windows spike (by hand, Pro login; deferred to the PC).** Add the http hook above to a test copy of your settings.json with a throwaway Node server, and check: (a) the events arrive from a terminal `claude` and from the VS Code extension; (b) with the server stopped, the terminal shows no error line, or note what it shows; (c) the `Notification` `permission_prompt` event arrives when a permission prompt shows; (d) `--setting-sources ""` still skips user hooks with your Claude Code version. Write the results in `docs/milestones/m2.8/bullet-1-hooks-listener.md` and swap 1.3's hand-written fixtures for recorded bodies if they differ. 1.2 to 1.5 do not wait for it.
  _Done when:_ all four are answered. If (b) shows an error line on every event, choose a fallback before bullet 2 (see Risks).
- [x] **M2.8-1.2 Hook settings.** `hooks?: unknown` in `Settings` and `hookSettings(s)` returning `{ enabled: boolean; port: number; token: string | undefined }`: enabled only for a real `true`, port an integer 1024 to 65535 else `47811`, token only a 64-char hex string. Unit tests in `settings.test.ts`.
  _Done when:_ missing, typo, string and out-of-range values fall back to the defaults.
- [x] **M2.8-1.3 Parse a hook request.** Electron-free `src/main/hookEvent.ts`: `checkHookRequest()` (method, path, headers: `'accept'`, `'self'` or an error status), `parseHookBody()` and `parseHookRequest({ method, url, headers, body }, token)` returning `{ event, session, cwd?, notification?, error? }` or `null`. It applies every check from "Security of the listener" (timing-safe token compare), drops `X-Promptling-Self: 1`, and keeps only the fields it needs. Unit tested with hand-written bodies in the documented shapes (`src/main/fixtures/hooks/`), to be replaced by the ones recorded in 1.1.
  _Done when:_ tests cover a good `PreToolUse`, a wrong token, an `Origin` header, a self request, a 100 KB body, a non-JSON body and an unknown event.
- [x] **M2.8-1.4 Listener in main.** Electron-free `src/main/hookListener.ts`: starts on `127.0.0.1:<port>` when enabled and a token is set, answers right away (`204`, or the error status), passes parsed events to a callback. It stops when disabled and restarts when the port changes. `main.ts` starts it from `hookSettings`, exports `applyHookSettings()` and `hookStatus()`, logs `EADDRINUSE` once to `bridge.log` and keeps it in `hookStatus()` for the tray line in 2.3. Never logs a body.
  _Done when:_ the unit test shows the right token reaching the callback, a wrong token getting `403` and `close()` freeing the port; by hand a `curl` with the right token gets `204` and quitting the app frees the port.
- [x] **M2.8-1.5 Smoke test.** `e2e/hooks-listener.spec.ts`: launch with `hooks.enabled` and a test port and token in `settings.json`, POST a `UserPromptSubmit` from the test, and check main's callback got it through the exported `hookStatus()` (the pet's reaction needs bullet 3's mapping), that a request without the token, with an `Origin` or from Promptling itself changes nothing, that `applyHookSettings()` stops and restarts it, and that closing the app frees the port.
  _Done when:_ the spec passes.

## Bullet 2: install and remove the hooks

Writes Promptling's http hooks into Claude Code's user `settings.json` and takes them out again, touching nothing else in the file; reuses `hookSettings()`/`applyHookSettings()` from bullet 1 and the temp-file-then-rename write of `saveSettings()`. Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** turning on "Follow Claude Code sessions" shows the consent dialog, adds one Promptling hook per event (one backup first), saves the setting and starts the listener; turning it off leaves the file as it was; a file that doesn't parse is never changed; a busy port shows in the tray; startup puts missing entries back; `--remove-hooks` works with the app closed or running; and `e2e/install-hooks.spec.ts` passes without touching the real `~/.claude`.

Plan: docs/milestones/m2.8/bullet-2-install-hooks.md

- [x] **M2.8-2.1 Merge functions.** Electron-free `src/main/claudeHooks.ts`: `withPromptlingHooks(json, port, token)`, `withoutPromptlingHooks(json)` and `hasPromptlingHooks(json, port, token)`, with the rules from "Installing". Unit tested.
  _Done when:_ tests cover an empty object, a file with your own hooks on the same events (kept, order unchanged), an old Promptling entry with another port (replaced), a remove that leaves your hooks alone, a remove-after-add that gives back the original object, and a `hooks` value that is not an object (refused).
- [x] **M2.8-2.2 Safe file write.** `claudeConfigDir()`, `readClaudeSettings()` and `installHooks()` / `removeHooks()` in the same module, given the folder: the `CLAUDE_CONFIG_DIR` lookup, the one-time backup, re-read before writing, temp-file-then-rename, refusing a file that doesn't parse, and 2-space output. Tests use a temp folder.
  _Done when:_ a broken file is left byte-for-byte unchanged, the backup is written once only, an already-right file is not written, and install-then-remove gives back the original bytes.
- [x] **M2.8-2.3 Tray toggle with consent.** "Follow Claude Code sessions" checkbox (plus a line when the port is busy): on shows the consent dialog, makes a token if there is none, writes the hooks, saves `hooks.enabled`, starts the listener. Off removes the hooks and stops it. A failed write shows a balloon and leaves the setting off. Exported `setFollowSessions(on)` skips the dialog for e2e.
  _Done when:_ on/off by hand leaves `~/.claude/settings.json` exactly as it was before (diff the file against the backup).
- [x] **M2.8-2.4 Repair and `--remove-hooks`.** At startup with the setting on, `hasPromptlingHooks` false puts them back. `Promptling.exe --remove-hooks` removes them and exits without opening a window (single-instance lock: if Promptling is running, the second instance tells the first to turn the setting off). `e2e/hooks-listener.spec.ts` gets a temp `CLAUDE_CONFIG_DIR`. Add a line to the M3-1.2 task so the uninstaller runs it.
  _Done when:_ deleting our entries by hand and restarting brings them back, and `--remove-hooks` removes them with the app closed and with it running.
- [x] **M2.8-2.5 Smoke test.** `e2e/install-hooks.spec.ts` with `CLAUDE_CONFIG_DIR` set to a temp folder holding a settings.json with an unrelated hook: turn the setting on through the exported function (skip the dialog in e2e), check our entries and the unrelated hook, turn it off, and check the file equals the original; also a broken file, repair, and `--remove-hooks` with the app running and closed.
  _Done when:_ the spec passes and the real `~/.claude/settings.json` is unchanged by the run.

## Bullet 3: the pet reacts

Turns the hook events from bullets 1 and 2 into pet rows through a pure merge with the in-app state (`createOutside`, `pickShown`), keeps Promptling's own runs out, lists followed sessions in the tray (folder name and state only) and documents it, including how to turn the default-on setting off and remove the hooks. Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** a terminal `claude` session moves the pet through thinking, running, waiting, waving and idle (failed on an API error); the most urgent of several sessions shows; a running Promptling chat hides outside sessions until it is idle; Promptling's own runs never move the pet twice; the tray lists sessions by folder name and state only; and `e2e/claude-code-sessions.spec.ts` passes.

Plan: docs/milestones/m2.8/bullet-3-pet-reacts.md

- [x] **M2.8-3.1 Event to state.** In `hookEvent.ts`, `hookState(e)` returns the outside state from the table, `'ended'` for `SessionEnd`, or `undefined` for ignored events (`idle_prompt` included). Unit tested.
  _Done when:_ every row of the table has a test, including `idle_prompt` and a `Notification` with no type giving `undefined`.
- [x] **M2.8-3.2 Sessions and merge.** Electron-free `src/main/outside.ts`: `createOutside({ now, settleMs, expireMs })` keeps session to `{ state, at, folder }`, settles `replied`/`error` to idle, drops expired sessions, and gives `current()` by the priority order; `pickShown(own, outside)` gives the row to play. Wired in main next to `mood`, so `playRow` gets `STATE_ROW[pickShown(...)]`, replayed when the in-app chat goes idle; turning following off clears the sessions; exported `outsideStatus()` for e2e. Unit tested with a fake clock.
  _Done when:_ tests cover two sessions (waiting wins), a session that never sends `Stop` (expires), a `Stop` that settles, an in-app reply that hides an outside `working` until it ends, and `folderName` of Windows and POSIX paths.
- [x] **M2.8-3.3 Self filter.** `childEnv()` in `claudeBridge.ts` adds `PROMPTLING_SELF: '1'` to every reply spawn, a `buildArgs` test that chat mode keeps `--setting-sources ""` with every option on, and the backstop `fromPromptling()` (saved chat session ids, the workspace `cwd`) in main before events reach `createOutside`.
  _Done when:_ unit tests pass for `childEnv`, the `buildArgs` check and `fromPromptling`; by hand, with the hooks installed and a chat set to `"mode": "code"` in `chats.json`, a Promptling reply moves the pet once, not twice.
- [x] **M2.8-3.4 Tray lines and docs.** Followed sessions listed in the tray (`sessionLines()`: folder name only, from `cwd`, and state; at most 5). New `docs/claude-code-sessions.md`: what it does, on by default and how to turn it off, the consent and what is written, privacy (event names only, the prompt is dropped), the port setting, removing by hand and with `--remove-hooks`, and the limits (`disableAllHooks`, `allowedHttpHookUrls`, managed hooks). A short README section and `hooks` settings row; the hook modules in `src/README.md`.
  _Done when:_ `sessionLines` tests pass (no path, no session id), and someone can turn it off, check what was added and remove it from the doc alone.
- [x] **M2.8-3.5 Smoke test.** `e2e/claude-code-sessions.spec.ts`: POST a full sequence for one session (prompt, tool start, tool end, permission prompt, stop) and check the pet rows and `outsideStatus()`; a second session's `waiting` wins over the first's `working`; a self request, a workspace `cwd`, a saved chat's session id and an `idle_prompt` change nothing; a running in-app FakeBridge reply hides outside events until it ends; turning it off clears the sessions; nothing from the bodies is logged or returned.
  _Done when:_ the spec passes. By hand: a real terminal session moves the pet through every row.

---

## Bullet 4: bell alerts

_Added 2026-12-20; planned in detail 2026-12-21._

When something needs you or is ready, Promptling rings a small bell instead of only changing the pet's row or showing a plain tray balloon. Look: outline bell and alarm icons in the style of the Dribbble shot "Alarm icons for FactoryUI" (bell, bell off, bell with a mark, info, alert circle, warning triangle; thin round strokes on a 24px grid). Branch: `m2.8-hooks` (one branch for all of M2.8).

Its in-app sources (tool approval, a Finished card you have not seen, a failed reply) exist today; bullet 3's outside `waiting` and `error` sessions are one more source.

### The icons and their license

The Dribbble shot is a showcase by its designer for a design kit. A Dribbble shot comes with no license to reuse the art, so copying those icons into the repo would break the rule we set for the pet art (no third-party art without rights). Three ways:

**Decided 2026-12-20: Lucide.** The other two options are kept for the record.

1. **Use an open icon set in the same style (chosen).** [Lucide](https://lucide.dev) is ISC licensed (free for commercial use, keep the license notice) and has the same set: `bell`, `bell-ring`, `bell-dot`, `bell-off`, `alarm-clock`, `info`, `circle-alert`, `triangle-alert`. Same 24px grid and round strokes; draw them at 1.5px stroke to match the shot's lighter line.
2. **Draw our own** in that style in Figma (six icons, small job). Fully ours, but it is work, and "in the style of" must stay generic: no tracing.
3. **Buy them** if the kit they come from is sold with a license that allows shipping them in an app. Only worth it if we want that exact drawing.

### Alert kinds

| Kind | Icon | When | Bell on the pill | Windows toast |
|---|---|---|---|---|
| `needs-you` | `bell-ring`, rings | a tool or connector is waiting for Allow/Deny (2.6 approval card); an outside session waits on a permission prompt (bullet 3) | yes, accent colour | yes, if the box is hidden |
| `ready` | `bell-dot` | a Finished card is waiting that you haven't seen (today's reply-ready dot) | yes, muted colour | only with "All alerts" |
| `error` | `triangle-alert` | a reply failed while hidden; an outside session ended with `StopFailure` | yes | only with "All alerts" |
| `info` | `info` | one-off notices that today use `notify()` (mcp.json problem, pet install, hotkey) | no | yes, as today |

Snoozed or off: the tray shows `bell-off`. The pet keeps its own rows (2.6 states, bullet 3); the bell never draws on or next to the pet (M2.7 rule: no bubble or marks on the pet).

### Tasks

**Done when** with the default level (Only when Claude needs me), an outside session's permission prompt rings `bell-ring` on the collapsed pill (no ring with reduced motion) and, with the box hidden, shows a Windows toast; a hidden tool approval shows a toast instead of the old balloon; a reply that ends or fails unseen shows `bell-dot` or `triangle-alert` in place of the old dot and a click opens the Finished card; the tray's **Alerts** submenu sets the level and snoozes for an hour (`alerts.level`, `alerts.snoozeUntil`); `info` notices still use `notify()`; the Lucide and Feather notices ship with the icons; and `e2e/bell-alerts.spec.ts` passes.

Plan: docs/milestones/m2.8/bullet-4-bell-alerts.md

- [x] **M2.8-4.1 Icon set.** The Lucide SVGs (`bell`, `bell-ring`, `bell-dot`, `bell-off`, `triangle-alert`, `info`, `circle-alert`, from `lucide-static` 1.94.0, never retyped) in `assets/icons/` with Lucide's whole `LICENSE` (ISC, plus the Feather MIT notice for `info`, `circle-alert`, `triangle-alert`); the Lucide section of `THIRD_PARTY_NOTICES.md` extended and a README credits line; `src/renderer/icons.ts` builds the pill's three icons with `createElementNS` and `currentColor`. The Figma frame of the bell states on the Clay pill is a by-hand follow-up.
  _Done when:_ `icons.test.ts` shows each icon matches its file in `assets/icons/`, builds with `currentColor`, and the license file holds the ISC and MIT text.
- [x] **M2.8-4.2 Alert model and sources.** Electron-free `src/main/alerts.ts`: `createAlerts({ now })` with `raise`, `clear`, `clearSource`, `current()` (`needs-you` > `error` > `ready`, deduped by id), plus `pillAlert`, `shouldToast`, `isSnoozed` and fixed labels; `alertSettings(s)` in `settings.ts`. Wired in `main.ts`: the approval card, a reply that ends or fails unseen, and bullet 3's outside `waiting`/`error` (folder name only). Seeing the box or the next event clears them. Exported `alertStatus()`.
  _Done when:_ `alerts.test.ts` covers priority, dedupe, clear, two sources at once, expiry, levels and snooze, and labels without paths; `settings.test.ts` covers `alertSettings` fallbacks.
- [x] **M2.8-4.3 Bell on the pill.** `#alert-bell` on the collapsed pill, shown only when main pushes an alert, the pill growing by one button through the width morph. It replaces M2.7's reply-ready dot. `needs-you` rings (12 degrees, twice, 600ms) once per new alert, never with reduced motion. `aria-label` names the alert. A click opens the approval card or the Finished card, or dismisses an outside alert and pops up the tray menu. `view-chat.spec`'s dot test moves to the bell.
  _Done when:_ by hand each kind shows its icon, the ring plays once per new alert, and a click opens the right place.
- [x] **M2.8-4.4 Windows toasts, levels and snooze.** `app.setAppUserModelId('Promptling')`; Electron `Notification` for a new `needs-you` (and `ready`/`error` with All alerts) while the box is hidden, replacing the "Claude is waiting" balloon; clicking it shows the box on the right card. Tray **Alerts** submenu: All alerts / Only when Claude needs me (default) / Off, and **Snooze 1 hour**. README, `docs/tools.md` and `docs/claude-code-sessions.md` updated; `info` notices keep `notify()`.
  _Done when:_ by hand a hidden approval request and an outside permission prompt each show a toast that opens the box, and snooze and Off silence them.
- [x] **M2.8-4.5 Smoke test.** `e2e/bell-alerts.spec.ts` (FakeBridge, compact, hooks on in a temp `CLAUDE_CONFIG_DIR`): an outside permission prompt rings the bell and a click clears it; hidden, it records a toast; a reply ending on the pill shows `bell-dot` and opens the Finished card; `/fail` shows `triangle-alert`; Off and snooze silence it; nothing private reaches `alertStatus()`. A Windows-only test checks a hidden approval toast. The bullet 4 hand checks go in `docs/milestones/m2.8/pre-pr-checklist.md`.
  _Done when:_ the spec passes and `npm run e2e` has no new failures.

Open points: decided (default level Only when Claude needs me; `ready` does not ring). Open questions on the tray `bell-off` icon, the toast icon and the installer's AppUserModelId are in the plan.

## Bullet 5: one alert at a time, pet or chat bar

_Added 2026-12-26. Takes in #48, #49 and #50 (closed on GitHub and moved here)._

Every alert shows in exactly one place: on the pet when you can see it, otherwise in the chat bar. Branch: `m2.8-hooks`.

**Done when** with the pet visible only the pet alerts; with the pet hidden or broken only the chat bar does; with the whole box hidden a Windows notification does; and Off or Snooze silences all three.

Plan: docs/milestones/m2.8/bullet-5-one-alert.md

- [x] **M2.8-5.1 Alert routing.** `alertTarget()` in `alerts.ts` (pet, bell, toast or none); `main.ts` routes every alert through it and re-routes when the pet or box is shown or hidden. Alert text uses the AI's name ("Claude"), never the model name.
  _Done when:_ `alerts.test.ts` covers every combination of pet visible, box hidden, level and snooze.
- [x] **M2.8-5.2 Instant permission prompts (#48).** Also install a `PermissionRequest` hook and map it to `waiting`, keeping `Notification` as a fallback that adds nothing for a prompt already shown. Watch only.
  _Done when:_ the listener answers 204 with no decision, startup repair adds the hook to existing installs, and by hand the alert shows as soon as the prompt does.
- [x] **M2.8-5.3 Pet alert.** The pet holds the waiting, error or replied animation until the alert is seen (a reply is seen when its own chat is showing); a press without a drag opens it.
  _Done when:_ each kind holds until seen, a click opens the right place and dragging still moves the box.
- [x] **M2.8-5.4 Chat bar alert.** Status labels on the pill, the looping "Needs you" bell, the one-line strip in the open chat box, and your messages on the right, as in the Figma draft.
  _Done when:_ it matches the draft, the bell does not move with reduced motion, and `bell-alerts.spec.ts` is updated.
- [x] **M2.8-5.5 Settings, tests and docs (#50).** Remove the Companion switch (a saved `companion: false` is ignored); test that a snooze ends on its own (also after a restart) and that nothing rocks with reduced motion; fix `docs/tools.md`.
  _Done when:_ `npm test`, `npm run e2e` and `npm run e2e:real` pass.

## Bullet 6: tools and connectors inside Promptling

_Added 2026-12-26; updated 2026-12-28 to match the Figma draft._

The tray's Tools and connectors submenu moves into an animated menu that opens from the **+** in the expanded chat, modelled on ChatGPT's. Follow Claude Code sessions stays in the tray until #57 is decided. Connectors come from your Claude account; a link opens its connectors page to add more. `mcp.json` keeps working but has no button. The menu follows each connector's state: off, needs sign-in, could not connect, or its approval choice. All chats stays on the ☰ button in the chat header. Branch: `m2.8-hooks`.

**Done when** the **+** opens the menu in the compact box, looking and moving like the draft; every control the tray's submenu had, except Open mcp.json, works from it; Run without asking asks first; the submenu is gone from the tray; following Claude Code sessions works as before; and `e2e/plus-menu.spec.ts` passes.

Plan: docs/milestones/m2.8/bullet-6-tools-in-the-box.md

- [x] **M2.8-6.1 Main's side.** `toolsState()` also gives each connector's status and approval, and whether this chat has an Allow for this chat. Checked IPC for the new actions, with a native dialog for Run without asking.
  _Done when:_ unit tests cover the new state and `Approvals.hasAllowed()`, and bad names, modes, actions and senders are ignored.
- [x] **M2.8-6.2 Menu pages and icons.** Pure `src/renderer/plusMenu.ts` gives each page's rows and status words; the Lucide icons with their notice.
  _Done when:_ `plusMenu.test.ts` covers every page, connector state, count and name clash, and `icons.test.ts` covers the new icons.
- [ ] **M2.8-6.3 The menu on +.** The draft's look and motion; the full box's count button never hides.
  _Done when:_ it matches the plan's numbers and motion, nothing moves with reduced motion, an approval card closes it, and the specs that used **+** for All chats use `#head-chats`.
- [ ] **M2.8-6.4 Out of the tray.** The submenu and the code only it used are removed; Follow Claude Code sessions stays (#57).
  _Done when:_ nothing in `src/` still points to that submenu, and the session specs pass unchanged.
- [ ] **M2.8-6.5 Smoke test and docs.** `e2e/plus-menu.spec.ts`; the README and docs describe the menu.
  _Done when:_ `npm test` and `npm run e2e` pass and no doc sends you to the tray for these.

## Bullet 7: the approval box and tool lines in the + menu's style

_Added 2026-12-29. Built after bullet 6._

The box that asks before Claude uses a connector becomes a rounded card with one row per answer, and each tool's line in a reply becomes a small card with its state, a denied tool included. Branch: `m2.8-hooks`.

**Done when** a connector request shows the new box, and every answer, key, count and detail works as before; each tool leaves a card with the right state, live and in a reopened chat; a denied tool says Denied; and `e2e/approval-box.spec.ts` passes.

Plan: docs/milestones/m2.8/bullet-7-approval-box.md

- [ ] **M2.8-7.1 Waiting and denied.** The approval card carries its tool's id; a finished tool says when it was denied, live and in the saved chat.
  _Done when:_ unit tests cover a user, rule and timeout denial, an allowed tool that fails, a stopped reply, and old or bad saved values.
- [ ] **M2.8-7.2 Labels and icons.** `toolLabel()` also gives the name, second part, tile and question for each kind of tool; the new Lucide icons.
  _Done when:_ `toolLabel.test.ts` covers every row of both tables with empty, long and HTML-like input, and `icons.test.ts` covers the icons.
- [ ] **M2.8-7.3 Tool lines.** Draw the card in replies, reopened chats and the Finished card.
  _Done when:_ all five states match the draft, a long search never widens the box, and `tool-activity.spec.ts` passes with the new markup.
- [ ] **M2.8-7.4 The approval box.** Style 1, with today's behavior.
  _Done when:_ it matches the draft, and the approval, connector and alert specs pass with the new texts.
- [ ] **M2.8-7.5 Smoke test and docs.** `e2e/approval-box.spec.ts`; `README.md` and `docs/tools.md` describe the new box.
  _Done when:_ `npm test` and `npm run e2e` pass. (The main session runs `e2e:real`, not the worker.)

---

## Risks and fallbacks

- **Error noise when Promptling is closed.** If 1.1 shows a hook error line in the terminal for every event while the listener is down, options in order: (a) remove the hooks on quit and put them back on start (repair already does the second half; costs a write on every quit, and a crash leaves them in); (b) switch to a `command` hook with `"async": true` running a tiny silent script that exits 0 when the pipe is gone (slower, needs a shell, but never noisy). Decide after 1.1.
- **Your settings block it.** `disableAllHooks: true`, an `allowedHttpHookUrls` list without our URL, or `allowManagedHooksOnly` from an organization silently stop the events. The doc says so; the tray can show "No events yet" after the setting has been on for a while with no events.
- **Port clash.** Another app on 47811: the tray says so and `hooks.port` changes it; changing the port rewrites the hook entries.
- **Hooks API changes.** Event names are stable but new ones keep arriving. Unknown events are ignored, and the field list is checked again in 1.1.
- **Privacy.** `UserPromptSubmit` sends your prompt text and tool events send tool inputs to the listener. They're read only as far as the event name and dropped; say this plainly in the consent dialog and the doc.
- **Not cross-assistant.** Hooks only exist in Claude Code. That fits the plan to support other assistants: this is a Claude-only extra, and the merge in 3.2 is generic enough for other watchers later.

## Open questions (suggested defaults)

1. **Placement:** Milestone 2.8 before M3 (default), or v0.3.
2. **Port:** fixed `47811` with `hooks.port` to change it (default).
3. **Which wins:** your Promptling chat over outside sessions (default), or always the most urgent of all.
4. **`idle_prompt`** (Claude has waited 60 s for your input): ignore (default), or show `waiting` too.
5. **Remove on quit:** only if 1.1 finds error noise (default).
