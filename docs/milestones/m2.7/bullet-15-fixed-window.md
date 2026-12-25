# Plan: Milestone 2.7, bullet 15 (one fixed see-through window, kept on screen on every monitor)

## Context

In compact mode the box window changes size for every mode: `fitBox()` in `src/main/main.ts` (L57-67) calls `win.setBounds()` with a new height each time the renderer reports one (`box:fit`, L750-759). The window is anchored at its bottom-center, but near the top of the screen `compactBounds()` / `roomForPet()` in `src/main/bounds.ts` (L67-77) push it down. So the chat box opens lower than the pill, and when it closes the pill lands in the wrong place and then snaps back once the window shrinks. Windows also repaints a transparent window a frame late when it resizes, so every resize can show a flicker. The renderer works around this: `holdFit` (renderer.ts L824-852) waits for the card to shrink before the window does, and the GSAP morph test (`test-view-transitions`) grows the window first and asks main where it will land.

OpenAI's pet takes a different approach (as users who looked into it describe it, see `codex-pet-overlay-tech` in project memory): one large transparent window that never resizes, with clicks passing through wherever nothing is drawn. Promptling already has the click-through: the window ignores the mouse (`setIgnoreMouseEvents(true, { forward: true })`, main.ts L115) until the renderer reports the pointer over a drawn part (`checkInside()`, renderer.ts L1015, `box:mouse`).

Goal: in compact mode the box window keeps one size in every mode, and only a drag moves it. Every change between the pill, the stage pill, the card, the chat box and All chats happens inside that window. The window always sits fully inside the active monitor's work area, 8px from its edges, opening above the pill by default and below it when there is no room above, on any monitor layout (negative coordinates, mixed DPI).

Spec (Mauricio, 2026-12-25), and how this bullet meets it. In Promptling the pill and the chat box are one window (the pet is the separate one), so the spec's "chatbox window" is that window, and the spec's optional point 5 (the fixed 384 x 424 window) is the one this bullet takes:
1. **Active monitor:** `screen.getDisplayNearestPoint(anchor)`, and every bound is computed against `display.workArea`, never `display.bounds`, so the window never covers the taskbar.
2. **Flip:** the window opens above the pill by default; if its top would cross `workArea.y + 8`, it opens below the pill instead.
3. **Clamp:** `x` stays in `workArea.x + 8 .. workArea.x + workArea.width - width - 8` and `y` in `workArea.y + 8 .. workArea.y + workArea.height - height - 8`.
4. **Atomic:** position and size go in one `win.setBounds({ x, y, width, height })` with every number `Math.round`ed. The placement runs on every mode switch, at drag end and on display changes; with a fixed size, a mode switch only re-runs it when something changed (no extra `setBounds`).
5. **Fixed window:** the same flip and clamp run on the 384 x 424 box, and main sends the result to the renderer (`box:layout`: vertical `top` or `bottom`, horizontal `left`, `center` or `right`, and where the pill sits), so the drawn UI lines up flush with the pill.

**Done when** with `ui.compact` on, the box window stays 384 x 424 through collapsed → chat → All chats → chat → collapsed, working → finished → collapsed; with the pill dragged near the top, a side or the taskbar of any monitor (including one at negative coordinates or another scale), the window stays inside that monitor's work area with 8px to spare, the chat box opens above the pill or, near the top, below it, and opening and closing leaves the pill on the same screen pixels; clicks on the transparent parts of the window reach the app underneath, even while the app is frozen; the pet still stands on whatever is drawn; and with `ui.compact` off nothing changes.

Decisions:
- **Size.** `COMPACT_SIZE = { width: 384, height: 424 }` (the 400 chat cap plus the 12px margin twice). A later resizable chat box (bullet 7) would change this number only.
- **Active monitor.** `placeBox()` takes `screen.getDisplayNearestPoint({ x: anchor.cx, y: anchor.bottom })` (the pill's bottom-center) and uses only its `workArea`. Electron gives every display in DIP, including ones at negative `x`/`y` and ones with another scale factor, so the math is the same on every monitor; only the final numbers are rounded.
- **Flip (vertical).** Default `vertical: 'bottom'`: the window's bottom sits on the pill (the pill at the bottom of the window, surfaces grow up from it), like today. If that window's top would be above `workArea.y + 8` (counting the pet's height too while the pet shows), it flips to `vertical: 'top'`: the window's top sits on the pill's top, and the card, chat box and All chats grow down from there.
- **Clamp (horizontal and fallback vertical).** After the flip, `x` is clamped to `workArea.x + 8 .. workArea.x + workArea.width - 384 - 8` and `y` to `workArea.y + 8 .. workArea.y + workArea.height - 424 - 8`. A work area too small for 384 + 16 or 424 + 16 keeps the left or top edge 8px in. `horizontal` is `center` when x was not clamped, else `left` or `right` (the window pushed against that wall, the pill off-center in it).
- **The pill stays where you put it, inside the work area.** The anchor (the pill's bottom-center, saved as today in `settings.x/y`) only changes by a drag. Because the window may no longer cover the taskbar (spec point 1), a pill dropped over the taskbar or past an edge is moved onto the work area on drop: the anchor is clamped so the whole pill is inside the window and the work area, then saved.
- **When it runs.** At start, on every mode switch (`box:fit`), at drag end, on `display-added`/`display-removed`/`display-metrics-changed`, and when the pet is shown or hidden. With the fixed size, a mode switch gives the same bounds, so `placeBox()` skips the `setBounds` when nothing changed. During a drag the window just follows the cursor (rounded `setBounds`, as today); the flip and clamp apply on drop, because moving a window inside Windows' drag loop makes it jitter (`petWindow.ts` L34).
- **Layout inside the window (spec point 5).** Main sends the renderer `box:layout` = `{ vertical: 'top' | 'bottom', horizontal: 'left' | 'center' | 'right', pillX, pillY }`: the pill's center x and its top y in window pixels. The pill and stage pill are drawn at `pillX`/`pillY`. With `vertical: 'bottom'` the card, chat box and All chats keep their bottom flush with the pill's bottom and grow up; with `'top'` they keep their top flush with the pill's top and grow down. They are the window's width minus its 12px shadow margin on each side, so they always fit.
- **The pet stays a separate window.** The renderer still reports its mode and drawn height (`box:fit`), but main only uses them to place the pet on the drawn top. `makeRoom()` in `petWindow.ts` (L36-40, L72-77) goes: the box window no longer moves for the pet, because the flip check already counts the pet's height. With `vertical: 'top'` the pet stands on the pill's top as usual and the box grows down, away from it.
- **No window resizing at all in compact mode**, so `holdFit` and anything that waits for a resize go. If the GSAP morph test lands first, its pre-grow (`expandMorph`'s `fitBox`/`windowResized`), the `box:bounds` IPC and `collapseMorph`'s landing fix all go too, because the pill and the box share one coordinate space.
- **Click-through, two layers.** Today's mouse forwarding stays (`checkInside()` hit-tests the drawn parts, and 15.3 makes it cover the card and the stage pill too). On top of it, main gives the window an input shape with Electron's public `win.setShape(rects)`, so Windows itself sends clicks outside the drawn part to the app underneath, even if the renderer freezes. On Windows the shape also clips drawing, so the shape is the drawn part plus a 12px margin for the shadow, and during a morph it is the union of the start and end rects (set before the morph starts, shrunk after it ends). The renderer reports the rect with `pet.setShape(rect, during)`; main validates it and keeps it inside the window. If `setShape` misbehaves on a machine (users report OpenAI's private input-shape path breaking on Windows; the public API worked in one user's test), the forwarding still works without it.
- **Compact off** keeps the 360 x 480 framed box, untouched.

## Corrections before building (2026-12-25)

Found while checking the plan against the code. Where they differ from the decisions above, the tasks or the manifest steps, **these win**.

1. **The anchor becomes the pill's bottom-center.** In the code before 15.2 `anchor.bottom` is the window's bottom (the pill's bottom + `MARGIN`). The saved `settings.x/y` keep their meaning, so `saveAnchor()` drops its `- MARGIN` and `createWindow()` its `+ MARGIN`; an existing saved spot opens the pill on the same pixels as before.
2. **Room for the pet.** Without `roomForPet`, a pill at the very top of the screen would sit under the pet. So `clampAnchor(anchor, area, petHeight)` keeps the pill's top at least `max(8 + 12, petHeight)` below `area.y` (`petHeight` 0 while the pet is hidden).
3. **Only a drop changes the anchor.** `placeBox()` clamps a local copy. A resolution change or an unplugged monitor moves the pill for as long as it lasts, and `display-added` / `display-metrics-changed` bring it back. `anchorOnScreen()` is no longer needed: `getDisplayNearestPoint()` plus `clampAnchor()` does its job.
4. **Dropping an open box must not make it jump.** With the pill as the only reference, a chat box dropped where the direction flips would jump 356px. `dropAnchor(surface, vertical, size, area, petHeight)` in `bounds.ts` takes the drawn part's screen rect (`{ cx, top, bottom }`): the pill keeps the edge it had (bottom, or top = `top + 44`) while the box still opens that way there, else it takes the other edge. For a pill both are the same spot. A press that moves less than 4px changes nothing.
5. **The pet stands on the drawn part, not on the window's middle.** Against a side wall the pill is off-center in the window. `surfaceRect()` returns `{ top, bottom, cx }` (`cx` = `pillX` in the pill modes, the window's middle in the others), `petPosition()` takes that `cx` (default: the box's middle) and `setPetTop()` passes it on.
6. **`makeRoom()` and `roomForPet()` stay for `ui.compact` off only.** They also move the full 360 x 480 box down for the pet (`e2e/pet.spec.ts`, "a box dropped at the top of the screen moves down"), and compact off must not change. `createPet()` gets a flag; in compact mode it neither calls `makeRoom()` nor adds the `moved`/`resized` listeners.
7. **Short screens.** On a work area under about 900px high (a 1080p laptop at 150% is 672) a box that opens below the pill does not always fit under it, because the window is clamped. The surface then keeps its full height and moves up inside the window (`top = min(pillY, 424 - 12 - height)`) instead of being cut to what is left below the pill. `surfaceRect()` and the renderer use the same rule.
8. **No placement during a drag.** A streaming reply sends `box:fit` while the box is held; `placeBox()` would pull it back to the old anchor. It returns early while a drag is moving (a flag set on the first `move`, cleared on `end`; not `grab`, which a plain click on the Ask pill leaves set).
9. **The stage pill stays inside the window.** It is wider than the Ask pill, so against a side wall its center is clamped to keep it inside the 12px margin.
10. **`setShape(rect)` has no `during` argument.** Main would do nothing with it. When the layout changes main sets the shape back to the whole window, until the renderer reports the new rect.
11. **How the renderer places things.** `#box` is the surface in every mode: `left/right: var(--margin)`, `top: var(--surface-top)`, `height: var(--surface-h)`, both set by `fit()` (44 high at `pillY` in the pill modes). `#bar` stays in the flow and is moved sideways in the pill modes with `left` (relative), so its morph stays one transition. The rect math (`surfaceTop`, `drawnRect`, `union`) is pure, in `morph.ts`, with tests in `morph.test.ts`.

Branch: `m2.7-15-fixed-window`, stacked on bullet 14 (base `m2.7-14-ask-pill` at `8a29197`). Line numbers below are from `8a29197`.

## Tasks

- [x] **M2.7-15.1 Placement math.** In `src/main/bounds.ts`, pure and with `bounds.test.ts`: `COMPACT_SIZE`, `SCREEN_MARGIN = 8`, `placeCompact(anchor, size, workArea, petHeight)` → `{ bounds, layout }` (flip above/below, clamp with 8px, every number rounded, `layout` = vertical, horizontal, pillX, pillY), `clampAnchor(anchor, workArea)` (a dropped pill moved onto the work area) and `surfaceRect(layout, mode, height)` (where a drawn part goes inside the window, and its top for the pet). `compactBounds`, `roomForPet` and `drawnTop` stay until 15.2 stops using them.
  _Done when:_ `bounds.test.ts` passes for: the middle of a screen (bottom, center, no clamp); near the top (flips to top); near the top with the pet shown (flips sooner); against the left and the right wall (x clamped 8px in, horizontal left/right, pillX off-center); over the taskbar (anchor clamped onto the work area); a second monitor at negative x and negative y; a 150% monitor next to a 100% one (DIP values, rounded output); and a work area smaller than the window.
- [x] **M2.7-15.2 Main keeps one window size.** `createWindow()` makes the compact window `COMPACT_SIZE`. `fitBox()` becomes `placeBox()`: it takes the display with `getDisplayNearestPoint(anchor)`, runs `placeCompact()` against its `workArea`, and applies the result in one rounded `setBounds` (skipped when unchanged), then sends `box:layout`. It runs at start, on every `box:fit` (mode switch), at drag end (after `clampAnchor`), on `display-added`/`display-removed`/`display-metrics-changed` and when the pet is shown or hidden. `box:fit` also places the pet. `makeRoom()` and the box's `moved`/`resized` listeners go. `preload.ts` gets `onBoxLayout(cb)` and `setShape(rect, during)`; main validates the rect, clamps it to the window and calls `win.setShape([rect])` (whole window until the first report).
  _Done when:_ `npm test` passes, and by hand (with the renderer still unchanged) the window stays 384 x 424 in every mode, sits 8px inside the work area when dragged to any edge of either monitor, never covers the taskbar, and the pet stands where the drawn part would be.
- [x] **M2.7-15.3 The renderer places every surface.** `onBoxLayout` sets `--pill-x`, `--pill-y` and `body[data-vertical]` / `body[data-horizontal]`. `style.css` draws the pill and stage pill at `--pill-x`/`--pill-y`, and gives the card, the chat box and All chats an explicit height (`--surface-h`, from `fit()`'s measured height), flush with the pill's bottom and growing up for `data-vertical="bottom"`, flush with its top and growing down for `"top"`. The morphs grow in that direction too. `#box` no longer fills the window (`inset: var(--margin)` at style.css L85). `holdFit` goes from `setMode()`/`fit()`. `checkInside()` hit-tests the drawn part of every mode. The renderer sends the input shape: the drawn part's rect at rest, and the union of the start and end rects for the whole of a morph.
  _Done when:_ by hand every mode looks as before in the middle of the screen; near the top the chat box opens below the pill and fully on screen, against a side it opens toward the middle, and closing puts the pill back on its spot with no jump; clicks on empty parts of the window reach the window underneath; and with the renderer paused in DevTools, clicks outside the pill still go through.
- [x] **M2.7-15.4 Update the compact specs.** The specs that check the window's size (`compact`, `ask-pill`, `finished-card`, `stage-pill`, `ui-tweaks`, `view-chat`, `pet`) check that the window stays 384 x 424, and move their size checks to the drawn element (`#bar`, `#box`, `#card`), keeping the same numbers. The pet checks use the drawn top.
  _Done when:_ those specs pass.
- [x] **M2.7-15.5 Smoke test.** `e2e/fixed-window.spec.ts`: the window bounds never change across all modes; with saved spots near the top, against each side and over the taskbar, the window is 8px inside the work area, `box:layout` says top/bottom and left/center/right as expected, the chat box is fully inside the window, and the pill's screen position is the same before opening and after closing; the window ignores the mouse over an empty spot and takes it over the pill; and the input shape is the pill plus 12px at rest and covers both rects during the open morph. Update the compact-window notes in `README.md` and `src/README.md`.
  _Done when:_ the spec passes and `npm run e2e` is green apart from the known Linux-only failures.

## What could break

- **A bigger invisible rectangle.** The window is 384 x 424 instead of 384 x 76, always on top. With the input shape, a frozen renderer blocks clicks only on the last shape (normally the pill plus its margin), not the whole window. Without it (if `setShape` is turned off for a bug), clicks pass through only while the renderer is alive.
- **Shape clipping.** On Windows `setShape` clips what is drawn outside it. A shape set too small cuts the shadow or the morph. The renderer must send the union rect before a morph starts and the smaller rect only after it ends; 15.5 checks the shape at rest and during a morph.
- **Hover under the window.** With `forward: true`, the apps underneath still get hover and clicks. Check by hand on Windows that a link or button right under the empty part of the window still works.
- **A pill partly off screen.** Today a pill dragged half off a side or onto the taskbar stays where it was put. Now the window never leaves the work area (spec point 1), so on drop the pill moves onto it. 15.1's tests pin this.
- **Mixed DPI.** Electron reports every display in DIP, so the math needs no scale factor, but `setBounds` across monitors with different scales can land a pixel off or resize the window. `placeBox()` reads `getBounds()` back after `setBounds` and sets it once more if the size drifted (the comment at main.ts L55 already warns about drift). Check by hand on a 100% + 150% pair.
- **Flip decided by the tallest surface.** With a fixed window the flip is decided for the full 424 box, so near the top every surface opens below the pill, even a short card that would have fitted above. That keeps the pill still and the logic in one place.
- **Drag near the top.** During a drag the window follows the cursor at its fixed size. On drop, `placeBox()` may flip or clamp it and send a new `box:layout` at the same time. If those two arrive a frame apart, the pill could flicker once on drop. 15.3 should apply the new layout before the window moves, or hide the pill for that one frame.
- **Pet placement.** The pet's spot now comes from `surfaceRect` (the drawn part's top on screen) instead of `drawnTop()`. The pet still moves down only after a shrink finishes (the 250ms delay in `fitBox()` L69) so it never floats in the air.
- **Display changes.** `display-removed` (L770) calls `placeBox()`, which recomputes the layout as well. 15.2 also adds `display-added` and `display-metrics-changed` (a scale, resolution or taskbar change), which today are not handled.
- **Specs.** After 15.2 the compact specs that check the window height fail until 15.4. `npm test` (unit tests) stays green after each task.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-15: one fixed see-through window, kept on screen on every monitor",
  "branch": "m2.7-15-fixed-window",
  "base": "m2.7-14-ask-pill",
  "based_on_commit": "8a29197",
  "tasks": [
    {
      "id": "M2.7-15.1",
      "title": "Placement math: active monitor, flip, 8px clamp",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        {
          "path": "src/main/bounds.ts",
          "action": "edit",
          "anchor": "compactBounds(), roomForPet(), anchorOnScreen(), drawnTop()",
          "lines": "L25-77",
          "why": "COMPACT_SIZE, SCREEN_MARGIN, placeCompact(), clampAnchor(), surfaceRect(), pure, dropAnchor(); petPosition() takes an optional cx"
        },
        {
          "path": "src/main/bounds.test.ts",
          "action": "edit",
          "anchor": "the compact box tests",
          "lines": "L55-95",
          "why": "tests for the new functions; old ones stay until 15.2"
        }
      ],
      "read_first": [
        "src/main/bounds.ts",
        "src/main/bounds.test.ts",
        "src/main/main.ts"
      ],
      "steps": [
        "First read \"Corrections before building\" in this plan file. It wins over the steps below; for this task: 2, 4, 5 and 7 (clampAnchor takes petHeight, dropAnchor, surfaceRect returns cx and moves the surface up instead of cutting it).",
        "bounds.ts: `export const COMPACT_SIZE = { width: 384, height: 424 }` (the 400 chat cap plus the 12px shadow margin twice) and `export const SCREEN_MARGIN = 8`.",
        "`export type Layout = { vertical: 'top' | 'bottom'; horizontal: 'left' | 'center' | 'right'; pillX: number; pillY: number }`.",
        "`placeCompact(anchor: { cx: number; bottom: number }, size, area: Rect, petHeight: number): { bounds: Rect; layout: Layout }`. The pill is 160 x 44 (PILL_W, PILL_H constants); its bottom-center is the anchor, its top is `anchor.bottom - 44`. Above (default): `y = anchor.bottom + BAR_TOP - size.height` (the pill's bottom 12px above the window's bottom, its shadow margin). Flip: if `y - petHeight < area.y + SCREEN_MARGIN`, use below: `y = anchor.bottom - 44 - BAR_TOP` (the pill's top 12px below the window's top). `x = anchor.cx - size.width / 2`.",
        "Then clamp: `x` to `[area.x + 8, area.x + area.width - size.width - 8]`, `y` to `[area.y + 8, area.y + area.height - size.height - 8]`; if a range is empty (work area too small), use its lower end. `horizontal` = 'center' if x was not moved, else 'left' if it moved right (pushed off the left wall) or 'right' if it moved left. Round x, y, width and height with Math.round.",
        "`layout.pillX = anchor.cx - bounds.x`, `layout.pillY = anchor.bottom - 44 - bounds.y`, then clamp both so the whole 160 x 44 pill stays inside the window's 12px margin (a clamp here means the anchor was off the work area; 15.2 clamps the anchor first so this only guards). Round them.",
        "`clampAnchor(anchor, area)`: move cx into `[area.x + 8 + 80 + 12, area.x + area.width - 8 - 80 - 12]` and bottom into `[area.y + 8 + 44 + 12, area.y + area.height - 8 - 12]` so the pill (and its shadow) is inside the work area. Used on drop and at start.",
        "`surfaceRect(layout, mode, height): { top: number; bottom: number }` in window pixels: pill modes are the pill's own rect (`pillY .. pillY + 44`); card, chat and chats with `vertical: 'bottom'` end at the pill's bottom and start `height` above it, with `'top'` start at the pill's top and end `height` below it; clamp to the window's 12px margin (the content scrolls inside).",
        "bounds.test.ts, one test each: middle of a 1920x1040 work area (bottom, center, unclamped, pill at the window's bottom-center); near the top (flips to top, window top = pill top - 12); near the top with petHeight 104 (flips sooner); left wall (x = area.x + 8, horizontal left, pillX < 192); right wall (horizontal right); a work area at x -1920 and one at y -1080 (same rules, negative numbers); fractional DIP inputs from a 150% display give whole numbers out; a 1000x400 work area (smaller than the window); clampAnchor on a pill over the taskbar and past each edge; surfaceRect for both directions.",
        "Leave compactBounds, roomForPet, drawnTop and their tests in place: 15.2 removes them."
      ],
      "done_when": "bounds.test.ts passes with the cases listed",
      "verify": [
        "npm test"
      ],
      "commit": "M2.7-15.1: placement math for the fixed compact window (monitor, flip, clamp)"
    },
    {
      "id": "M2.7-15.2",
      "title": "Main keeps one window size",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "wave": 2,
      "depends_on": [
        "M2.7-15.1"
      ],
      "files": [
        {
          "path": "src/main/main.ts",
          "action": "edit",
          "anchor": "fitBox(), dragBox(), createWindow() shape, box:fit, display-removed, togglePetHidden()",
          "lines": "L44-84, L95-116, L750-759, L770, L542-546",
          "why": "placeBox(): active display, placeCompact() against workArea, one rounded setBounds; box:layout; listeners for display changes"
        },
        {
          "path": "src/main/petWindow.ts",
          "action": "edit",
          "anchor": "place(), setPetTop(), makeRoom(), createPet() listeners",
          "lines": "L18-40, L72-77",
          "why": "the pet stands on surfaceRect's top; no box moves for the pet"
        },
        {
          "path": "src/preload/preload.ts",
          "action": "edit",
          "anchor": "isCompact / fitBox",
          "lines": "L74-78",
          "why": "onBoxLayout(cb)"
        },
        {
          "path": "src/main/bounds.ts",
          "action": "edit",
          "anchor": "compactBounds(), roomForPet(), drawnTop()",
          "lines": "L25-77",
          "why": "remove what is no longer used"
        },
        {
          "path": "src/main/bounds.test.ts",
          "action": "edit",
          "anchor": "compactBounds / roomForPet / drawnTop tests",
          "lines": "L29-95",
          "why": "remove the tests for removed functions"
        }
      ],
      "read_first": [
        "src/main/main.ts",
        "src/main/petWindow.ts",
        "src/main/bounds.ts",
        "src/preload/preload.ts"
      ],
      "steps": [
        "First read \"Corrections before building\" in this plan file. It wins over the steps below; for this task: 1, 3, 4, 5, 6, 8 and 10. Keep roomForPet, its tests and makeRoom for compact off; remove compactBounds, drawnTop and anchorOnScreen.",
        "createWindow(): the compact shape uses `...COMPACT_SIZE` instead of `BAR_HEIGHT + 2 * MARGIN`.",
        "Rename fitBox() to placeBox(): `const display = screen.getDisplayNearestPoint({ x: Math.round(anchor.cx), y: Math.round(anchor.bottom) })`; `anchor = clampAnchor(anchorOnScreen(anchor, COMPACT_WIDTH, display), display.workArea)`; `const { bounds, layout } = placeCompact(anchor, COMPACT_SIZE, display.workArea, petSetting.enabled ? PET_SIZE.height : 0)`. Only `display.workArea`, never `display.bounds`, for placement.",
        "Apply atomically: if bounds differ from boxRect, one `win.setBounds({ x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) })`; then read `win.getBounds()` and, if width or height drifted (mixed DPI), set once more. Send `win.webContents.send('box:layout', layout)` when the layout changed and once on did-finish-load.",
        "Call placeBox() at start, in box:fit (after storing mode and drawnHeight; it is a no-op when nothing changed), at drag end, in togglePetHidden() when compact, and on `display-removed` (as today) plus new `display-added` and `display-metrics-changed` listeners.",
        "box:fit: also place the pet: its top is the drawn part's top on screen, `boxRect.y + surfaceRect(layout, mode, drawnHeight).top`; down after 250ms and up at once (as setPetTop is used today).",
        "dragBox(): during the drag unchanged (fixed size, rounded setBounds following the cursor); on 'end' the anchor is the pill's bottom-center on screen (`boxRect.x + layout.pillX`, `boxRect.y + layout.pillY + 44`), then placeBox() (which clamps it onto the work area) and saveAnchor().",
        "petWindow.ts: remove makeRoom() and the box 'moved'/'resized' listeners; place() keeps petPosition (it still clamps to the screen).",
        "preload.ts: `onBoxLayout: (cb) => ipcRenderer.on('box:layout', (_e, l) => cb(l))`, typed as bounds.ts's Layout.",
        "Input shape: preload `setShape: (rect, during) => ipcRenderer.send('box:shape', rect, during)`. main.ts `ipcMain.on('box:shape')`: only from the box's webContents and only in compact; the rect must be 4 finite numbers; round it, grow it by MARGIN (12) on every side for the shadow, clamp it to `0..COMPACT_SIZE`, then `win.setShape([rect])`. Until the first report the shape is the whole window. A pure `shapeRect(rect, margin, size)` in bounds.ts with a test in bounds.test.ts.",
        "bounds.ts/bounds.test.ts: delete compactBounds, roomForPet, drawnTop, PILL_TOP/STAGE_TOP (if unused) and their tests."
      ],
      "done_when": "npm test passes (with the shapeRect test), `grep -n \"compactBounds\\|drawnTop\\|anchorOnScreen\" src` finds nothing, and by hand the compact window stays 384 x 424 in every mode, sits 8px inside the work area at every edge of each monitor and never covers the taskbar",
      "verify": [
        "npm test"
      ],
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
      "depends_on": [
        "M2.7-15.2"
      ],
      "files": [
        {
          "path": "src/renderer/renderer.ts",
          "action": "edit",
          "anchor": "setMode(), holdFit, fit(), checkInside(), the PetApi interface",
          "lines": "L250-262, L824-900, L1010-1020",
          "why": "apply box:layout; explicit surface height and bottom; no holdFit; hit-test every mode's drawn part"
        },
        {
          "path": "src/renderer/style.css",
          "action": "edit",
          "anchor": "body[data-mode] #box, body[data-mode] #bar, chats/working/finished #bar rules",
          "lines": "L85-150",
          "why": "pill at --pill-x/--pill-y; surfaces flush with the pill, up or down by data-vertical; explicit --surface-h"
        },
        {
          "path": "src/renderer/morph.ts",
          "action": "edit",
          "anchor": "morphMs()",
          "lines": "whole file",
          "why": "surfaceTop(), drawnRect(), union(): the pure rect math, in step with surfaceRect() in bounds.ts"
        },
        {
          "path": "src/renderer/morph.test.ts",
          "action": "edit",
          "anchor": "morphMs tests",
          "lines": "whole file",
          "why": "tests for the rect math"
        }
      ],
      "read_first": [
        "src/renderer/renderer.ts",
        "src/renderer/style.css",
        "src/main/bounds.ts"
      ],
      "steps": [
        "First read \"Corrections before building\" in this plan file. It wins over the steps below; for this task: 5, 7, 9, 10 and 11.",
        "renderer.ts: `pet.onBoxLayout((l) => { layout = l; applyLayout(); })`. applyLayout() sets `--pill-x`, `--pill-y`, `document.body.dataset.vertical` and `.horizontal`, then re-runs fit() for the current mode.",
        "fit(): keep measuring the height per mode and sending pet.fitBox(mode, height) (main places the pet). Also set `--surface-h` to that height.",
        "style.css: in pill modes `#bar` is absolutely placed at `left: calc(var(--pill-x) - var(--pill-w) / 2); top: var(--pill-y)`. In card, chat and chats: with `body[data-vertical='bottom']` the surface's bottom is flush with the pill's bottom (`top: calc(var(--pill-y) + var(--pill-h) - var(--surface-h))`), with `'top'` its top is flush with the pill's top (`top: var(--pill-y)`); `left/right: var(--margin)`, `height: var(--surface-h)`. `#box` no longer fills the window (`inset: var(--margin)` at L85). Keep these formulas in step with surfaceRect in bounds.ts (comment both).",
        "Morphs: the pill → box growth and back follow data-vertical (grow up from the pill's bottom, or down from its top); with the GSAP morph (if it landed) the surface rects come from the same CSS, so it follows on its own.",
        "Remove holdFit and the shrinkFromCard branch in setMode(): the card can shrink into the pill without waiting, because the window no longer shrinks.",
        "Input shape: a `reportShape()` that sends `pet.setShape(rect, false)` for the current mode's drawn rect after every fit(), layout change and drag end. Before any morph send the union of the start and end rects with `during = true`, and send the end rect once the morph's transitionend (or the timeline's onComplete) fires. Reduced motion: just the end rect.",
        "checkInside(): the hit target is `#bar` in collapsed and working, `#bar` (the card) in finished, `#box` in chat and chats. Make sure a point over the transparent rest of the window gives false.",
        "Check by hand on two monitors if you have them: the pill in the middle, at the top, at each side and near the taskbar; every mode, the morphs, Esc, a click outside, the reply-ready dot."
      ],
      "done_when": "npm test passes and by hand every mode looks as before in the middle; near the top the chat box opens below the pill fully on screen, against a side it opens toward the middle, and closing puts the pill back with no jump; clicks on empty parts reach the window underneath, even with the renderer paused in DevTools (the input shape)",
      "verify": [
        "npm test"
      ],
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
      "depends_on": [
        "M2.7-15.3"
      ],
      "files": [
        {
          "path": "e2e/compact.spec.ts",
          "action": "edit",
          "anchor": "box height checks",
          "lines": "L65-202",
          "why": "window stays 384 x 424; heights read from #bar/#box"
        },
        {
          "path": "e2e/ask-pill.spec.ts",
          "action": "edit",
          "anchor": "windows()",
          "lines": "L30",
          "why": "same"
        },
        {
          "path": "e2e/finished-card.spec.ts",
          "action": "edit",
          "anchor": "windows()",
          "lines": "L29",
          "why": "same"
        },
        {
          "path": "e2e/stage-pill.spec.ts",
          "action": "edit",
          "anchor": "384 x 76 checks",
          "lines": "whole file",
          "why": "same"
        },
        {
          "path": "e2e/ui-tweaks.spec.ts",
          "action": "edit",
          "anchor": "pet 20 below the window top",
          "lines": "L41-50",
          "why": "pet against the drawn top"
        },
        {
          "path": "e2e/view-chat.spec.ts",
          "action": "edit",
          "anchor": "400 + 24",
          "lines": "L46",
          "why": "same"
        },
        {
          "path": "e2e/pet.spec.ts",
          "action": "edit",
          "anchor": "windows()",
          "lines": "L31-35",
          "why": "pet stands on the drawn part"
        }
      ],
      "read_first": [
        "e2e/compact.spec.ts",
        "e2e/pet.spec.ts"
      ],
      "steps": [
        "First read \"Corrections before building\" in this plan file. It wins over the steps below; for this task: 2, 5 and 6 (the compact-off tests in pet.spec.ts stay as they are).",
        "Wherever a spec reads the box window's height or width to check a mode's size, read the drawn element's rect instead (#bar for the pill, stage pill and card; #box for chat and All chats) and keep the same numbers minus the 24px margin.",
        "Add `expect(box).toMatchObject({ width: 384, height: 424 })` where the old checks expected 76 or 424.",
        "Pet checks: the pet's bottom is at the drawn part's top on screen (window y + rect top), not at the window top + PILL_TOP."
      ],
      "done_when": "those 7 specs pass",
      "verify": [
        "npm run e2e -- e2e/compact.spec.ts e2e/ask-pill.spec.ts e2e/finished-card.spec.ts e2e/stage-pill.spec.ts e2e/ui-tweaks.spec.ts e2e/view-chat.spec.ts e2e/pet.spec.ts"
      ],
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
      "depends_on": [
        "M2.7-15.4"
      ],
      "files": [
        {
          "path": "e2e/fixed-window.spec.ts",
          "action": "create",
          "anchor": "new",
          "lines": "new",
          "why": "bounds constant across modes; near-top open and close keep the pill's screen spot; click-through"
        },
        {
          "path": "README.md",
          "action": "edit",
          "anchor": "the ui.compact settings row",
          "lines": "L62",
          "why": "only if it mentions the window resizing; otherwise leave it"
        },
        {
          "path": "src/README.md",
          "action": "edit",
          "anchor": "main.ts / bounds.ts rows",
          "lines": "search 'compact'",
          "why": "placeBox, layout, no resizing"
        }
      ],
      "read_first": [
        "e2e/ask-pill.spec.ts"
      ],
      "steps": [
        "First read \"Corrections before building\" in this plan file. It wins over the steps below; for this task: 4, 7 and 10.",
        "fixed-window.spec.ts with compact on and the pet off: record the box window bounds, go collapsed → chat → All chats → chat → collapsed and /slow → Esc (working) → finished → collapsed; the bounds never change.",
        "Saved spots near the top (settings y about -330), against the left and right edges, and over the taskbar (xvfb's screen: compute them from `screen.getPrimaryDisplay().workArea` in the test): the window is 8px inside the work area, `box:layout` says top/bottom and left/center/right as expected, the chat box rect is fully inside the window, and the pill's screen position (window x/y + #bar rect) is the same before opening and after closing.",
        "Move the mouse over an empty spot of the window and check main ignores the mouse (expose it with an evaluate on the BrowserWindow, or spy box:mouse); over the pill it does not.",
        "Input shape: spy `box:shape` (or read it back through an evaluate on the main side) and check the rect at rest in collapsed and chat, and that during the open morph it covers both the pill and the box.",
        "READMEs: the compact box is one fixed 384 x 424 see-through window; only a drag moves it."
      ],
      "done_when": "fixed-window.spec.ts passes and npm run e2e is green apart from the known Linux-only failures",
      "verify": [
        "npm test",
        "npm run e2e"
      ],
      "commit": "M2.7-15.5: smoke test and docs for the fixed window"
    }
  ]
}
```

</details>
