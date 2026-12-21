# Plan: Milestone 2.8, bullet 2 (install and remove the hooks)

Checklist and ticks: `docs/milestones/milestone-2.8.md`, bullet 2. The design is in that file's "Design" section: read "Installing into `~/.claude/settings.json` safely" and "Tray" before any task, and Risks ("Your settings block it", "Port clash").

## Bullet 2: install and remove the hooks

Bullet 1 made the listener; this bullet writes Promptling's http hooks into Claude Code's user `settings.json` (`%CLAUDE_CONFIG_DIR%\settings.json`, else `%USERPROFILE%\.claude\settings.json`) and takes them out again, touching nothing else in that file. It reuses `hookSettings()` and `applyHookSettings()` from bullet 1, `HOOK_EVENTS` from `hookEvent.ts`, the temp-file-then-rename write of `saveSettings()`, the tray checkbox pattern of "Hide pet", `notify()` balloons, `logHooks()`, and the e2e pattern of calling an exported main function. Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** turning on "Follow Claude Code sessions" in the tray shows a consent dialog, and accepting it makes a token, adds exactly one Promptling http hook for each of the 9 events to Claude Code's `settings.json` (one backup made first), saves `hooks.enabled` and starts the listener; turning it off removes exactly what was added and leaves the file equal to what it was before; a file that doesn't parse as a JSON object is never changed (balloon, setting stays off); a busy port shows a line in the tray; at startup missing or stale entries come back; `Promptling.exe --remove-hooks` removes them with the app closed or running; and `e2e/install-hooks.spec.ts` passes without ever touching the real `~/.claude`.

- [ ] **M2.8-2.1 Merge functions.** Electron-free `src/main/claudeHooks.ts`: `promptlingHook(port, token)`, `isPromptlingHook()`, `withPromptlingHooks(json, port, token)`, `withoutPromptlingHooks(json)` and `hasPromptlingHooks(json, port, token)`, pure, with the rules from "Installing" and decisions 1 to 4 below. `claudeHooks.test.ts` added to the `test` script.
  _Done when:_ tests cover an empty object, a file with your own hooks on the same events (kept, order unchanged), an old Promptling entry with another port (replaced), a remove that leaves your hooks alone, a remove-after-add that gives back the original object, and a `hooks` value that is not an object (refused).
- [ ] **M2.8-2.2 Safe file write.** In `claudeHooks.ts`: `claudeConfigDir(env, home)`, `readClaudeSettings(dir)`, and `installHooks(dir, port, token)` / `removeHooks(dir)` that read, merge, re-read just before writing, make the one-time `settings.json.promptling-backup`, write a temp file in the same folder and rename it over the original (decisions 5 to 7). Tests use a temp folder only.
  _Done when:_ a broken file is left byte-for-byte unchanged, the backup is written once only, nothing is written when the hooks are already right, and add-then-remove gives back the original bytes.
- [ ] **M2.8-2.3 Tray toggle with consent.** "Follow Claude Code sessions" checkbox in `tray.ts` (plus a disabled line when the port is busy, from bullet 1 decision 6). In `main.ts`, exported `setFollowSessions(on)` (no dialog, used by e2e) and the tray's `toggleFollowSessions()` (consent dialog first): on makes a token if there is none, writes the hooks, saves `hooks`, starts the listener; off removes the hooks, saves off and stops it. A failed write shows a balloon and leaves the setting off. `consentText()` and `newHookToken()` in `claudeHooks.ts`, `hookStatusLine()` in `hookListener.ts`, unit tested.
  _Done when:_ unit tests pass for the dialog text (all 9 events and the URL, never the token), the token and the tray line; by hand on the PC, on then off leaves `~/.claude/settings.json` equal to `settings.json.promptling-backup`.
- [ ] **M2.8-2.4 Repair and `--remove-hooks`.** Exported `repairHooks()` runs at startup with the setting on and puts missing or stale entries back (no write when they are right). `--remove-hooks` removes them and exits without opening a window; if Promptling is running, the second instance hands off through `requestSingleInstanceLock({ removeHooks: true })` and the first turns the setting off. `e2e/hooks-listener.spec.ts` gets a temp `CLAUDE_CONFIG_DIR`. One line added to M3-1.2 so the uninstaller runs it.
  _Done when:_ deleting our entries by hand and restarting brings them back; `--remove-hooks` removes them with the app closed and with it running; `hooks-listener.spec.ts` still passes and never touches the real `~/.claude`.
- [ ] **M2.8-2.5 Smoke test.** `e2e/install-hooks.spec.ts` with `CLAUDE_CONFIG_DIR` set to a temp folder holding a `settings.json` with unrelated keys and hooks: turn it on through `setFollowSessions(true)` (no dialog), check our entries, the unrelated hooks and the backup; turn it off and check the file equals the original bytes; a broken file is left alone; repair puts deleted entries back; `--remove-hooks` works with the app running and with it closed.
  _Done when:_ the spec passes (`npm run e2e` has no new failures) and the real `~/.claude/settings.json` is unchanged by the run.

**Out of scope:** mapping events to pet rows, `createOutside`, `PROMPTLING_SELF` in `claudeBridge.ts`, the backstop filter and the per-session tray lines (bullet 3); `docs/claude-code-sessions.md` and the README line (M2.8-3.4); bell alerts (bullet 4); a settings UI for `hooks.port`; adding our URL to `allowedHttpHookUrls` or touching `disableAllHooks`; any IPC channel or preload change; replacing the two existing `process.env.CLAUDE_CONFIG_DIR || ...` lines in `main.ts` (L32, L190) with the new helper; the bullet 1 reviewer's optional items (an error handler after `listen`, a chunked over-64 KB test, applying hook settings before `createTray`); remove-on-quit (spike 1.1 found no error noise).

**Open questions:** see the end of this file.

---

## What is there today (`23e2706`, read for this plan)

- `src/main/settings.ts`: `hooks?: unknown` in `Settings` L14; `DEFAULT_HOOK_PORT` L42, `HookSettings` L43, `hookSettings()` L47-54 (token only a 64-char hex string, never invented); `isPlain` L80 is not exported; `saveSettings()` L151-160 merges shallowly (save the whole `hooks` object) and already does temp-file-then-rename.
- `src/main/hookEvent.ts`: `HOOK_EVENTS` L6-16 (the 9 events we install), Electron-free.
- `src/main/hookListener.ts`: `HookListenerStatus` L6 (`off | listening | busy | failed`, `port`, `code`), `createHookListener()` L9-129.
- `src/main/main.ts`: imports L13 (settings), L22 (hookListener), L23 (tray: `createTray, destroyTray, notify, refreshTray`); `migrateFromClaudePet(..., process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))` L28-33 and the same lookup in `transcriptOf` L190 (this is how main resolves the Claude Code folder today); `logHooks()` L235-241; hook listener block L243-267 (`hookListener`, `applyHookSettings()` L262-264, `hookStatus()` L265-267); `installPetFromZip` L614-638 (the `dialog.showMessageBox` + busy-flag pattern); `togglePetHidden()` L577-581 (the checkbox pattern); single-instance lock L721-725 (`app.on('second-instance', showWindow)`); `createTray({...})` L823-845; `void applyHookSettings()` L846; `before-quit` L859-872.
- **No CLI flags are parsed anywhere today** (no `process.argv` in `src/main`, no `--install-pet`). The second instance only focuses the first. `--remove-hooks` is the first flag.
- `src/main/tray.ts`: `TrayActions` L6-20; menu in `refreshTray()` L36-65 ("Hide pet" checkbox L57, "Tools and connectors" L61); `notify()` L67-69 is a no-op while there is no tray.
- `e2e/hooks-listener.spec.ts`: launches with `hooks: { enabled: true, port, token }` and **no `CLAUDE_CONFIG_DIR`** (beforeAll L44-55). Once 2.4 adds startup repair, that spec would write into the real `~/.claude/settings.json` on Windows, so 2.4 must give it a temp folder.
- `e2e/chats.spec.ts` L18 already sets `CLAUDE_CONFIG_DIR: path.join(profile, 'claude')` (the precedent).
- On Linux the `.ico` tray icon fails to load, `createTray` throws and nothing after it in `whenReady` runs (L846 onward), so Linux e2e calls `applyHookSettings()` (and, from 2.4, `repairHooks()`) itself; on Windows they run alone.
- `package.json` L10: the `test` script lists every `*.test.js` by name; `dist/main/hookListener.test.js` is the last `dist/main` entry.
- Electron 45: `app.requestSingleInstanceLock(additionalData)` and `second-instance (event, argv, cwd, additionalData: unknown)` (checked in `node_modules/electron/electron.d.ts` L840, L1723).
- `docs/milestones/milestone-3.md` M3-1.2 L15-16 (installer options, uninstaller).

## Decisions (suggested defaults; change before 2.1 starts)

1. **Our entry.** `promptlingHook(port, token)` = `{ type: 'http', url: 'http://127.0.0.1:<port>/hook', timeout: 2, headers: { 'X-Promptling-Token': <token>, 'X-Promptling-Self': '$PROMPTLING_SELF' }, allowedEnvVars: ['PROMPTLING_SELF'] }`. Each of the 9 events gets one matcher group `{ hooks: [entry] }`; `Notification` gets `{ matcher: 'permission_prompt', hooks: [entry] }`.
2. **Recognizing ours** (`isPromptlingHook`): a plain object with `type === 'http'`, `url` matching `^http://127\.0\.0\.1:\d{1,5}/hook$`, and `headers` a plain object with an own `X-Promptling-Token` key. Nothing else is ever removed or changed, in any event (including events we don't install).
3. **Merge order.** `withPromptlingHooks` = `withoutPromptlingHooks` first (drops every old Promptling hook, any port or token), then appends our group at the **end** of each of the 9 event arrays. Every other key, event, group and hook stays as it was, in order. Both functions return a new object and never mutate their input.
4. **Shapes we refuse** (return `undefined`, so nothing is written): the root not a plain object; `hooks` present but not a plain object; one of the 9 event values present but not an array. A group that is not an object, or whose `hooks` is not an array, is left exactly as it is (ours can't be inside it). Removal deletes a group only if **we** emptied its `hooks`, an event only if **we** emptied it, and the `hooks` key only if **we** emptied it. So add-then-remove gives back a file without a `hooks` key when it had none (edge: an original `"hooks": {}` comes back without the key; see Open questions).
5. **Reading.** `readClaudeSettings(dir)` returns `{ kind: 'missing' }` (ENOENT), `{ kind: 'ok', json, text, file }` (`file` is the real path: a symlinked `settings.json` is written through to its target, never replaced by a plain file), or `{ kind: 'unreadable', code }` (any read error, a parse error, an empty file, or JSON that is not a plain object). A leading UTF-8 BOM is accepted. The result never carries the file's content outside `json`/`text`, and callers never log either (the file can hold `env` secrets).
6. **Writing** (`installHooks` / `removeHooks`, both sync like `saveSettings`):
   - Missing file: `installHooks` creates the folder (`recursive`) and a file holding only our hooks; `removeHooks` does nothing.
   - Unreadable: change nothing, return `{ ok: false, reason: 'unreadable', code }`. Refused shape (decision 4): `{ ok: false, reason: 'unsupported' }`.
   - Already right (`hasPromptlingHooks` for install, no Promptling hook for remove): no write, no backup, `{ ok: true, changed: false }`. Startup repair therefore writes nothing on a normal launch.
   - Otherwise: make the backup once (`fs.copyFileSync(file, file + '.promptling-backup', fs.constants.COPYFILE_EXCL)`; an `EEXIST` is fine, any other error stops the write), **re-read** the file, and if its text changed since the first read, merge again from the new text (once; unreadable then means stop). Write `JSON.stringify(next, null, 2)` with the original's BOM, line ending (`\r\n` if the original had one) and trailing newline kept, to `settings.json.<pid>.<8 random hex>.tmp` in the same folder with flag `wx` (mode copied from the original, else `0o600`), then `renameSync` over the target. On any failure remove the temp file and return `{ ok: false, reason: 'write-failed', code }`.
7. **Results carry codes, never content**: `HooksWrite = { ok: true; changed: boolean } | { ok: false; reason: 'unreadable' | 'unsupported' | 'write-failed'; code?: string }`. Balloons and `logHooks` lines are fixed text plus the reason and code.
8. **Setting order.** On: write the hooks first; only when that worked save `hooks: { enabled: true, port, token }` (the whole object, `saveSettings` merges shallowly) and `applyHookSettings()`. A failed write saves nothing (not even a new token) and shows the balloon "Promptling could not read your Claude Code settings.json, so it did not change it" (`unreadable`/`unsupported`) or "Could not write your Claude Code settings.json" (`write-failed`). Off: remove first, then always save `enabled: false` (the token is kept for next time) and `applyHookSettings()`; a failed remove shows "Could not remove Promptling's hooks from your Claude Code settings.json; remove them by hand" (the hooks are harmless without the listener: spike 1.1).
9. **Token**: `newHookToken()` = `crypto.randomBytes(32).toString('hex')` (64 lowercase hex, passes `hookSettings`). Made only when turning on (or repairing) with no valid token.
10. **Consent dialog** (`toggleFollowSessions`, tray only): `dialog.showMessageBox` with buttons `['Turn on', 'Cancel']`, `defaultId: 0`, `cancelId: 1`, text from `consentText(port, file)`: the file it changes, the 9 events, the URL, "Claude Code will send each event to Promptling on this PC only. Promptling reads the event name, session id and folder, and drops the rest, including your prompt; nothing is stored or sent anywhere else", "A backup is kept as settings.json.promptling-backup", "Turn this off to remove them". Never the token. Cancel changes nothing. A `followBusy` flag (like `installing`) ignores a second click while the dialog is open or a write runs.
11. **Startup repair** runs right before `void applyHookSettings()` (L846, after `createTray`) because its balloon needs the tray. With the setting on it calls the same internal install as turning on (token made if missing). An unreadable file shows the balloon once and leaves the setting on.
12. **`--remove-hooks`.** At the top of the single-instance block: if `process.argv.includes('--remove-hooks')`, `removeHooks(claudeConfigDir())` runs first (sync) and logs one fixed `hooks` line, then `app.requestSingleInstanceLock({ removeHooks: true })`. Lock not taken (Promptling running): `app.quit()` as today; the first instance's `second-instance` handler sees `additionalData.removeHooks === true` (checked as a plain object with a real `true`, anything else means "show the window" as today) and calls `setFollowSessions(false)`, which finds nothing left to remove and only saves off and stops the listener. Lock taken (not running): save `hooks.enabled: false` and `app.quit()` without `whenReady` wiring, so no window, tray or pet. Exit code 0 either way (the uninstaller must not fail on this).
13. **e2e never touches the real `~/.claude`.** Every spec that has hooks on sets `CLAUDE_CONFIG_DIR` to a folder inside its temp profile, checks from inside the app that `process.env.CLAUDE_CONFIG_DIR` is that folder before calling anything, and the new spec records the real file's size and mtime (if it exists) before and checks them after.

## Open questions (suggested defaults)

1. **Apply hook settings before `createTray`** (bullet 1 reviewer item). Default: not in this bullet. Startup repair needs the tray for its balloon (`notify()` does nothing without one), so it sits next to `applyHookSettings()` after `createTray`, and the Linux e2e calls both itself. If you take the reviewer item, move `applyHookSettings()` up and leave `repairHooks()` after `createTray`.
2. **An original `"hooks": {}`** comes back without the `hooks` key after on then off. Default: accept (Claude Code treats both the same).
3. **`--remove-hooks` exit code.** Default: always 0, the result goes to `bridge.log`.
4. **Second instance removes the entries itself** before handing off (so the uninstaller's call is done when the process exits, even if the first instance is killed right after). Default: yes; the first instance only turns the setting off.
5. **Turning off when the file can't be read**: the setting still goes off and the listener stops; the balloon says to remove them by hand. Default: yes.
6. **`allowedHttpHookUrls` without our URL** silently blocks the events. Default: don't edit it; M2.8-3.4's doc says so.
7. **`claudeConfigDir()` in `main.ts` L32 and L190.** Default: leave those two lines alone now (a later refactor can switch them).
8. **BOM and CRLF** are kept on write. Default: yes (Notepad can save with a BOM).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-2: install and remove the hooks in ~/.claude/settings.json",
  "branch": "m2.8-hooks",
  "base": "claude/project-thread-mqa2p0",
  "based_on_commit": "23e2706",
  "note": "One branch for all of M2.8; bullet 1 is done on it. Run workers for 2.1 to 2.5 in order, one at a time. On the Linux cloud `npm test` has 5 and `npm run e2e` 14 baseline failures (Windows-only e2e/fixtures/fake-claude.cmd; tray.ico fails to load so createTray throws and nothing after it in whenReady runs). Check the task's own test file in isolation (the verify commands name it) and that the total failure count did not grow. Run e2e under `xvfb-run -a`. Safety rules for every task: only ever change Promptling-tagged http hooks (decision 2); never change a file that does not parse as a JSON object; never log, return or show the contents of Claude Code's settings.json or the token; unit tests only use temp folders; e2e always sets CLAUDE_CONFIG_DIR to a temp folder and never touches the real ~/.claude.",
  "tasks": [
    {
      "id": "M2.8-2.1",
      "title": "Merge functions",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "a wrong merge would change or drop the user's own Claude Code hooks once 2.2 writes it",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/claudeHooks.ts", "action": "create", "anchor": "HookGroup, promptlingHook(), isPromptlingHook(), withPromptlingHooks(), withoutPromptlingHooks(), hasPromptlingHooks()", "lines": "", "why": "Electron-free, pure merge rules" },
        { "path": "src/main/claudeHooks.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test for every merge rule" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/claudeHooks.test.js after dist/main/hookListener.test.js" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-2-install-hooks.md (Decisions 1-4)", "docs/milestones/milestone-2.8.md (Installing into ~/.claude/settings.json safely)", "src/main/hookEvent.ts L1-20 (HOOK_EVENTS)"],
      "steps": [
        "claudeHooks.ts imports only HOOK_EVENTS from './hookEvent' (no electron). Local `const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)` (settings.ts does not export its own).",
        "export function promptlingHook(port: number, token: string) returning the object in decision 1 (keys in that order). export const NOTIFICATION_MATCHER = 'permission_prompt'. A private group(event, port, token) gives { matcher: NOTIFICATION_MATCHER, hooks: [hook] } for 'Notification', else { hooks: [hook] }.",
        "export function isPromptlingHook(h: unknown): boolean per decision 2 (Object.hasOwn(h.headers, 'X-Promptling-Token')).",
        "export function withoutPromptlingHooks(json: unknown): Record<string, unknown> | undefined: undefined if json is not a plain object, or json.hooks is present and not a plain object; an event value that is not an array is left as it is (only arrays are scanned). Copy json shallowly; if no hooks key return the copy. For each event key (in order) whose value is an array: map each group: if isPlain(group) && Array.isArray(group.hooks), filter out isPromptlingHook; if the filter removed something and left [] drop the group, else keep the group with the filtered hooks (a new object, other group keys kept in order); groups that are not that shape are kept as is. If the event array lost something and is now [], delete that event key; if hooks lost a key and is now {}, delete json.hooks. Never mutate the input (structuredClone the input first, or build new objects).",
        "export function withPromptlingHooks(json: unknown, port: number, token: string): Record<string, unknown> | undefined: undefined if json is not a plain object, json.hooks is present and not a plain object, or any of the 9 HOOK_EVENTS in json.hooks is present and not an array. Else base = withoutPromptlingHooks(json); hooks = base.hooks ?? {} (a fresh object, existing key order kept); for each HOOK_EVENTS name: hooks[name] = [...(hooks[name] ?? []), group(name, port, token)]; return { ...base, hooks } (if json had no hooks key, hooks is added at the end).",
        "export function hasPromptlingHooks(json: unknown, port: number, token: string): boolean: true only if json.hooks is a plain object, each of the 9 events holds exactly one Promptling hook, that hook deep-equals promptlingHook(port, token) (use node:util isDeepStrictEqual, key order does not matter), its group's matcher is NOTIFICATION_MATCHER for Notification and absent for the others, and no other event holds a Promptling hook.",
        "Tests (small object literals, no files): empty {} -> 9 events each [our group], Notification matcher permission_prompt; a file with other keys (model, permissions, env) keeps them in order; your own command hook on PreToolUse and a Notification group with matcher idle_prompt stay first and unchanged, ours appended; an old Promptling hook on port 40000 with another token, alone in its group and inside a group next to your hook -> removed (your hook kept in its group), one new entry; withoutPromptlingHooks on a file with ours plus yours keeps yours exactly; for several originals (no hooks key, your hooks on our events, hooks on SessionStart only) deepEqual(withoutPromptlingHooks(withPromptlingHooks(x, p, t)), x); an http hook to 127.0.0.1/hook without the token header and a hook with the token header but another host are never touched; hooks: [] / 'x' / null and PreToolUse: {} give undefined from withPromptlingHooks; a non-object root gives undefined from both; the input object is unchanged after each call (compare to a structuredClone); hasPromptlingHooks: true after add, false with another port, another token, one event missing, a second copy on one event, a Promptling hook on SessionStart, or the Notification matcher removed.",
        "package.json: add dist/main/claudeHooks.test.js after dist/main/hookListener.test.js.",
        "npm run build && node --test dist/main/claudeHooks.test.js; then npm test and compare the failure count with the baseline (5)."
      ],
      "done_when": "tests cover an empty object, your own hooks on the same events (kept, order unchanged), an old Promptling entry on another port (replaced), a remove that leaves your hooks alone, remove-after-add giving back the original, and refused shapes",
      "verify": ["npm run build && node --test dist/main/claudeHooks.test.js", "npm test"],
      "commit": "M2.8-2.1: merge Promptling hooks into Claude Code settings"
    },
    {
      "id": "M2.8-2.2",
      "title": "Safe file write",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "high",
      "risk_why": "writes the user's Claude Code settings.json: a bug could lose their settings or hooks",
      "wave": 2,
      "depends_on": ["M2.8-2.1"],
      "files": [
        { "path": "src/main/claudeHooks.ts", "action": "edit", "anchor": "after hasPromptlingHooks()", "lines": "", "why": "add claudeConfigDir(), readClaudeSettings(), HooksWrite, installHooks(), removeHooks()" },
        { "path": "src/main/claudeHooks.test.ts", "action": "edit", "anchor": "after the hasPromptlingHooks tests", "lines": "", "why": "file tests in a temp folder" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-2-install-hooks.md (Decisions 5-7)", "src/main/claudeHooks.ts", "src/main/settings.ts saveSettings() L151-160 (temp-file-then-rename precedent)", "src/main/main.ts L28-33, L190 (how the Claude Code folder is resolved today)"],
      "steps": [
        "Imports: node:fs, node:path, node:os, node:crypto (randomBytes for the temp name). Still no electron.",
        "export function claudeConfigDir(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude') (same lookup as main.ts L32 and L190; an empty variable counts as unset). export const SETTINGS_FILE = 'settings.json', BACKUP_SUFFIX = '.promptling-backup'.",
        "export type ClaudeSettingsRead = { kind: 'missing'; file: string } | { kind: 'ok'; file: string; text: string; json: Record<string, unknown> } | { kind: 'unreadable'; code: string }. export function readClaudeSettings(dir): file = path.join(dir, SETTINGS_FILE); try realpathSync(file) (ENOENT -> missing with file); readFileSync utf8; strip one leading \\uFEFF for parsing; JSON.parse in try/catch; not a plain object -> unreadable code 'not-object'; parse error -> 'parse'; other fs errors -> err.code ?? 'read'. Never put text in an error.",
        "export type HooksWrite = { ok: true; changed: boolean } | { ok: false; reason: 'unreadable' | 'unsupported' | 'write-failed'; code?: string }.",
        "A private update(dir, change: (json: Record<string, unknown>) => Record<string, unknown> | undefined, skip: (json) => boolean, createIfMissing: boolean): HooksWrite. 1) r = readClaudeSettings(dir). missing: if !createIfMissing return { ok: true, changed: false }; else next = change({}), mkdirSync(dir, { recursive: true }), write it (no backup) and return changed true. unreadable: return { ok: false, reason: 'unreadable', code }. 2) if skip(r.json) return { ok: true, changed: false }. 3) next = change(r.json); undefined -> { ok: false, reason: 'unsupported' }. 4) backup: copyFileSync(r.file, r.file + BACKUP_SUFFIX, fs.constants.COPYFILE_EXCL); EEXIST is fine, any other error -> write-failed with code, nothing written. 5) re-read r.file; if the text differs from r.text, parse it again (unreadable -> stop with 'unreadable'), redo skip/change once from it. 6) out = (bom ? '\\uFEFF' : '') + JSON.stringify(next, null, 2) with '\\n' replaced by '\\r\\n' when the original text contains '\\r\\n', plus the original's trailing newline if it had one (a new file ends with '\\n'). 7) tmp = path.join(path.dirname(r.file), `${SETTINGS_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`); writeFileSync(tmp, out, { flag: 'wx', mode: (original mode & 0o777) || 0o600 }); renameSync(tmp, r.file). On any error: rmSync(tmp, { force: true }) in try/catch and return { ok: false, reason: 'write-failed', code }.",
        "export function installHooks(dir, port, token): HooksWrite = update(dir, (j) => withPromptlingHooks(j, port, token), (j) => hasPromptlingHooks(j, port, token), true). export function removeHooks(dir): HooksWrite = update(dir, withoutPromptlingHooks, (j) => !hasAnyPromptlingHook(j), false), with a small private hasAnyPromptlingHook walking hooks.*[].hooks[] with isPromptlingHook.",
        "Tests, each in its own fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-hooks-')) folder, removed after: claudeConfigDir with CLAUDE_CONFIG_DIR set, with it '' and unset (uses the given home); missing folder and file -> install creates both with only our hooks, no backup file; remove on a missing file -> ok, changed false, nothing created; broken text ('{ \"a\": ', '', '[]', 'null', '\"x\"') -> install and remove return unreadable, file bytes (Buffer.equals) unchanged, no backup, no .tmp left; hooks: [] -> unsupported, bytes unchanged; first install makes the backup equal to the original bytes, a second install with another port rewrites but leaves the backup as it was; install twice with the same port and token -> second returns changed false and mtime/bytes unchanged; install then remove on a 2-space file with a trailing newline gives back the original bytes; a BOM + CRLF original comes back with BOM and CRLF after install then remove; a symlinked settings.json (skip on win32 if symlink creation fails) stays a symlink and its target gets the hooks; no *.tmp file is left in the folder after any call; the returned objects never contain the file's text (JSON.stringify(result) has no key from the fixture).",
        "Do not touch os.homedir()'s real .claude in any test: always pass the temp folder.",
        "npm run build && node --test dist/main/claudeHooks.test.js; then npm test and compare the failure count with the baseline."
      ],
      "done_when": "a broken file is left byte-for-byte unchanged, the backup is written once only, an already-right file is not written, and install-then-remove gives back the original bytes",
      "verify": ["npm run build && node --test dist/main/claudeHooks.test.js", "npm test"],
      "commit": "M2.8-2.2: safe read and write of Claude Code settings.json"
    },
    {
      "id": "M2.8-2.3",
      "title": "Tray toggle with consent",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "risk_why": "first code that writes the real ~/.claude/settings.json from a user action; must only do it after consent and keep the setting off when the write fails",
      "wave": 3,
      "depends_on": ["M2.8-2.2"],
      "files": [
        { "path": "src/main/claudeHooks.ts", "action": "edit", "anchor": "after removeHooks()", "lines": "", "why": "add newHookToken() and consentText(port, file)" },
        { "path": "src/main/claudeHooks.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "tests for newHookToken and consentText" },
        { "path": "src/main/hookListener.ts", "action": "edit", "anchor": "HookListenerStatus", "lines": "L6", "why": "add hookStatusLine(status, enabled) after the type" },
        { "path": "src/main/hookListener.test.ts", "action": "edit", "anchor": "test('a throwing onEvent leaves the listener answering')", "lines": "L134-147", "why": "add hookStatusLine tests after it" },
        { "path": "src/main/tray.ts", "action": "edit", "anchor": "TrayActions; refreshTray() menu 'Tools and connectors'", "lines": "L6-20, L61", "why": "followSessions() and toggleFollowSessions() actions, checkbox and the disabled status line" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "imports L1, L13, L22-23; hook listener block applyHookSettings()/hookStatus() L243-267; createTray({...}) L823-845", "lines": "L1-23, L243-267, L823-845", "why": "setFollowSessions(), toggleFollowSessions() with the consent dialog, an internal installOurHooks() shared with 2.4's repair, tray wiring" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-2-install-hooks.md (Decisions 8-10)", "docs/milestones/milestone-2.8.md (Tray; Installing: Consent)", "src/main/claudeHooks.ts", "src/main/tray.ts", "src/main/main.ts L235-267, L570-638, L823-846"],
      "steps": [
        "claudeHooks.ts: import { randomBytes } (already there for the temp name). export const newHookToken = (): string => randomBytes(32).toString('hex'). export function consentText(port: number, file: string): { message: string; detail: string }: message 'Follow your Claude Code sessions?'; detail lists the file, the URL http://127.0.0.1:<port>/hook, the 9 HOOK_EVENTS joined with ', ', and the sentences in decision 10. It takes no token argument.",
        "Tests: newHookToken() matches /^[0-9a-f]{64}$/, two calls differ, and hookSettings({ hooks: { enabled: true, token: newHookToken() } }).token is that token (import hookSettings from './settings'; settings.ts loads under node --test); consentText(47811, f) contains f, 'http://127.0.0.1:47811/hook', every HOOK_EVENTS name and 'prompt', and nothing 64-hex-looking.",
        "hookListener.ts: export function hookStatusLine(s: HookListenerStatus, enabled: boolean): string | undefined: undefined unless enabled; busy -> `Port ${s.port} is in use: change hooks.port`; failed -> `Could not listen on port ${s.port}`; else undefined (bullet 3 adds session lines). Tests: off/listening give undefined; busy and failed give the two lines; enabled false gives undefined even when busy.",
        "tray.ts: TrayActions gets followSessions(): { on: boolean; line?: string } and toggleFollowSessions(): void. In refreshTray, after 'Tools and connectors': const f = actions.followSessions(); { label: 'Follow Claude Code sessions', type: 'checkbox', checked: f.on, click: actions.toggleFollowSessions }, then ...(f.line ? [{ label: f.line, enabled: false }] : []).",
        "main.ts: import { claudeConfigDir, consentText, installHooks, newHookToken, removeHooks, type HooksWrite } from './claudeHooks'; import { hookStatusLine } with createHookListener; nothing new from settings (hookSettings is imported). Below hookStatus(): a private installOurHooks(): HooksWrite: h = hookSettings(loadSettings()); token = h.token ?? newHookToken(); r = installHooks(claudeConfigDir(), h.port, token); if r.ok, saveSettings({ hooks: { enabled: true, port: h.port, token } }); return r. A private hooksProblem(r, on) that logHooks a fixed line (`could not ${on ? 'add' : 'remove'} the hooks in Claude Code settings.json (${r.reason}${r.code ? ' ' + r.code : ''})`) and notify()s the balloon text from decision 8.",
        "export async function setFollowSessions(on: unknown): Promise<HooksWrite | undefined>: return undefined unless typeof on === 'boolean'. On: r = installOurHooks(); if !r.ok hooksProblem(r, true). Off: r = removeHooks(claudeConfigDir()); saveSettings({ hooks: { ...hookSettings(loadSettings()), enabled: false } }); if !r.ok hooksProblem(r, false). Then await applyHookSettings(); refreshTray(); return r. No dialog here (e2e calls it).",
        "let followBusy = false; async function toggleFollowSessions(): Promise<void>: if followBusy return; followBusy = true; try { const h = hookSettings(loadSettings()); if (h.enabled) { await setFollowSessions(false); return; } const { message, detail } = consentText(h.port, path.join(claudeConfigDir(), 'settings.json')); const { response } = await dialog.showMessageBox({ type: 'question', buttons: ['Turn on', 'Cancel'], defaultId: 0, cancelId: 1, title: 'Follow Claude Code sessions', message, detail }); if (response === 0) await setFollowSessions(true); } finally { followBusy = false; refreshTray(); } (reads the saved setting, not the checkbox Electron already flipped, like onToolsAction).",
        "createTray({...}) gets followSessions: () => { const on = hookSettings(loadSettings()).enabled; return { on, line: hookStatusLine(hookListener.status(), on) }; } and toggleFollowSessions: () => void toggleFollowSessions(). Remove the 'the tray line itself is M2.8-2.3' remark in onStatus (refreshTray stays).",
        "npm run build && node --test dist/main/claudeHooks.test.js dist/main/hookListener.test.js; npm test and compare the failure count with the baseline. By hand on the PC later (npm run dev): tray -> Follow Claude Code sessions -> Cancel changes nothing; Turn on adds the 9 entries and settings.json.promptling-backup; turning it off leaves settings.json equal to the backup (fc /b on Windows)."
      ],
      "done_when": "unit tests pass for consentText (all 9 events and the URL, never the token), newHookToken and hookStatusLine; setFollowSessions(true/false) writes and removes the hooks and saves the setting; a failed write leaves the setting off",
      "verify": ["npm run build && node --test dist/main/claudeHooks.test.js dist/main/hookListener.test.js", "npm test"],
      "commit": "M2.8-2.3: Follow Claude Code sessions tray toggle with consent"
    },
    {
      "id": "M2.8-2.4",
      "title": "Repair and --remove-hooks",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "high",
      "risk_why": "writes Claude Code settings.json at startup without a click, and adds the first CLI flag; an e2e spec without a temp CLAUDE_CONFIG_DIR would write the developer's real file",
      "wave": 4,
      "depends_on": ["M2.8-2.3"],
      "files": [
        { "path": "src/main/main.ts", "action": "edit", "anchor": "installOurHooks()/setFollowSessions() (from 2.3); single-instance lock if (!app.requestSingleInstanceLock()) and app.on('second-instance', showWindow); void applyHookSettings() after createTray", "lines": "L721-725, L846", "why": "repairHooks() at startup, --remove-hooks with and without a running instance" },
        { "path": "e2e/hooks-listener.spec.ts", "action": "edit", "anchor": "test.beforeAll env", "lines": "L44-55", "why": "CLAUDE_CONFIG_DIR inside the temp profile so startup repair never writes the real ~/.claude; Linux calls repairHooks with applyHookSettings" },
        { "path": "docs/milestones/milestone-3.md", "action": "edit", "anchor": "M3-1.2 Installer options", "lines": "L15-16", "why": "one sentence: the uninstaller runs Promptling.exe --remove-hooks before removing files" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-2-install-hooks.md (Decisions 11-13)", "src/main/main.ts L235-300 (hook block, as left by 2.3), L715-882", "e2e/hooks-listener.spec.ts", "node_modules/electron/electron.d.ts L800-895 (second-instance additionalData), L1715-1730 (requestSingleInstanceLock)"],
      "steps": [
        "main.ts: export function repairHooks(): HooksWrite | 'off': if !hookSettings(loadSettings()).enabled return 'off'; r = installOurHooks() (writes nothing when the entries are right, makes a token if missing); if !r.ok hooksProblem(r, true) (balloon + log; the setting stays on); else if r.changed logHooks('put the hooks back in Claude Code settings.json'); return r. In whenReady call repairHooks() on the line before void applyHookSettings() (after createTray, so the balloon has a tray). Comment: on Linux createTray throws in the cloud, so e2e calls repairHooks() itself.",
        "main.ts, the single-instance block (L721): const removeHooksOnly = process.argv.includes('--remove-hooks'). If removeHooksOnly: r = removeHooks(claudeConfigDir()); logHooks(r.ok ? (r.changed ? 'removed the hooks (--remove-hooks)' : 'no hooks to remove (--remove-hooks)') : `--remove-hooks could not change Claude Code settings.json (${r.reason}${r.code ? ' ' + r.code : ''})`). Then `if (!app.requestSingleInstanceLock(removeHooksOnly ? { removeHooks: true } : undefined)) { app.quit(); } else if (removeHooksOnly) { saveSettings({ hooks: { ...hookSettings(loadSettings()), enabled: false } }); app.quit(); } else { ...today's block... }`. Comment: for the M3 uninstaller; never opens a window; exit code 0.",
        "second-instance: app.on('second-instance', (_e, _argv, _cwd, data: unknown) => { if (data && typeof data === 'object' && (data as { removeHooks?: unknown }).removeHooks === true) void setFollowSessions(false); else showWindow(); }). Comment: the second instance already removed the entries; this turns the setting off and stops the listener.",
        "e2e/hooks-listener.spec.ts beforeAll: env gets CLAUDE_CONFIG_DIR: path.join(profile, 'claude'). In 'the listener comes up on the configured port': first expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(profile, 'claude')); on Linux call repairHooks before applyHookSettings (the token in the spec is valid, so repair writes the temp file and changes nothing else in the spec). Update the comment that says main applies the hook settings right after createTray.",
        "docs/milestones/milestone-3.md M3-1.2: append 'The uninstaller runs `Promptling.exe --remove-hooks` first, so Claude Code keeps no Promptling hooks (M2.8-2.4).' Leave every other line as it is.",
        "npm run build && xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts; npm test and compare the failure count with the baseline. By hand on the PC later: with the setting on, delete our entries from ~/.claude/settings.json, start Promptling, they are back; with Promptling closed run `npx electron . --remove-hooks` (or Promptling.exe --remove-hooks), no window opens and the entries are gone; with Promptling running, the same command turns the tray checkbox off."
      ],
      "done_when": "deleting our entries by hand and restarting brings them back; --remove-hooks removes them with the app closed and with it running, without opening a window; hooks-listener.spec.ts passes with a temp CLAUDE_CONFIG_DIR",
      "verify": ["npm run build && xvfb-run -a npx playwright test --project=fake e2e/hooks-listener.spec.ts", "npm test"],
      "commit": "M2.8-2.4: repair hooks at startup and --remove-hooks"
    },
    {
      "id": "M2.8-2.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.8-2.4"],
      "files": [
        { "path": "e2e/install-hooks.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "on/off through setFollowSessions, broken file, repair, --remove-hooks running and closed, all in a temp CLAUDE_CONFIG_DIR" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-2-install-hooks.md (Decision 13)", "e2e/hooks-listener.spec.ts (call() helper, launch, free port, Linux note)", "src/main/claudeHooks.ts (promptlingHook, HOOK_EVENTS via hookEvent.ts)", "src/main/main.ts setFollowSessions(), repairHooks(), hookStatus(), the --remove-hooks block"],
      "steps": [
        "Serial describe. MAIN = path.resolve('dist/main/main.js'); same call() helper as hooks-listener.spec.ts. beforeAll: free port (as hooks-listener.spec.ts); profile = mkdtemp; claudeDir = path.join(profile, 'claude'); mkdir it; ORIGINAL = JSON.stringify({ model: 'sonnet', permissions: { allow: ['Bash(git status)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] }], Notification: [{ matcher: 'idle_prompt', hooks: [{ type: 'command', command: 'echo idle' }] }] } }, null, 2) + '\\n'; write it to claudeDir/settings.json; Promptling settings.json { ui: { compact: false }, hooks: { port } } (off, no token). Record the real file: real = path.join(os.homedir(), '.claude', 'settings.json'); realBefore = fs.existsSync(real) ? { size, mtimeMs } : undefined. env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: claudeDir } without ELECTRON_RUN_AS_NODE. Launch with ['.', `--user-data-dir=${profile}`]; await firstWindow(); expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(claudeDir) before anything else.",
        "afterAll: close the app; check the real file's size and mtimeMs equal realBefore (or it still does not exist); rm the profile.",
        "test 'turning it on adds our hooks and keeps yours': r = await call('setFollowSessions', true) -> { ok: true, changed: true }; parse claudeDir/settings.json: model and permissions unchanged; PreToolUse[0] and Notification[0] are the originals; every HOOK_EVENTS name ends with one group whose single hook has url http://127.0.0.1:<port>/hook and an X-Promptling-Token equal to the Promptling settings.json hooks.token (64 hex), Notification's group has matcher permission_prompt; settings.json.promptling-backup equals ORIGINAL; Promptling settings hooks.enabled is true; hookStatus().state polls to 'listening' (setFollowSessions applies it, so this works on Linux too).",
        "test 'turning it off gives back the original bytes': call('setFollowSessions', false) -> ok; the file text === ORIGINAL; hookStatus().state is 'off'; Promptling settings hooks.enabled false and token kept.",
        "test 'repair puts deleted entries back': setFollowSessions(true); rewrite the file as ORIGINAL by hand; call('repairHooks') -> changed true and our 9 entries are back; a second call('repairHooks') -> changed false and the file mtime is unchanged; the backup still equals ORIGINAL.",
        "test 'a broken file is never changed': setFollowSessions(false); write '{ \"model\": ' to the file; call('setFollowSessions', true) -> { ok: false, reason: 'unreadable' }; the bytes are unchanged; Promptling hooks.enabled stays false; hookStatus().state 'off'. Restore ORIGINAL afterwards.",
        "test '--remove-hooks with Promptling running': setFollowSessions(true); spawn the Electron binary (the electron package's main export is its path in plain Node: `require('electron') as unknown as string`) with ['.', `--user-data-dir=${profile}`, '--remove-hooks'] and the same env; await its exit (timeout 20 s), code 0; the file text === ORIGINAL; expect.poll hookStatus().state toBe 'off' and Promptling hooks.enabled false; the first app's window count is still 1 (app.windows() excluding the pet as today: only check no new window was opened).",
        "test '--remove-hooks with Promptling closed': setFollowSessions(true); await app.close(); app = undefined; spawn as above, exit code 0 within 20 s; the file text === ORIGINAL; Promptling settings.json hooks.enabled false; bridge.log has a 'hooks removed the hooks (--remove-hooks)' line and no 'mine' or token text.",
        "xvfb-run -a npx playwright test --project=fake e2e/install-hooks.spec.ts; then xvfb-run -a npm run e2e and compare the failure count with the baseline (14)."
      ],
      "done_when": "the spec passes, the full e2e run has no new failures, and the real ~/.claude/settings.json is unchanged by the run",
      "verify": ["npm run build && xvfb-run -a npx playwright test --project=fake e2e/install-hooks.spec.ts", "npm test", "xvfb-run -a npm run e2e"],
      "commit": "M2.8-2.5: install hooks smoke test"
    }
  ]
}
```

</details>
