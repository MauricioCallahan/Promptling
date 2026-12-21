# M2.8 pre-PR checklist (by hand on the Windows PC)

Note: Claude Code runs `sleep`/`echo` without asking even in manual mode, and Mauricio's default mode is auto: use `node -e "..."` commands and press Shift+Tab to "manual mode on" before a permission check.

Run these with `npm run dev` and a real `claude` (Pro login) before the M2.8 PR is opened. They could not be checked in the Linux cloud, where there is no real Claude and the tray does not load. Tick each one; anything that fails becomes a fix on `m2.8-hooks` first.

Back up `%USERPROFILE%\.claude\settings.json` first (Promptling also makes `settings.json.promptling-backup` on its first change).

## Before the demo (2026-12-21 triage)

Everything still open was sorted on 2026-12-21: these few are needed for the demo; the rest moved to GitHub issues #50, #51 and #52 (see "Moved to issues" below).

- [ ] **PC on the M2.8 build:** in the Promptling folder, `git checkout m2.8-hooks`, `npm ci`, `npm run build`, `npx electron .` (the folder was switched to `m2.7-visuals` during the 2026-12-21 checks; until an M2.8 build runs, every `claude` session prints the SessionEnd line from #49).
- [ ] **Consent dialog:** untick "Follow Claude Code sessions" in the tray, tick it again: the dialog shows, Cancel changes nothing, Turn on adds the hooks back.
- [ ] **Bell on the pill:** with the collapsed pill showing, an outside permission prompt (`node -e` command, manual mode) rings the bell; a click dismisses it. The bell is never on or next to the pet.
- [ ] **Reply ready:** let a Promptling reply end while the box is the collapsed pill: `bell-dot` shows, and a click opens the Finished card.
- [x] **CI:** the pet-window wait fix is in `e2e/stage-pill.spec.ts` and `e2e/ui-tweaks.spec.ts` on this branch (2026-12-21).

Already passed on the PC (2026-12-21): hooks added on first launch (9 entries), listener answers 204 with the token and 403 without, outside permission prompt (waiting + bell, a few seconds late: #48), deny, Esc.

## Moved to issues

- #50: hidden approval toast, outside prompt toast, toasts in dev vs installed build, tray Alerts menu and snooze, reduced motion, Windows-only bell spec test.
- #51: byte-for-byte untick check, repair, `--remove-hooks` with the app running, first-run balloon.
- #52: Code-mode chat moves the pet once (v0.3), failed row on an outside API error.
- #48: PermissionRequest hook for an instant waiting state. #49: SessionEnd error line while Promptling is closed.

## Full list (for reference)

### Bullet 4: bell alerts

- [ ] **Outside permission prompt rings the bell.** In a terminal `claude`, trigger a permission prompt while Promptling shows the collapsed pill: a bell rings once on the pill (and grows it by one button), the label names the folder, and clicking it dismisses it. With the box hidden, a Windows toast names the folder. If no toast shows in `npm run dev`, note it: the AppUserModelId needs a Start menu shortcut (see the bullet 4 plan, Open question 3), so check again in the installed build.
- [ ] **Hidden tool approval.** Hide the box, run a chat tool that asks for approval: a toast shows (no old "Claude is waiting" balloon), and clicking it opens the box with the card.
- [ ] **Reply ready.** Let a reply end while the box is the collapsed pill: `bell-dot` shows, and clicking it opens the Finished card. A failed reply shows `triangle-alert` instead.
- [ ] **Tray Alerts submenu.** Off hides the bell and silences toasts. Snooze 1 hour silences them and the tooltip says snoozed. Resume alerts brings them back. All alerts also toasts a reply that ends while hidden.
- [ ] **Reduced motion.** With Windows animation effects off, the ring does not play.
- [ ] **Nothing on the pet.** The bell never shows on or next to the pet.

### Bullet 3: the pet reacts

- [x] **Esc goes idle.** In a terminal `claude`, start a turn that runs a tool, press Esc mid-turn. The pet goes back to idle within a second or two (needs Claude Code to send the `Interrupt` hook). If it stays thinking/running, note it: the fallback is to treat the next `UserPromptSubmit`/`Stop` as the reset and fix the doc row "You pressed Esc to stop it → Idle".
  _2026-12-21 on the PC:_ pass. Esc while a `node` command ran sent an event 54 ms later and the pet went idle at once.
- [ ] **Code-mode chat moves the pet once.** With the hooks installed, set one chat to `"mode": "code"` in `%APPDATA%\Promptling\chats.json`, send a message from Promptling. The pet reacts once (no double wave), and no outside session line shows in the tray.
- [ ] **A real terminal session moves through every row:** thinking while Claude works, running during a tool, waiting on a permission prompt, waving when the turn ends, failed on an API error (e.g. signed out).
- [x] **Permission prompt order.** After approving a permission prompt for a long tool (a build or test run), note whether the tray line stays "waiting for you" until the tool ends (reviewer finding 3 on bullet 3).
  _2026-12-21 on the PC:_ pass, with a delay. Waiting and the bell show 2 to 6 s after the prompt (Claude Code sends the permission Notification late; `PermissionRequest` fires at once: issue #48). Approve and deny both left waiting at once; deny wrote nothing.

### Bullet 2: install and remove the hooks

- [ ] **First launch (on by default):** with no `hooks` key in `%APPDATA%\Promptling\settings.json`, starting Promptling adds the 9 entries to `~/.claude/settings.json` and shows the balloon once.
- [ ] **Tray untick / tick:** untick "Follow Claude Code sessions": the file is byte-for-byte the original again (diff against the backup). Tick it: the consent dialog shows, Cancel changes nothing, Turn on adds the entries back.
- [ ] **Repair:** delete our entries by hand, restart Promptling: they come back.
- [ ] **`--remove-hooks` with Promptling running:** run `Promptling.exe --remove-hooks` (or `npx electron . --remove-hooks`): the entries are removed, the running app turns the setting off, no new window opens.

### Bullet 1: the listener

- [x] **No terminal noise with Promptling closed:** quit Promptling, use `claude` in a terminal: no hook error lines.
  _2026-12-21 on the PC:_ known issue, accepted for M2.8: every session prints `SessionEnd hook ... ECONNREFUSED` on exit while Promptling is closed (other events are silent). Tracked in issue #49.
- [ ] **Port check:** `curl -X POST http://127.0.0.1:47811/hook -H "Content-Type: application/json" -H "X-Promptling-Token: <token from settings.json>" -d "{\"hook_event_name\":\"Stop\",\"session_id\":\"test\"}"` gets 204; a wrong token gets 403; quitting frees the port.

### Before opening the PR

- [ ] `npm test`, `npm run e2e` and `npm run e2e:real` pass on the PC.
- [ ] GitHub CI `test` check is green (the pet-window wait fix from `m2.7-visuals` d5fe2e4 is also needed in `e2e/ui-tweaks.spec.ts` on this branch).
