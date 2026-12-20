# Plan: Milestone 2.8, bullet 1 (the hooks listener)

Checklist and ticks: `docs/milestones/milestone-2.8.md`, bullet 1. The design (listener, security, mapping, install) is in that file's "Design" section; read "Security of the listener" before 1.3 and 1.4.

The first part of "the pet follows your Claude Code sessions": a small HTTP listener in main, on `127.0.0.1` only, that takes the http hooks Claude Code POSTs, checks each request (token, no `Origin`, `POST /hook`, JSON, 64 KB cap, not from Promptling itself), keeps only the event name, session id, cwd, notification type and error, and hands that to a callback. Nothing writes to `~/.claude/settings.json` yet (bullet 2) and the pet does not react yet (bullet 3): this bullet only makes the listener safe and testable. It reuses the settings-helper pattern (`petSettings`, `uiSettings`), the `bridge.log` line style (`logMcp`) and the e2e pattern of calling an exported main function (`tools-menu.spec.ts`). Branch: **`m2.8-hooks`** (one branch for all of M2.8, like `m2.7-visuals`), made from `claude/project-thread-mqa2p0` at `2ee9c60`.

**Done when** with `hooks: { enabled: true, port, token }` in `settings.json` Promptling listens on `127.0.0.1:<port>`; a `POST /hook` with the right `X-Promptling-Token` and a JSON hook body gets `204` at once and reaches main's callback as `{ event, session, cwd, ... }` with the prompt and tool input dropped; a wrong or missing token, an `Origin` header, another path or method, a non-JSON content type or a body over 64 KB is refused and changes nothing; `X-Promptling-Self: 1` is answered `204` and dropped; a busy port is logged once to `bridge.log`; turning `hooks.enabled` off stops it, a new port restarts it, quitting frees the port; nothing from a body is ever logged; and `e2e/hooks-listener.spec.ts` passes.

## What is there today (`2ee9c60`, read for this plan)

- `src/main/settings.ts`: `Settings` L6-15 (every newer key is `unknown`, read through a helper), `petSettings()` L27-33, `uiSettings()` L36-39, `isPlain` L65. Tests in `src/main/settings.test.ts` (import L3, ui tests L34-43). `settings.ts` imports `electron`'s `app`, but only `loadSettings`/`saveSettings` use it, so the helpers load under `node --test`.
- `src/main/main.ts`: imports L13 (settings); `logMcp()` L226-232 writes `<iso> mcp <message>` to `bridge.log` (one line, 300 chars); `mood` L424 (bullet 3 hooks into it, not this bullet); `app.whenReady()` L691-818 (`createTray` L788-810, then `readClaudeAiList` L812); `before-quit` L823-835 disposes the approval pipe at L833. Exports e2e calls today: `mcpStatus`, `onHotkey`, `reloadConnectors`, `setTool`, ...
- No HTTP server anywhere in `src/` yet (the approval server is a named pipe, `src/main/approvals.ts`).
- Hand-written fixture precedent: `src/main/fixtures/stream/*.jsonl`, read by `claudeBridge.test.ts` L495-497 from the `src` path with a NOTE to swap them for recordings.
- Pet state: `createMood` in `petState.ts`; nothing in e2e can read the pet's row from main (no export). Mapping hook events to pet rows is bullet 3 (M2.8-3.1, 3.2), so 1.5 checks the callback through an exported `hookStatus()` instead (decision 5).
- `package.json` L10: the `test` script lists every `*.test.js` by name; new test files must be added there.
- Runtime: Electron 45 (Node 22), so `server.closeAllConnections()` and `crypto.timingSafeEqual` are available.

## Decisions (suggested defaults; change before 1.2 starts)

1. **1.1 is by hand and deferred.** It needs Windows, the VS Code extension and a Pro login. 1.2 to 1.5 do not wait for it: 1.3's tests use hand-written bodies in the documented shapes (`src/main/fixtures/hooks/*.json`, marked as hand-written), swapped for recorded ones once 1.1 is done. If 1.1 then finds error noise in the terminal (Risks, "Error noise"), the fallback is chosen before bullet 2, not bullet 1: the listener is needed either way.
2. **The request check is split in two** so the listener can answer before reading the body: `checkHookRequest(req, token)` looks only at method, path and headers and returns `'accept'`, `'self'` or an error status; `parseHookBody(body)` reads the JSON. `parseHookRequest({ method, url, headers, body }, token)` (the name in the milestone doc) is the two together and is what the unit tests use.
3. **Status codes.** `Origin` present or wrong/missing token: `403`; not `POST`: `405`; path not exactly `/hook`: `404`; content type not `application/json` (parameters like `; charset=utf-8` allowed): `415`; `Content-Length` over 64 KB: `413`; self request: `204`, dropped. A chunked body that passes 64 KB while being read is cut off and dropped (the `204` is already sent). Every answer is sent before the body is read.
4. **The listener runs only with a token.** `hooks.enabled: true` with no valid `hooks.token` keeps it off (bullet 2 makes the token). A missing token must never mean "accept anything".
5. **1.5 checks the callback, not the pet.** The pet's reaction needs bullet 3's mapping. For now main's callback only counts events and keeps the last `{ event, session }`, exposed as `hookStatus()` (with the listener's state and port) for the e2e spec. Bullet 3 replaces the callback body with `createOutside`; `hookStatus()` stays.
6. **The tray line for a busy port comes with bullet 2.** "Reported to the tray" needs the "Follow Claude Code sessions" item, which is M2.8-2.3. Bullet 1 keeps the state (`busy`) in `hookStatus()` and calls `refreshTray()` on a change so 2.3 only has to read it.
7. **Fields kept:** `event` (one of the 9 installed events), `session` (`[A-Za-z0-9_-]{1,128}`), `cwd` (a string up to 1024 chars, else left out), `notification` (`notification_type`, `[a-z_]{1,64}`), `error` (StopFailure's `error`, same pattern). Everything else (`prompt`, `tool_input`, `last_assistant_message`, `transcript_path`, ...) is never copied. Any other `hook_event_name` (e.g. `SessionStart`, which we don't install) gives `null`.
8. **The listener module is Electron-free** (`node:http` only), so its unit test starts it on a real loopback port. Main only wires it.

## Spike results (M2.8-1.1)

_Not run yet: by hand on Windows with the Pro login. Fill in here._

- (a) events from a terminal `claude` and from the VS Code extension: _
- (b) with the listener stopped, what the terminal shows: _
- (c) `Notification` `permission_prompt` arrives on a permission prompt: _
- (d) `--setting-sources ""` still skips user hooks (Claude Code version: _): _
- Content-Type and any extra headers Claude Code sends: _
- Recorded bodies saved over `src/main/fixtures/hooks/*.json` (prompt text and tool input replaced by placeholders): _

## Tasks

- [ ] **M2.8-1.1 Windows spike (by hand, Pro login; deferred to the PC).** Add the http hook from the milestone doc to a test copy of `settings.json` (a throwaway `CLAUDE_CONFIG_DIR`) with a throwaway Node server, and check: (a) the events arrive from a terminal `claude` and from the VS Code extension; (b) with the server stopped, the terminal shows no error line, or note what it shows; (c) the `Notification` `permission_prompt` event arrives when a permission prompt shows; (d) `--setting-sources ""` still skips user hooks with your Claude Code version. Write the results under "Spike results" above and, if the shapes differ, replace the hand-written fixtures in `src/main/fixtures/hooks/` with recorded ones (prompt and tool input replaced by placeholders) and re-run `npm test`. Not run by a worker.
  _Done when:_ all four are answered here. If (b) shows an error line on every event, choose a fallback from Risks before bullet 2.
- [ ] **M2.8-1.2 Hook settings.** `hooks?: unknown` in `Settings` and `hookSettings(s)` returning `{ enabled: boolean; port: number; token: string | undefined }` in `src/main/settings.ts`: enabled only for a real `true`, port an integer 1024 to 65535 else `DEFAULT_HOOK_PORT` (47811), token only a 64-char hex string. Unit tests in `settings.test.ts`.
  _Done when:_ missing, typo, string, `null`, non-object and out-of-range values fall back to the defaults (off, 47811, no token), and a valid object is kept.
- [ ] **M2.8-1.3 Parse a hook request.** Electron-free `src/main/hookEvent.ts`: `HOOK_EVENTS`, `MAX_HOOK_BODY`, `checkHookRequest()`, `parseHookBody()` and `parseHookRequest({ method, url, headers, body }, token)` returning `{ event, session, cwd?, notification?, error? }` or `null` (decisions 2, 3, 7), with a timing-safe token compare and the self drop. Hand-written fixture bodies in `src/main/fixtures/hooks/` (decision 1). `hookEvent.test.ts` added to the `test` script.
  _Done when:_ tests cover a good `PreToolUse`, a wrong and a missing token, an `Origin` header, a self request, a 100 KB body, a non-JSON body, a wrong content type, method and path, an unknown event, and that the prompt of a `UserPromptSubmit` is not in the result.
- [ ] **M2.8-1.4 Listener in main.** Electron-free `src/main/hookListener.ts`: `createHookListener({ onEvent, onStatus })` with `apply({ enabled, port, token })`, `status()` and `close()`; binds `127.0.0.1` only, answers at once, passes parsed events to `onEvent`, stops when disabled or without a token, restarts on a new port, reports `busy` on `EADDRINUSE`, never logs. `hookListener.test.ts` on a real loopback port. In `main.ts`: start it from `hookSettings(loadSettings())` at startup, export `applyHookSettings()` and `hookStatus()`, log a busy port once to `bridge.log` (`hooks` line, never a body), close it on quit.
  _Done when:_ the unit test shows a request with the right token reaching the callback, a wrong token getting `403`, a busy port giving `busy`, a port change moving it and `close()` freeing the port; by hand on the PC a `curl` with the right token gets `204` and quitting frees the port.
- [ ] **M2.8-1.5 Smoke test.** `e2e/hooks-listener.spec.ts` (FakeBridge, no real Claude): launch with `hooks.enabled`, a free test port and a test token in `settings.json`, POST the `UserPromptSubmit` fixture and check `hookStatus()` counts it with the right event and session and without the prompt; a request with no token, a wrong token, an `Origin` header or `GET` is refused and changes nothing; a self request gets `204` and changes nothing; `applyHookSettings()` after turning it off stops the listener and back on starts it; closing the app frees the port.
  _Done when:_ the spec passes (`npm run e2e` has no new failures).

**Out of scope:** writing or reading `~/.claude/settings.json`, making the token, the consent dialog and the tray checkbox (bullet 2); mapping events to pet rows, `createOutside`, the `PROMPTLING_SELF` env in `claudeBridge.ts` and the session-id / workspace backstop (bullet 3); bell alerts (bullet 4); a tray line for the busy port (M2.8-2.3); a settings UI for `hooks.port`; any new IPC channel or preload change; CORS handling of any kind (the listener never answers a preflight with allow headers).

**Open questions:**
1. Spike 1.1 can't run in the cloud. Default: workers do 1.2 to 1.5 on the hand-written fixtures; you run 1.1 on the PC before bullet 2 and swap the fixtures if the shapes differ.
2. Should the listener also require `Host: 127.0.0.1:<port>` (an extra guard against DNS rebinding)? Default: no for now (the token and the `Origin` check already block browsers, and 1.1 hasn't confirmed the exact Host header); revisit after 1.1.
3. Decision 6: the busy-port tray line waits for M2.8-2.3. Default: yes.
4. The milestone doc's bullets 2 to 4 still name their own branches (`m2.8-2-install-hooks`, ...). Default: change them to `m2.8-hooks` when each bullet is planned; this plan only changed bullet 1's line.
5. `Content-Type` with parameters (`application/json; charset=utf-8`) is accepted. Default: yes; 1.1 records what Claude Code actually sends.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-1: the hooks listener",
  "branch": "m2.8-hooks",
  "base": "claude/project-thread-mqa2p0",
  "based_on_commit": "2ee9c60",
  "note": "One branch for all of M2.8. Task M2.8-1.1 is manual (Windows, Pro login): the main session skips it and runs workers for 1.2, 1.3, 1.4, 1.5 in order. On the Linux cloud `npm test` has about 5 and `npm run e2e` about 11 baseline failures caused by the Windows-only e2e/fixtures/fake-claude.cmd; check the task's own test file in isolation (the verify commands name it) and that the total failure count did not grow. Run e2e under `xvfb-run -a`. Security rules for every task: bind 127.0.0.1 only, never log or store a request body or header value, never echo request data in a response.",
  "tasks": [
    {
      "id": "M2.8-1.1",
      "title": "Windows spike (by hand, Pro login)",
      "manual": true,
      "type": "test",
      "area": "docs",
      "size": "S",
      "risk": "low",
      "wave": 0,
      "depends_on": [],
      "files": [
        { "path": "docs/milestones/m2.8/bullet-1-hooks-listener.md", "action": "edit", "anchor": "## Spike results (M2.8-1.1)", "lines": "", "why": "write the four answers and the headers Claude Code sends" },
        { "path": "src/main/fixtures/hooks/", "action": "edit", "anchor": "*.json", "lines": "", "why": "replace the hand-written bodies with recorded ones if the shapes differ (prompt and tool input as placeholders)" }
      ],
      "read_first": ["docs/milestones/milestone-2.8.md (Checked on 2026-12-18, Design, Risks)"],
      "steps": [
        "By hand on Windows, not by a worker. Use a throwaway CLAUDE_CONFIG_DIR holding a settings.json with the http hook from the milestone doc for the 9 events, and a throwaway Node server on 127.0.0.1:47811 that prints method, headers (names only plus Content-Type) and the body's keys.",
        "(a) run claude in a terminal and in the VS Code extension, send a prompt that runs a tool; (b) stop the server and repeat, note what the terminal shows; (c) trigger a permission prompt; (d) run claude -p with --setting-sources \"\" and check nothing arrives.",
        "Write the results under Spike results; replace src/main/fixtures/hooks/*.json with recorded bodies if they differ; npm test."
      ],
      "done_when": "all four questions are answered in the plan file",
      "verify": ["npm test"],
      "commit": "M2.8-1.1: Windows hooks spike results"
    },
    {
      "id": "M2.8-1.2",
      "title": "Hook settings",
      "type": "feature",
      "area": "settings",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/settings.ts", "action": "edit", "anchor": "interface Settings; uiSettings()", "lines": "L6-15, L36-39", "why": "add hooks?: unknown, DEFAULT_HOOK_PORT, HookSettings type and hookSettings() after uiSettings, same fallback style" },
        { "path": "src/main/settings.test.ts", "action": "edit", "anchor": "import from './settings'; test('a bad ui.compact or ui falls back to compact')", "lines": "L3, L40-43", "why": "import hookSettings and DEFAULT_HOOK_PORT; add tests after the ui tests" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-1-hooks-listener.md", "src/main/settings.ts"],
      "steps": [
        "Settings: add `hooks?: unknown; // { enabled, port, token }, read through hookSettings; save the whole object (bullet 2 writes it)`.",
        "Export `DEFAULT_HOOK_PORT = 47811` and `type HookSettings = { enabled: boolean; port: number; token: string | undefined }`.",
        "Export `hookSettings(s: Settings): HookSettings` after uiSettings: h = isPlain(s.hooks) ? s.hooks : {} (isPlain is declared at L65, after uiSettings; move the const above or inline the check); enabled: h.enabled === true; port: Number.isInteger(h.port) && h.port >= 1024 && h.port <= 65535 ? h.port : DEFAULT_HOOK_PORT; token: typeof h.token === 'string' && /^[0-9a-f]{64}$/i.test(h.token) ? h.token : undefined. Comment: the file is hand-editable; off unless a real true; a token is never invented here.",
        "Tests: nothing set gives { enabled: false, port: 47811, token: undefined }; a valid object is kept; enabled 'true', 1, null stay off; port '47811', 80, 1023, 65536, 47811.5, NaN, null give 47811, and 1024 and 65535 are kept; token too short, 65 chars, non-hex, a number give undefined; hooks as true, 'x', null, [] give the defaults.",
        "npm run build && node --test dist/main/settings.test.js; then npm test and compare the failure count with the baseline."
      ],
      "done_when": "missing, typo, string, null, non-object and out-of-range values fall back to off / 47811 / no token, and a valid object is kept",
      "verify": ["npm run build && node --test dist/main/settings.test.js", "npm test"],
      "commit": "M2.8-1.2: hook settings"
    },
    {
      "id": "M2.8-1.3",
      "title": "Parse a hook request",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "this is the listener's only gate: a missed check lets any local page or process drive the pet (no other powers), and a copied field could leak the prompt",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/hookEvent.ts", "action": "create", "anchor": "HOOK_EVENTS, MAX_HOOK_BODY, HookEvent, HookRequest, checkHookRequest(), parseHookBody(), parseHookRequest()", "lines": "", "why": "Electron-free request checks and body parsing" },
        { "path": "src/main/hookEvent.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test for every check" },
        { "path": "src/main/fixtures/hooks/user-prompt-submit.json", "action": "create", "anchor": "", "lines": "", "why": "hand-written body: session_id, transcript_path, cwd, hook_event_name, permission_mode, prompt" },
        { "path": "src/main/fixtures/hooks/pre-tool-use.json", "action": "create", "anchor": "", "lines": "", "why": "hand-written body with tool_name, tool_input, tool_use_id" },
        { "path": "src/main/fixtures/hooks/notification-permission.json", "action": "create", "anchor": "", "lines": "", "why": "hand-written Notification with notification_type permission_prompt and a message" },
        { "path": "src/main/fixtures/hooks/stop-failure.json", "action": "create", "anchor": "", "lines": "", "why": "hand-written StopFailure with error and last_assistant_message" },
        { "path": "src/main/fixtures/hooks/session-start.json", "action": "create", "anchor": "", "lines": "", "why": "an event we don't install, must give null" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/hookEvent.test.js after dist/main/toolsMenu.test.js" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-1-hooks-listener.md (Decisions 2, 3, 7)", "docs/milestones/milestone-2.8.md (Checked on 2026-12-18; Security of the listener)", "src/main/claudeBridge.test.ts L495-497 (hand-written fixture note)"],
      "steps": [
        "Fixtures: write the five JSON bodies from the documented shapes (milestone doc, 'Input fields' row): every one has session_id (a UUID), transcript_path, cwd, hook_event_name, prompt_id, permission_mode. Use obvious placeholders such as \"prompt\": \"SECRET PROMPT TEXT\" and \"tool_input\": { \"command\": \"SECRET TOOL INPUT\" } so tests can assert they are dropped. Add a top-of-test comment: NOTE hand-written in the documented shapes; replace with bodies recorded in M2.8-1.1.",
        "hookEvent.ts (imports node:crypto only): export const HOOK_EVENTS = ['UserPromptSubmit','PreToolUse','PostToolUse','PostToolUseFailure','Notification','Stop','StopFailure','Interrupt','SessionEnd'] as const; type HookEventName; export const MAX_HOOK_BODY = 64 * 1024; export type HookEvent = { event: HookEventName; session: string; cwd?: string; notification?: string; error?: string }; export type HookRequest = { method?: string; url?: string; headers: Record<string, string | string[] | undefined> } (Node's IncomingHttpHeaders fits: lower-case names).",
        "checkHookRequest(req, token: string | undefined): 'accept' | 'self' | 403 | 404 | 405 | 413 | 415, in this order: headers.origin !== undefined -> 403; method !== 'POST' -> 405; url !== '/hook' -> 404 (exact, no query); token missing, header not a single string, or not equal -> 403; content-type's media type (before ';', trimmed, lower-cased) !== 'application/json' -> 415; content-length present and Number(...) > MAX_HOOK_BODY -> 413; x-promptling-self === '1' -> 'self'; else 'accept'.",
        "Token compare: Buffer.from(header), Buffer.from(token); different lengths -> false; else crypto.timingSafeEqual. Never put either value in an error or return value.",
        "parseHookBody(body: string): HookEvent | null: null if Buffer.byteLength(body) > MAX_HOOK_BODY; JSON.parse in try/catch; must be a plain object; hook_event_name must be in HOOK_EVENTS; session_id must match /^[A-Za-z0-9_-]{1,128}$/; build a NEW object with only event, session, cwd (string, length <= 1024), notification (notification_type matching /^[a-z_]{1,64}$/), error (error matching the same). Omit a field rather than set it undefined.",
        "parseHookRequest(req: HookRequest & { body: string }, token): HookEvent | null = checkHookRequest(req, token) === 'accept' ? parseHookBody(req.body) : null.",
        "Tests (headers object built by a helper with good defaults): good PreToolUse gives exactly { event, session, cwd } (deepEqual, so no tool_input); UserPromptSubmit result and JSON.stringify of it contain no 'SECRET'; Notification keeps notification 'permission_prompt'; StopFailure keeps error and drops last_assistant_message; wrong token, missing token, token as an array, token undefined in settings -> 403 and parse null; origin header (even 'null') -> 403; x-promptling-self '1' -> 'self' and parse null, '' -> accept; GET -> 405; /hook?x=1 and /other -> 404; text/plain -> 415; application/json; charset=utf-8 -> accept; content-length 102400 -> 413; a 100 KB body string -> null; 'not json', '[]', 'null' -> null; SessionStart fixture and a made-up event -> null; bad session_id ('../x', '', 200 chars, a number) -> null.",
        "package.json test script: add dist/main/hookEvent.test.js after dist/main/toolsMenu.test.js.",
        "npm run build && node --test dist/main/hookEvent.test.js; then npm test and compare the failure count with the baseline."
      ],
      "done_when": "tests cover a good PreToolUse, a wrong and a missing token, an Origin header, a self request, a 100 KB body, a non-JSON body, wrong content type / method / path, an unknown event, and the prompt never in the result",
      "verify": ["npm run build && node --test dist/main/hookEvent.test.js", "npm test"],
      "commit": "M2.8-1.3: parse and check a hook request"
    },
    {
      "id": "M2.8-1.4",
      "title": "Listener in main",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "opens a local TCP port; must bind 127.0.0.1 only, never log bodies, and free the port on quit",
      "wave": 2,
      "depends_on": ["M2.8-1.2", "M2.8-1.3"],
      "files": [
        { "path": "src/main/hookListener.ts", "action": "create", "anchor": "createHookListener(), HookListenerStatus", "lines": "", "why": "Electron-free node:http server on 127.0.0.1 using checkHookRequest / parseHookBody" },
        { "path": "src/main/hookListener.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test against a real loopback port" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "imports (settings L13); logMcp() L226-232; app.whenReady() createTray L788-810; app.on('before-quit') L823-835", "lines": "L13, L226-232, L788-818, L833", "why": "create the listener, export applyHookSettings() and hookStatus(), log a busy port once, start at launch, close on quit" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/hookListener.test.js after dist/main/hookEvent.test.js" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-1-hooks-listener.md (Decisions 3-6, 8)", "src/main/hookEvent.ts", "src/main/settings.ts hookSettings()", "src/main/main.ts L220-240, L686-845"],
      "steps": [
        "hookListener.ts (imports node:http and ./hookEvent only): export type HookListenerStatus = { state: 'off' | 'listening' | 'busy' | 'failed'; port?: number; code?: string }. export function createHookListener(o: { onEvent: (e: HookEvent) => void; onStatus?: (s: HookListenerStatus) => void }) returning { apply(s: { enabled: boolean; port: number; token: string | undefined }): Promise<HookListenerStatus>; status(): HookListenerStatus; close(): Promise<void> }.",
        "apply: serialize calls on one promise chain. Off when !enabled or !token: close the server, state 'off'. Same port and running: just swap the token (no restart). Otherwise close the old server, then http.createServer(handler) with headersTimeout 5000 and requestTimeout 5000, listen(port, '127.0.0.1'). On 'listening': state 'listening', port = server.address().port (so port 0 works in tests). On 'error': state 'busy' with code 'EADDRINUSE', else 'failed' with err.code; no throw. Call onStatus only when the state or port changes.",
        "handler: verdict = checkHookRequest(req, token). If a number: res.writeHead(verdict).end(); req.resume(); return. Else res.writeHead(204).end() FIRST. Then read the body: collect chunks while total <= MAX_HOOK_BODY; past that, drop the chunks, req.destroy() and stop. On 'end', for 'accept' only: e = parseHookBody(text); if e, call o.onEvent(e) inside try/catch (a throwing callback must not crash main). 'self' only drains. Never console.log anything from req.",
        "close(): server.close() and server.closeAllConnections() so the port is free at once; state 'off'.",
        "hookListener.test.ts: helper post(port, { method, path, headers, body }) with node:http.request resolving { status }; a const TOKEN of 64 hex chars; free ports via net.createServer().listen(0, '127.0.0.1') then close. Tests: right token -> 204 and onEvent gets { event: 'PreToolUse', session, cwd } (poll a few ms, the 204 comes before the body is parsed); wrong token -> 403, no event; Origin -> 403; self -> 204, no event; status().port is bound on 127.0.0.1 (server only accepts loopback; check the state and port); apply enabled false -> 'off' and a request is refused (ECONNREFUSED); enabled with token undefined -> 'off'; apply with another port -> old port refused, new port answers; a port already held by another server -> 'busy' with code EADDRINUSE and onStatus called once; close() -> a new server can listen on the same port; a throwing onEvent leaves the listener answering.",
        "main.ts: import { createHookListener, type HookListenerStatus } from './hookListener' and hookSettings from './settings'. Add logHooks(message) next to logMcp, same shape with tag 'hooks' (fixed messages only, never request data). const hookListener = createHookListener({ onEvent, onStatus }); let hookSeen = { received: 0, last: undefined as { event: string; session: string } | undefined }. onEvent: received++ and last = { event, session } (comment: bullet 3 replaces this with createOutside). onStatus: when state is busy or failed and `${port} ${code}` differs from the last logged, logHooks(`port ${port} is in use (EADDRINUSE): change hooks.port` or `could not listen on port ${port} (${code})`); refreshTray() (the tray line itself is M2.8-2.3).",
        "main.ts exports: export function applyHookSettings(): Promise<HookListenerStatus> { return hookListener.apply(hookSettings(loadSettings())); } and export function hookStatus() returning { ...hookListener.status(), received, last }. In whenReady after createTray: void applyHookSettings(). In before-quit next to approvalPipe.dispose(): void hookListener.close().",
        "package.json test script: add dist/main/hookListener.test.js after dist/main/hookEvent.test.js.",
        "npm run build && node --test dist/main/hookListener.test.js; npm test and compare the failure count with the baseline. By hand on the PC later: settings.json hooks { enabled: true, port: 47811, token }, npm run dev, curl -i -X POST http://127.0.0.1:47811/hook -H 'Content-Type: application/json' -H 'X-Promptling-Token: <token>' -d @src/main/fixtures/hooks/pre-tool-use.json gives 204; a wrong token gives 403; after quitting, the port is free."
      ],
      "done_when": "the unit test shows the right token reaching the callback, a wrong token getting 403, a busy port giving busy, a port change moving the listener and close() freeing the port; main starts it from settings, closes it on quit and logs a busy port once",
      "verify": ["npm run build && node --test dist/main/hookListener.test.js", "npm test"],
      "commit": "M2.8-1.4: hooks listener in main"
    },
    {
      "id": "M2.8-1.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.8-1.4"],
      "files": [
        { "path": "e2e/hooks-listener.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "launch with hooks on, POST from the test, check hookStatus() through an exported main function" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-1-hooks-listener.md (Decision 5)", "e2e/tools-menu.spec.ts L1-60 (call() helper, launch, profile)", "e2e/pet.spec.ts L13-16 (launch with settings and PROMPTLING_BRIDGE=fake)", "src/main/main.ts hookStatus(), applyHookSettings()"],
      "steps": [
        "Serial describe. beforeAll: pick a free port (net server listen 0 on 127.0.0.1, read the port, close); TOKEN = 64 hex chars; profile = mkdtemp; write settings.json { ui: { compact: false }, hooks: { enabled: true, port, token: TOKEN } }; _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } }); page = firstWindow. afterAll: close the app (if still open) and remove the profile.",
        "Helpers: call(fn, ...args) exactly as tools-menu.spec.ts L28 with MAIN = path.resolve('dist/main/main.js'); post({ method = 'POST', path = '/hook', headers, body }) with node:http.request to 127.0.0.1:port resolving the status code (not fetch: it may add headers); body = the text of src/main/fixtures/hooks/user-prompt-submit.json; good headers = { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN }.",
        "Test 1: expect.poll(() => call('hookStatus')) reaches state 'listening' and the port.",
        "Test 2: a good POST gets 204; poll hookStatus().received to 1 and last to { event: 'UserPromptSubmit', session: <the fixture's session_id> }; JSON.stringify(await call('hookStatus')) has no 'SECRET'; bridge.log in the profile, if it exists, has no 'SECRET'.",
        "Test 3: no token -> 403, wrong token -> 403, good token plus Origin: http://example.com -> 403, GET -> 405; received still 1.",
        "Test 4: good headers plus X-Promptling-Self: 1 -> 204; wait ~300 ms; received still 1.",
        "Test 5: rewrite settings.json with hooks.enabled false, call('applyHookSettings') -> state 'off', a POST fails with ECONNREFUSED; set enabled true again, applyHookSettings -> 'listening', a good POST gets 204 and received is 2.",
        "Test 6 (last): await app.close(); a net server can listen on 127.0.0.1:port (the port is free), then close it.",
        "npm run build && xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts; then xvfb-run -a npm run e2e and check the failure count did not grow over the baseline."
      ],
      "done_when": "e2e/hooks-listener.spec.ts passes and npm run e2e has no new failures",
      "verify": ["npm test", "npm run build && xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts", "xvfb-run -a npm run e2e"],
      "commit": "M2.8-1.5: hooks listener smoke test"
    }
  ]
}
```

</details>
