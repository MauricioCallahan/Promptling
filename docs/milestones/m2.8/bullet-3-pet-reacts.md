# Plan: Milestone 2.8, bullet 3 (the pet reacts)

Checklist and ticks: `docs/milestones/milestone-2.8.md`, bullet 3. The design is in that file's "Design" section: read "Mapping hook events to pet states", "Several sessions at once", "With a Promptling chat", "Not reacting twice to Promptling's own sessions" and "Tray" before any task, and Risks ("Your settings block it", "Privacy").

## Bullet 3: the pet reacts

Bullets 1 and 2 bring each Claude Code hook event into main's `hookListener` `onEvent` callback (today a stub that only counts); this bullet turns those events into pet rows. It reuses the 2.6 `PetState` and `STATE_ROW` (`petState.ts`), `createMood` unchanged for the in-app chat, `playRow` (`petWindow.ts`), the parsed `HookEvent` from `hookEvent.ts`, the tray's "Follow Claude Code sessions" item and status line from bullet 2, and the e2e pattern of calling exported main functions. Following is on by default since 2026-12-21, so the docs say how to turn it off and remove it. Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** with following on, a terminal `claude` session moves the pet through thinking, running, waiting, waving and idle (and failed on an API error); with two sessions the most urgent one shows; a running Promptling chat hides outside sessions until it is idle again; Promptling's own `claude` runs never move the pet twice (self header, saved chat session ids, the workspace folder); the tray lists each followed session by folder name and state only; `docs/claude-code-sessions.md` explains turning it off and removing the hooks; nothing from a hook body beyond the event, folder name and state is ever logged or shown; and `e2e/claude-code-sessions.spec.ts` passes.

- [ ] **M2.8-3.1 Event to state.** In `src/main/hookEvent.ts`, `hookState(e: HookEvent)` returns the outside `PetState` from the table, `'ended'` for `SessionEnd`, or `undefined` for anything ignored (a `Notification` that is not `permission_prompt`, so `idle_prompt` is ignored). Unit tested in `hookEvent.test.ts`.
  _Done when:_ every row of the table has a test, including `idle_prompt` and a `Notification` with no type giving `undefined`.
- [ ] **M2.8-3.2 Sessions and merge.** Electron-free `src/main/outside.ts`: `createOutside({ now, settleMs, expireMs, maxSessions })` keeps session -> `{ state, at, folder }`, settles `replied`/`error` to idle, drops expired sessions, and gives `current()` by priority (`waiting` > `error` > `working` > `thinking` > `replied` > `idle`), `sessions()` and `nextAt()`; `pickShown(own, outside)` = `own !== 'idle' ? own : outside`; `folderName(cwd)`. Wired in `main.ts` next to `mood`: the hook callback feeds `createOutside`, `playRow` gets `STATE_ROW[pickShown(...)]`, one timer replays at `nextAt()`, and turning following off clears the sessions. Exported `outsideStatus()` for e2e. `outside.test.ts` with a fake clock.
  _Done when:_ tests cover two sessions (waiting wins), a session that never sends `Stop` (expires), a `Stop` that settles to idle, an in-app reply that hides an outside `working` until it ends, and `folderName` of Windows and POSIX paths.
- [ ] **M2.8-3.3 Self filter.** `childEnv()` in `claudeBridge.ts` adds `PROMPTLING_SELF: '1'` to the env of every `claude` the bridge starts for a reply; a `buildArgs` test that chat mode keeps `--setting-sources ""` with every option on (connectors, approvals, servers, a session); and the backstop `fromPromptling(e, sessionIds, workspace)` in `outside.ts`, called in main's hook callback before `createOutside` (drops a saved chat's session id and any `cwd` inside `%APPDATA%\Promptling\workspace`). Unit tested.
  _Done when:_ unit tests pass for `childEnv`, the `buildArgs` check and `fromPromptling` (Windows paths case-insensitive, a sibling folder like `workspace2` not matched); by hand, with the hooks installed and one chat set to `"mode": "code"` in `chats.json`, a Promptling reply moves the pet once, not twice.
- [ ] **M2.8-3.4 Tray lines and docs.** `sessionLines(sessions)` in `outside.ts` ("alpha: working", folder name only, at most 5 lines plus "N more"); `followSessions()` in main returns them and `tray.ts` shows them as disabled lines under the checkbox; the tray redraws only when the lines change. New `docs/claude-code-sessions.md`: what it does, on by default and how to turn it off, what is written and the consent, privacy (event names only, the prompt and tool input dropped, folder name only), the port setting, removing by hand and with `--remove-hooks`, and the limits (`disableAllHooks`, `allowedHttpHookUrls`, managed hooks). A short section and a `hooks` settings row in the README; the hook modules in `src/README.md`.
  _Done when:_ `sessionLines` tests pass (no path, no session id, `&` kept for the tray to escape, control characters stripped), and someone can turn it off, check what was added and remove it from the doc alone.
- [ ] **M2.8-3.5 Smoke test.** `e2e/claude-code-sessions.spec.ts`: POST a full sequence for one session (prompt, tool start, tool end, permission prompt, stop) and check the pet rows and `outsideStatus()`; a second session's `waiting` wins over the first's `working`; a self request, a workspace `cwd`, a saved chat's session id and an `idle_prompt` change nothing; a running in-app FakeBridge reply hides outside events until it ends; turning following off clears the sessions; nothing from the bodies reaches `bridge.log` or `outsideStatus()`.
  _Done when:_ the spec passes. By hand: a real terminal session moves the pet through every row.

**Out of scope:** bell alerts and the `needs-you` source for outside sessions (bullet 4); any new pet row, bubble, mark or text on the pet (M2.7 rule); a "No events yet" tray line (Risks); changing `createMood`, `nextState` or the in-app transitions; any IPC channel or preload change; a settings UI for `hooks.port`; reading transcripts or storing prompts; changing `hookListener.ts`, `claudeHooks.ts` or the installed hook entries; making the outside settle wait for the box to be shown; adding `PROMPTLING_SELF` to `readVersion`/`readMcpList` (they start no session); swapping the hand-written hook fixtures for recorded ones.

**Open questions:** see the end of this file.

---

## What is there today (`3e4fd29`, read for this plan)

- `src/main/petState.ts`: `PetState` L3 (`idle | thinking | working | waiting | replied | error`), `STATE_ROW` L11 (idle 0, thinking 7, working 1, waiting 6, replied 3, error 5), `nextState()` L13-34, `SETTLE_MS = 3000` L36, `createMood({ play, visible, settleMs })` L40-62: calls `play(s)` only when the in-app state changes, and `shown()` replays it; replied/error settle only while the box is visible.
- `src/main/petWindow.ts`: `playRow(row)` L118-123 stores `current` and sends `pet:play`; every call restarts the row (a play-once row like waving plays again), so main must not call it for an unchanged row from outside events. `setPet()` L100-105 replays `current`.
- `src/main/main.ts`: imports L16-17 (`playRow`, `createMood, STATE_ROW`), L22 (`createHookListener, hookStatusLine`); `workspace` L189 (`<userData>/workspace`, the cwd of every claude run); `logHooks()` L236-242; hook listener block L244-273: `hookSeen` L245, the `onEvent` stub L248-251 ("Bullet 3 replaces this body with createOutside; hookStatus() stays for e2e"), `onStatus` L252-261, `hooksNow()` L265-267, `applyHookSettings()` L268-270, `hookStatus()` L271-273; `setFollowSessions()` L304-324; `mood` L551 (`play: (s) => playRow(STATE_ROW[s])`); `w.on('show')` L159-162 calls `mood.shown()`; `chats` L187 (each `Chat.sessionId` is set from the reply's init line through `sessions.set` L519-523, so it exists only after the first reply of a chat starts); whenReady: `repairHooks()` L935 and `void applyHookSettings()` L936 run **before** `createTray` (L937-964), so on Linux the listener comes up on its own; `followSessions` tray action L959-962.
- `src/main/hookEvent.ts`: `HOOK_EVENTS` L6-16, `HookEvent` L21-27 (`event, session, cwd?, notification?, error?`; `notification` is `notification_type` matching `[a-z_]{1,64}`), `parseHookRequest()` L88-93. Electron-free.
- `src/main/hookListener.ts`: `createHookListener({ onEvent, onStatus })` L15; `HookListenerStatus.state` `off | listening | busy | failed` L6; `hookStatusLine()` L7-12.
- `src/main/claudeBridge.ts`: `CHAT_ONLY` L170 (`--setting-sources ''` …); `buildArgs()` L201-232 (connectors drop only `--strict-mcp-config`, L222); the reply spawn's env L296 (`{ ...process.env, MCP_TOOL_TIMEOUT?, MCP_CONNECTION_NONBLOCKING? }`) and `spawn` L297. `readVersion` L37 and `readMcpList` L47 use `execFile` with the inherited env and start no session.
- `src/main/claudeBridge.test.ts`: `buildArgs turns off tools and the user setup in chat mode` L14-21 already checks `--setting-sources ''` for the default args only.
- `src/main/chats.ts`: `Chat.sessionId?` L13, `Chat.mode?` L14 (`'code'` loads the user's settings, so hooks fire), `isSessionId()` L127 (UUID), `chats.json` in userData L36.
- `src/main/tray.ts`: `TrayActions.followSessions(): { on: boolean; line?: string }` L20; the checkbox and its line L68-69; Recent chats escapes `&` as `&&` L52.
- `e2e/hooks-listener.spec.ts`: the launch pattern (free port, temp profile, `hooks: { enabled, port, token }`, temp `CLAUDE_CONFIG_DIR`, `call()` L22), and it checks `hookStatus().received` and `.last`, so `hookSeen` must keep counting every parsed event.
- `e2e/pet.spec.ts` L113 / `e2e/approvals.spec.ts` L42: the pet's row is read from `pet.html`'s `#pet` `data-row`. Pip has rows 1, 6 and 7 (approvals.spec polls `6`).
- `src/main/fixtures/hooks/`: `user-prompt-submit`, `pre-tool-use`, `notification-permission`, `stop-failure`, `session-start` (hand-written; each holds a `SECRET` string).
- `playwright.config.ts` sets `PROMPTLING_HOOKS_DEFAULT=off`; a spec that wants following on writes `hooks.enabled: true` itself.
- `README.md`: Settings table L59-67 has no `hooks` row; no section on Claude Code sessions. `src/README.md` L81 lists `petState.ts`; no hook modules are listed.
- `docs/` has `tools.md` and `pet-format.md`; `docs/claude-code-sessions.md` does not exist.

## Decisions (suggested defaults; change before 3.1 starts)

1. **Event to state** (`hookState`): `UserPromptSubmit` -> `thinking`; `PreToolUse` -> `working`; `PostToolUse`, `PostToolUseFailure` -> `thinking`; `Notification` with `notification === 'permission_prompt'` -> `waiting`, any other or missing type -> `undefined`; `Stop` -> `replied`; `StopFailure` -> `error`; `Interrupt` -> `idle`; `SessionEnd` -> `'ended'`. Return type `PetState | 'ended' | undefined`; the function reads only `e.event` and `e.notification`.
2. **Outside sessions** (`createOutside`): a `Map<string, { state, at, folder }>` keyed by session id; the id never leaves the module (not in `sessions()`, not in `outsideStatus()`). Only the folder name is stored, never the full `cwd`. `event(session, state, folder?)`: `'ended'` deletes; otherwise sets the state with `at = now()` and keeps the last known folder when the event has none. Map capped at `maxSessions` (default 32): adding one more drops the least recently updated.
3. **Time**: `settleMs` defaults to `SETTLE_MS` (3000), `expireMs` to 10 minutes. A `replied`/`error` older than `settleMs` reads as `idle` (the entry stays); any session with no event for `expireMs` is dropped, whatever its state (a crashed `claude` sends no `SessionEnd`). Outside sessions settle by the clock even while the box is hidden (the pet is hidden with it). `nextAt()` gives the earliest future time a settle or expiry changes something, or `undefined`.
4. **Priority**: `waiting` > `error` > `working` > `thinking` > `replied` > `idle`; `current()` is `idle` with no sessions. `sessions()` lists `{ folder, state }` sorted by that priority, then most recent first.
5. **Merge**: `pickShown(own, outside) = own !== 'idle' ? own : outside` (the Promptling chat wins while it is not idle; open-question default 3 of the milestone).
6. **Playing**: main keeps `own` (the last state `createMood` played) and `lastRow`. A change of `own` (createMood's `play`, which also covers `mood.shown()`) always calls `playRow(STATE_ROW[pickShown(own, outside.current())])`, as today. An outside change calls `playRow` only when that row differs from `lastRow`, so a stream of `PreToolUse` events never restarts the running row. One `setTimeout` per `nextAt()` re-checks and replays when a settle or expiry changes the row.
7. **Following off**: when the listener's status becomes `off` (`onStatus`), `outside.clear()` and re-check, so a turned-off setting never leaves the pet stuck on an outside row.
8. **Self env**: `export function childEnv(base: NodeJS.ProcessEnv, o: { session: boolean; connectors: boolean }): NodeJS.ProcessEnv` returns `{ ...base, PROMPTLING_SELF: '1', MCP_TOOL_TIMEOUT?, MCP_CONNECTION_NONBLOCKING? }` exactly as L296 builds today, plus the new variable. Used by the reply spawn only.
9. **Backstop** (`fromPromptling(e, sessionIds, workspace, p = path)`): true when `e.session` equals any saved chat's `sessionId`, or `e.cwd` is the workspace or inside it (`p.relative`, first segment not `..`, not absolute; both sides lower-cased when `p.sep === '\\'`). A dropped event is still counted in `hookSeen` (bullet 1's e2e reads it) but never reaches `createOutside`.
10. **Tray lines** (`sessionLines(sessions, max = 5)`): `"<folder>: <label>"` with labels thinking, working, waiting for you, done (replied), failed (error), idle; more than `max` sessions add `"<n> more"`. `folderName(cwd)` = the last segment of a Windows or POSIX path (trailing separators ignored), control characters removed, at most 40 characters (cut with `…`), `"session"` when empty or missing. Lines show under the checkbox only while following is on, idle sessions included until `SessionEnd` or expiry. `tray.ts` escapes `&` as `&&` like Recent chats. Never the full path, session id, prompt, tool or error text.
11. **Tray redraw**: main calls `refreshTray()` from the hook callback and the timer only when `sessionLines(...)` joined differs from the last drawn value (a `PreToolUse` storm does not rebuild the menu).
12. **e2e and privacy hooks**: exported `outsideStatus(): { own: PetState; outside: PetState; shown: PetState; lines: string[] }`. No new log lines per event; nothing from a body is logged (unchanged rule from bullet 1).

## Open questions (suggested defaults)

1. **A `waiting` session with no events for 10 minutes** (you walked away from a permission prompt) is dropped like any other. Default: yes, as the milestone says; bullet 4's bell can remind you later.
2. **Idle sessions in the tray** stay listed as "idle" until `SessionEnd` or 10 minutes. Default: yes, so you can see following works; the pet shows nothing for them.
3. **Folder name or full path** in the tray. Default: folder name only (decided here); the full `cwd` is never stored past the backstop check.
4. **Promptling chat vs an outside `waiting`**: your chat wins while it is not idle, even over a permission prompt in a terminal. Default: yes (milestone open question 3); bullet 4's bell covers "something needs you".
5. **`PROMPTLING_SELF` on `claude --version` and `claude mcp list`.** Default: no, they start no session and fire no hooks.
6. **Outside settle while the box is hidden.** Default: settles by the clock (unlike `createMood`); the pet is hidden with the box, and a greeting from a terminal turn you already saw is noise.
7. **Recorded hook fixtures.** The spike passed but its bodies were not saved; the e2e builds bodies inline in the documented shapes. Default: keep the hand-written fixtures until a recorded body differs.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-3: the pet reacts to outside Claude Code sessions",
  "branch": "m2.8-hooks",
  "base": "claude/project-thread-mqa2p0",
  "based_on_commit": "3e4fd29",
  "note": "One branch for all of M2.8; bullets 1 and 2 are done on it. Run workers for 3.1 to 3.5 in order, one at a time (every task after 3.1 edits outside.ts and/or main.ts). Following Claude Code sessions is ON by default; playwright.config.ts sets PROMPTLING_HOOKS_DEFAULT=off, so a spec that wants it on writes hooks.enabled true itself and must set CLAUDE_CONFIG_DIR to a temp folder. On the Linux cloud `npm test` has 5 and `npm run e2e` 14 baseline failures (plus a pets.spec flake); run e2e under `xvfb-run -a`; createTray throws (tray.ico), so e2e reads state through exported main functions (outsideStatus, hookStatus) and the pet window's data-row, never the tray. Check the task's own test file in isolation and that the total failure count did not grow. Privacy rule for every task: nothing from a hook body beyond the event name, the folder name (last path segment) and the state is ever logged, shown, returned from an exported function or kept; never the prompt, tool input, error text, full cwd or session id in UI or logs. No bubble, mark or text on the pet (M2.7 rule).",
  "tasks": [
    {
      "id": "M2.8-3.1",
      "title": "Event to state",
      "type": "feature",
      "area": "main",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/hookEvent.ts", "action": "edit", "anchor": "after parseHookRequest()", "lines": "L88-93", "why": "add hookState() and OutsideState type" },
        { "path": "src/main/hookEvent.test.ts", "action": "edit", "anchor": "test('odd cwd, notification and error values are left out')", "lines": "L107", "why": "add one test per table row after it" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-3-pet-reacts.md (Decision 1)", "docs/milestones/milestone-2.8.md (Mapping hook events to pet states)", "src/main/hookEvent.ts", "src/main/petState.ts L1-11"],
      "steps": [
        "In hookEvent.ts add `import type { PetState } from './petState';` (type-only, keeps the module Electron-free).",
        "export function hookState(e: Pick<HookEvent, 'event' | 'notification'>): PetState | 'ended' | undefined with a switch on e.event per Decision 1: UserPromptSubmit thinking; PreToolUse working; PostToolUse and PostToolUseFailure thinking; Notification -> e.notification === 'permission_prompt' ? 'waiting' : undefined; Stop replied; StopFailure error; Interrupt idle; SessionEnd 'ended'. A default branch returns undefined.",
        "Add a one-line comment above it: absolute per-session states, because hook events can arrive out of order or get lost.",
        "Tests in hookEvent.test.ts: one assert per row (build HookEvent objects inline: { event, session: 's1' }); Notification with notification 'permission_prompt' -> waiting, 'idle_prompt' -> undefined, missing -> undefined; parseHookBody(fixture('notification-permission')) then hookState -> waiting; parseHookBody(fixture('stop-failure')) -> error; parseHookBody(fixture('pre-tool-use')) -> working.",
        "npm run build && node --test dist/main/hookEvent.test.js; then npm test and compare the failure count with the baseline (5)."
      ],
      "done_when": "every row of the table has a test, including idle_prompt and a Notification with no type giving undefined",
      "verify": ["npm run build && node --test dist/main/hookEvent.test.js", "npm test"],
      "commit": "M2.8-3.1: map hook events to pet states"
    },
    {
      "id": "M2.8-3.2",
      "title": "Sessions and merge",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "changes how every pet row is played, including the in-app chat's; a mistake could leave the pet stuck or restart rows",
      "wave": 2,
      "depends_on": ["M2.8-3.1"],
      "files": [
        { "path": "src/main/outside.ts", "action": "create", "anchor": "createOutside(), pickShown(), folderName(), OUTSIDE_EXPIRE_MS", "lines": "", "why": "Electron-free session map, priority and merge" },
        { "path": "src/main/outside.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test with a fake clock" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/outside.test.js after dist/main/claudeHooks.test.js" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "hookListener onEvent stub, onStatus, mood, imports", "lines": "L16-22, L244-273, L551", "why": "feed createOutside, play pickShown, timer, clear on off, export outsideStatus()" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-3-pet-reacts.md (Decisions 2-7, 12)", "src/main/petState.ts", "src/main/petWindow.ts L99-123", "src/main/main.ts L244-273 and L548-551", "src/main/hookEvent.ts"],
      "steps": [
        "outside.ts imports only node:path (for path.win32.basename) and types/consts from './petState' (PetState, SETTLE_MS). No electron.",
        "export const OUTSIDE_EXPIRE_MS = 10 * 60_000; const RANK: Record<PetState, number> = { waiting: 5, error: 4, working: 3, thinking: 2, replied: 1, idle: 0 }.",
        "export function pickShown(own: PetState, outside: PetState): PetState { return own !== 'idle' ? own : outside; }",
        "export function folderName(cwd: string | undefined): string: trim trailing / and \\; take path.win32.basename (it splits on both separators); remove /[\\u0000-\\u001f\\u007f]/g; if longer than 40 chars keep 39 and add '…'; return 'session' when empty.",
        "export function createOutside(o: { now: () => number; settleMs?: number; expireMs?: number; maxSessions?: number }): map Map<string, { state: PetState; at: number; folder: string }>. A private prune(): delete entries with now - at >= expireMs. A private stateOf(entry): (replied|error) && now - at >= settleMs ? 'idle' : entry.state.",
        "Methods: event(session: string, state: PetState | 'ended', folder?: string): void ('ended' deletes; else set { state, at: now(), folder: folder ?? old?.folder ?? 'session' }, delete-then-set so Map order is recency; if size > maxSessions (default 32) delete the first key). current(): PetState (prune, highest RANK of stateOf, 'idle' if none). sessions(): { folder: string; state: PetState }[] (prune, sorted by RANK desc then at desc; no session ids). nextAt(): number | undefined (min over entries of at + expireMs and, for replied/error not yet settled, at + settleMs). clear(): void.",
        "Tests (outside.test.ts, fake clock `let t = 0; const now = () => t`): empty -> idle; one session thinking -> working -> thinking -> waiting -> replied; replied reads idle at settleMs and nextAt equals at + settleMs before it; error settles the same way; two sessions: A working, B waiting -> waiting, B replied -> working; a session that never sends Stop is gone after expireMs (current idle, sessions() empty); 'ended' removes; maxSessions 2 drops the least recent; event without folder keeps the old folder; sessions() never contains a session id (JSON.stringify check); pickShown('thinking','waiting') = thinking, pickShown('idle','working') = working; an in-app reply hiding outside working: simulate own = thinking -> replied -> idle with outside working and assert pickShown gives thinking, replied, then working; folderName('C:\\Users\\me\\alpha\\') = 'alpha', '/home/u/beta' = 'beta', 'C:\\' -> non-empty, undefined -> 'session', a name with \\n is stripped, 60 chars cut to 40.",
        "package.json: add dist/main/outside.test.js after dist/main/claudeHooks.test.js.",
        "main.ts: import { hookState } from './hookEvent'; import { createOutside, folderName, pickShown } from './outside'; import type { PetState } from './petState' (add to the existing petState import). Create `const outside = createOutside({ now: Date.now })`, `let own: PetState = 'idle'`, `let lastRow = -1`, `let outsideTimer: NodeJS.Timeout | undefined` near the hook listener block (before createHookListener so onEvent can use them; `mood` is defined later at L551, which is fine because onEvent only runs after startup).",
        "function showPet(force: boolean): void { const row = STATE_ROW[pickShown(own, outside.current())]; if (force || row !== lastRow) { lastRow = row; playRow(row); } clearTimeout(outsideTimer); const at = outside.nextAt(); if (at !== undefined) outsideTimer = setTimeout(() => showPet(false), Math.min(Math.max(at - Date.now(), 0) + 50, 2 ** 31 - 1)); }",
        "Replace the onEvent body: keep the hookSeen update as the first line (hooks-listener.spec reads it), then `const s = hookState(e); if (s === undefined) return; outside.event(e.session, s, e.cwd === undefined ? undefined : folderName(e.cwd)); showPet(false);`. Replace the 'Bullet 3 replaces this body' comment with one saying the body is reduced to event, folder name and state here and nothing is logged.",
        "onStatus: when s.state === 'off', call outside.clear() and showPet(false) (keep the existing logging and refreshTray).",
        "mood (L551): `createMood({ play: (s) => { own = s; showPet(true); }, visible: ... })` (same visible as today).",
        "export function outsideStatus() { const o = outside.current(); return { own, outside: o, shown: pickShown(own, o), lines: [] as string[] }; } next to hookStatus() (3.4 fills lines).",
        "npm run build && node --test dist/main/outside.test.js; then npm test (baseline 5) and xvfb-run -a npx playwright test --project=fake e2e/pet.spec.ts e2e/approvals.spec.ts e2e/hooks-listener.spec.ts to check the in-app rows and the listener did not change."
      ],
      "done_when": "tests cover two sessions (waiting wins), a session that never sends Stop (expires), a Stop that settles, an in-app reply that hides an outside working until it ends, and folderName of Windows and POSIX paths; pet.spec, approvals.spec and hooks-listener.spec pass as before",
      "verify": ["npm run build && node --test dist/main/outside.test.js", "npm test", "xvfb-run -a npx playwright test --project=fake e2e/pet.spec.ts e2e/approvals.spec.ts e2e/hooks-listener.spec.ts"],
      "commit": "M2.8-3.2: outside sessions merged into the pet's row"
    },
    {
      "id": "M2.8-3.3",
      "title": "Self filter",
      "type": "feature",
      "area": "bridge",
      "size": "S",
      "risk": "medium",
      "risk_why": "touches the env of every claude run; a typo there could break replies",
      "wave": 3,
      "depends_on": ["M2.8-3.2"],
      "files": [
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "MCP_TOOL_TIMEOUT_MS / ClaudeBridge.send env", "lines": "L235, L296", "why": "export childEnv() with PROMPTLING_SELF and use it in send()" },
        { "path": "src/main/claudeBridge.test.ts", "action": "edit", "anchor": "test('buildArgs turns off tools and the user setup in chat mode (the default) only')", "lines": "L14-21", "why": "add the --setting-sources test after it and childEnv tests" },
        { "path": "src/main/outside.ts", "action": "edit", "anchor": "after folderName()", "lines": "", "why": "add fromPromptling()" },
        { "path": "src/main/outside.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "fromPromptling tests" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "hookListener onEvent", "lines": "L248-251 (moved by 3.2)", "why": "drop Promptling's own sessions before createOutside" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-3-pet-reacts.md (Decisions 8-9)", "docs/milestones/milestone-2.8.md (Not reacting twice to Promptling's own sessions)", "src/main/claudeBridge.ts L168-232 and L286-300", "src/main/claudeBridge.test.ts L1-21 and L215-225", "src/main/chats.ts L8-16"],
      "steps": [
        "claudeBridge.ts, after MCP_TOOL_TIMEOUT_MS: `// The http hooks forward this as X-Promptling-Self, and the listener drops those requests (Code mode loads your hooks).` export function childEnv(base: NodeJS.ProcessEnv, o: { session: boolean; connectors: boolean }): NodeJS.ProcessEnv { return { ...base, PROMPTLING_SELF: '1', ...(o.session ? { MCP_TOOL_TIMEOUT: String(MCP_TOOL_TIMEOUT_MS) } : {}), ...(o.connectors ? { MCP_CONNECTION_NONBLOCKING: '0' } : {}) }; }",
        "In send(), replace the inline env at L296 with `const env = childEnv(process.env, { session: !!session, connectors });` and keep the two comments above it.",
        "claudeBridge.test.ts: import childEnv. Test 'chat mode keeps --setting-sources \"\" with every option on, so your hooks never load': for buildArgs({}), buildArgs({ claudeAi: { enabled: ['claude.ai Gmail'], disallowed: [] } }), buildArgs({ approvals: 'r.json', servers: ['a'], tools: { webSearch: true, webFetch: true } }), buildArgs({ sessionId: '730602b1-d89c-41bf-9f2d-54bc04302aef' }) assert a[a.indexOf('--setting-sources') + 1] === '' and indexOf >= 0; and assert buildArgs({ mode: 'code' }) has no '--setting-sources' (documents why the self header is needed). Test childEnv: PROMPTLING_SELF '1' always; MCP_TOOL_TIMEOUT only with session; MCP_CONNECTION_NONBLOCKING only with connectors; base keys kept; base object not mutated; a base PROMPTLING_SELF '' is overwritten with '1'.",
        "outside.ts: import type { HookEvent } from './hookEvent'. export function fromPromptling(e: Pick<HookEvent, 'session' | 'cwd'>, sessionIds: Iterable<string | undefined>, workspace: string, p: path.PlatformPath = path): boolean: true if any id === e.session; else if e.cwd is a string: const win = p.sep === '\\\\'; const norm = (s: string) => (win ? s.toLowerCase() : s); const rel = p.relative(norm(workspace), norm(e.cwd)); return rel === '' || (!p.isAbsolute(rel) && rel.split(p.sep)[0] !== '..'). Use `import path from 'node:path'` (default import, as elsewhere).",
        "outside.test.ts: a saved session id -> true, another -> false; with path.win32: workspace 'C:\\\\Users\\\\Me\\\\AppData\\\\Roaming\\\\Promptling\\\\workspace', cwd the same in lower case -> true, a subfolder -> true, '...\\\\workspace2' -> false, 'C:\\\\Users\\\\Me\\\\project' -> false, 'D:\\\\other' -> false; with path.posix: '/home/u/.config/Promptling/workspace/x' -> true, '/home/u/project' -> false; missing cwd and unknown session -> false.",
        "main.ts onEvent: after the hookSeen line, `if (fromPromptling(e, chats.map((c) => c.sessionId), workspace)) return;` (import fromPromptling from './outside'). Comment: layer 3 of 'Not reacting twice'; layers 1 and 2 are --setting-sources \"\" and the self header.",
        "npm run build && node --test dist/main/claudeBridge.test.js dist/main/outside.test.js; then npm test (baseline 5); xvfb-run -a npx playwright test --project=fake e2e/bridge.spec.ts e2e/hooks-listener.spec.ts.",
        "By hand on the PC (report it, not a blocker for the worker): hooks installed, set one chat's \"mode\": \"code\" in %APPDATA%\\Promptling\\chats.json, send a message: the pet moves once (no outside session appears in the tray)."
      ],
      "done_when": "unit tests pass for childEnv, the --setting-sources check and fromPromptling (Windows paths case-insensitive, workspace2 not matched); by hand a Code-mode chat moves the pet once, not twice",
      "verify": ["npm run build && node --test dist/main/claudeBridge.test.js dist/main/outside.test.js", "npm test", "xvfb-run -a npx playwright test --project=fake e2e/bridge.spec.ts e2e/hooks-listener.spec.ts"],
      "commit": "M2.8-3.3: never react twice to Promptling's own claude runs"
    },
    {
      "id": "M2.8-3.4",
      "title": "Tray lines and docs",
      "type": "feature",
      "area": "docs",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.8-3.3"],
      "files": [
        { "path": "src/main/outside.ts", "action": "edit", "anchor": "after fromPromptling()", "lines": "", "why": "add sessionLines() and the state labels" },
        { "path": "src/main/outside.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "sessionLines tests" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "outsideStatus(), showPet(), createTray followSessions", "lines": "L959-962 (moved by 3.2/3.3)", "why": "lines in outsideStatus and the tray, redraw only on change" },
        { "path": "src/main/tray.ts", "action": "edit", "anchor": "TrayActions.followSessions, refreshTray()", "lines": "L20, L68-69", "why": "show the session lines as disabled items" },
        { "path": "docs/claude-code-sessions.md", "action": "create", "anchor": "", "lines": "", "why": "the user doc" },
        { "path": "README.md", "action": "edit", "anchor": "## Tools / ## Settings table", "lines": "L47-67", "why": "a short section and a hooks settings row" },
        { "path": "src/README.md", "action": "edit", "anchor": "module table row for petState.ts", "lines": "L81", "why": "rows for hookEvent.ts, hookListener.ts, claudeHooks.ts, outside.ts" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-3-pet-reacts.md (Decisions 10-11)", "docs/milestones/milestone-2.8.md (Installing into ~/.claude/settings.json safely, Tray, Risks)", "src/main/tray.ts", "src/main/claudeHooks.ts consentText()", "src/main/main.ts repairHooks() and setFollowSessions()", "README.md L47-67", "docs/tools.md (style)"],
      "steps": [
        "outside.ts: const LABEL: Record<PetState, string> = { thinking: 'thinking', working: 'working', waiting: 'waiting for you', replied: 'done', error: 'failed', idle: 'idle' }. export function sessionLines(list: { folder: string; state: PetState }[], max = 5): string[] -> first max as `${folder}: ${LABEL[state]}`, plus `${list.length - max} more` when longer. Folder already comes from folderName (no escaping here; tray.ts escapes '&').",
        "Tests: two sessions in the given order give two lines; 7 sessions give 5 lines and '2 more'; a folder 'R&D' stays 'R&D'; the lines built from events with cwd '/home/u/secret-project/alpha' contain 'alpha' and not '/home'.",
        "main.ts: outsideStatus().lines = sessionLines(outside.sessions()). Keep `let drawnLines = ''`; in showPet (or a small helper called from the hook callback, the timer and clear), compute the joined lines and call refreshTray() only when they differ from drawnLines.",
        "main.ts createTray followSessions: `{ on, line: hookStatusLine(hookListener.status(), on), sessions: on ? sessionLines(outside.sessions()) : [] }`.",
        "tray.ts: followSessions(): { on: boolean; line?: string; sessions?: string[] }; after the status line item add `...(follow.sessions ?? []).map((s) => ({ label: s.replace(/&/g, '&&'), enabled: false }))`.",
        "docs/claude-code-sessions.md (plain English, short sections, like docs/tools.md): What it does (the pet follows claude in a terminal, VS Code or JetBrains; the row table from the milestone in user words; your Promptling chat wins while it runs; several sessions show the most urgent). On by default: the first launch adds the hooks and shows a balloon; turn it off by unticking Follow Claude Code sessions in the tray (removes exactly what was added), or set \"hooks\": { \"enabled\": false } in %APPDATA%\\Promptling\\settings.json. Turning it back on from the tray asks first. What is written: the file (%CLAUDE_CONFIG_DIR%\\settings.json, else %USERPROFILE%\\.claude\\settings.json), one http hook on each of the 9 events (list them), the URL http://127.0.0.1:47811/hook, timeout 2, the token header, the backup settings.json.promptling-backup; a JSON example with the token shown as <token>. Privacy: Claude Code sends each event to Promptling on this PC only; Promptling keeps the event name, the folder name and the state and drops the rest, including your prompt and tool input; nothing is stored, logged or sent anywhere; the tray shows the folder name only. Port: hooks.port (1024-65535) if 47811 is in use; the tray says when it is; changing it rewrites the hooks on the next start. Removing: the tray, `Promptling.exe --remove-hooks` (the uninstaller runs it), or by hand (delete every hook whose url is http://127.0.0.1:<port>/hook and has an X-Promptling-Token header, then empty groups). If Promptling is closed, sessions carry on with no error. Limits: disableAllHooks, allowedHttpHookUrls without our URL, and organization managed hooks (allowManagedHooksOnly) stop the events silently; Promptling's own chats never count twice.",
        "README.md: a `## Claude Code sessions` section after Tools with one or two sentences (the pet also reacts to Claude Code you run yourself, on by default, untick Follow Claude Code sessions in the tray to turn it off) linking docs/claude-code-sessions.md; a Settings table row `hooks.enabled` / `hooks.port` | `true` / `47811` | follow outside sessions and the local port; usually set from the tray; see the doc. Do not document hooks.token beyond 'made by Promptling'.",
        "src/README.md: rows next to petState.ts for hookEvent.ts (checks and parses a hook request; event to state), hookListener.ts (the 127.0.0.1 listener), claudeHooks.ts (adds and removes our hooks in Claude Code's settings.json), outside.ts (outside sessions, priority, merge with the in-app state, tray lines).",
        "npm run build && node --test dist/main/outside.test.js; then npm test (baseline 5); xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts e2e/install-hooks.spec.ts."
      ],
      "done_when": "sessionLines tests pass (no path, no session id, '&' left for the tray, control characters stripped by folderName), and from docs/claude-code-sessions.md alone someone can turn it off, see what was added and remove it",
      "verify": ["npm run build && node --test dist/main/outside.test.js", "npm test", "xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts e2e/install-hooks.spec.ts"],
      "commit": "M2.8-3.4: session lines in the tray and the Claude Code sessions doc"
    },
    {
      "id": "M2.8-3.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.8-3.4"],
      "files": [
        { "path": "e2e/claude-code-sessions.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the bullet's smoke spec" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-3-pet-reacts.md", "e2e/hooks-listener.spec.ts", "e2e/pet.spec.ts L1-20 and L108-130", "src/main/bridge.ts FakeBridge.send (the /slow reply)", "src/main/main.ts outsideStatus()"],
      "steps": [
        "Copy the launch pattern of hooks-listener.spec.ts: serial mode; free port from net.createServer(0); temp profile; settings.json { ui: { compact: false }, hooks: { enabled: true, port, token: TOKEN } }; chats.json `[{ \"id\": \"seeded\", \"title\": \"Seeded\", \"updatedAt\": 1, \"sessionId\": SAVED }]` with SAVED a fixed UUID; env { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(profile, 'claude') } without ELECTRON_RUN_AS_NODE; _electron.launch with --user-data-dir; page = firstWindow. Assert process.env.CLAUDE_CONFIG_DIR inside the app is the temp folder, then poll hookStatus().state === 'listening'.",
        "Helpers: call(fn, ...args) as in hooks-listener.spec; status = () => call('outsideStatus'); row = pet.html #pet data-row as in pet.spec.ts L113; hook(event, session, extra = {}) POSTs JSON { session_id, transcript_path: '/home/u/.claude/projects/p/x.jsonl', cwd: '/home/u/secret-path/alpha', hook_event_name: event, prompt: 'SECRET PROMPT', tool_input: { command: 'SECRET TOOL' }, ...extra } with Content-Type application/json and X-Promptling-Token, expects 204. Sessions are made-up UUIDs.",
        "Test 1 (one session): UserPromptSubmit -> poll status().shown 'thinking' and row '7'; PreToolUse -> working / '1'; PostToolUse -> thinking / '7'; Notification with notification_type permission_prompt -> waiting / '6'; status().lines equals ['alpha: waiting for you']; Stop -> replied / '3', then idle / '0' within 10 s; lines ['alpha: idle']; SessionEnd -> lines [].",
        "Test 2 (two sessions): A PreToolUse (cwd .../alpha) -> '1'; B Notification permission_prompt (cwd .../beta) -> '6'; lines start with 'beta: waiting for you'; B Stop -> '1' at once (A's working outranks B's done); SessionEnd A and B -> '0'.",
        "Test 3 (nothing reacts): each of these, then wait 500 ms and check shown 'idle', row '0' and lines []: X-Promptling-Self: 1 with PreToolUse; PreToolUse with cwd path.join(profile, 'workspace'); PreToolUse with session SAVED; Notification with notification_type idle_prompt; SessionStart. hookStatus().received grows by one for the workspace, saved-session and idle_prompt requests (bullet 1 counter), not for the self request or SessionStart (not an installed event, so not parsed).",
        "Test 4 (in-app chat wins): fill #input with '/slow' and press Enter; poll row '7'; POST PreToolUse for session C; for the rest of the reply (poll every 200 ms until status().own is 'replied') row is never '1'; then row '3', and after the in-app replied settles row '1' (outside working shows); SessionEnd C -> '0'.",
        "Test 5 (off clears): A PreToolUse -> '1'; rewrite settings.json with hooks.enabled false and call('applyHookSettings') -> status().lines [] and row '0'.",
        "Test 6 (privacy): JSON.stringify(await status()) and bridge.log (if present) contain no 'SECRET', no '/home/u' and no session UUID used above.",
        "afterAll closes the app and removes the profile. Never touch the real ~/.claude.",
        "xvfb-run -a npx playwright test --project=fake e2e/claude-code-sessions.spec.ts; then xvfb-run -a npm run e2e and check the failure count is the baseline (14, plus the known pets.spec flake).",
        "By hand on the PC with `npm run dev`: a real terminal `claude` session moves the pet through thinking, running, waiting (a permission prompt), waving and idle, and the tray lists the folder."
      ],
      "done_when": "the spec passes and npm run e2e has no new failures; by hand a real terminal session moves the pet through every row",
      "verify": ["npm test", "xvfb-run -a npx playwright test --project=fake e2e/claude-code-sessions.spec.ts", "xvfb-run -a npm run e2e"],
      "commit": "M2.8-3.5: Claude Code sessions smoke test"
    }
  ]
}
```

</details>
