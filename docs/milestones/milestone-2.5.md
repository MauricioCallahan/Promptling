# Milestone 2.5: pet icons

Goal: give the chat box its character. A small pet icon sits on top of the box, centered, as in Codex Pets, and shows what Claude is doing, using a pet package format modeled on Codex Pets, installed under `%APPDATA%\Promptling\pets\`.

Task IDs follow `M2.5-<bullet>.<task>`. One commit per task. Run /ponytail-review once after each bullet (see CLAUDE.md).

Before starting: run Opus in plan mode once to design the pet loader and the pet window together. Reference: the "Promptling: installable pet format" doc from the Codex pets research thread.

**Done when** the default built-in pet sits centered on top of the chat box, follows it when you drag, switches to thinking while Claude replies and back to idle when it's done, the box opens as the compact pet bar and grows into the chat as you talk (Codex style), you can switch pets from a visual picker, and a Codex-style pet zip (for example Crosspost Buddy) dropped onto the pet installs and shows it.

Pet layout (same in `assets/pets/` and `%APPDATA%\Promptling\pets\`):

```
pets/
  <id>/          folder name = id in pet.json, lowercase (e.g. holy-knight)
    pet.json
    spritesheet.webp
```

---

## Bullet 1: pet icon on top of the chat box

- [x] **M2.5-1.1 Pet window.** A second small frameless, transparent, always-on-top window (or a region of the existing one, decide in plan mode) that shows a single image. Not focusable, no taskbar entry.
  _Done when:_ a placeholder image shows on top of the chat box and clicking it does not steal focus from the input.
- [x] **M2.5-1.2 Follow the box.** Place the pet horizontally centered over the chat box, with its feet resting on the box's top edge (like the Codex pet standing on its toolbar). Move it whenever the box moves or resizes. There is one fixed position, no side choice and no flipping. To keep the pet on screen, the box's allowed drag area (`bounds.ts`) includes the pet's height, so the box can't be pushed so high that the pet goes off the top.
  _Done when:_ the pet stays centered on the box while dragging, and dragging the box to the top of any monitor keeps the pet fully visible.
- [x] **M2.5-1.3 Show and hide together.** The pet follows Show/Hide, the hotkey and Quit. Clicking the pet toggles the chat box.
  _Done when:_ the hotkey hides and shows both, and no pet window is left after Quit.
- [x] **M2.5-1.4 Pet setting.** Add `pet.enabled` (default on) and `pet.id` (default the built-in pet) to settings, with the same validation and atomic write as the other settings.
  _Done when:_ turning `pet.enabled` off in the settings file hides the pet after restart, and a bad value falls back to the default.
- [x] **M2.5-1.5 Pet window tests.** Unit-test the position math (centered over the box, top-edge clamping with the pet's height, multi-monitor) and add an e2e check that the pet window opens with the box.
  _Done when:_ `npm test` covers the position cases and the e2e spec sees the pet window.

## Bullet 2: pet package format

- [x] **M2.5-2.1 Format spec.** Write down the format in the README or a short `docs/pet-format.md`: a folder with `pet.json` (`id`, `displayName`, `description`, `spritesheetPath`) and one sprite sheet, an 8-column grid of 192x208 frames with one row per state. List the state rows and frame counts as Codex Pets uses them.
  _Done when:_ the spec covers every field and row, and matches a real Codex pet (e.g. the Crosspost Buddy zip).
- [x] **M2.5-2.2 Manifest parser.** `parsePetJson(text)` returns a typed `PetManifest` or a clear error. Required fields are checked, unknown fields (like `"kind"`) are ignored, `id` must be a safe folder name, and `spritesheetPath` must stay inside the pet folder.
  _Done when:_ tests cover a valid file, missing fields, unknown fields, a bad id and a `../` path.
- [x] **M2.5-2.3 Sprite sheet checks.** Load the image and check its size against the grid (8 x 192 wide, rows x 208 tall). Work out which states exist from the rows.
  _Done when:_ a correct sheet loads, and a wrongly sized one is rejected with a message naming the expected size.
- [x] **M2.5-2.4 Sprite player.** Draw one row of the sheet as an animation (CSS `background-position` steps or a canvas) at a fixed frame rate, looping idle states and playing one-shot states once.
  _Done when:_ each row of a test sheet plays in the pet window at the right speed.
- [x] **M2.5-2.5 Format tests.** Fixtures: one valid pet, one with a broken `pet.json`, one with a wrong-size sheet, one with extra fields.
  _Done when:_ `npm test` covers all four fixtures.

## Bullet 3: installed pets in %APPDATA%\Promptling\pets

- [x] **M2.5-3.1 Pets folder.** Create `%APPDATA%\Promptling\pets\` on startup (inside `userData`). Each pet lives in `pets\<id>\`.
  _Done when:_ the folder exists after first launch and nothing breaks if it is empty.
- [x] **M2.5-3.2 Built-in pets.** Ship one or more pets in `assets/pets/<id>/` (copied into the build by `scripts/copy-assets.js`), each folder named after its `id`, with one marked as the default. Built-in pets are always available and are never copied into the user folder.
  _Done when:_ a fresh install lists every built-in pet and shows the default one, with no files in the pets folder.
- [x] **M2.5-3.3 Scan installed pets.** `listPets()` reads every folder in the pets folder, and also Codex's pets folder (`%CODEX_HOME%\pets\`, default `%USERPROFILE%\.codex\pets\`) read-only if it exists, so `npx codex-pets add <id>` works with no extra setup. Each folder is validated with the bullet 2 code, and the good ones are returned plus a list of skipped folders with reasons. A folder whose name doesn't match its `id` is skipped. If the same id is in both places, the Promptling copy wins, and no user or Codex pet replaces a built-in id. Promptling never writes to or deletes from the Codex folder.
  _Done when:_ copying a valid Codex-style pet folder into either folder makes it appear in the list (`npx codex-pets add crosspost-buddy` shows it after Refresh pets), a broken one is skipped with a logged reason, and a missing Codex folder causes no error.
- [x] **M2.5-3.4 Visual pet picker.** A small picker window showing every built-in and installed pet as a grid of previews (the first idle frame, the top-left 192x208 cell of each sheet) with its `displayName`. Open it from a **Pet** submenu in the Chats tray menu, which also has "Hide pet". Choosing a pet saves `pet.id` and swaps the pet at once.
  _Done when:_ switching pets in the picker changes the icon without a restart, and the choice survives a restart.
- [x] **M2.5-3.5 Fallback.** If the chosen pet is missing or invalid at startup or after a rescan, show the default built-in pet and log why. Add a "Refresh pets" item that rescans.
  _Done when:_ deleting the chosen pet's folder and pressing Refresh falls back to the built-in pet with no crash.

## Bullet 4: pet states follow Claude

- [x] **M2.5-4.1 State model.** A small state machine in main with four states, mapped to the same sprite rows for every pet (the Codex format fixes the row order): `idle` = idle (row 1), `thinking` = running (row 8), `replied` = waving (row 4), `error` = failed (row 6). Other rows are unused for now. A state whose row is missing falls back to idle.
  _Done when:_ tests cover every transition and a pet with only an idle row still works.
- [x] **M2.5-4.2 Hook into the bridge.** Drive the state from bridge events: send moves to thinking, `reply:end` to replied, an error to error, Stop back to idle. Send the state to the pet window over IPC.
  _Done when:_ asking a question shows thinking, and the reply ending shows replied.
- [x] **M2.5-4.3 Settle back to idle.** Replied and error play once (or for a few seconds), then return to idle. Starting New chat or reopening a chat resets to idle.
  _Done when:_ the pet goes back to idle on its own a few seconds after a reply.
- [x] **M2.5-4.4 Hidden box.** If a reply finishes while the chat box (and so the pet) is hidden, keep the replied state until the box is shown again, so the pet greets you with it.
  _Done when:_ hiding the box mid-reply, then pressing the hotkey after it finishes, shows the pet in replied before it settles to idle.
- [x] **M2.5-4.5 State tests.** Use the fake bridge (and the e2e fake-claude fixture) to check the pet state sequence for a normal reply, an error and a Stop.
  _Done when:_ `npm test` checks all three sequences.

## Bullet 5: install pets from a zip

- [x] **M2.5-5.1 Read and check the zip.** `readPetZip(path)` uses `yauzl` to list the entries without extracting. Accept both files at the top level (like Crosspost Buddy) or inside one folder. Reject absolute paths, `../`, more than 10 files, a zip over 20 MB or an unpacked size over 50 MB. Then run `parsePetJson` and the sprite sheet check from bullet 2. The `id` must be a safe lowercase folder name.
  _Done when:_ tests accept a good zip and reject a zip with no `pet.json`, a `../` path, a wrong-size sheet, a bad id and one that's too large.
- [x] **M2.5-5.2 Install into the pets folder.** `installPet(path)` extracts into a temp folder under `userData`, then renames it to `%APPDATA%\Promptling\pets\<id>\`, named after the `id` in `pet.json` (the same layout as `assets/pets/`). If anything fails, the temp folder is deleted and nothing changes. An id that matches a built-in pet is refused.
  _Done when:_ installing a pet zip creates `pets\<id>\pet.json` and `pets\<id>\spritesheet.webp`, and a failed or interrupted install leaves no half-installed folder.
- [x] **M2.5-5.3 Install from the picker or tray.** An "Install pet from zipâ€¦" button in the pet picker (and the same item in the Pet submenu) opens a file picker for `.zip` and `.promptling` files. If that id is already installed, ask "Replace the existing pet?". On success, rescan, switch to the new pet and show it in the picker.
  _Done when:_ choosing a pet zip shows the new pet on top of the chat box and in the picker without a restart.
- [x] **M2.5-5.4 Drop onto the pet.** Dropping a zip onto the pet icon (or the picker) installs it the same way: the preload gets the path with `webUtils.getPathForFile` and main calls `installPet`. The pet window still never takes focus. A bad zip shows the reason in a tray balloon.
  _Done when:_ dragging a pet zip onto the pet installs and shows it, and a bad zip shows the error.
- [x] **M2.5-5.5 Install tests.** Build the broken zips in tests with `yazl` (test-only dependency) and check the full flow: check, extract, rename, rescan, switch.
  _Done when:_ `npm test` covers a good install, a replace, each rejected case and a failed install.

## Bullet 6: compact pet bar that grows into the chat (Codex style)

Do this bullet last, after the pets show up and work (bullets 1-5). Until then the chat box stays the normal full-size box, so chat development and its tests aren't affected. Even after it lands, compact mode sits behind a `ui.compact` setting, and the existing chat e2e specs turn it off and keep testing the full box.

The chat box from Milestones 1-2 becomes the expanded state of one window that starts small, like the Codex pet. In compact mode that window is transparent and the bar is drawn in CSS, so the small pill can morph into the input bar instead of jumping (copied from how Codex does it; look and prototype in the Figma file "ClaudePet-ChatBars"; the how is in `docs/m2.5-6-compact-bar/plan.md`). Three states, with the pet always standing centered on top:

```
collapsed          new chat (one line)                   conversation
   [pet]                 [pet]                               [pet]
 [ âœŽ | ðŸ’¬ ]   [ +  Start new chatâ€¦          (â†‘) ]   [ messages grow upward ...  ]
                                                    [ +  Replyâ€¦             (â†‘) ]
```

- [x] **M2.5-6.1 Collapsed bar.** Start with a short Windows spike: a transparent window that resizes with `setBounds`, drags, and lets clicks through its empty parts; if it fails, fall back to the opaque window without the morph. Then: showing the app (hotkey or tray) opens the collapsed state: the pet on a small `120 x 44` pill with a **New chat** button (pencil icon) and a **View chats** button, in a transparent `384 x 76` window (12px margin for the shadow and the gap under the pet). Clicks on the empty transparent parts reach the windows underneath. The full chat header, messages and chat list are hidden.
  _Done when:_ the hotkey shows only the pet and the small pill, the pill can be dragged like the box, and clicking next to the pill reaches the window underneath.
- [x] **M2.5-6.2 New chat input.** Clicking New chat (or pressing the hotkey again) morphs the pill into a `360 x 52` one-line input, stretching sideways around its center in 250ms while the icons fade out and the input fades in (no window resize; off with reduced motion): a `+` button on the left, "Start new chat" placeholder, and a round send arrow on the right, with focus in the input. Enter sends, Esc collapses back. The `+` opens the Chats list for now (attachments come with image pasting in v0.2).
  _Done when:_ New chat morphs into the one-line input with the cursor in it, and Esc morphs back to the collapsed bar.
- [x] **M2.5-6.3 Grow with the conversation.** **View chats** on the pill morphs straight into the conversation state in 225ms, showing the last chat. Sending a message starts a new chat and the window grows upward to show the messages above the input, getting taller with each message and reply up to a max height (the current 360x480 box), then scrolling. New messages fade in; the window resize itself is instant (Windows can't animate it). The existing chat UI (streaming, Markdown, code blocks, Stop) is reused, not rewritten.
  _Done when:_ View chats from the pill opens the last chat, a short exchange shows a small window, and a long one stops growing at the max height and scrolls.
- [x] **M2.5-6.4 Pet and position.** The pet stays centered on top in every state. The window grows upward from its bottom edge, so the input bar stays where you put it; if growing would push the pet off the top of the screen, it grows downward instead (reuse `bounds.ts`). Collapsing returns to the bar at the same spot.
  _Done when:_ expanding and collapsing never moves the input bar on screen, and near the top of the screen the pet stays visible.
- [x] **M2.5-6.5 Behaviour and tests.** Hiding and showing keeps the current chat but reopens collapsed; clicking anywhere outside the box in the new-chat or conversation state collapses it back to the small bar (the morph in reverse, same as Esc); reopening a chat from Recent chats opens straight into the conversation state. Add e2e checks for collapsed â†’ new chat â†’ conversation â†’ Esc â†’ collapsed.
  _Done when:_ the e2e spec walks through all three states, and a click outside the box from the new-chat or conversation state returns to the collapsed bar.

## Bullet 7: reply detail setting

Moved to v0.2 (Comfort). The planned tasks are kept in `docs/milestones/v0.2-reply-detail.md`.
