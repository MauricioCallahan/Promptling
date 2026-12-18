# Plan: Milestone 2.7, bullet 1 (Stage pill while Claude works)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 1. The how for the whole milestone: `docs/milestones/m2.7/plan.md`.

Sending in the compact box no longer grows it into the transcript: the input morphs into a small pill that says what Claude is doing, with a Stop button, and the pet sits just above whatever is drawn. Branch: `m2.7-1-stage-pill`, from `development` at 611de57 (M2.6 merged).

**Done when** in the compact box (`ui.compact` on) sending a prompt turns the `360 x 52` input into a stage pill in the same spot, saying "Thinking" and then "Writing", with a working Stop; the window stays `384 x 76` and clicks next to the pill reach the app underneath; the pet plays its thinking row with nothing drawn on or next to it; the pet stands just above the drawn bar, pill or stage pill (about 12px of air, as in the Figma v2 board, never overlapping it); and `e2e/stage-pill.spec.ts` passes.

## Design source

- **Look:** Figma "ClaudePet-ChatBars", page "Promptling · Chat bars v2" (board `75:118`), row **Clay**. The user is happy with v2, so it wins over the older Page 1 frames for colours, sizes and icons.
- **Stage pill and flow:** Page 1 section "M2.7 · Prompt flow" (`48:2`): component Stage pill `48:6` (dots, label, small square Stop), frames `48:51` to `48:90`. Timings from the animated draft linked in `milestone-2.7.md`.
- **Pet:** v2 draws the pet with 12px between its body and the drawn pill or bar in every state (pet `75:148` bottom at y 352, pill `75:140` top at y 364). That is the target for the new pet-position item (task 1.4).

## What exists today (development at 611de57)

- **Renderer modes** (`src/renderer/renderer.ts`): `type Mode = 'collapsed' | 'compose' | 'chat'` (L527), `setMode()` (L534), `fit()` (L554), `collapse()` (L567), `expand()` (L576), `compose()` (L586), `pet.onCollapse()` (L593), `checkInside()` (L628). The submit handler (L51-63) calls `resetChat` for a new chat, `send()`, then `setMode('chat')` in compact mode. `setState()` (L30) swaps `#send` between Send and Stop; `armSlow()` (L25) writes "Still working, this one is taking a while…" into `#thinking` after `SLOW_MS` (60s).
- **Main** (`src/main/main.ts`): `MODES = ['collapsed', 'compose', 'chat']` (L45), `fitBox()` (L56) sizes the window as `BAR_HEIGHT + 2 * MARGIN` (76) in every mode but chat, `box:fit` handler (L731) checks the mode against `MODES`. `w.on('blur')` (L161) sends `box:collapse(false)` and `w.on('hide')` (L164) always sends `box:collapse(true)`. `onHotkey()` (L638) hides a visible, focused box unless it is collapsed. `runReply()` (L433) already drives the pet: `mood.event('send' | 'text' | 'tool' | 'end' | 'stop' | 'error')`.
- **Pet** (`src/main/petState.ts`): `nextState()` and `STATE_ROW` already map send to thinking (row 7), a running tool to working (row 1), end to replied (row 3). `src/main/petWindow.ts` `place()` (L16) puts the pet window's bottom edge on the box **window's** top edge via `petPosition()` (`src/main/bounds.ts` L27), and only moves it on the box's `move` / `resize` events.
- **Why the pet floats high:** the compact window has a 12px transparent margin, and the collapsed pill (44 tall) sits at the bottom of a 52px slot, so the drawn pill starts 20px below the window top (12px for the input bar). Pip's sprite also has 11 to 14px of empty rows under its feet at the 96 x 104 size (measured from `assets/pets/pip/spritesheet.png`, rows 0 to 6; row 7 thinking has 12 to 18). So today the visible gap is about 31px over the pill and 23px over the input bar; v2 draws 12.
- **Preload** (`src/preload/preload.ts`): `fitBox(mode: 'collapsed' | 'compose' | 'chat', height)` (L69), `onCollapse` (L88).
- **Specs:** `e2e/compact.spec.ts` runs with compact on and `PROMPTLING_BRIDGE=fake`; its test "sending starts the chat and the window grows upward" (L91) expects `chat` after send and must change. `e2e/pet.spec.ts` runs compact off and checks the pet sits exactly on the box's top edge (`onTop`); it must keep passing unchanged.

## Decisions (suggested defaults; change before 1.1 starts)

1. **Until the Finished card exists (bullet 3), a reply that ends, errors or is stopped morphs the pill into `chat` mode, as today.** The milestone said Stop goes to a "Stopped" card, but `finished` is bullet 3. Ending in `chat` keeps bullet 1 shippable on its own; bullet 3 swaps that one target for `finished`. The 1.3 and 1.5 "Done when" lines are reworded to match.
2. **The pill's Stop is a new `#stop` button inside the new `#stage` layer**, not the form's `#send`: `#send` lives in the 360-wide `#form`, which is clipped by the narrower pill. `#stop` has the text "Stop" (font-size 0, drawn as a 10px square, `aria-label` "Stop") and calls the same path as the form's Stop (`pet.stopReply()`). `#send` keeps toggling Send/Stop as today, so the full box and the existing specs don't change.
3. **The mode list is shared** by a new electron-free `src/main/modes.ts` (`export const MODES = [...] as const; export type Mode`), used by `main.ts` and `preload.ts`. The renderer is built separately (ESM, `src/renderer` excluded from the main tsconfig), so it keeps its own `type Mode` and a unit test in `src/main/modes.test.ts` reads `src/renderer/renderer.ts` and checks its `type Mode` line lists the same names in the same order. (plan.md wanted `src/renderer/modes.ts`; main can't import from the renderer build.)
4. **Stage pill width in this bullet:** `stage.ts` exports `stageWidth(labelPx)` = `clamp(160, labelPx + 102, 260)`; the renderer measures the label with a hidden span and sets `--stage-w`. No width transition yet; bullet 2.4 adds the 200ms width and 180ms label motion.
5. **Colour tokens:** this bullet adds the v2 Clay tokens at the top of the compact block in `style.css` (`--surface #faf9f5`, `--line #d8d5cb`, `--ink #2f2c24`, `--accent #c96442`, `--bubble #efeae0`, `--muted #73726c`), named after the v2 swatches so issue #34 (themes) can swap them later. Only the stage pill uses them now; bullet 5 restyles the rest.
6. **Pet position (new item, in 1.4):** main knows where the drawn part starts in each mode, so `bounds.ts` gets a pure `drawnTop(mode, compact)`: 20 in `collapsed` and `working` (a 44 pill at the bottom of the 52 slot, plus the 12 margin), 12 in every other compact mode, 0 with compact off. The pet window's bottom edge goes on the **drawn** top instead of the window top. The pet window itself never covers the bar (its whole 96 x 104 rectangle takes clicks), and the sprite's own empty rows under its feet give the visible gap: 11 to 14px for Pip, matching v2's 12. When the drawn top moves **up** (pill → input) the pet moves at once; when it moves **down** (input → pill or stage pill) it moves after the 250ms morph, so it never overlaps a bar that is still shrinking. `roomForPet` is left as it is (the pet still has at least its own height of room).

## Tasks

- [ ] **M2.7-1.1 Working mode.** New `src/main/modes.ts` (decision 3) with `working` added: `['collapsed', 'compose', 'working', 'chat']`. Main imports `MODES` and `Mode` from it; `fitBox()` keeps `384 x 76` for `working`; the preload's `fitBox` takes `Mode`. In the renderer, add `working` to `type Mode` and `PLACEHOLDER`; the submit handler sets `working` instead of `chat` in compact mode (`resetChat` for a new chat stays). Text still streams into `#messages`, hidden in `working` like in `compose`. New `#stage` layer inside `#bar` in `index.html`: `.dots` (three 6px dots), `#stage-label` (`aria-live="polite"`) and `#stop` (decision 2). `style.css`: in `working`, `#bar` is `var(--stage-w, 160px) x 44`, radius 22, centered; `#form` and `.pill` fade out, `#stage` fades in, with the same 250ms `--morph` and `--ease` as 2.5 (instant with reduced motion, already covered by the `body[data-mode] *` override). Clay tokens (decision 5). `checkInside()` uses `#bar` in `working` (already true: only `chat` uses `#box`). While working, Esc and `box:collapse(false)` (a click outside) do nothing. When the reply ends or errors (`onReplyEnd`, `onReplyError`), go to `chat` (decision 1).
  _Done when:_ sending in the compact box shows the pill in the same spot as the input, the window stays `384 x 76`, clicks next to the pill reach the window underneath, and the reply ends in the chat box as today.
- [ ] **M2.7-1.2 Stage label.** New pure `src/renderer/stage.ts`: `type Stage = 'Thinking' | 'Writing' | 'Still thinking…'`-style plain strings, `nextStage(stage, event)` with events `send`, `text`, `slow`, `end`, `error`, `stop` (send → Thinking, text → Writing, slow → "Still thinking…" only while Thinking, end/error/stop → none), and `stageWidth(labelPx)` (decision 4). `renderer.ts` keeps the current stage, feeds it from `send()`, `onReplyChunk`, `armSlow`'s timer, `onReplyEnd`, `onReplyError` and Stop, and writes `#stage-label.textContent` only when the label changes (so it is announced once). In compact mode `armSlow()` writes "Still thinking…" to the pill instead of the long `#thinking` sentence; the full box keeps its sentence. Add `dist/renderer/stage.test.js` to `npm test`.
  _Done when:_ `stage.test.ts` covers send → Thinking → Writing → end, stop, error, the slow text (and that slow after Writing changes nothing), `stageWidth` at 0, 100 and 400px, and a label is never set through `innerHTML`.
- [ ] **M2.7-1.3 Stop and hide/show while working.** `#stop` ends the reply as `#send`'s Stop does; the pill then goes to `chat` with what was written so far (decision 1). The hotkey on a visible, focused box in `working` hides it and the reply keeps running (`onHotkey()` already does this; add a comment). Change `w.on('hide')` in main to send a new `box:restore` instead of `box:collapse(true)` (preload `onRestore`), and let the renderer choose: from `working`, stay in `working`; if the reply ended while hidden, open in `chat`; every other mode collapses instantly as today (the old `onCollapse(true)` branch moves into the restore handler). Reopening shows the pet's state as `mood.shown()` already does.
  _Done when:_ Stop during a long reply ends in the chat box with the partial text, hide → show during a reply returns to the pill, and hide → show after the reply ended while hidden opens the chat box.
- [ ] **M2.7-1.4 Pet: no bubbles, and closer to the bar.** (a) The pet shows the stage only through its rows. `petState.ts` already maps them (thinking row 7 for Thinking and Writing, working row 1 for a tool, replied on end); add the missing tests, and a `pet.spec`-style check that `pet.html` has no text node or bubble element. (b) **New:** the pet stands just above the drawn part (decision 6). `bounds.ts`: `drawnTop(mode, compact)` and `petPosition(box, pet, area, top = 0)` (the pet's bottom at `box.y + top`, same clamps). `petWindow.ts`: keep the current `top`, add `export function setPetTop(top: number, delayMs = 0)` that re-places the pet at once or after `delayMs` (a newer call cancels a pending one). `main.ts` `fitBox()` calls `setPetTop(drawnTop(mode, compact), down ? 250 : 0)`, where `down` means the new top is lower than the last one. Compact off passes 0, so the full box is unchanged.
  _Done when:_ `petState` tests cover the stage → row mapping; `bounds.test.ts` covers `drawnTop` for every mode, compact off, and a pet that still clamps on screen; and by hand with `npm run dev` the pet stands about 12px above the pill, the input and the stage pill, never on top of them, and does not overlap during the pill ↔ input morph.
- [ ] **M2.7-1.5 Smoke test.** `FakeBridge` (`src/main/bridge.ts`): `/slow` waits 1.5s, then streams 20 words 100ms apart, so each stage can be seen. New `e2e/stage-pill.spec.ts`, compact on, `PROMPTLING_BRIDGE=fake`, reduced motion: send `/slow` → mode `working`, `#stage-label` "Thinking", then "Writing"; the window stays `384 x 76`; `#messages` is not visible; `#stop` gives `chat` with the partial text; hide → show during a reply is still `working`; the pet window's bottom is at the window top + 20 in `collapsed` and `working` and + 12 in `compose` (within 1px). Update `e2e/compact.spec.ts` L91 (send now shows the pill first, then the chat box) and any other test that expected `chat` right after Enter. Keep `e2e/pet.spec.ts` unchanged (compact off).
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** the full stage list, the 600ms minimum and label motion (bullet 2); the Finished card and Stopped card (bullet 3); Reply (bullet 4); restyling the input bar, pill icons or chat box to v2 (bullet 5); themes (#34); a per-pet foot offset (see Open questions).

**Open questions:**
1. Decision 1 (end in the chat box until bullet 3) changes the wording of 1.3 and 1.5 in the milestone doc. Default: yes.
2. Pet gap: the pet window stops at the drawn top, so the visible gap is the sprite's own empty rows (11 to 14px for Pip, close to v2's 12). A pet with no empty rows under its feet would touch the bar. Default: accept for now; a per-pet foot measurement can come with v0.2's pet size setting.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-1: stage pill while Claude works",
  "branch": "m2.7-1-stage-pill",
  "base": "development",
  "based_on_commit": "611de57",
  "note": "Follow 'Decisions' unless the user changed them. Design: Figma v2 board 75:118 (Clay row) and the M2.7 stage pill component 48:6. A worker stops and reports blocked if the code differs from 'What exists today'.",
  "tasks": [
    {
      "id": "M2.7-1.1",
      "title": "Working mode and the stage pill morph",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "risk_why": "the click-through hit area and Esc/blur handling change per mode; a wrong hit area makes the box unclickable or blocks the desktop",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/modes.ts", "action": "create", "anchor": "", "lines": "", "why": "MODES as const and type Mode, shared by main and preload" },
        { "path": "src/main/modes.test.ts", "action": "create", "anchor": "", "lines": "", "why": "MODES matches the renderer's type Mode line in src/renderer/renderer.ts (read the source file)" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/main/modes.test.js" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "const MODES / type Mode, fitBox()", "lines": "L45-47, L56-63", "why": "import MODES and Mode from ./modes; working keeps the 76px window" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "fitBox", "lines": "L69-71", "why": "mode type from ../main/modes (import type)" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#bar", "lines": "L40-56", "why": "add #stage with .dots, #stage-label aria-live=polite, #stop" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "type Mode, PLACEHOLDER, submit handler, onReplyEnd, onReplyError, onCollapse, keydown Esc", "lines": "L51-63, L229-255, L527-531, L593-605, L621-623", "why": "working mode on send; Esc and click outside ignored while working; end goes to chat" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ":root compact tokens, body[data-mode] #bar morph rules", "lines": "L66-126", "why": "Clay tokens; #bar at --stage-w x 44 in working; #stage layer fades in, #form/.pill fade out" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-1-stage-pill.md", "docs/milestones/m2.7/plan.md", "src/renderer/renderer.ts", "src/renderer/style.css", "src/main/main.ts"],
      "steps": [
        "Create src/main/modes.ts: export const MODES = ['collapsed', 'compose', 'working', 'chat'] as const; export type Mode = (typeof MODES)[number]. No electron import.",
        "modes.test.ts: read src/renderer/renderer.ts from the repo root (path.resolve(__dirname, '../../src/renderer/renderer.ts')), find the `type Mode =` line, and assert its quoted names equal MODES.",
        "main.ts: replace the local MODES/Mode with the import. fitBox's height rule stays: only 'chat' uses drawnHeight.",
        "index.html: inside #bar after #form add <div id=\"stage\" class=\"compact-only\"><span class=\"dots\" aria-hidden=\"true\"><i></i><i></i><i></i></span><span id=\"stage-label\" aria-live=\"polite\"></span><button type=\"button\" id=\"stop\" aria-label=\"Stop\">Stop</button></div>.",
        "renderer.ts: add 'working' to Mode and PLACEHOLDER (''); in the submit handler use setMode(compact ? 'working' : ...) where it said setMode('chat'); #stop click calls pet.stopReply(); in the Escape keydown and onCollapse(false) return early when mode === 'working'; in onReplyEnd/onReplyError, if compact && mode === 'working' then expand('chat').",
        "style.css: add the Clay tokens; body[data-mode=\"working\"] #bar { width: var(--stage-w, 160px); height: var(--pill-h); border-radius: calc(var(--pill-h) / 2) }; #stage is an absolute layer like .pill with dots, label (14px, 500, --ink, ellipsis) and a 28px round #stop with a 10px --ink square (::before), font-size 0; fade rules mirror .pill/#form. Hide #messages/#chats/#thinking/#approval in working like compose.",
        "npm test; then npm run dev with ui.compact on and send a message."
      ],
      "done_when": "sending in the compact box shows the pill in the same spot as the input, the window stays 384x76, clicks next to the pill reach the window underneath, and the reply ends in the chat box as today",
      "verify": ["npm test", "npm run dev: compact on, send, watch the morph and click beside the pill"],
      "commit": "M2.7-1.1: working mode and the stage pill"
    },
    {
      "id": "M2.7-1.2",
      "title": "Stage label",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.7-1.1"],
      "files": [
        { "path": "src/renderer/stage.ts", "action": "create", "anchor": "", "lines": "", "why": "pure nextStage(stage, event) and stageWidth(labelPx)" },
        { "path": "src/renderer/stage.test.ts", "action": "create", "anchor": "", "lines": "", "why": "transitions, slow text, width clamp" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/stage.test.js" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "armSlow(), setState(), send(), onReplyChunk, onReplyEnd, onReplyError", "lines": "L20-38, L65-70, L206-255", "why": "keep the current stage, write #stage-label only on change, measure the label into --stage-w" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-1-stage-pill.md", "src/renderer/renderer.ts", "src/renderer/toolLabel.ts"],
      "steps": [
        "stage.ts: export type StageEvent = 'send' | 'text' | 'slow' | 'end' | 'error' | 'stop'; export function nextStage(stage: string | null, e: StageEvent): string | null; export function stageWidth(labelPx: number): number (Math.min(260, Math.max(160, Math.round(labelPx) + 102))). Strings only, no DOM.",
        "renderer.ts: let stage: string | null = null; function showStage(e) { const s = nextStage(stage, e); if (s === stage) return; stage = s; label.textContent = s ?? ''; measure.textContent = s ?? ''; document.body.style.setProperty('--stage-w', `${stageWidth(measure.offsetWidth)}px`) } where measure is a hidden span with the label's font (create it once in JS, aria-hidden).",
        "Call showStage('send') in send(), 'text' in onReplyChunk, 'end'/'error' in onReplyEnd/onReplyError, 'stop' on Stop. armSlow's timer calls showStage('slow') in compact mode instead of writing the long sentence to #thinking (full box unchanged).",
        "Tests; npm test."
      ],
      "done_when": "stage.test.ts covers send -> Thinking -> Writing -> end, stop, error, the slow text, stageWidth clamps, and the label is only set with textContent",
      "verify": ["npm test"],
      "commit": "M2.7-1.2: stage label in the pill"
    },
    {
      "id": "M2.7-1.3",
      "title": "Stop and hide/show while working",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "medium",
      "risk_why": "changes what main sends on hide; every mode must still reopen sensibly",
      "wave": 3,
      "depends_on": ["M2.7-1.2"],
      "files": [
        { "path": "src/main/main.ts", "action": "edit", "anchor": "w.on('hide', ...) in createWindow, onHotkey()", "lines": "L164, L638-642", "why": "send box:restore instead of box:collapse(true); comment the working case in onHotkey" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "onCollapse", "lines": "L88-90", "why": "add onRestore(cb)" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "declare const pet, pet.onCollapse(), onReplyEnd", "lines": "L94-125, L229-234, L593-605", "why": "restore handler picks the mode; remember a reply that ended while hidden" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-1-stage-pill.md", "docs/milestones/m2.7/plan.md (decision 9)", "src/renderer/renderer.ts", "src/main/main.ts"],
      "steps": [
        "main.ts: w.on('hide', () => w.webContents.send('box:restore')).",
        "preload: onRestore: (cb: () => void) => ipcRenderer.on('box:restore', () => cb()). Keep onCollapse for the blur path.",
        "renderer.ts: move the instant branch of onCollapse into pet.onRestore: if mode === 'working' return (stay on the pill; the reply keeps running). If a reply ended while the box was hidden (set a flag in onReplyEnd/onReplyError when document.visibilityState === 'hidden' or a 'hidden' flag set by onRestore), stay in chat. Otherwise do the old instant collapse.",
        "Stop from #stop: the reply ends via reply:end, which already goes to chat (1.1).",
        "npm test; by hand: Ctrl+, while working hides, Ctrl+, again shows the pill."
      ],
      "done_when": "Stop during a long reply ends in the chat box with the partial text; hide -> show during a reply returns to the pill; hide -> show after it ended while hidden opens the chat box",
      "verify": ["npm test", "npm run e2e (compact.spec 'hiding and showing reopens collapsed' still passes)"],
      "commit": "M2.7-1.3: Stop and hide/show while working"
    },
    {
      "id": "M2.7-1.4",
      "title": "Pet without bubbles, standing just above the drawn bar",
      "type": "feature",
      "area": "pets",
      "size": "M",
      "risk": "medium",
      "risk_why": "moves the pet window per mode; a wrong offset makes the pet cover the bar (and take its clicks) or leave the screen",
      "wave": 4,
      "depends_on": ["M2.7-1.3"],
      "files": [
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "petPosition()", "lines": "L26-34", "why": "add drawnTop(mode, compact) and a top offset parameter to petPosition" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "test('the pet stands centered on the box top edge')", "lines": "L23-44", "why": "drawnTop per mode, compact off = 0, offset pet still clamps on screen" },
        { "path": "src/main/petWindow.ts", "action": "edit", "anchor": "place(), createPet()", "lines": "L16-19, L32-80", "why": "keep top; export setPetTop(top, delayMs)" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "fitBox(), import from ./petWindow", "lines": "L15, L56-63", "why": "call setPetTop(drawnTop(mode, compact), movingDown ? 250 : 0)" },
        { "path": "src/main/petState.test.ts", "action": "edit", "anchor": "test('a reply with a tool: thinking, working, thinking, replied')", "lines": "L138-143", "why": "stage -> row cases: Thinking and Writing = row 7, tool = row 1, end = row 3, stop = row 0" },
        { "path": "e2e/pet.spec.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "pet.html has no text or bubble element in any state (check document.body.innerText is empty and only #pet exists)" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-1-stage-pill.md", "src/main/bounds.ts", "src/main/petWindow.ts", "src/main/main.ts", "src/main/petState.ts", "src/renderer/pet.html"],
      "steps": [
        "bounds.ts: export const PILL_TOP = 20, BAR_TOP = 12 (comment: the compact window's 12px margin, plus 8 because the 44px pill sits at the bottom of the 52px slot). export function drawnTop(mode: string, compact: boolean): number { if (!compact) return 0; return mode === 'collapsed' || mode === 'working' ? 20 : 12 }.",
        "petPosition(box, pet, area, top = 0): y = clamp(box.y + top - pet.height, area.y, area.y + area.height - pet.height). Existing calls keep working with the default.",
        "petWindow.ts: let top = 0; let moveTimer; place() passes top; export function setPetTop(t: number, delayMs = 0) { clearTimeout(moveTimer); const go = () => { top = t; if (owner) place(owner) }; delayMs ? (moveTimer = setTimeout(go, delayMs)) : go() }.",
        "main.ts fitBox(): after win.setBounds, const t = drawnTop(mode, compact); setPetTop(t, t > lastTop ? 250 : 0); lastTop = t. createWindow's first fitBox runs before the pet exists; setPetTop only stores top then.",
        "Do not change roomForPet or compactBounds.",
        "Tests; npm test; by hand with npm run dev, compact on: pill, input, stage pill, chat box."
      ],
      "done_when": "petState tests cover the stage -> row mapping; bounds tests cover drawnTop for every mode and compact off; by hand the pet stands about 12px above the pill, input and stage pill, never on them, and does not overlap during the pill <-> input morph",
      "verify": ["npm test", "npm run e2e (pet.spec and compact.spec 'the pet stays fully visible in every state')", "npm run dev: compact on, look at the gap in each mode"],
      "commit": "M2.7-1.4: pet without bubbles, just above the bar"
    },
    {
      "id": "M2.7-1.5",
      "title": "Stage pill smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-1.4"],
      "files": [
        { "path": "src/main/bridge.ts", "action": "edit", "anchor": "FakeBridge.send()", "lines": "L53-73", "why": "/slow: wait 1500ms, then 20 words 100ms apart" },
        { "path": "e2e/stage-pill.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the bullet's smoke test, compact on, fake bridge, reduced motion" },
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "test('sending starts the chat and the window grows upward from the same bottom edge')", "lines": "L91-101", "why": "send shows working first, then chat after the reply" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-1-stage-pill.md", "e2e/compact.spec.ts", "src/main/bridge.ts"],
      "steps": [
        "FakeBridge: if text starts with '/slow', sleep 1500 then yield 20 words with 100ms gaps (respect the signal like the rest).",
        "stage-pill.spec.ts: copy launch/windows/mode helpers from compact.spec.ts. Send '/slow' with page.fill + Enter (do not wait for Send). Expect mode 'working', #stage-label 'Thinking', then 'Writing'; window 384x76 (within 1px); #messages not visible. Click #stop: mode 'chat', last .msg.claude has text. Send '/slow' again, emit hide then show on the box: mode still 'working'. Pet: pet.y + pet.height equals box.y + 20 in collapsed and working, box.y + 12 in compose (within 1px).",
        "compact.spec.ts L91: after Enter expect mode 'working', then after the reply 'chat'; keep the rest.",
        "npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-1.5: stage pill smoke test"
    }
  ]
}
```

</details>
