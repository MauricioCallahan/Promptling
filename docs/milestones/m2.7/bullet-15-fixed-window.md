# Plan: Milestone 2.7, bullet 15 (one fixed see-through window)

## Context

In compact mode the box window changes size for every mode: `fitBox()` in `src/main/main.ts` (L57-67) calls `win.setBounds()` with a new height each time the renderer reports one (`box:fit`, L750-759). The window is anchored at its bottom-center, but near the top of the screen `compactBounds()` / `roomForPet()` in `src/main/bounds.ts` (L67-77) push it down. So the chat box opens lower than the pill, and when it closes the pill lands in the wrong place and then snaps back once the window shrinks. Windows also repaints a transparent window a frame late when it resizes, so every resize can show a flicker. The renderer works around this: `holdFit` (renderer.ts L824-852) waits for the card to shrink before the window does, and the GSAP morph test (`test-view-transitions`) grows the window first and asks main where it will land.

OpenAI's pet takes a different approach (as users who looked into it describe it, see `codex-pet-overlay-tech` in project memory): one large transparent window that never resizes, with clicks passing through wherever nothing is drawn. Promptling already has the click-through: the window ignores the mouse (`setIgnoreMouseEvents(true, { forward: true })`, main.ts L115) until the renderer reports the pointer over a drawn part (`checkInside()`, renderer.ts L1015, `box:mouse`).

Goal: in compact mode the box window keeps one size in every mode, and only a drag moves it. Every change between the pill, the stage pill, the card, the chat box and All chats happens inside that window.

**Done when** with `ui.compact` on, the box window stays 384 x 424 through collapsed → chat → All chats → chat → collapsed, working → finished → collapsed; with the pill dragged near the top, a side or the taskbar, opening and closing the chat box leaves the pill on the same screen pixels, and the chat box stays fully on screen; clicks on the transparent parts of the window reach the app underneath, even while the app is frozen; the pet still stands on whatever is drawn; and with `ui.compact` off nothing changes.

Decisions:
- **Size.** `COMPACT_SIZE = { width: 384, height: 424 }` (the 400 chat cap plus the 12px margin twice). A later resizable chat box (bullet 7) would change this number only.
- **Placement: the box always stays on screen.** The window is bottom-centered on the anchor, like today, then kept fully inside the screen's work area on all four sides: moved down if its top is above the work area and left or right if the pill is near a side. Its bottom may sit over the taskbar, as the pill may today, but never below the screen. The pill itself is not moved by this: it is still drawn at the anchor, which can be off-center in the window. The anchor (the pill's bottom-center, saved as today in `settings.x/y`) never changes except by a drag.
- **Layout inside the window.** Main sends the renderer a `box:layout` of `{ pillBottom, pillX, minTop }` in window pixels: `pillBottom` is how far above the window's bottom edge the pill's bottom sits (0 unless the window was moved), `pillX` is the pill's center from the window's left edge (192 unless the window was moved sideways), and `minTop` is the highest the top of a drawn part may go (the margin, plus room for the pet while the pet shows and the window is near the top). The pill and stage pill sit at `pillX` on `pillBottom`. The card, the chat box and All chats are as wide as the window minus the margins, so they always fit side to side; they grow up from the pill's line, but move down as far as needed to keep their top at or below `minTop`, so near the top of the screen they open downward over the pill's spot. Near a side wall the pill sits off-center in the window and the box opens fully on screen, toward the middle of the screen.
- **The pet stays a separate window.** The renderer still reports its mode and drawn height (`box:fit`), but main only uses them to place the pet on the drawn top. `makeRoom()` in `petWindow.ts` (L36-40, L72-77) goes: the box window no longer moves for the pet, because `minTop` keeps the room inside the window.
- **No window resizing at all in compact mode**, so `holdFit` and anything that waits for a resize go. If the GSAP morph test lands first, its pre-grow (`expandMorph`'s `fitBox`/`windowResized`), the `box:bounds` IPC and `collapseMorph`'s landing fix all go too, because the pill and the box share one coordinate space.
- **Click-through, two layers.** Today's mouse forwarding stays (`checkInside()` hit-tests the drawn parts, and 15.3 makes it cover the card and the stage pill too). On top of it, main gives the window an input shape with Electron's public `win.setShape(rects)`, so Windows itself sends clicks outside the drawn part to the app underneath, even if the renderer freezes. On Windows the shape also clips drawing, so the shape is the drawn part plus a 12px margin for the shadow, and during a morph it is the union of the start and end rects (set before the morph starts, shrunk after it ends). The renderer reports the rect with `pet.setShape(rect, during)`; main validates it and keeps it inside the window. If `setShape` misbehaves on a machine (users report OpenAI's private input-shape path breaking on Windows; the public API worked in one user's test), the forwarding still works without it.
- **Compact off** keeps the 360 x 480 framed box, untouched.

Branch: `m2.7-15-fixed-window`, stacked on bullet 14 (base `m2.7-14-ask-pill` at `8a29197`). Line numbers below are from `8a29197`.

## Tasks

- [ ] **M2.7-15.1 Layout math.** In `src/main/bounds.ts`, `COMPACT_SIZE`, `fixedBounds(anchor, display)` (the window rect: bottom-centered, then kept on screen: top and sides inside the work area, bottom at most the screen's bottom), `layoutIn(win, anchor, area, petHeight)` (`{ pillBottom, minTop }`) and `surfaceRect(layout, mode, height, winHeight)` (where a drawn part of that height goes, and its top for the pet), all pure, with `bounds.test.ts`. `compactBounds`, `roomForPet` and `drawnTop` stay until 15.2 stops using them.
  _Done when:_ `bounds.test.ts` passes, covering a window in the middle of the screen (`pillBottom` 0), one near the top (window on screen, `pillBottom` > 0, a 400 box pushed down to `minTop`), the pet shown or hidden, a second monitor at negative coordinates, and a screen too short for the box.
- [ ] **M2.7-15.2 Main keeps one window size.** `createWindow()` makes the compact window `COMPACT_SIZE`. `fitBox()` becomes `placeBox()`: it calls `setBounds(fixedBounds(...))` only at start, at drag end, on display changes and when the pet is shown or hidden, then sends `box:layout`. `box:fit` only stores the mode and height and places the pet. `makeRoom()` and the box's `moved`/`resized` listeners go. `preload.ts` gets `onBoxLayout(cb)` and `setShape(rect, during)`; main validates the rect, clamps it to the window and calls `win.setShape([rect])` (whole window until the first report).
  _Done when:_ `npm test` passes, and by hand (with the renderer still unchanged) the window stays 384 x 424 in every mode and the pet stands where the drawn part would be.
- [ ] **M2.7-15.3 The renderer places every surface.** `onBoxLayout` sets `--pill-bottom`, `--pill-x` and `--min-top`. `style.css` puts the pill and stage pill on `--pill-bottom` and gives the card, the chat box and All chats an explicit height (`--surface-h`, from `fit()`'s measured height) and a bottom from `surfaceRect`. `#box` no longer fills the window (`inset: var(--margin)` at style.css L85). `holdFit` goes from `setMode()`/`fit()`. `checkInside()` hit-tests the drawn part of every mode. The renderer sends the input shape: the drawn part's rect at rest, and the union of the start and end rects for the whole of a morph.
  _Done when:_ by hand every mode looks as before in the middle of the screen; near the top the chat box opens downward and fully on screen, and closing puts the pill back on its spot with no jump; clicks on empty parts of the window reach the window underneath; and with the renderer paused in DevTools, clicks outside the pill still go through.
- [ ] **M2.7-15.4 Update the compact specs.** The specs that check the window's size (`compact`, `ask-pill`, `finished-card`, `stage-pill`, `ui-tweaks`, `view-chat`, `pet`) check that the window stays 384 x 424, and move their size checks to the drawn element (`#bar`, `#box`, `#card`), keeping the same numbers. The pet checks use the drawn top.
  _Done when:_ those specs pass.
- [ ] **M2.7-15.5 Smoke test.** `e2e/fixed-window.spec.ts`: the window bounds never change across all modes; with a saved spot near the top, the window is on screen, the chat box is fully inside it, and the pill's screen position is the same before opening and after closing; the window ignores the mouse over an empty spot and takes it over the pill; and the input shape is the pill plus 12px at rest and covers both rects during the open morph. Update the compact-window notes in `README.md` and `src/README.md`.
  _Done when:_ the spec passes and `npm run e2e` is green apart from the known Linux-only failures.

## What could break

- **A bigger invisible rectangle.** The window is 384 x 424 instead of 384 x 76, always on top. With the input shape, a frozen renderer blocks clicks only on the last shape (normally the pill plus its margin), not the whole window. Without it (if `setShape` is turned off for a bug), clicks pass through only while the renderer is alive.
- **Shape clipping.** On Windows `setShape` clips what is drawn outside it. A shape set too small cuts the shadow or the morph. The renderer must send the union rect before a morph starts and the smaller rect only after it ends; 15.5 checks the shape at rest and during a morph.
- **Hover under the window.** With `forward: true`, the apps underneath still get hover and clicks. Check by hand on Windows that a link or button right under the empty part of the window still works.
- **A pill partly off screen.** Today a pill dragged half off a side stays where it was put (`anchorOnScreen()` only moves it when its monitor is gone). The window now stays on screen, so the pill's `pillX` is clamped to stay inside the window: a pill dragged past the edge is drawn at the edge. 15.1's tests pin this.
- **Drag near the top.** During a drag the window follows the cursor at its fixed size. On drop, `placeBox()` may move it down to stay on screen and send a new `pillBottom` at the same time. If those two arrive a frame apart, the pill could flicker once on drop. 15.3 should apply the new layout before the window moves, or hide the pill for that one frame.
- **Pet placement.** The pet's spot now comes from `surfaceRect` instead of `drawnTop()`. The pet still moves down only after a shrink finishes (the 250ms delay in `fitBox()` L69) so it never floats in the air.
- **Display changes.** `display-removed` (L770) calls `placeBox()`, which recomputes the layout as well. 15.2 also adds `display-metrics-changed` (a scale or work-area change), which today is not handled.
- **Specs.** After 15.2 the compact specs that check the window height fail until 15.4. `npm test` (unit tests) stays green after each task.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-15: one fixed see-through window",
  "branch": "m2.7-15-fixed-window",
  "base": "m2.7-14-ask-pill",
  "based_on_commit": "8a29197",
  "tasks": [
    {
      "id": "M2.7-15.1",
      "title": "Layout math for one fixed window",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "compactBounds(), roomForPet(), drawnTop()", "lines": "L25-77", "why": "COMPACT_SIZE, fixedBounds(), layoutIn(), surfaceRect(), pure" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "the compact box tests", "lines": "L55-95", "why": "tests for the new functions; old ones stay until 15.2" }
      ],
      "read_first": ["src/main/bounds.ts", "src/main/bounds.test.ts", "src/main/main.ts"],
      "steps": [
        "bounds.ts: `export const COMPACT_SIZE = { width: 384, height: 424 }` with a comment (the 400 chat cap plus the 12px margin twice).",
        "`fixedBounds(anchor, display: { bounds, workArea }): Rect`: start from `{ x: round(anchor.cx - 192), y: round(anchor.bottom - 424), ...COMPACT_SIZE }`, then clamp x to `workArea.x .. workArea.x + workArea.width - 384`, and y to at least `workArea.y` and at most `bounds.y + bounds.height - 424` (over the taskbar is allowed, below the screen is not). On a work area smaller than the window, keep the left and top edges on it.",
        "`layoutIn(win: Rect, anchor, area, petHeight: number): { pillBottom: number; pillX: number; minTop: number }`: `pillBottom = max(0, win.y + win.height - anchor.bottom)` (0 when not moved); `pillX = anchor.cx - win.x`, clamped to `BAR_TOP + 80 .. 384 - BAR_TOP - 80` so the 160px pill stays inside; `minTop = max(BAR_TOP, area.y + petHeight - win.y + BAR_TOP)` window pixels. Pass petHeight 0 while the pet is hidden.",
        "`surfaceRect(layout, mode, height, winHeight): { top: number; bottom: number }` in window pixels: pill modes (collapsed, working) are 44 tall and sit with their bottom at `winHeight - BAR_TOP - layout.pillBottom - 8` (the 8px gap the 52px slot leaves, like PILL_TOP today); card, chat and chats have their bottom at `winHeight - BAR_TOP - layout.pillBottom`, moved down until `top >= layout.minTop`, and if that pushes the bottom past `winHeight - BAR_TOP`, the bottom stays there and the top is `max(layout.minTop, bottom - height)` (the renderer then scrolls inside).",
        "bounds.test.ts: middle of the screen (pillBottom 0, minTop 12, chat bottom 412, top 12); near the top (window y = area.y, pillBottom > 0, a 400 chat box pushed down so top = minTop); the pet shown (minTop grows by 104 near the top, stays 12 in the middle); a second monitor at negative coordinates; a screen shorter than 424; the pill dragged against the left and the right edge (window flush with the edge, pillX off-center, the chat box fully on screen); the pill over the taskbar (window bottom over the taskbar, pillBottom 0, the chat box grows up as usual).",
        "Leave compactBounds, roomForPet, drawnTop and their tests in place: 15.2 removes them."
      ],
      "done_when": "bounds.test.ts passes with the cases listed",
      "verify": ["npm test"],
      "commit": "M2.7-15.1: layout math for one fixed compact window"
    },
    {
      "id": "M2.7-15.2",
      "title": "Main keeps one window size",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "wave": 2,
      "depends_on": ["M2.7-15.1"],
      "files": [
        { "path": "src/main/main.ts", "action": "edit", "anchor": "fitBox(), dragBox(), createWindow() shape, box:fit, display-removed, togglePetHidden()", "lines": "L44-84, L95-116, L750-759, L770, L542-546", "why": "placeBox() sets the fixed bounds only on start, drag end, display change and pet toggle; sends box:layout; box:fit only places the pet" },
        { "path": "src/main/petWindow.ts", "action": "edit", "anchor": "place(), setPetTop(), makeRoom(), createPet() listeners", "lines": "L18-40, L72-77", "why": "the pet stands on surfaceRect's top; no box moves for the pet" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "isCompact / fitBox", "lines": "L74-78", "why": "onBoxLayout(cb)" },
        { "path": "src/main/bounds.ts", "action": "edit", "anchor": "compactBounds(), roomForPet(), drawnTop()", "lines": "L25-77", "why": "remove what is no longer used" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "compactBounds / roomForPet / drawnTop tests", "lines": "L29-95", "why": "remove the tests for removed functions" }
      ],
      "read_first": ["src/main/main.ts", "src/main/petWindow.ts", "src/main/bounds.ts", "src/preload/preload.ts"],
      "steps": [
        "createWindow(): the compact shape uses `...COMPACT_SIZE` instead of `BAR_HEIGHT + 2 * MARGIN`.",
        "Rename fitBox() to placeBox(): anchorOnScreen as today, then `boxRect = fixedBounds(anchor, display)`, `win.setBounds(boxRect)`, `layout = layoutIn(boxRect, anchor, display.workArea, petSetting.enabled ? PET_SIZE.height : 0)`, `win.webContents.send('box:layout', layout)` (also once on did-finish-load), then place the pet.",
        "box:fit: store mode and drawnHeight, then only place the pet: `surfaceRect(layout, mode, drawnHeight, COMPACT_SIZE.height).top` as the pet's top, down after 250ms and up at once (as setPetTop is used today). No setBounds.",
        "dragBox(): unchanged during the drag (the fixed size); on 'end' the anchor is the pill's bottom-center on screen (`boxRect.y + boxRect.height - layout.pillBottom`), then placeBox() and saveAnchor().",
        "togglePetHidden() calls placeBox() when compact; display-removed calls it as today, and add `screen.on('display-metrics-changed', () => compact && placeBox())`.",
        "petWindow.ts: remove makeRoom() and the box 'moved'/'resized' listeners; place() keeps petPosition (it still clamps to the screen).",
        "preload.ts: `onBoxLayout: (cb) => ipcRenderer.on('box:layout', (_e, l) => cb(l))`, typed `{ pillBottom: number; minTop: number }`.",
        "Input shape: preload `setShape: (rect, during) => ipcRenderer.send('box:shape', rect, during)`. main.ts `ipcMain.on('box:shape')`: only from the box's webContents and only in compact; the rect must be 4 finite numbers; round it, grow it by MARGIN (12) on every side for the shadow, clamp it to `0..COMPACT_SIZE`, then `win.setShape([rect])`. Until the first report the shape is the whole window. A pure `shapeRect(rect, margin, size)` in bounds.ts with a test in bounds.test.ts.",
        "bounds.ts/bounds.test.ts: delete compactBounds, roomForPet, drawnTop, PILL_TOP/STAGE_TOP (if unused) and their tests."
      ],
      "done_when": "npm test passes, `grep -n \"compactBounds\\|roomForPet\\|makeRoom\" src` finds nothing, and by hand the compact window stays 384 x 424 in every mode (shapeRect tested in bounds.test.ts)",
      "verify": ["npm test"],
      "commit": "M2.7-15.2: main keeps the compact window one size"
    },
    {
      "id": "M2.7-15.3",
      "title": "The renderer places every surface",
      "type": "feature",
      "area": "renderer",
      "size": "L",
      "risk": "high",
      "wave": 3,
      "depends_on": ["M2.7-15.2"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "setMode(), holdFit, fit(), checkInside(), the PetApi interface", "lines": "L250-262, L824-900, L1010-1020", "why": "apply box:layout; explicit surface height and bottom; no holdFit; hit-test every mode's drawn part" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "body[data-mode] #box, body[data-mode] #bar, chats/working/finished #bar rules", "lines": "L85-150", "why": "position from --pill-bottom / --surface-bottom / --surface-h instead of filling the window" },
        { "path": "src/renderer/morph.ts", "action": "edit", "anchor": "morphMs()", "lines": "whole file", "why": "only if a timing depended on the window resize" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/style.css", "src/main/bounds.ts"],
      "steps": [
        "renderer.ts: `pet.onBoxLayout((l) => { layout = l; applyLayout(); })`. applyLayout() sets `--pill-bottom` and recomputes the surface position for the current mode.",
        "fit(): keep measuring the height per mode and sending pet.fitBox(mode, height) (main places the pet). Also set `--surface-h` to that height and `--surface-bottom` from the same math as surfaceRect (copy the small formula; main's copy is the tested one, keep them in step with a comment).",
        "Remove holdFit and the shrinkFromCard branch in setMode(): the card can shrink into the pill without waiting, because the window no longer shrinks.",
        "style.css: `body[data-mode] #box` becomes `position: absolute; left: var(--margin); right: var(--margin); bottom: var(--surface-bottom); height: var(--surface-h)` in chat/chats; in pill modes #box keeps `bottom: calc(var(--margin) + var(--pill-bottom))` so #bar (margin-top: auto) sits on the pill line. Check the finished card and stage pill rules still line up.",
        "Input shape: a `reportShape()` that sends `pet.setShape(rect, false)` for the current mode's drawn rect after every fit(), layout change and drag end. Before any morph (setMode with motion on, the GSAP morph if it landed, the list and card morphs) send the union of the start and end rects with `during = true`, and send the end rect once the morph's transitionend (or the timeline's onComplete) fires. Reduced motion: just the end rect.",
        "checkInside(): the hit target is `#bar` in collapsed and working, `#bar` (the card) in finished, `#box` in chat and chats. Make sure a point over the transparent rest of the window gives false.",
        "Check by hand with the window in the middle of the screen and near the top (drag it up): every mode, the morphs, Esc, a click outside, the reply-ready dot."
      ],
      "done_when": "npm test passes and by hand every mode looks as before; near the top the chat box opens downward fully on screen and closing puts the pill back with no jump; clicks on empty parts reach the window underneath, even with the renderer paused in DevTools (the input shape)",
      "verify": ["npm test"],
      "commit": "M2.7-15.3: the renderer places every surface inside the fixed window"
    },
    {
      "id": "M2.7-15.4",
      "title": "Update the compact specs",
      "type": "test",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-15.3"],
      "files": [
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "box height checks", "lines": "L65-202", "why": "window stays 384 x 424; heights read from #bar/#box" },
        { "path": "e2e/ask-pill.spec.ts", "action": "edit", "anchor": "windows()", "lines": "L30", "why": "same" },
        { "path": "e2e/finished-card.spec.ts", "action": "edit", "anchor": "windows()", "lines": "L29", "why": "same" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "384 x 76 checks", "lines": "whole file", "why": "same" },
        { "path": "e2e/ui-tweaks.spec.ts", "action": "edit", "anchor": "pet 20 below the window top", "lines": "L41-50", "why": "pet against the drawn top" },
        { "path": "e2e/view-chat.spec.ts", "action": "edit", "anchor": "400 + 24", "lines": "L46", "why": "same" },
        { "path": "e2e/pet.spec.ts", "action": "edit", "anchor": "windows()", "lines": "L31-35", "why": "pet stands on the drawn part" }
      ],
      "read_first": ["e2e/compact.spec.ts", "e2e/pet.spec.ts"],
      "steps": [
        "Wherever a spec reads the box window's height or width to check a mode's size, read the drawn element's rect instead (#bar for the pill, stage pill and card; #box for chat and All chats) and keep the same numbers minus the 24px margin.",
        "Add `expect(box).toMatchObject({ width: 384, height: 424 })` where the old checks expected 76 or 424.",
        "Pet checks: the pet's bottom is at the drawn part's top on screen (window y + rect top), not at the window top + PILL_TOP."
      ],
      "done_when": "those 7 specs pass",
      "verify": ["npm run e2e -- e2e/compact.spec.ts e2e/ask-pill.spec.ts e2e/finished-card.spec.ts e2e/stage-pill.spec.ts e2e/ui-tweaks.spec.ts e2e/view-chat.spec.ts e2e/pet.spec.ts"],
      "commit": "M2.7-15.4: compact specs check the drawn parts in the fixed window"
    },
    {
      "id": "M2.7-15.5",
      "title": "Smoke test and docs",
      "type": "test",
      "area": "e2e",
      "size": "S",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-15.4"],
      "files": [
        { "path": "e2e/fixed-window.spec.ts", "action": "create", "anchor": "new", "lines": "new", "why": "bounds constant across modes; near-top open and close keep the pill's screen spot; click-through" },
        { "path": "README.md", "action": "edit", "anchor": "the ui.compact settings row", "lines": "L62", "why": "only if it mentions the window resizing; otherwise leave it" },
        { "path": "src/README.md", "action": "edit", "anchor": "main.ts / bounds.ts rows", "lines": "search 'compact'", "why": "placeBox, layout, no resizing" }
      ],
      "read_first": ["e2e/ask-pill.spec.ts"],
      "steps": [
        "fixed-window.spec.ts with compact on and the pet off: record the box window bounds, go collapsed → chat → All chats → chat → collapsed and /slow → Esc (working) → finished → collapsed; the bounds never change.",
        "Saved spots near the top (settings y about -330), against the left and right edges, and over the taskbar: the window is on screen, the chat box rect is fully inside the window, and the pill's screen position (window x/y + #bar rect) is the same before opening and after closing.",
        "Move the mouse over an empty spot of the window and check main ignores the mouse (expose it with an evaluate on the BrowserWindow, or spy box:mouse); over the pill it does not.",
        "Input shape: spy `box:shape` (or read it back through an evaluate on the main side) and check the rect at rest in collapsed and chat, and that during the open morph it covers both the pill and the box.",
        "READMEs: the compact box is one fixed 384 x 424 see-through window; only a drag moves it."
      ],
      "done_when": "fixed-window.spec.ts passes and npm run e2e is green apart from the known Linux-only failures",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-15.5: smoke test and docs for the fixed window"
    }
  ]
}
```

</details>
