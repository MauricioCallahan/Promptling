# M2.8 Bullet 5: one alert at a time, pet or chat bar

**Status:** built 2026-12-26, all five tasks. Hand checks below still open.

**Goal:** every alert shows in exactly one place: on the pet when you can see it, otherwise in the chat bar.

Figma draft: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=154-118 (workers can't open it: see "The draft in numbers")

## Where an alert goes

- Pet visible with a working sprite: the pet. No bell, no notification.
- Pet hidden or broken: the chat bar.
- Whole box hidden (the pet hides with it): a Windows notification.
- Alerts "Off" or snoozed: nowhere.

"Broken" means no valid pet is loaded, the pet page crashed, or the pet's sheet has no row for this alert.

With the default level (Only when Claude needs me), a hidden box still notifies only for "Needs you". Ready and failed replies wait until the box is back.

## The pet alert

- Needs you: the waiting row. Failed: the error row. Reply ready: the replied row.
- The row holds until you see the alert. Today "replied" and "error" fade back to idle.
- Clicking the pet opens what raised it. Dragging still moves the box.
- A held alert wins over a running Promptling reply. Otherwise it would show nowhere.

## The chat bar alert

- Collapsed pill: "Needs you", "Reply ready" or "Reply failed" replaces "Ask Promptling…". Clicking it opens the alert.
- Ready: orange bell. Failed: bold text.
- "Needs you": the bell rocks until seen (100 ms swing, 0.4 s pause). It stays still with reduced motion.
- Open chat box: a one-line strip under the header, "[AI] in Promptling needs you", "has a reply ready" or "stopped", with Dismiss or Open.
- Your messages move to the right side.
- `[AI]` is the name of the AI behind the chat bar ("Claude" today), never the model name.
- For an outside session the strip names its folder instead: "Claude in alpha needs you".

### The draft in numbers (Figma node 154:118)

**Collapsed pill**

- Stays 160x44, radius 22px, white, 8px gap, 16px side padding, 13px medium text `#2f2c24`. Shadow `0 2px 10px rgba(0,0,0,.16)`.
- No alert: spark icon and "Ask Promptling…".
- Needs you: 1.5px `#c96442` border, orange 18px `bell-ring`, "Needs you".
- Reply ready: orange 18px `bell-dot`, "Reply ready", no border.
- Reply failed: orange/red `triangle-alert`, "Reply failed" in bold.

**The rocking bell (Needs you)**

- It loops between rest, lean left (a short motion arc on the bell's right side) and lean right (arc on the left).
- The arcs are 4x10px, beside the 18px glyph.
- 100 ms swing, 0.4 s pause. Still with reduced motion.

**Open chat box (360x400)**

- The strip sits under the header divider. Around it: 8px top, 10px sides.
- Strip: radius 14px, padding 8px (12px left), 10px gap, 18px icon, 12px medium text, a 28px high button with radius 14px and a 12px medium label.
- Needs you: background `#f8e9e2`, `bell-ring`, "Claude in Promptling needs you", white "Dismiss" button.
- Reply ready: background `#efeae0`, `bell-dot`, "Claude in Promptling has a reply ready", "Open" button (`#b85433`, white text).
- Failed: background `#f6e3de`, triangle, bold "Claude in Promptling stopped", white "Dismiss" button.
- Your messages: right-aligned bubble, `#efeae0`, radius 14px, padding 6px 12px, 13px. Claude's replies stay left and plain.

**What the code already has**

- Tokens in `src/renderer/style.css`: `--clay-ink` `#2f2c24`, `--clay-accent` `#c96442`, `--clay-accent-fill` `#b85433`, `--clay-bubble` `#efeae0`, `--clay-danger` `#b3412a`, `--surface` white. Only `#f8e9e2` and `#f6e3de` are new.
- `--shadow` is the same shadow at 18% instead of 16%. Keep the token.
- `bell-ring`, `bell-dot` and `triangle-alert` are in `src/renderer/icons.ts`.
- The renderer has no dark mode, so there is nothing to match.

## Tasks

Branch: `m2.8-hooks`.

Before the first task: done. The hook-on-quit fix (#49) is committed on its own (`ebafd57`). It removes the hooks when Promptling quits. A crash can still leave them.

- [x] **M2.8-5.1 Alert routing.** `alerts.ts`: `alertTarget()` returns pet, bell, toast or none. `main.ts` routes every alert through it and re-routes when the pet or box is shown or hidden. Each alert notifies at most once. Alert text says "Claude in <folder or Promptling>".
  _Done when:_ `alerts.test.ts` covers every combination of pet visible, box hidden, level and snooze.
- [x] **M2.8-5.2 Instant permission prompts (#48).** Install a `PermissionRequest` hook, map it to `waiting` in `hookState()`, keep `Notification` as a fallback. The late `Notification` for the same prompt adds nothing. Update the event list in tests and docs.
  _Done when:_ the listener answers 204 with no decision, startup repair adds the hook to existing installs, and by hand the alert shows as soon as the prompt does.
- [x] **M2.8-5.3 Pet alert.** Hold the alert row; treat a press without a drag as a click. One `openAlert()` in main serves the pet, the bell and the notification. A reply counts as seen only when its own chat is showing.
  _Done when:_ each kind holds until seen, a click opens the right place and dragging still moves the box.
- [x] **M2.8-5.4 Chat bar alert.** Build "The chat bar alert" above.
  _Done when:_ it matches the Figma draft, the bell does not move with reduced motion, and `bell-alerts.spec.ts` is updated.
- [x] **M2.8-5.5 Settings, tests and docs (#50).** Remove the Companion switch. Test that a snooze ends on its own, also after a restart, and that nothing rocks with reduced motion. Fix `docs/tools.md` (a hidden approval gives no notice when alerts are Off or snoozed).
  _Done when:_ `npm test`, `npm run e2e` and `npm run e2e:real` pass. (The main session runs `e2e:real`, not the worker.)

## Hand checks (from #50, #51, #52)

- [ ] A hidden tool approval shows a notification, and clicking it opens the card.
- [ ] An outside permission prompt shows a notification naming the folder.
- [ ] An outside permission prompt alerts as soon as it appears, not seconds later (#48).
- [ ] Notifications show in `npm run dev`, or else in the installed build.
- [ ] Tray Alerts menu: Off, Snooze 1 hour, Resume, All alerts.
- [ ] With Windows animation effects off, the bell does not move.
- [ ] While there, tick off what you can in #51 and #52 (both still open).

## Risks

- **#54:** the pet can vanish when a monitor is unplugged, so an alert could go to a pet you can't see. Not fixed here.
- **Pip's waiting animation looks almost the same as idle**, so "Needs you" on the pet is easy to miss.
- **Two tools at once:** another tool that finishes while a permission prompt is open clears the alert. The late `Notification` brings it back a few seconds later.
- **A damaged picture:** only the sheet's header is checked, so a pet whose image is damaged further in still counts as working.

## Decisions

- **Animation only, no badge on the pet** (decided 2026-12-26): showing what's happening through movement is what the pet is for. The M2.7 rule (no marks on the pet) stays.
- **Remove the tray's Companion switch** (decided 2026-12-26). Hide pet and Alerts already do its job.
  - A saved `"companion": false` is ignored from then on. The pet and alerts follow their own settings, so they come back unless Hide pet or Alerts Off is set.
  - No migration: the switch was only ever on this branch, never released. The leftover key stays in `settings.json` and does nothing.
- **Review fixes** (2026-12-26):
  - With Windows animations off the chat bar takes the alert, not the pet. A pet alert is also announced to screen readers.
  - An outside permission prompt shows at once, but its Windows notification waits for the later `Notification` hook.
  - The All chats list does not count as seeing a reply.

## Out of scope

- The changing pill phrases (#56).
- The vanishing pet (#54).
- Any badge, bubble or text on the pet.
- Opening a terminal or IDE from an alert.
- Answering a permission prompt from Promptling.
- A sound.
- Alerts on the stage pill, the Finished card or All chats.

## Open questions

Workers build the default. Each one is a small change later.

1. **Alerts Off and the pet.** Default: the pet still acts out what a session is doing, as today, but holds nothing and a click does nothing.
2. **Holding the wave and the failed row.** Both play once today and then freeze. Default: they repeat, with a 1.5 s rest between, so the pet keeps moving.
3. **Bell timing.** Default: left, right and back in three 100 ms swings, then a 0.4 s rest.
4. **Clicking an outside session's alert.** Promptling can't open your terminal. Default, as today: the alert clears and the tray menu opens with the session list.
5. **Pet hidden, and the box shows the stage pill, the Finished card or All chats.** Default, as today: the alert waits and shows once you are back on the pill or in the chat box.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-5: every alert shows in exactly one place, on the pet when you can see it, otherwise in the chat bar",
  "branch": "m2.8-hooks",
  "base": "development",
  "based_on_commit": "ebafd57",
  "note": "One branch for all of M2.8: do not create another. Run the tasks one at a time, 5.1 to 5.5. Line numbers are from ebafd57 and drift as tasks land: find anchors by name. Rules for every task: nothing is drawn on or next to the pet, only its rows move; nothing from a hook body, prompt, tool input or reply reaches a label, toast, log or exported status (a folder name from folderName() is the only exception); alert ids hold session ids and never leave main; icons come only from src/renderer/icons.ts; no new dependency. E2E: calling app.close() while the pet window is still loading hangs Playwright, so every launch must first wait for the pet.html window, as launch() in e2e/install-hooks.spec.ts does: await expect.poll(() => app.windows().some((p) => p.url().endsWith('pet.html'))).toBe(true). Hook specs always set a temp CLAUDE_CONFIG_DIR and never touch the real ~/.claude. Run single specs with: npx playwright test --project=fake <files> (after npm run build). Workers never run e2e:real.",
  "tasks": [
    {
      "id": "M2.8-5.1",
      "title": "Alert routing",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/alerts.ts", "action": "edit", "anchor": "Alert, LABEL, outsideLabel(), toastText(), createAlerts(), pillAlert(), shouldToast()", "lines": "L6-39, L41-83, L90-96", "why": "alertTarget() replaces pillAlert and shouldToast; alertLabel() replaces LABEL and outsideLabel; an alert carries where and toasted" },
        { "path": "src/main/alerts.test.ts", "action": "edit", "anchor": "test('pillAlert is hidden when off or snoozed'), test('shouldToast table'), test('labels and toast texts carry the folder and no path')", "lines": "L1-112", "why": "the full routing table, labels, where" },
        { "path": "src/main/petWindow.ts", "action": "edit", "anchor": "createPet(), after playRow()", "lines": "L49-108, L129-134", "why": "petCanShow(row) and a change callback" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "imports; w.on('show') and w.on('hide', refreshTray); alertNow(), pushAlert(), alertsChanged(), raiseAlert(); Approvals callback; hookListener onEvent; alertStatus(); runReply(); showChosenPet(); createPet call and did-finish-load in whenReady; ipcMain.on('alert:dismiss')", "lines": "L16-20, L230-235, L274-317, L350-360, L434-439, L469-474, L820-834, L867-872, L1142-1152, L1194-1195", "why": "one route for every alert, re-routed when the pet or box is shown or hidden" },
        { "path": "e2e/bell-alerts.spec.ts", "action": "edit", "anchor": "Status type; beforeAll settings.json; test('an outside permission prompt rings the bell on the pill, and a click clears it'); test('levels and snooze'); test('Companion off hides the pet and the alerts in one go; on brings both back')", "lines": "L24, L82, L103-119, L211-227, L230-263", "why": "the bell now needs a hidden pet; check the target" },
        { "path": "e2e/view-chat.spec.ts", "action": "edit", "anchor": "beforeAll settings.json", "lines": "L17", "why": "its bell tests need a hidden pet" },
        { "path": "src/README.md", "action": "edit", "anchor": "alerts.ts row of the Pets table", "lines": "L86", "why": "say it picks the place" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-5-one-alert.md (Where an alert goes)", "src/main/alerts.ts", "src/main/petWindow.ts", "src/main/petState.ts L1-12", "src/main/main.ts L225-362 and L401-478", "e2e/bell-alerts.spec.ts"],
      "steps": [
        "alerts.ts: import type PetState from './petState' and add export const ALERT_STATE: Record<AlertKind, PetState> = { 'needs-you': 'waiting', error: 'error', ready: 'replied' } (the row the pet plays for a kind).",
        "alerts.ts: export type AlertTarget = 'pet' | 'bell' | 'toast' | 'none'. export function alertTarget(kind: AlertKind, o: { level: AlertLevel; snoozed: boolean; boxHidden: boolean; petShows: boolean }): AlertTarget. Order: level 'off' or snoozed -> 'none'; boxHidden -> 'toast' when kind is 'needs-you' or level is 'all', else 'none'; petShows -> 'pet'; else 'bell'. Delete pillAlert and shouldToast.",
        "alerts.ts: export const AI_NAME = 'Claude' (the AI behind the chat bar, never the model name) and export function alertLabel(kind, where): needs-you `${AI_NAME} in ${where} needs you`, ready `${AI_NAME} in ${where} has a reply ready`, error `${AI_NAME} in ${where} stopped`. Delete LABEL and outsideLabel. In Alert replace label with where: string and add toasted?: true. raise(kind, source, id, where, until?) keeps its rules: the same id and kind only updates where and until and returns false; a new kind makes a new entry, so it can notify again. Keep toastText's texts; its third parameter is where.",
        "alerts.test.ts: replace the pillAlert and shouldToast tests with one test that loops every kind x petShows x boxHidden x level x snoozed (72 cases) against expected values written out as a literal table, not a copy of the function's code. Add alertLabel tests for 'alpha' and 'Promptling' and no slash in any label. Update the other tests from label to where.",
        "petWindow.ts: export function petCanShow(row: number): boolean, true only when pet exists, ready is true, sprite is set, pet.isVisible() and playableRow(row, sprite.rows) === row (a sheet without that row would play idle). createPet gets a last parameter on: { change: () => void }. Call on.change() from pet.on('show'), pet.on('hide'), at the end of the did-finish-load handler, and from pet.webContents.on('render-process-gone') after setting ready = false.",
        "main.ts: function targetOf(a: Alert | undefined): AlertTarget returns 'none' without an alert, else alertTarget(a.kind, { ...alertNow(), boxHidden: !win?.isVisible(), petShows: petCanShow(STATE_ROW[ALERT_STATE[a.kind]]) }). alertNow() stays as it is (5.5 removes the companion part).",
        "main.ts: merge pushAlert into alertsChanged() (one function, called everywhere either was): const a = alerts.current(); const target = targetOf(a). If target is 'toast' and !a.toasted: set a.toasted = true and call toast(a.kind, toastText(a.kind, a.source, a.where)). Send alert:show with { kind, source, label: alertLabel(a.kind, a.where), n } only when target is 'bell', else null. Then arm alertExpiryTimer as pushAlert does today, with alertsChanged as its callback. raiseAlert(kind, source, id, where, until?) becomes alerts.raise(...) then alertsChanged(); it no longer toasts by itself.",
        "main.ts callers: the approval card, the ready reply and the failed reply pass 'Promptling' as where; the two outside raises pass folder. In ipcMain.on('alert:dismiss') and did-finish-load use alertsChanged in place of pushAlert.",
        "main.ts re-routing: call alertsChanged() at the end of w.on('show') (after seenCheck()) and in w.on('hide') after refreshTray(); pass { change: () => { if (!isQuitting) alertsChanged(); } } to createPet; call alertsChanged() after setPet(pet) in showChosenPet(). The box is checked before the pet, so hiding the box with an alert waiting notifies once, even though the pet window hides a moment later.",
        "alertStatus(): return { current, target, pill, level, snoozed, toasts } where current is { kind, source, label } or null, target is targetOf(alerts.current()), and pill is the same view only when target is 'bell'. No ids.",
        "e2e/bell-alerts.spec.ts: add target: string to Status. Launch with pet: { enabled: false }. The aria-label is now 'Claude in alpha needs you'. In 'levels and snooze', right after snoozeAlerts(false) with the box hidden: target is 'toast', pill is null and toasts.length is n + 1; after toggleWindow the bell is visible.",
        "e2e/bell-alerts.spec.ts, Companion test: start with call('togglePetHidden') (petVisible becomes true) and keep the companion-off checks; after setCompanion(true) expect petVisible true, status().target 'pet' and the bell hidden. Then call('togglePetHidden') again: petVisible false and the bell visible. That proves re-routing. End the sessions as today.",
        "e2e/view-chat.spec.ts: add pet: { enabled: false } to its settings.json.",
        "src/README.md: alerts.ts row: The alerts: which one is most urgent, and where it shows (the pet, the chat bar, a Windows notification or nowhere).",
        "Known gap until 5.3: with the pet visible, 'replied' and 'error' still fade after 3 s and clicking the pet does nothing. That is expected here."
      ],
      "done_when": "alerts.test.ts covers every combination of pet visible, box hidden, level and snooze for all three kinds; in bell-alerts.spec the target is pet with the pet shown, bell with it hidden, and toast with the box hidden",
      "verify": ["npm test", "npx playwright test --project=fake e2e/bell-alerts.spec.ts e2e/view-chat.spec.ts e2e/claude-code-sessions.spec.ts e2e/pet.spec.ts"],
      "commit": "M2.8-5.1: route every alert to the pet, the chat bar or a notification"
    },
    {
      "id": "M2.8-5.2",
      "title": "Instant permission prompts",
      "type": "feature",
      "area": "main",
      "size": "S",
      "risk": "medium",
      "wave": 2,
      "depends_on": ["M2.8-5.1"],
      "files": [
        { "path": "src/main/hookEvent.ts", "action": "edit", "anchor": "HOOK_EVENTS, hookState()", "lines": "L7-17, L97-118", "why": "the new event, mapped to waiting" },
        { "path": "src/main/hookEvent.test.ts", "action": "edit", "anchor": "test('hookState maps every event to a pet state'), test('hookState on the parsed fixtures')", "lines": "L113-138", "why": "mapping, and tool name and input dropped" },
        { "path": "src/main/fixtures/hooks/permission-request.json", "action": "create", "anchor": "", "lines": "", "why": "a hand-written PermissionRequest body" },
        { "path": "src/main/hookListener.test.ts", "action": "edit", "anchor": "post(), after test('the right token reaches the callback with only the kept fields')", "lines": "L11-23, L47-55", "why": "204 with an empty body" },
        { "path": "src/main/claudeHooks.test.ts", "action": "edit", "anchor": "test('hasPromptlingHooks')", "lines": "L124-142", "why": "an install without the new event is repaired" },
        { "path": "src/main/outside.ts", "action": "edit", "anchor": "createOutside()", "lines": "L58-96", "why": "isWaiting(session)" },
        { "path": "src/main/outside.test.ts", "action": "edit", "anchor": "after test('ended removes and clear empties')", "lines": "L71-80", "why": "isWaiting tests" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "hookListener onEvent", "lines": "L427-441", "why": "skip the late Notification for a prompt already shown" },
        { "path": "e2e/claude-code-sessions.spec.ts", "action": "edit", "anchor": "after test('an API error shows failed, then settles')", "lines": "L111-116", "why": "PermissionRequest reaches the pet" },
        { "path": "e2e/install-hooks.spec.ts", "action": "edit", "anchor": "EVENTS", "lines": "L12", "why": "the tenth event" },
        { "path": "docs/claude-code-sessions.md", "action": "edit", "anchor": "'It adds one `http` hook for each of these 9 events'; 'The `Notification` hook only fires for permission prompts.'", "lines": "L41, L53", "why": "10 events, and why both permission events" }
      ],
      "read_first": ["src/main/hookEvent.ts", "src/main/claudeHooks.ts L39-114", "src/main/hookListener.ts L34-46", "src/main/outside.ts", "src/main/main.ts L401-441", "src/main/fixtures/hooks/pre-tool-use.json"],
      "steps": [
        "hookEvent.ts: add 'PermissionRequest' to HOOK_EVENTS right after 'PreToolUse', and case 'PermissionRequest': return 'waiting' in hookState(). Notification with permission_prompt stays as it is.",
        "Do not change claudeHooks.ts or hookListener.ts. withPromptlingHooks, hasPromptlingHooks and the consent text already follow HOOK_EVENTS (no matcher, so every tool counts), and the listener already answers 204 with no body. An empty 204 is no decision: Promptling only watches.",
        "Fixture permission-request.json: the shape of pre-tool-use.json with hook_event_name 'PermissionRequest', a tool_name, and a tool_input holding the text SECRET. hookEvent.test.ts: parsing it keeps only event, session and cwd, no SECRET in the result, and hookState gives 'waiting'.",
        "hookListener.test.ts: POST a PermissionRequest body with the right token; the status is 204, the response body is empty and the event reaches the callback. post() throws the body away today, so read it in this test with its own small request helper.",
        "claudeHooks.test.ts: take withPromptlingHooks({}, P, T), delete hooks.PermissionRequest (an install from before this change): hasPromptlingHooks is false, and withPromptlingHooks on it gives exactly one group for every event in HOOK_EVENTS.",
        "outside.ts: createOutside returns isWaiting(session: string): boolean (prune first, then state === 'waiting'). Test: waiting, another state, an unknown session, an expired one.",
        "main.ts onEvent, right after the s === undefined check: if (e.event === 'Notification' && outside.isWaiting(e.session)) return; with a comment: Claude Code sends this seconds after PermissionRequest for the same prompt, and a dismissed alert must not come back. A second PermissionRequest still alerts. hookSeen keeps counting before this line.",
        "e2e/claude-code-sessions.spec.ts: new test: hook('PermissionRequest', A) gives row '6' and lines ['alpha: waiting for you']; perm(A) after it changes nothing; hook('PostToolUse', A) gives row '7'; then idle(). e2e/install-hooks.spec.ts: add 'PermissionRequest' to EVENTS after 'PreToolUse'.",
        "docs/claude-code-sessions.md: '9 events' becomes '10 events' and the list names `PermissionRequest` after `PreToolUse`. Replace the Notification bullet with: `PermissionRequest` fires as soon as a permission prompt shows. `Notification` is a fallback that comes a few seconds later. Promptling only watches: it never answers a prompt."
      ],
      "done_when": "hookListener.test shows 204 with an empty body for a PermissionRequest, claudeHooks.test shows an older install gets the hook, and the pet waits on a PermissionRequest in claude-code-sessions.spec; the real prompt is a hand check",
      "verify": ["npm test", "npx playwright test --project=fake e2e/claude-code-sessions.spec.ts e2e/install-hooks.spec.ts e2e/hooks-listener.spec.ts e2e/bell-alerts.spec.ts"],
      "commit": "M2.8-5.2: alert as soon as a permission prompt shows"
    },
    {
      "id": "M2.8-5.3",
      "title": "Pet alert",
      "type": "feature",
      "area": "pets",
      "size": "M",
      "risk": "medium",
      "wave": 3,
      "depends_on": ["M2.8-5.2"],
      "files": [
        { "path": "src/main/alerts.ts", "action": "edit", "anchor": "after alertTarget() (from 5.1)", "lines": "", "why": "replySeen()" },
        { "path": "src/main/alerts.test.ts", "action": "edit", "anchor": "end of file", "lines": "L112", "why": "replySeen table" },
        { "path": "src/main/outside.ts", "action": "edit", "anchor": "pickShown(), Entry, createOutside()", "lines": "L11-13, L41-97", "why": "a held alert wins; seen(session)" },
        { "path": "src/main/outside.test.ts", "action": "edit", "anchor": "test('pickShown: the in-app state wins unless idle')", "lines": "L109-116", "why": "tests for both" },
        { "path": "src/main/petFormat.ts", "action": "edit", "anchor": "after ROWS", "lines": "L52-62", "why": "holdDurations()" },
        { "path": "src/main/petFormat.test.ts", "action": "edit", "anchor": "test('ROWS follows the Codex row order and frame counts')", "lines": "L111", "why": "holdDurations test" },
        { "path": "src/main/petWindow.ts", "action": "edit", "anchor": "current, createPet() and its ipcMain.on('pet:drag'), setPet(), playRow()", "lines": "L17, L49-108, L111-116, L129-134", "why": "play a held row; pet:click" },
        { "path": "src/preload/petPreload.ts", "action": "edit", "anchor": "exposeInMainWorld('petWindow')", "lines": "L13-17", "why": "click()" },
        { "path": "src/renderer/pet.ts", "action": "edit", "anchor": "petWindow type; pointerdown, pointermove, lostpointercapture handlers", "lines": "L3-7, L14-33", "why": "a press without a drag is a click" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "onAlertOpen, dismissAlert", "lines": "L113-122", "why": "the source comes with alert:open; openAlert() replaces dismissAlert()" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "pet API type; openAlert(); alertBell click and pet.onAlertOpen", "lines": "L269-271, L490-500, L1138-1140", "why": "main decides what opens" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "w.on('show'); onToastClick(); alertsChanged(); unseen() and seenCheck(); showPet() and lastRow; outsideStatus(); showChat(); runReply(); deleteChat(); createPet call; ipcMain.on('alert:dismiss')", "lines": "L230-234, L291-293, L309-312, L342-346, L405-424, L475-478, L635-639, L820-834, L974-1002, L1142-1152, L1195", "why": "hold the row, one openAlert(), seen means its own chat is showing" },
        { "path": "e2e/claude-code-sessions.spec.ts", "action": "edit", "anchor": "test('an API error shows failed, then settles')", "lines": "L111-116", "why": "a failed session now holds" },
        { "path": "e2e/one-alert.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the bullet's smoke spec, pet part (5.5 adds to it)" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-5-one-alert.md (The pet alert, Open questions 1, 2 and 4)", "src/main/main.ts L105-155, L225-362, L401-478, L776-860", "src/main/petWindow.ts", "src/renderer/pet.ts", "src/renderer/renderer.ts L448-531, L857-866, L1055-1091", "e2e/bell-alerts.spec.ts", "e2e/away.ts"],
      "steps": [
        "outside.ts: pickShown(own, outside, held?: PetState) returns held ?? (own !== 'idle' ? own : outside). Entry gets seen?: true; createOutside returns seen(session: string): void that sets it; current() counts a seen entry as 'idle', while sessions() still gives its real state (the tray must keep saying 'waiting for you'). A new event replaces the entry, so seen resets by itself. Test all of this.",
        "petFormat.ts: export const HOLD_REST_MS = 1500 and export const holdDurations = (d: number[]) => [...d.slice(0, -1), HOLD_REST_MS]. Test: same length, only the last frame changed.",
        "petWindow.ts: playRow(row: number, hold = false) remembers both, and setPet() replays both. With hold, a row whose ROWS entry has loop false is sent with durations holdDurations(...) and loop true, so the wave and the failed row repeat with a rest. Rows that loop already are sent unchanged, and playRow(row) alone behaves exactly as before (pet-format.spec checks it).",
        "main.ts showPet(force): const a = alerts.current(); const held = targetOf(a) === 'pet' ? ALERT_STATE[a.kind] : undefined; const row = STATE_ROW[pickShown(own, outside.current(), held)]. Replace lastRow with a key made of the row and whether it is held. Call playRow(row, !!held) when the key changed, or when force is set and nothing is held (a mood change must not restart a held row). Call showPet(false) at the end of alertsChanged(); showPet must never call alertsChanged. outsideStatus().shown passes held too.",
        "Leave createMood and petState.ts alone. The in-app mood may settle to idle after 3 s behind a held alert; when the alert is seen the pet shows what is true then.",
        "alerts.ts: export function replySeen(o: { visible: boolean; compact: boolean; mode: string; sameChat: boolean }): boolean. Not visible -> false. compact and mode 'collapsed' -> false. An open chat (mode 'chat', or not compact) -> sameChat. Anything else -> true. Test every branch.",
        "main.ts: replace unseen() with !replySeen({ visible: !!win?.isVisible(), compact, mode, sameChat: shownChat === replyChat }). Call seenCheck() at the end of showChat() too. In w.on('show') run seenCheck() before mood.shown(). In deleteChat(), when replyChat === id, clear the 'reply' alert and call alertsChanged(), so a click never opens a deleted chat.",
        "main.ts: export function openAlert(): void. Return when win is null. const a = alerts.current(). No alert: showWindow() and return (a notification clicked late). a.source 'outside': showWindow() only when the box is hidden, alerts.clear(a.id), outside.seen(the session: a.id without its 'outside:' prefix), alertsChanged(), popUpTray(), return. a.source 'reply' with replyChat set and shownChat !== replyChat: void openChat(replyChat) and return. Else showWindow() and send alert:open with a.source. onToastClick() just calls openAlert().",
        "main.ts IPC: replace ipcMain.on('alert:dismiss') with ipcMain.on('alert:click'): keep the sender check; when targetOf(alerts.current()) is not 'bell', call alertsChanged() (the bell was stale) and return; else openAlert().",
        "preload.ts: onAlertOpen passes the source to its callback, only when it is 'approval' or 'reply'. openAlert() sends alert:click and replaces dismissAlert(). Update the pet type in renderer.ts.",
        "renderer.ts: the bell's click calls pet.openAlert(). openAlert(source) is now only the pet.onAlertOpen callback: return when !compact. 'approval': setMode('chat') if mode is not 'chat', then allowOnce.focus(). 'reply': return if mode is 'chat' or 'finished' (it is on screen); keep the existing fillDone line; then doneKept ? setMode('finished') : expand('chat'). It must not read shownAlert, which is null when the pet has the alert.",
        "pet.ts: add body.addEventListener('pointerup', () => { if (down && !moved) petWindow.click(); }) (pointerup comes before lostpointercapture, and a cancelled press is not a click). petPreload.ts: click: (): void => ipcRenderer.send('pet:click'). petWindow.ts: ipcMain.on('pet:click') with the same sender check as pet:drag calls on.click(). main.ts passes click: () => { if (targetOf(alerts.current()) === 'pet') openAlert(); }, so a click with no alert still does nothing (pet.spec checks it). The drag code is not touched.",
        "e2e/claude-code-sessions.spec.ts: the API error test becomes 'an API error holds the failed row until the session ends': row '5', still '5' after 4 s, then idle().",
        "e2e/one-alert.spec.ts: launch like bell-alerts.spec (serial, free port, temp profile, FakeBridge, temp CLAUDE_CONFIG_DIR, compact, hooks on, reducedMotion 'reduce') but with the pet on, and wait for pet.html visible. The pet's row is #pet data-row in pet.html; click it with petPage.click('#pet').",
        "one-alert.spec tests: (1) PermissionRequest: row 6, target 'pet', bell hidden, no toast; click: current null, row 0; the late perm() for the same session changes nothing. (2) StopFailure: row 5, still 5 after 4 s; click: row 0. (3) A reply that ends on the collapsed pill (as in bell-alerts.spec): row 3, still 3 after 4 s; click: mode 'finished', row 0. (4) The same again, but first click #ask (a new chat): the alert stays; click the pet: the reply's chat opens (check #chat-title) and current is null. (5) An alert while a /slow reply runs: row 6.",
        "one-alert.spec drag test: with an alert up, stub screen.getCursorScreenPoint in main as e2e/away.ts does, press on the pet, move 30px, release: the box's x changed and the alert is still there. Last test: togglePetHidden with an alert up shows the bell; togglePetHidden again hides the bell and gives row 6."
      ],
      "done_when": "in one-alert.spec each kind holds past 4 s until it is seen, a click opens the card, the reply's own chat or clears the outside alert, and a drag moves the box and opens nothing",
      "verify": ["npm test", "npx playwright test --project=fake e2e/one-alert.spec.ts e2e/bell-alerts.spec.ts e2e/view-chat.spec.ts e2e/claude-code-sessions.spec.ts e2e/pet.spec.ts e2e/pet-format.spec.ts e2e/approvals.spec.ts e2e/tool-activity.spec.ts e2e/finished-card.spec.ts"],
      "commit": "M2.8-5.3: the pet holds an alert until you see it, and a click opens it"
    },
    {
      "id": "M2.8-5.4",
      "title": "Chat bar alert",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 4,
      "depends_on": ["M2.8-5.3"],
      "files": [
        { "path": "src/renderer/alertView.ts", "action": "create", "anchor": "AlertView, parseAlert(), PILL_TEXT, ALERT_ICON, stripAction()", "lines": "", "why": "the checks and texts, without DOM" },
        { "path": "src/renderer/alertView.test.ts", "action": "create", "anchor": "", "lines": "", "why": "node --test" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/alertView.test.js" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#chat-head, #ask, #alert-bell", "lines": "L19-28, L61-67", "why": "the bell moves inside the Ask button; the strip goes under the header" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ":root Clay tokens; #alert-bell rules and @keyframes bell-ring; reduced-motion block; body.leaving :is(#chat-head, #chat-stage); body[data-mode=chat] .user", "lines": "L79-88, L109-121, L195-198, L215, L282", "why": "the draft" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "AlertView, ringBell(), showAlert(); setMode() ringBell call; chatHeight(); #ask click; alertBell click", "lines": "L455-489, L983, L999-1008, L1133-1139", "why": "draw the pill and the strip" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "openAlert (from 5.3)", "lines": "", "why": "dismissAlert(n)" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "ipcMain.on('alert:click') (from 5.3)", "lines": "", "why": "alert:dismiss" },
        { "path": "src/README.md", "action": "edit", "anchor": "renderer table, icons.ts row", "lines": "L120", "why": "a row for alertView.ts" },
        { "path": "e2e/bell-alerts.spec.ts", "action": "edit", "anchor": "tests that read data-ring or the bell's aria-label", "lines": "L103-119, L136-175, L265-276", "why": "labels, rocking, strip" },
        { "path": "e2e/view-chat.spec.ts", "action": "edit", "anchor": "test('a reply sent in the chat box stays there and fills no card; Esc then shows the pill')", "lines": "L72-81", "why": "your messages are on the right" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-5-one-alert.md (The chat bar alert, The draft in numbers, Open question 3)", "src/renderer/index.html", "src/renderer/style.css L64-235 and L270-341", "src/renderer/renderer.ts L448-531, L961-1040, L1131-1200", "src/renderer/icons.ts", "e2e/bell-alerts.spec.ts", "e2e/ask-pill.spec.ts"],
      "steps": [
        "alertView.ts: move the AlertView type and the checks from showAlert() into parseAlert(a: unknown): AlertView | null (known kind and source, string label cut to 120, number n). PILL_TEXT: 'Needs you', 'Reply ready', 'Reply failed'. ALERT_ICON: needs-you 'bell-ring', ready 'bell-dot', error 'triangle-alert'. stripAction(a): null for source 'approval' (its card is already in the chat box), 'Open' for ready, else 'Dismiss'. Test good, missing, wrong and very long values, and every kind.",
        "index.html: inside #ask, between the spark svg and .ask-label, add <span id=\"alert-bell\" aria-hidden=\"true\" hidden></span>, and delete the old #alert-bell button. After #chat-head add <div id=\"alert-strip\" hidden><span id=\"strip-icon\" aria-hidden=\"true\"></span><span id=\"strip-text\"></span><button type=\"button\" id=\"strip-action\"></button></div>. It is not compact-only: the full box has no pill, so the strip is its chat bar alert.",
        "renderer.ts showAlert(): with an alert set body.dataset.alert to the kind; #alert-bell gets data-kind, the icon from iconSvg and two empty spans with classes 'arc left' and 'arc right'; .ask-label gets PILL_TEXT by textContent; #ask gets aria-label PILL_TEXT + ': ' + label, and the label as title. Without one put back the texts read from the page at startup ('Ask Promptling…', aria-label 'Ask Promptling') and remove the title. Delete ringBell(), rung, data-ring, the animationend listener and the call in setMode().",
        "renderer.ts strip: hidden when stripAction is null, else data-kind, icon, label by textContent, and the action as button text. Open calls pet.openAlert(); Dismiss calls pet.dismissAlert(n). If the button has the focus when the strip hides, focus #input. Call refit() after every change. In chatHeight() add the strip's offsetHeight plus its margin-top when it is not hidden, as is done for the approval card.",
        "renderer.ts: a new alert (n changed) also sets the #stage-live text to the label, so a screen reader hears it; clear it when the alert goes, only if it still holds that label. The #ask click handler, after its askHeld check: if there is a shown alert, call pet.openAlert() and return, else compose(). Remove the separate bell click listener (the click bubbles to #ask). Holding and dragging the pill stay as they are.",
        "preload.ts: dismissAlert: (n: number): void sends alert:dismiss with n; add it to the pet type in renderer.ts. main.ts ipcMain.on('alert:dismiss', (e, n: unknown)): sender check; const a = alerts.current(). If there is none, n !== a.n, a.source is 'approval' or targetOf(a) is not 'bell': alertsChanged() and return. Else alerts.clear(a.id), outside.seen(session) for an outside one, alertsChanged(). No tray menu: Dismiss only dismisses.",
        "style.css pill: add tokens --clay-accent-soft: #f8e9e2 and --clay-danger-soft: #f6e3de. Replace the #alert-bell rules: an 18px inline box, position relative, svg 18px with stroke-width 1.5, colour var(--clay-accent), and var(--clay-danger) for error. With body[data-alert] hide .spark; the 16px padding and 8px gap stay. Error label font-weight 700. The needs-you border is an outline on #bar (1.5px solid var(--clay-accent), outline-offset -1.5px) for body[data-mode=collapsed][data-alert=needs-you], so it follows the radius, shifts nothing and survives the hover shadow. Keep var(--shadow).",
        "style.css rocking: delete @keyframes bell-ring and the data-ring rules. Arcs: 4x10px, absolutely placed just outside the glyph (left: -6px or right: -6px, vertically centred), a 1.5px curved outer edge in currentColor, opacity 0. One 700 ms infinite cycle: rest until 57%, rotate(-12deg) with the right arc visible at 71.5%, rotate(12deg) with the left arc visible at 86%, rest at 100%. Rotate the svg, never #alert-bell itself (tests click it). Only transform and opacity animate, and only for body[data-mode=collapsed][data-alert=needs-you]. The rule body[data-mode] * { animation: none !important } in the reduced-motion block already stops it; check it does.",
        "style.css strip: flex, align-items center, margin 8px 10px 0, padding 8px 8px 8px 12px, gap 10px, radius 14px, 12px medium text in var(--clay-ink), flex none. Icon 18px, stroke-width 1.5, coloured as on the pill. Text takes the space left and ends in an ellipsis (folder names can be 40 characters). Backgrounds: --clay-accent-soft, --clay-bubble, --clay-danger-soft; the error text is bold. Button 28px high, radius 14px, 12px medium, white, no border; Open is var(--clay-accent-fill) with white text; a visible focus-visible outline like the approval buttons. Hide the strip in compact modes other than chat, and add it to the body.leaving fade with #chat-head.",
        "style.css messages: body[data-mode=chat] .user gets align-self: flex-end, and its comment no longer says left. Claude's replies stay left. The full box already has yours on the right.",
        "bell-alerts.spec.ts: check the pill's text for each kind ('Needs you', 'Reply ready', 'Reply failed'), the width still 160, #ask's aria-label containing 'Claude in alpha needs you' and no '/', and 'Ask Promptling…' back after the click. Rocking: the svg's computed animationName is not 'none' with no-preference and is 'none' with reduce. Replace every data-ring check.",
        "bell-alerts.spec.ts strip test: in the chat box perm(A) shows 'Claude in alpha needs you' with Dismiss, #box is at most 400 high, and Dismiss clears it. Then leave a reply to end on the pill, send 'chat:new' to the box with webContents.send (what the tray's New chat does): the strip says 'Claude in Promptling has a reply ready'; Open brings that chat back and current is null.",
        "view-chat.spec.ts: a .msg.user right edge is within 1px of the #messages content's right edge, and a .msg.claude left edge is at its left edge. package.json: add dist/renderer/alertView.test.js after dist/renderer/icons.test.js. src/README.md: alertView.ts row: checks an alert from main and picks its words, icon and button."
      ],
      "done_when": "the pill, strip and messages match 'The draft in numbers', the bell's animation-name is none with reduced motion, and bell-alerts.spec.ts covers the labels, the strip and both motion settings",
      "verify": ["npm test", "npx playwright test --project=fake e2e/bell-alerts.spec.ts e2e/one-alert.spec.ts e2e/view-chat.spec.ts e2e/ask-pill.spec.ts e2e/compact.spec.ts e2e/fixed-window.spec.ts e2e/ui-polish.spec.ts e2e/ui-tweaks.spec.ts e2e/stage-pill.spec.ts e2e/empty-chat.spec.ts e2e/chat-ui.spec.ts"],
      "commit": "M2.8-5.4: alerts on the pill and in the chat box"
    },
    {
      "id": "M2.8-5.5",
      "title": "Settings, tests and docs",
      "type": "e2e",
      "area": "settings",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.8-5.4"],
      "files": [
        { "path": "src/main/settings.ts", "action": "edit", "anchor": "Settings.companion, companionOn(), companionView()", "lines": "L16, L71-80", "why": "remove them" },
        { "path": "src/main/settings.test.ts", "action": "edit", "anchor": "test('the companion is on by default; only a real false turns it off') and the test after it", "lines": "L3, L160-170", "why": "replace with: a saved companion value changes nothing" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "settings import; petHeight; alertNow(); togglePetHidden(); setCompanion(); createPet call; isCompanionOn and toggleCompanion in createTray", "lines": "L13, L62, L275-279, L888-906, L1195, L1220-1221", "why": "read pet.enabled and alerts.level directly" },
        { "path": "src/main/tray.ts", "action": "edit", "anchor": "TrayActions isCompanionOn and toggleCompanion; the Companion menu item", "lines": "L17-18, L65-66", "why": "remove the switch" },
        { "path": "e2e/bell-alerts.spec.ts", "action": "edit", "anchor": "test('Companion off hides the pet and the alerts in one go; on brings both back')", "lines": "L230-263", "why": "delete it with the feature" },
        { "path": "e2e/one-alert.spec.ts", "action": "edit", "anchor": "end of file (from 5.3)", "lines": "", "why": "old companion value, silence, snooze and reduced motion" },
        { "path": "README.md", "action": "edit", "anchor": "## Alerts; the companion and alerts rows of the settings table", "lines": "L59-65, L80-81", "why": "one place per alert, no Companion" },
        { "path": "docs/tools.md", "action": "edit", "anchor": "'if the box is hidden Windows shows a notification (see Alerts in the README)'", "lines": "L83", "why": "Off or snoozed gives no notice" },
        { "path": "docs/claude-code-sessions.md", "action": "edit", "anchor": "## What it does", "lines": "L9-22", "why": "a held alert, and where it shows" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-5-one-alert.md (Where an alert goes, Decisions)", "src/main/settings.ts L1-80", "src/main/main.ts alertNow(), armSnooze(), snoozeAlerts(), togglePetHidden(), setCompanion()", "src/main/tray.ts", "e2e/one-alert.spec.ts", "e2e/install-hooks.spec.ts L42-47"],
      "steps": [
        "Remove the switch: companion in Settings, companionOn(), companionView(), setCompanion(), both tray actions, the menu item and its comment. Where companionView was read, use petSettings(loadSettings()).enabled for the pet and alertSettings(all).level in alertNow(). Drop imports nobody uses any more. Grep src, e2e and README for 'companion' (any case) at the end: only the old-value tests and the word in README L3, package.json and claudeBridge.ts may remain.",
        "A saved companion: false is ignored. The pet follows pet.enabled and alerts follow alerts.level, so both come back unless Hide pet or Alerts Off is set. Do not migrate it and do not delete the key: the switch was never released, and saveSettings keeps unknown keys, which does no harm.",
        "settings.test.ts: replace the two companion tests with one: parseSettings of a file with companion false gives petSettings enabled true and alertSettings level 'needs-you'; with pet.enabled false and alerts.level 'all' next to it, those values win.",
        "Delete the Companion test in bell-alerts.spec.ts (its feature is gone; re-routing by Hide pet is covered in one-alert.spec.ts).",
        "one-alert.spec.ts, own describe with its own profile and launch: settings.json has companion: false, compact, hooks on. The pet window is visible, and an outside prompt gives target 'pet'. Then alerts Off: target 'none', bell hidden; box hidden: no new toast.",
        "one-alert.spec.ts, snooze across a restart: same profile, now with pet.enabled false. call('snoozeAlerts', true) saves alerts.snoozeUntil about an hour ahead. Close the app (after pet.html has loaded). Rewrite only alerts.snoozeUntil to Date.now() + 15000 and launch again with reducedMotion 'reduce'. alertStatus().snoozed is true; post a PermissionRequest: target 'none' and the bell hidden. Then only watch the page: the bell shows by itself (timeout 30 s), which proves the timer re-routes. After that snoozed is false.",
        "Same launch, reduced motion: with 'Needs you' on the pill, the svg's animationName is 'none', its transform is 'none' and document.getAnimations() has nothing running. Switch to no-preference and see the bell animate, so the test can fail.",
        "README Alerts section, in short plain sentences: every alert shows in one place. Pet visible: it holds its waiting, failed or waving animation until you see the alert; click it to open what raised it. Pet hidden: the pill says Needs you, Reply ready or Reply failed, and an open chat box shows a strip. Box hidden: a Windows notification. Keep the paragraph on levels and Snooze, saying that Off and Snooze silence all three. Delete the Companion paragraph and the companion settings row; the alerts row says 'When alerts show'.",
        "docs/tools.md: after the notification sentence add: With alerts Off or snoozed there is no notification, so a hidden card is denied after 5 minutes without you knowing.",
        "docs/claude-code-sessions.md: the 'It failed' row says the pet stays failed until you see it. The chat-comes-first bullet adds: except when a session needs you or failed, then the alert shows. The permission prompt bullet says it shows on the pet, else in the chat bar, else as a notification that names the folder only.",
        "Run the full npm run e2e. The main session runs npm run e2e:real afterwards."
      ],
      "done_when": "no Companion switch or code is left, an old companion: false changes nothing, the snooze ends by itself after a restart, nothing animates with reduced motion, and docs/tools.md says a hidden approval gives no notice when alerts are Off or snoozed; npm test and npm run e2e pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.8-5.5: remove the Companion switch, test snooze and reduced motion, update the docs"
    }
  ]
}
```

</details>
