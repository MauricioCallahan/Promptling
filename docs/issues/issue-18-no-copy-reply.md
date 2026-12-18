# Issue #18: Remove the Copy reply button from the pet chat

https://github.com/MauricioCallahan/Promptling/issues/18 (label: update)

## Goal
Reply bubbles no longer show a **Copy reply** button; the **Copy** button on each code block stays.

## Approach
- `src/renderer/renderer.ts`
  - `addReply` only creates the bubble. Parts and tool lines are appended to it (they were inserted before the button, which was always the last child).
  - The `messages` click listener keeps the Retry and code-block Copy paths only.
  - `rawText` is removed: the issue expected `flush()` / `showReply()` to need it, but its only reader was Copy reply. Each part keeps its own Markdown in `partText`.
- `src/renderer/style.css`: drop the `.copy-reply` rules and the `padding-bottom: 20px` on `.claude` that made room for it.
- `e2e/chat-ui.spec.ts`: the copy test keeps the code-block part and checks that no `button.copy-reply` exists.

## Scope check
- Reopened chats (`showReply`) and replies cut short by Stop or an error go through the same `addReply` / `appendText`, so they lose the button too.
- The compact box sizes itself from the messages (`refit`), so a smaller bubble only shrinks it; covered by the compact e2e spec.

## Branch and commit
Branch `issue-18-no-copy-reply` from `development`. One commit: `#18: remove the Copy reply button from replies`. PR into `development`, `Closes #18`.
