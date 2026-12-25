# Plan: Milestone 2.7, bullet 4 (Reply continues the same chat)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 4. The how for the whole milestone: `docs/milestones/m2.7/plan.md` (decisions 3 and 9 apply here).

Each Finished card gets a Reply button. Reply turns the card back into the input, in the same chat, and the loop (input → stage pill → card) repeats. Branch: **`m2.7-visuals`**, after bullet 3.

**Done when** in the compact box Reply on the card morphs it into the input with "Reply…" and the cursor in it; Enter sends into the same Claude session and ends on a new card with only the new reply; Esc in the Reply input goes back to the card with your text kept, and a second Esc collapses; the hotkey on the card opens Reply and on the Reply input hides the box; two turns through Reply are one chat in the Chats list with all four messages; and `e2e/reply-loop.spec.ts` passes.

## Design source

- Figma Page 1, "M2.7 · Prompt flow" (`48:2`): Finished card `48:14` (Reply button 65 x 32, filled `--clay-accent`, white 13/18 Medium text, radius 16, right of View chat), frames Reply `48:121` (the `360 x 52` input bar with "Reply…", pet above it) and Finished (reply) `48:148`.
- Motion from the animated draft: card → Reply input 250ms (contents fade out first, then the window shrinks and the bar morphs, plan.md decision 3); input → stage pill 250ms as in bullet 1.

## What exists after bullet 3 (check before starting)

- `finished` mode with `#card` (`.card-head`, `#card-body`, `.card-actions` with `#card-view`), filled by `showDone()` from the last reply; `doneKept` keeps it until `resetChat()` or the next `send()`; `pet.onCompose` reopens a kept card; `onRestore` keeps `finished`.
- `collapse()` fades out from `chat` and `finished` (`body.leaving`, 150ms) before `setMode('collapsed')`.
- `endWorking()` falls back to `expand('chat')` for an empty reply (bullet 3 decision 5).
- Form submit: `if (compact && mode === 'compose') resetChat(crypto.randomUUID())`, so sending from `compose` always starts a new chat today. Sending from `chat` keeps `chatId`; main resumes the saved `sessionId` for that chat id (`runReply` and the `get`/`set` session store in `main.ts`), so keeping `chatId` is all a reply needs.
- `onHotkey()` in `main.ts`: not focused → show; compact, visible and `collapsed` → `chat:compose`; else `toggleWindow()`. It is not unit-tested (it touches Electron); `e2e/compact.spec.ts` and `e2e/approvals.spec.ts` call it.
- `e2e/fixtures/fake-claude.js` answers every prompt with `resumed <id>: ` or `fresh: ` first, and `/args` echoes its arguments.

If bullet 3 landed with other names, a worker stops and reports blocked, and this plan's anchors get a refresh first.

## Decisions (suggested defaults; change before 4.1 starts)

1. **No new mode for Reply.** It is `compose` with a `replying` flag in the renderer: the placeholder is "Reply…" instead of "Start new chat", submit skips `resetChat`, Esc goes back to `finished`, and `onRestore` from it shows the card. `compose()` (New chat) sets `replying = false`.
2. **Leaving the card for Reply uses the same fade as collapsing.** `collapse()` becomes `leave(to: 'collapsed' | 'compose')`: from `chat` or `finished` the contents fade out (150ms), then `setMode(to)`; `expand`'s existing `transitionend` focuses the input when the bar has morphed (at once with reduced motion).
3. **The hotkey decision becomes a pure function** in a new `src/main/hotkey.ts`: `hotkeyAction({ visible, focused, compact, mode })` returns `'show' | 'compose' | 'reply' | 'toggle'`, with `hotkey.test.ts`. `onHotkey()` maps `'reply'` to a new `chat:reply` message (preload `onReply`). The renderer's `onCompose` keeps its bullet 3 rule (kept card, else new chat).
4. **An empty reply goes to the Reply input** (replaces bullet 3 decision 5): Stop before any text puts you in Reply in the same chat, with the input empty, instead of the chat box.
5. **The kept card follows the newest reply.** Sending from Reply clears `doneKept` (bullet 3) and the next `showDone()` sets it again, so Esc from a later Reply always returns to the newest card.

## Tasks

- [ ] **M2.7-4.1 Reply button.** Add `#card-reply` ("Reply", `aria-label` "Reply") after `#card-view` in `.card-actions`, styled per the design source. `let replying = false`; `openReply()`: `replying = true`, `leave('compose')` (decision 2), placeholder "Reply…" (`PLACEHOLDER` becomes a function of mode and `replying`), focus in the input once the bar has morphed. `compose()` and `resetChat()` set `replying = false`. The chat id is not touched.
  _Done when:_ by hand Reply shows the input with "Reply…" and the cursor in it, and `chatId` is the same as before (checked in 4.5).
- [ ] **M2.7-4.2 Send a reply.** Submit: `resetChat` only when `mode === 'compose' && !replying`. A send from Reply goes to `working` as any send does, then to a new card with only the new reply (bullet 3 picks the newest `.msg.claude`). `endWorking()`'s empty-reply fallback opens Reply in the same chat (decision 4). Your message and the reply are saved to the same chat by main, unchanged.
  _Done when:_ by hand two turns through Reply give one chat in the Chats list with four messages, and with a real Claude the second reply knows the first ("what did I just ask?").
- [ ] **M2.7-4.3 Esc and clicks from Reply.** In `compose` with `replying`: Esc → `setMode('finished')` with the kept card (the bar morphs back up, 250ms), the typed text stays in the input; a second Esc collapses. A click outside (`onCollapse(false)`) collapses straight to the pill, keeping the text. Hide → show from Reply opens the card (`onRestore`). Without a kept card (an empty reply, decision 4) Esc collapses.
  _Done when:_ by hand type, Esc, Reply shows the typed text again; Esc twice ends on the pill; a click outside from Reply ends on the pill with the text kept.
- [ ] **M2.7-4.4 Hotkey in the loop.** `hotkey.ts` (decision 3): not visible → `'toggle'` (show); visible but not focused → `'show'`; compact and `collapsed` → `'compose'`; compact and `finished` → `'reply'`; else `'toggle'` (hide, including from Reply and from `working`). `onHotkey()` uses it and sends `chat:reply` for `'reply'`; preload `onReply(cb)`; the renderer calls `openReply()`.
  _Done when:_ `hotkey.test.ts` covers each row, and by hand the hotkey on a focused card opens Reply and pressing it again hides the box.
- [ ] **M2.7-4.5 Smoke test.** New `e2e/reply-loop.spec.ts`, compact on, with the fake CLI (`PROMPTLING_CLAUDE` = `e2e/fixtures/fake-claude.js` through the same `FAKE_CLAUDE_PATH` override `e2e/stages.spec.ts` uses, reduced motion): send `first` → card says `fresh: first`; Reply → placeholder "Reply…", focused, same `chatId`; send `second` → card shows only `resumed <session>: second` (not `first`); the Chats list has one new chat whose `loadChat` returns four messages; Esc from Reply with typed text returns to the card and Reply shows the text again; `onHotkey` on the focused card opens Reply and again hides the box. Update `e2e/finished-card.spec.ts` where its second turn went through View chat, to go through Reply, and the compact `ask()` helpers from bullet 3 (`tool-activity`, `approvals`) only if they break.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** Reply on older messages (only the newest card has one); View chat's look and sending from it (bullet 5); attachments behind `+` (v0.2).

**Open questions:** decisions 1 to 5. The one that changes what you see: 4 (Stop before any text lands in the Reply input, not the chat box).

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-4: Reply continues the same chat",
  "branch": "m2.7-visuals",
  "base": "m2.7-visuals",
  "based_on_commit": "set when bullet 3 is committed",
  "note": "Go by symbol. Stop and report blocked if showDone(), doneKept, collapse() or endWorking() differ from 'What exists after bullet 3'.",
  "tasks": [
    {
      "id": "M2.7-4.1",
      "title": "Reply button",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": ".card-actions", "lines": "", "why": "#card-reply after #card-view" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "PLACEHOLDER, setMode(), collapse(), compose(), resetChat()", "lines": "", "why": "replying flag, openReply(), leave(to)" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#card-view rules", "lines": "", "why": "#card-reply filled accent button" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-4-reply.md", "src/renderer/renderer.ts"],
      "steps": [
        "Markup: <button type=\"button\" id=\"card-reply\" aria-label=\"Reply\">Reply</button>.",
        "renderer: let replying = false. placeholder(m) = m === 'compose' ? (replying ? 'Reply…' : 'Start new chat') : m === 'chat' ? 'Reply…' : ''.",
        "Rename collapse() to leave(to = 'collapsed'): same body, setMode(to) at the end; keep every caller working (Esc, onCollapse).",
        "openReply(): replying = true; leave('compose'); then focus as expand() does (transitionend on width, or at once with reduced motion). #card-reply click -> openReply().",
        "compose() and resetChat(): replying = false.",
        "npm test."
      ],
      "done_when": "Reply shows the input with 'Reply…' and the cursor in it; chatId unchanged",
      "verify": ["npm test", "npm run dev: send, Reply"],
      "commit": "M2.7-4.1: Reply button on the Finished card"
    },
    {
      "id": "M2.7-4.2",
      "title": "Send a reply into the same chat",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "medium",
      "risk_why": "a wrong check starts a new chat and loses the Claude session for the follow-up",
      "wave": 2,
      "depends_on": ["M2.7-4.1"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "form submit handler, endWorking()", "lines": "", "why": "skip resetChat while replying; empty reply opens Reply" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-4-reply.md", "src/renderer/renderer.ts"],
      "steps": [
        "Submit: if (compact && mode === 'compose' && !replying) resetChat(crypto.randomUUID()).",
        "endWorking(): the empty-reply branch calls openReply() instead of expand('chat').",
        "npm test."
      ],
      "done_when": "two turns through Reply give one chat with four messages",
      "verify": ["npm test", "npm run dev: two turns through Reply, then the Chats list"],
      "commit": "M2.7-4.2: Reply sends into the same chat"
    },
    {
      "id": "M2.7-4.3",
      "title": "Esc and clicks from Reply",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.7-4.2"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "Escape keydown, pet.onRestore", "lines": "", "why": "Esc from Reply back to the card; hide/show from Reply shows the card" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-4-reply.md", "docs/milestones/m2.7/plan.md (decision 9)"],
      "steps": [
        "Escape keydown: if (mode === 'compose' && replying && doneKept) { setMode('finished'); return } before the collapse path. Input text is not touched.",
        "onRestore: in compose with replying and doneKept, setMode('finished') instantly (body.instant like the collapse path).",
        "onCollapse(false) from Reply: unchanged (collapses, text kept).",
        "npm test."
      ],
      "done_when": "type, Esc, Reply shows the typed text; Esc twice ends on the pill; a click outside from Reply ends on the pill with the text kept",
      "verify": ["npm test", "npm run dev"],
      "commit": "M2.7-4.3: Esc from Reply goes back to the card"
    },
    {
      "id": "M2.7-4.4",
      "title": "Hotkey in the loop",
      "type": "feature",
      "area": "main",
      "size": "S",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-4.3"],
      "files": [
        { "path": "src/main/hotkey.ts", "action": "create", "anchor": "", "lines": "", "why": "pure hotkeyAction()" },
        { "path": "src/main/hotkey.test.ts", "action": "create", "anchor": "", "lines": "", "why": "each row" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "onHotkey()", "lines": "", "why": "use hotkeyAction, send chat:reply" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "onCompose", "lines": "", "why": "onReply(cb) on chat:reply" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "declare const pet, pet.onCompose", "lines": "", "why": "onReply -> openReply() when a card is showing" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-4-reply.md", "src/main/main.ts (onHotkey, toggleWindow, showWindow)", "src/main/bounds.test.ts (test style)"],
      "steps": [
        "hotkey.ts: export function hotkeyAction(s: { visible: boolean; focused: boolean; compact: boolean; mode: string }): 'show' | 'compose' | 'reply' | 'toggle' — visible && !focused -> 'show'; compact && visible && mode === 'collapsed' -> 'compose'; compact && visible && mode === 'finished' -> 'reply'; else 'toggle'.",
        "onHotkey(): switch on hotkeyAction({ visible: !!win?.isVisible(), focused: !!win?.isFocused(), compact, mode }): show -> showWindow(); compose -> send chat:compose; reply -> send chat:reply; toggle -> toggleWindow().",
        "preload: onReply: (cb) => ipcRenderer.on('chat:reply', () => cb()). renderer: pet.onReply(() => mode === 'finished' && openReply()).",
        "npm test."
      ],
      "done_when": "hotkey.test.ts covers each row; the hotkey on a focused card opens Reply and again hides the box",
      "verify": ["npm test"],
      "commit": "M2.7-4.4: hotkey opens Reply on the card"
    },
    {
      "id": "M2.7-4.5",
      "title": "Reply loop smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-4.4"],
      "files": [
        { "path": "e2e/reply-loop.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the loop with the fake CLI" },
        { "path": "e2e/finished-card.spec.ts", "action": "edit", "anchor": "two-turn test", "lines": "", "why": "second turn through Reply" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": "ask()", "lines": "", "why": "only if it breaks" },
        { "path": "e2e/approvals.spec.ts", "action": "edit", "anchor": "ask()", "lines": "", "why": "only if it breaks" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-4-reply.md", "e2e/stages.spec.ts (fake CLI launch)", "e2e/finished-card.spec.ts"],
      "steps": [
        "reply-loop.spec.ts: launch like stages.spec.ts with { ui: { compact: true } }. first -> card 'fresh: first'; read chatId via a page.evaluate hook only if one exists, else compare the Chats list before and after; Reply -> placeholder 'Reply…' and focus; second -> card contains 'resumed ' and 'second', not 'first'; pet.listChats() has one chat for both turns and pet.loadChat(id) returns 4 messages; type 'draft', Esc -> finished, Reply -> input has 'draft'; onHotkey on the focused card -> compose (replying), onHotkey again -> box hidden.",
        "npm test; npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-4.5: Reply loop smoke test"
    }
  ]
}
```

</details>
