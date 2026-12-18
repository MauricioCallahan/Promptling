# Issue #14: Pet picker: only Done keeps the chosen pet

https://github.com/MauricioCallahan/Promptling/issues/14 (label: bug)

## Goal
Clicking a pet in the picker (or installing a zip) previews it; only **Done** saves `pet.id`, and closing the picker any other way brings the saved pet back.

## Cause of the earlier attempt failing
The picker's Done button sent `picker:done` and then called `window.close()` itself. The window's `closed` event could run first, clearing `picker`, so main's `e.sender === picker?.webContents` check rejected the Done message and the preview was dropped instead of saved.

## Approach
- `main.ts`: a `previewId` that `showChosenPet()` uses before `pet.id`. `choosePetById` sets it without saving. `keepChosenPet` (Done) saves it if the pet is still installed; `dropPetPreview` (picker closed) clears it and shows the saved pet again.
- `pickerWindow.ts`: `picker:done` is handled in main, which saves first and then closes the window itself, so the save always comes before `closed`. `initPicker` takes `done` and `closed` handlers.
- `pickerPreload.ts` / `picker.ts`: Done sends `picker:done` and no longer closes the page.
- A zip install (picker, tray or drop on the pet) goes through `choosePetById` and opens the picker, so it is a preview too. The zip stays installed either way.

## Scope
- `src/main/main.ts`, `src/main/pickerWindow.ts`, `src/preload/pickerPreload.ts`, `src/renderer/picker.ts`
- `e2e/pets.spec.ts`: choose then X (pet back, nothing saved), choose then Done (saved, survives restart), install then X (pet back, zip still installed), Done after an install (saved).
- `README.md` "Adding a pet": say that only Done keeps the pet.

## Branch and commit
Branch `issue-14-picker-done` from `development`. One commit: `#14: only Done in the pet picker keeps the chosen pet`. PR into `development`, `Closes #14`.

## Risk
The original report says an earlier fix passed its tests but failed by hand, so the manual check (choose, then the window's X) matters more than the e2e run.
