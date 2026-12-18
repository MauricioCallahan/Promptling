# Pet format

How to make a pet for Promptling. To install one, see [Adding a pet](../README.md#adding-a-pet) in the main README.

Promptling pets use the same package format as Codex Pets, so a Codex pet folder or zip works as is.

## Layout

A pet is one folder, named after its `id`:

```
pets/
  <id>/
    pet.json
    spritesheet.webp
```

Built-in pets live in `assets/pets/`, installed pets in `%APPDATA%\Promptling\pets\`.

## pet.json

```json
{
  "id": "pip",
  "displayName": "Pip",
  "description": "A round little blob that keeps you company while you chat with Claude.",
  "spritesheetPath": "spritesheet.png"
}
```

| Field | Required | Rule |
|---|---|---|
| `id` | yes | 1-64 characters: letters, digits, `_`, `.` and `-`, starting with a letter or digit and not ending in `.`. It is also the folder name, except in Codex's pets folder, whose folders may be named any way. |
| `displayName` | yes | Non-empty text shown in the pet picker. |
| `description` | no | Text; empty if missing. |
| `spritesheetPath` | yes | Path to the sprite sheet, relative to the pet folder, ending in `.png` or `.webp`. It may not be absolute or contain a `..` segment, so it always stays inside the folder. |

Any other field is ignored. Codex pets add `"spriteVersionNumber": 2` and `"kind": "object"`; Promptling reads neither (the sheet's size tells the version).

## Sprite sheet

One transparent PNG or WebP file, at most 20 MiB. It is a grid of 192x208-pixel cells, 8 columns wide (1536 px), with one row per state. Each row's frames start in the leftmost cell; cells after a row's last frame are fully transparent.

- Codex v1 sheets have 9 rows: 1536x1872.
- Codex v2 sheets have 11 rows: 1536x2288.
- Promptling also accepts fewer rows (any height that is a whole number of 208-px rows, 1 to 11). A missing row is a missing state, and the pet shows idle instead.

Rows, top to bottom, with Codex's frame counts and per-frame timings:

| Row | State | Frames | Frame durations (ms) | Plays | Used by Promptling for |
|---:|---|---:|---|---|---|
| 0 | idle | 6 | 280, 110, 110, 140, 140, 320 | loop | idle |
| 1 | running-right | 8 | 120 each, last 220 | loop | working (Claude is using a tool) |
| 2 | running-left | 8 | 120 each, last 220 | loop | |
| 3 | waving | 4 | 140 each, last 280 | once | replied |
| 4 | jumping | 5 | 140 each, last 280 | once | |
| 5 | failed | 8 | 140 each, last 240 | once | error |
| 6 | waiting | 6 | 150 each, last 260 | loop | waiting (Claude asks you to allow a tool) |
| 7 | running | 6 | 120 each, last 220 | loop | thinking |
| 8 | review | 6 | 150 each, last 280 | loop | |
| 9 | look directions, 0-157.5° | 8 | still poses | | |
| 10 | look directions, 180-337.5° | 8 | still poses | | |

Rows 9 and 10 exist only in v2 sheets: sixteen still poses looking clockwise from up, used by Codex to follow the pointer. "running" (row 7) means thinking and "running-right" (row 1) means using a tool, not literal running. The first idle frame (the top-left cell) is the pet's still picture, used for previews and when reduced motion is on.
