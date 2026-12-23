# Plan: Milestone 2.7, bullet 8 (the empty chat is the starting point)

## Context

Today the compact box goes pill → New chat bar (`compose`, 270 x 52) → stage pill (`working`) → Finished card (`finished`) → View chat (`chat`). Mauricio (2026-12-23) wants the compose bar and View chat gone, with the empty chat as the new starting point, and the reply staying in the chat box (decision card: "Stay in the chat box"). This is the first bullet of the redesign (bullets 8 to 13) and matches frame 1 of the Figma flow "AI patterns · one message" (node `130:117`).

Goal: New chat on the pill opens the chat box (today's `chat` mode) with an empty chat and 3 starter suggestions; the conversation streams in that box; the stage pill and the Finished card only show when you collapse the box while Claude works.

**Done when** in the compact box, New chat on the pill opens the chat box with the empty chat and its suggestions; sending (typed or a suggestion) streams the reply in that box; Esc while it works shrinks to the stage pill and the reply ends on the Finished card, whose Reply opens the chat box again; Esc when idle collapses to the pill; and no 270 x 52 New chat bar or "View chat" button is left.

The new flow:

```
collapsed pill --New chat / hotkey--> chat box (empty chat, suggestions, "Ask Promptling…")
chat box --send--> chat box (reply streams, stage line under it)
chat box --Esc / Collapse / click outside, while working--> stage pill --reply ends--> Finished card
chat box --Esc / Collapse / click outside, idle--> collapsed pill
Finished card --Reply--> chat box (focus in the input)    Finished card --Esc--> collapsed pill
pill's All chats --> list --pick a chat--> chat box
```

Decisions:
- `chat` mode keeps its name in code (it is "the chat box" in the UI). `compose` mode is removed everywhere; the hotkey IPC `chat:compose` and the `HotkeyAction` value `'compose'` keep their names (they now open the chat box), so preload and main stay as they are.
- A reply that ends while the chat box is open fills no Finished card (`doneKept` stays false); the card is only for replies that end in the stage pill or while the box is collapsed or hidden.
- The card's Reply is no longer dulled while a reply runs: Esc during a reply now goes to the stage pill, not to the old card, so the old "dulled Reply" state can't be reached. Remove that code.
- Full box (`ui.compact` off) is unchanged, including its "Hi, I'm Promptling." greeting.
- Suggestions are fixed text in a pure module (no settings yet): "Explain a concept simply", "Help me write an email", "Plan my week". Sent exactly as written, like typing them.

Branch: `m2.7-8-empty-chat`, stacked on `claude/project-thread-mqa2p0` (M2.7 bullets 1 to 6 are not in `development` yet). **Local commits only: Mauricio asked that this implementation is not pushed.** Based on commit `f1a98d7`; line numbers below are from it.

## Tasks

- [ ] **M2.7-8.1 Empty chat and suggestions.** A pure `src/renderer/suggestions.ts` (`STARTERS`, 3 short prompts) and an empty-chat block in `#messages` (title, hint, a row of suggestion buttons) that `resetChat` adds in compact mode when the chat has no messages, and the first message removes. A suggestion sends its text as typed.
  _Done when:_ `suggestions.test.ts` passes and by hand an empty compact chat shows the block, and clicking a suggestion sends it.
- [ ] **M2.7-8.2 New chat opens the chat box.** `compose()` (New chat on the pill, the list's New chat and the hotkey) starts a new chat and opens `chat` mode with the empty chat; the `compose` mode, its 270 x 52 bar and its CSS are removed from the renderer (`renderer.ts`, `morph.ts`, `style.css`) and from main's `MODES`; placeholders are "Ask Promptling…" in an empty chat and "Reply…" after.
  _Done when:_ `morph.test.ts`, `bounds.test.ts` and `hotkey.test.ts` pass without `compose`, and by hand New chat opens the empty chat box at the pill's spot.
- [ ] **M2.7-8.3 Card and leaving the chat box.** The Finished card loses View chat; its Reply opens the chat box with focus in the input. Esc, Collapse or a click outside while Claude works shrink to the stage pill (the reply ends on the card); when idle they collapse to the pill. A reply that ends in the chat box fills no card.
  _Done when:_ by hand Esc during `/slow` shows the stage pill and then the card, Reply on the card opens the chat box, and Esc when idle shows the pill.
- [ ] **M2.7-8.4 Update the compact specs.** The e2e specs and helpers that used the compose bar or View chat (`compact`, `stage-pill`, `finished-card`, `reply-loop`, `view-chat`, `ui-tweaks`, `tool-activity`, `approvals`) follow the new flow, checking the same things where they still apply and dropping the 270 x 52 bar checks.
  _Done when:_ those specs pass.
- [ ] **M2.7-8.5 Smoke test.** `e2e/empty-chat.spec.ts`: the empty chat and suggestions, a suggestion sending, the reply streaming in the box, Esc during `/slow` to the stage pill and the card, Reply back into the box, Esc to the pill, and no `#card-view`. README and `src/README.md` say "chat box" where they said View chat or New chat bar.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** the step lines and folding (bullet 9), any change to the full box, the All chats list, the stage pill's look, the pet, main's window sizing apart from dropping `compose`.

**Open questions:** the 3 suggestion texts (defaults above); whether the hotkey on the pill should reopen the current chat instead of a new one (default: same as today, a kept card first, else a new chat).

## What could break

- **Window size when opening:** `chat` mode sizes from `chatHeight()`, which measures the last child of `#messages`; the empty-chat block is a child of `#messages`, so the box opens at its height (well under 400). Check the pet stays on top (`drawnTop('chat')` is 12, as today).
- **Click-through:** `checkInside()` uses `#box` in `chat` mode, so the whole empty chat box is clickable.
- **Saved chats:** nothing stored changes. The empty block is never saved (it is only in the DOM).
- **XSS:** suggestion texts are constants set with `textContent`.
- **Specs:** many compact specs open the compose bar with `#new-chat` then type in `#input`; that still works (the input is in the chat box), but checks of the 270 x 52 bar, `body[data-mode="compose"]`, `#card-view` and Reply's dulled state must change (task 4).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-8: the empty chat is the starting point",
  "branch": "m2.7-8-empty-chat",
  "base": "claude/project-thread-mqa2p0",
  "based_on_commit": "f1a98d7",
  "tasks": [
    {
      "id": "M2.7-8.1",
      "title": "Empty chat and suggestions",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/suggestions.ts", "action": "create", "anchor": "STARTERS", "lines": "new", "why": "the 3 starter prompts, pure" },
        { "path": "src/renderer/suggestions.test.ts", "action": "create", "anchor": "node --test", "lines": "new", "why": "3 items, short, plain text, unique" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/suggestions.test.js" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "addMessage(), form submit listener, resetChat(), onMessageClick()", "lines": "L121-146, L220-236, L702-716", "why": "add the empty block, remove it on the first message, send a suggestion" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "compact chat rules", "lines": "near body[data-mode=\"chat\"] rules", "why": "the empty block: 15px semibold title, 12px muted hint, a one-line row of outline chips that clips" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/style.css", "src/renderer/index.html"],
      "steps": [
        "suggestions.ts: `export const STARTERS: readonly string[] = ['Explain a concept simply', 'Help me write an email', 'Plan my week'];`",
        "Test: exactly 3, each a non-empty string under 40 characters, no duplicates, no '<'.",
        "renderer.ts: a function addEmpty() that appends `div.empty` to #messages with a `div.empty-title` 'What should we build?', a `div.empty-hint` 'Promptling can answer questions, write and plan with you.', and a `div.empty-starters` holding one `button.starter` per STARTERS entry (type=button, textContent only).",
        "resetChat: in compact mode with no history call addEmpty() (where the full box adds its greeting).",
        "addMessage: remove `messages.querySelector('.empty')` before appending (so the first user message removes it).",
        "onMessageClick: a click on `button.starter` sets input.value to its text and calls form.requestSubmit(), then returns.",
        "style.css: .empty with 40px top padding and 8px gaps; .empty-starters is a nowrap flex row with 6px gaps and overflow hidden; .starter uses the existing outline button look at 12px."
      ],
      "done_when": "suggestions.test.ts passes and by hand an empty compact chat (opened from the All chats list's New chat today) shows the block, and clicking a suggestion sends it",
      "verify": ["npm test"],
      "commit": "M2.7-8.1: empty chat with starter suggestions"
    },
    {
      "id": "M2.7-8.2",
      "title": "New chat opens the chat box",
      "type": "refactor",
      "area": "renderer",
      "size": "L",
      "risk": "medium",
      "wave": 2,
      "depends_on": ["M2.7-8.1"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "form submit listener, type Mode, replying, placeholder, setMode(), leave(), expand(), compose(), onRestore, Esc keydown", "lines": "L131-146, L744-768, L833-856, L873-880, L890-913, L930-936", "why": "New chat opens chat mode; drop every compose branch" },
        { "path": "src/renderer/morph.ts", "action": "edit", "anchor": "type Mode, morphMs()", "lines": "L1-7", "why": "drop compose; collapsed -> chat stays 225ms" },
        { "path": "src/renderer/morph.test.ts", "action": "edit", "anchor": "morphMs tests", "lines": "L6-20", "why": "no compose cases" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "--compose-w and body[data-mode=\"compose\"] rules", "lines": "L72, L89, L106, L124, L245-246", "why": "remove the compose bar styles; #form keeps the chat box layout" },
        { "path": "src/main/modes.ts", "action": "edit", "anchor": "MODES", "lines": "L3", "why": "drop 'compose'" },
        { "path": "src/main/bounds.test.ts", "action": "edit", "anchor": "drawnTop / maxDrawnHeight tests", "lines": "L100-108", "why": "use 'chat' or 'working' where 'compose' was" },
        { "path": "src/main/hotkey.test.ts", "action": "edit", "anchor": "mode lists", "lines": "L12, L21-22", "why": "drop 'compose' from the mode lists; the action name 'compose' stays" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "BAR_HEIGHT comment", "lines": "L45", "why": "comment names the chat box input, not the compose bar" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/morph.ts", "src/main/modes.ts", "src/main/bounds.ts", "src/main/hotkey.ts"],
      "steps": [
        "compose(): keep its body but call expand('chat') instead of expand('compose'); resetChat already adds the empty block for the new id (check how pet.newChat() leads to resetChat; if the reset arrives later, the block is added then).",
        "form submit: drop the `compact && mode === 'compose' && !replying` resetChat line and the `if (compact && mode !== 'chat') setMode('working')` line: a send always happens in chat mode now (or the full box).",
        "Remove 'compose' from type Mode in renderer.ts and morph.ts; remove `replying` and every branch that tests mode === 'compose' (setMode's shrinkFromCard target list, leave()'s 'compose' target, onRestore's compose branch, the Esc handler's compose branch).",
        "placeholder(m): 'chat' -> messages has a .msg ? 'Reply…' : 'Ask Promptling…'; set it again after addMessage so it turns into 'Reply…' after the first send.",
        "expand(): only 'chat' now; keep the scroll-to-bottom and focus logic.",
        "morph.ts: morphMs unchanged in meaning; update its comment. morph.test.ts: drop compose cases, keep the others.",
        "style.css: delete --compose-w and the compose rules; the input form in chat mode keeps its current chat-box layout.",
        "main: MODES without 'compose' (main then rejects box:fit('compose'), which nothing sends). Update bounds.test.ts and hotkey.test.ts mode lists."
      ],
      "done_when": "npm test passes with no 'compose' mode left (grep -n \"'compose'\" src shows only the hotkey action and IPC), and by hand New chat on the pill opens the empty chat box",
      "verify": ["npm test"],
      "commit": "M2.7-8.2: New chat opens the chat box, no compose bar"
    },
    {
      "id": "M2.7-8.3",
      "title": "Card and leaving the chat box",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 3,
      "depends_on": ["M2.7-8.2"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "setState() Reply dulling, endWorking(), card-view listener, openReply(), leaveChat, onCollapse, onReply", "lines": "L112-118, L398-411, L857-871, L882-888, L916-918", "why": "Reply opens the chat box; Esc while working goes to the stage pill; no card for replies that end in the box" },
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#card-view", "lines": "L84", "why": "remove the View chat button" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ".dull and card action rules", "lines": "card footer rules", "why": "Reply alone in the footer, right-aligned; drop .dull if unused" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/index.html", "docs/milestones/m2.7/bullet-5-view-chat.md"],
      "steps": [
        "index.html: remove `<button id=\"card-view\">`; renderer.ts: remove its listener (L411).",
        "openReply(): drop the disabled check and `replying`; call expand('chat') (the chat box, scrolled to the newest message) and focus the input once it has grown.",
        "Remove the Reply dulling in setState (L112-117) and the `!replyButton.disabled` check in onReply.",
        "leaveChat: `state === 'thinking' ? leave('working') : collapse()`; let leave() accept 'working' (fade out, then setMode('working'), the stage pill shows the current stage).",
        "endWorking(): in mode 'chat' do nothing (no fillDone, doneKept stays false); keep the 'working' (show the card), 'collapsed' (fill + dot), 'chats' and 'finished' paths.",
        "send(): doneKept = false always (the `!(compact && mode === 'chat')` guard was for the dulled old card).",
        "Check onCollapse (click outside) uses leaveChat for chat mode, so it follows the same rule."
      ],
      "done_when": "by hand (npm run dev with the fake CLI): Esc during /slow shows the stage pill and then the card, Reply on the card opens the chat box with focus, Esc when idle shows the pill; npm test passes",
      "verify": ["npm test"],
      "commit": "M2.7-8.3: Finished card Reply opens the chat box, Esc while working shows the stage pill"
    },
    {
      "id": "M2.7-8.4",
      "title": "Update the compact specs",
      "type": "test",
      "area": "e2e",
      "size": "L",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-8.3"],
      "files": [
        { "path": "e2e/compact.spec.ts", "action": "edit", "anchor": "compose bar tests", "lines": "whole file", "why": "New chat opens the chat box" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "send helpers", "lines": "whole file", "why": "the stage pill now shows after Esc during a reply" },
        { "path": "e2e/finished-card.spec.ts", "action": "edit", "anchor": "card tests", "lines": "whole file", "why": "reach the card by Esc during the reply; no #card-view" },
        { "path": "e2e/reply-loop.spec.ts", "action": "edit", "anchor": "Reply tests", "lines": "whole file", "why": "Reply opens the chat box" },
        { "path": "e2e/view-chat.spec.ts", "action": "edit", "anchor": "View chat tests", "lines": "whole file", "why": "the chat box is the conversation; no card-view" },
        { "path": "e2e/ui-tweaks.spec.ts", "action": "edit", "anchor": "270 x 52 bar and arrow checks", "lines": "whole file", "why": "drop the compose bar width check; keep the pill, arrow, list and row checks" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": "compact ask() helper", "lines": "helper", "why": "the line shows in the chat box" },
        { "path": "e2e/approvals.spec.ts", "action": "edit", "anchor": "compact ask() helper", "lines": "helper", "why": "same" }
      ],
      "read_first": ["e2e/compact.spec.ts", "e2e/finished-card.spec.ts", "e2e/view-chat.spec.ts", "docs/milestones/m2.7/bullet-8-empty-chat.md"],
      "steps": [
        "Run `npm run e2e` first and list the compact tests that fail after 8.1-8.3.",
        "For each: keep what it proves where it still applies (stage labels, card height cap, card content, Reply into the same session, list, pet position); change only how it gets there (New chat opens the chat box; reach the stage pill and the card with Esc during /slow or /stages; Reply on the card opens the chat box).",
        "Delete checks for things that no longer exist: body[data-mode=compose], the 270 x 52 bar width, #card-view, Reply being dulled.",
        "Never loosen a check that still applies."
      ],
      "done_when": "those specs pass",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-8.4: compact specs follow the empty-chat flow"
    },
    {
      "id": "M2.7-8.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-8.4"],
      "files": [
        { "path": "e2e/empty-chat.spec.ts", "action": "create", "anchor": "_electron.launch", "lines": "new", "why": "the bullet's smoke spec" },
        { "path": "README.md", "action": "edit", "anchor": "compact box description", "lines": "where it names View chat or the New chat bar", "why": "say chat box" },
        { "path": "src/README.md", "action": "edit", "anchor": "modes table", "lines": "where compose / View chat are listed", "why": "drop compose, chat = the chat box" }
      ],
      "read_first": ["e2e/view-chat.spec.ts", "e2e/stage-pill.spec.ts", "README.md", "src/README.md"],
      "steps": [
        "Compact on, fake CLI. Click #new-chat: body[data-mode=chat], .empty visible with 3 .starter buttons, input placeholder 'Ask Promptling…'.",
        "Click the first starter: a user message with its text, the reply streams in #messages, .empty gone, placeholder 'Reply…'.",
        "Send /slow and press Esc while it streams: data-mode working (stage pill), then finished when it ends; #card-view count 0.",
        "Click Reply (#card-reply): data-mode chat, input focused, both turns visible.",
        "Esc when idle: data-mode collapsed.",
        "README / src/README.md: replace View chat and New chat bar wording with the chat box; drop compose from the modes list."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-8.5: empty chat smoke test"
    }
  ]
}
```

</details>
