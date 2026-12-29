# M2.8 Bullet 7: the approval box and tool lines in the + menu's style

**Status:** planned 2026-12-29. No code written yet. Build it after bullet 6, whose icons and row look it reuses.

**Goal:** the box that asks before Claude uses a connector, and the small line each tool leaves in a reply, look like the **+** menu: rounded card, letter tile, one row per answer.

Figma draft (workers can't open it: see "The draft in numbers"):

- Approval box, style 1: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=222-1025
- Tool lines, top section only: node 217:867

Decided by Mauricio 2026-12-29: style 1 (menu rows) for the box, and the tool lines as drafted.

## The approval box

It stays where it is, above the input bar. Top to bottom:

1. **The question:** a tile, "Let Claude use Gmail?", and under it what it will do ("Search threads") with a small arrow. That second line is the Details button: it opens exactly what Claude will send. "1 of 2" on the right when more are waiting.
2. A divider.
3. **Allow once** (Enter), **Allow Gmail for this chat**, **Deny** (Esc): one row each, with an icon.

| Tool | Question | Second line |
|---|---|---|
| Connector or MCP server | Let Claude use Gmail? | Search threads |
| Web search (only with an "ask" rule) | Let Claude search the web? | the search words |
| Web fetch (only with an "ask" rule) | Let Claude read example.com? | Web fetch |
| Anything else | Let Claude use Bash? | Details |

What the answers do, the keys, the 5-minute limit, the queue and the focus on Allow once do not change. Only connectors and MCP servers name themselves in the second answer; the rest say "Allow for this chat", as today.

## The tool line

"✓ Gmail (claude.ai): search threads" becomes a small card: tile, **Gmail**, Search threads, state.

| State | Looks | When |
|---|---|---|
| Working | Orange spinner | The tool is running |
| Waiting for you | Orange edge, down arrow | Its approval box is showing |
| Done | Grey tick | It worked |
| Failed | Red cross and "Failed" | It failed, or the reply was stopped |
| Denied | Grey "no" sign and "Denied" | You, a rule or the 5-minute limit said no |

Web search and Web fetch have an icon in the tile, and the search words or the site as their second part. Any other tool has its first letter and no second part.

**New in the data:** today a denied tool looks like a failed one. Main knows which it was, so it now says so, and saves it with the chat. Old chats have no such mark and keep showing Failed.

The Finished card and the full box (`ui.compact: false`) get the same box and lines.

## The draft in numbers

**The box** (342px wide in compact, 8px from the sides and the input bar)

- White (`--surface`), 1px `--clay-line`, radius 18px, 6px padding, shadow `0 8px 24px rgb(0 0 0 / 14%)`. 173px high.
- Question row: 42px, 8px left and 10px right padding, 10px gap. Tile 24px, radius 7px, `--clay-bubble`, 12px semibold letter or 14px icon. Question 13px medium `--clay-ink`; second line 11px `--clay-muted` with a 14px arrow 3px after it, 1px below the question. Count 11px `--clay-muted`.
- Details: `--clay-bubble`, radius 10px, 8px by 10px padding, 11px Consolas, 8px from the row's sides, 6px above the divider. Over 96px it scrolls.
- Divider and answer rows: the **+** menu's (36px rows, radius 10px, 18px icon, 13px label, 12px key hint, hover and focus `--clay-bubble`). Icons: `check` (`--clay-accent-fill`), `plug`, `ban`.

**The line**

- White, 1px `--clay-line` (`--clay-accent` while it waits for you), radius 12px, 36px high, as wide as its text and never wider than the reply. Padding 6px left, 10px right; 8px gaps.
- The same 24px tile. Name 13px medium `--clay-ink`; second part 12px `--clay-muted`, cut with "…" when long. State icon 14px, its word 11px.
- Lucide icons: `loader-circle`, `check`, `x`, `ban`, `chevron-down`.

### Not in the draft

- **Motion:** none was drawn, so the box appears at once, as today. Only the spinner turns, and with reduced motion it stands still.
- **Screen readers:** the line keeps today's full sentence ("Searched the web for …") as hidden text, so the state is never only an icon or a colour.
- **The waiting arrow** on a line is only a sign that the box below belongs to it; it is not a button.

## Tasks

Branch: `m2.8-hooks` (one branch for all of M2.8).

**Done when** a connector request shows the new box, and every answer, key, count and detail works as before; each tool leaves a card with the right state, live and in a reopened chat; a denied tool says Denied; and `e2e/approval-box.spec.ts` passes.

- [ ] **M2.8-7.1 Waiting and denied.** The approval card carries its tool's id; a finished tool says when it was denied, live and in the saved chat.
  _Done when:_ unit tests cover a user, rule and timeout denial, an allowed tool that fails, a stopped reply, and old or bad saved values.
- [ ] **M2.8-7.2 Labels and icons.** `toolLabel()` also gives the name, second part, tile and question for each kind of tool; the new Lucide icons.
  _Done when:_ `toolLabel.test.ts` covers every row of both tables with empty, long and HTML-like input, and `icons.test.ts` covers the icons.
- [ ] **M2.8-7.3 Tool lines.** Draw the card in replies, reopened chats and the Finished card.
  _Done when:_ all five states match the draft, a long search never widens the box, and `tool-activity.spec.ts` passes with the new markup.
- [ ] **M2.8-7.4 The approval box.** Style 1, with today's behavior.
  _Done when:_ it matches the draft, and the approval, connector and alert specs pass with the new texts.
- [ ] **M2.8-7.5 Smoke test and docs.** `e2e/approval-box.spec.ts`; `README.md` and `docs/tools.md` describe the new box.
  _Done when:_ `npm test` and `npm run e2e` pass. (The main session runs `e2e:real`, not the worker.)

## Hand checks

- [ ] Side by side with the Figma draft, the box and the lines match.
- [ ] With a real connector: allow once, allow for the chat, deny.
- [ ] With Details open on a long request, all three answers are still visible.

## Risks

- **Taller than today:** 173px against 107px, so less of the chat shows while it asks.
- **Enter approves:** the box takes focus when it opens, so an Enter meant for a message can allow a tool once. That is how it works today and it does not change here.
- **Milestone 2.7, bullet 9** (steps that fold, not built) drew these lines another way. It should fold these cards instead of restyling them; its plan now says so.

## Out of scope

- Styles 2 and 3, and the earlier ideas A, B and C.
- "Allowed once" or "Allowed for this chat" notes on a line.
- Folding finished lines (M2.7-9).
- Changing what an answer covers, or editing a request before allowing it.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.8-7: the approval box and tool lines in the + menu's style",
  "branch": "m2.8-hooks",
  "base": "development",
  "based_on_commit": "341495a",
  "after": "M2.8-6",
  "tasks": [
    {
      "id": "M2.8-7.1",
      "title": "Waiting and denied",
      "type": "feature",
      "area": "approval",
      "size": "M",
      "risk": "medium",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/approvals.ts", "action": "edit", "anchor": "ApprovalSession, Card, Approvals.begin(), the show() call", "lines": "L31-49, L82-98, L150", "why": "denied ids per reply; the card's tool id" },
        { "path": "src/main/approvals.test.ts", "action": "edit", "anchor": "the Approvals tests", "lines": "", "why": "denied by the user, a rule and the timeout; not by an allow or a stop" },
        { "path": "src/main/bridge.ts", "action": "edit", "anchor": "the toolDone event", "lines": "L8-11", "why": "denied?: true" },
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "where toolDone events are yielded, session", "lines": "L291-361", "why": "add denied from the session" },
        { "path": "src/main/claudeBridge.test.ts", "action": "edit", "anchor": "the approval tests", "lines": "", "why": "a denied tool's done event" },
        { "path": "src/main/chats.ts", "action": "edit", "anchor": "SavedTool, isSavedTool, parseMessages", "lines": "L19-34, L74", "why": "optional denied, only a real true kept" },
        { "path": "src/main/chats.test.ts", "action": "edit", "anchor": "the saved tools tests", "lines": "", "why": "with, without and with a bad denied" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "runReply(), tools map", "lines": "L843-869", "why": "save denied; the events already pass through" }
      ],
      "read_first": ["src/main/approvals.ts", "src/main/bridge.ts", "src/main/claudeBridge.ts", "src/main/chats.ts"],
      "steps": [
        "Card gains toolUseId?: string, filled from head.req.toolUseId.",
        "ApprovalSession gains denied: Set<string>. begin() adds the tool id when the verdict is a denial whose message is not STOPPED. Keep answered as it is: the bridge uses it to tell a tool that is off.",
        "The bridge's toolDone event gains denied?: true, set when isError and session.denied has the id. Update every ApprovalHost made in tests.",
        "SavedTool gains denied?: true. parseMessages keeps it only when it is exactly true and otherwise drops the field, not the tool.",
        "main.ts runReply() copies denied onto the saved tool next to isError."
      ],
      "done_when": "unit tests cover the three kinds of denial, an allowed tool that fails, a stopped reply, and old, good and bad saved values",
      "verify": ["npm test"],
      "commit": "M2.8-7.1: tell a denied tool from a failed one"
    },
    {
      "id": "M2.8-7.2",
      "title": "Labels and icons",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.8-7.1"],
      "files": [
        { "path": "src/renderer/toolLabel.ts", "action": "edit", "anchor": "ToolLabel, toolLabel()", "lines": "L4-11, L43-67", "why": "name, action, tile, question" },
        { "path": "src/renderer/toolLabel.test.ts", "action": "edit", "anchor": "the toolLabel tests", "lines": "", "why": "every row of both tables" },
        { "path": "src/renderer/icons.ts", "action": "edit", "anchor": "ICONS, IconName", "lines": "", "why": "loader-circle, x, chevron-down" },
        { "path": "assets/icons/loader-circle.svg", "action": "create", "anchor": "", "lines": "", "why": "Lucide file, copied as is" },
        { "path": "assets/icons/x.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "assets/icons/chevron-down.svg", "action": "create", "anchor": "", "lines": "", "why": "same" },
        { "path": "THIRD_PARTY_NOTICES.md", "action": "edit", "anchor": "## Lucide", "lines": "", "why": "name the new icons" }
      ],
      "read_first": ["src/renderer/toolLabel.ts", "src/renderer/toolLabel.test.ts", "src/renderer/icons.ts", "src/renderer/icons.test.ts"],
      "steps": [
        "ToolLabel gains name ('Gmail', 'Web search', 'Web fetch', 'Bash'), action? ('Search threads', the search words, the site), tile ({ letter } or { icon: 'globe' | 'link' }), question ('Let Claude use Gmail?') and what (the box's second line), following the plan's tables. Names carry no '(claude.ai)'.",
        "The action's first letter is upper case and underscores become spaces, like words(). Lengths go through short(). The tile letter is the name's first character, by code point.",
        "Keep running, done, failed, pill and server. ask goes away in 7.4, when nothing uses it any more.",
        "Icons from lucide-static 1.94.0 as published, added the way bullet 6 added its own."
      ],
      "done_when": "toolLabel.test.ts covers a claude.ai connector, an mcp.json server, both web tools, a built-in tool, and missing, long and HTML-like input; icons.test.ts passes",
      "verify": ["npm test"],
      "commit": "M2.8-7.2: tool names, questions and icons for the new cards"
    },
    {
      "id": "M2.8-7.3",
      "title": "Tool lines",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 3,
      "depends_on": ["M2.8-7.2"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "SavedTool and tool event types, addToolLine(), showTool(), endTools(), pet.onReplyTool, pet.onApproval, showReply()", "lines": "L233, L348-364, L388-412, L591-617, L861-871", "why": "draw the card and its five states" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ".tool rules", "lines": "L36-41, L341", "why": "the card's look" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": ".tool.running, .tool.done, .tool.failed texts", "lines": "L51-73", "why": "the texts move into spans" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-7-approval-box.md", "src/renderer/renderer.ts", "src/renderer/style.css", "src/renderer/toolLabel.ts", "e2e/tool-activity.spec.ts"],
      "steps": [
        "showTool() builds: tile, .tool-name, .tool-action, state icon and word, all aria-hidden, plus an .sr-only sentence (label.running, done, failed, or '<name> denied'). textContent and iconSvg() only, never HTML. Keep the classes tool running|done|failed and add denied and waiting.",
        "Denied comes from the done event and from the saved tool. Waiting: in pet.onApproval, the running line whose id is the card's toolUseId; a card that changes or goes away puts the old line back to running. No matching line is fine.",
        "endTools() still turns running lines into failed; a waiting line counts as running.",
        "CSS from 'The draft in numbers', for compact and the full box: inline-flex, max-width 100%, the action shrinks with an ellipsis. Lines in a row are 6px apart. The spinner keeps the tool-spin animation and its reduced-motion rule.",
        "The Finished card clones the reply, so check the lines there too. Copying a reply must still give only its text."
      ],
      "done_when": "the five states match the draft live, in a reopened chat and on the Finished card, and a 60-character search stays inside the reply",
      "verify": ["npm test", "npx playwright test --project=fake e2e/tool-activity.spec.ts e2e/web-tools.spec.ts e2e/finished-card.spec.ts e2e/stages.spec.ts"],
      "commit": "M2.8-7.3: tool lines as rounded cards"
    },
    {
      "id": "M2.8-7.4",
      "title": "The approval box",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 4,
      "depends_on": ["M2.8-7.3"],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#approval", "lines": "L53-63", "why": "tile, question, details button, answer rows" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "approval, pet.onApproval, showDetails(), answer()", "lines": "L571-636", "why": "fill the new markup" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#approval rules, plain and body[data-mode]", "lines": "L42-50, L348-355", "why": "the card's look; the old rules go" },
        { "path": "src/renderer/toolLabel.ts", "action": "edit", "anchor": "ask", "lines": "", "why": "remove it if nothing uses it" },
        { "path": "src/renderer/toolLabel.test.ts", "action": "edit", "anchor": "ask", "lines": "", "why": "same" },
        { "path": "e2e/approvals.spec.ts", "action": "edit", "anchor": "#approval-title texts", "lines": "L62, L96-102", "why": "the new questions" },
        { "path": "e2e/claude-ai-connectors.spec.ts", "action": "edit", "anchor": "#approval-title text", "lines": "L88", "why": "same" },
        { "path": "e2e/real.spec.ts", "action": "edit", "anchor": "#approval-title text", "lines": "L112", "why": "same" }
      ],
      "read_first": ["docs/milestones/m2.8/bullet-7-approval-box.md", "src/renderer/renderer.ts", "src/renderer/style.css", "e2e/approvals.spec.ts"],
      "steps": [
        "Keep the ids #approval, #approval-title, #approval-count, #approval-details and #approval-input, the data-answer buttons, role=alertdialog and its labels. #approval-details becomes the second line: a button with what Claude will do, aria-expanded and aria-controls; the arrow turns when open.",
        "The rows are buttons with an icon, a label and a key hint ('Enter', 'Esc'; aria-hidden). The second one says 'Allow <server> for this chat', or 'Allow for this chat' without a server.",
        "Do not change answer(), the queue, Enter and Esc, the focus on Allow once, or where the box returns to afterwards. Every text through textContent.",
        "CSS from 'The draft in numbers', sharing the + menu's row rules instead of copying them. The hover and focus colour is the same; focus also has the menu's visible ring.",
        "chatHeight() measures the box with its margin: check that the chat box still grows to fit it, and that with long details all three answers show in the 400px box."
      ],
      "done_when": "the box matches the draft in compact and the full box, and answers, keys, count, details and the queue work as before",
      "verify": ["npm test", "npx playwright test --project=fake e2e/approvals.spec.ts e2e/claude-ai-connectors.spec.ts e2e/bell-alerts.spec.ts e2e/one-alert.spec.ts e2e/tools-menu.spec.ts"],
      "commit": "M2.8-7.4: the approval box in the + menu's style"
    },
    {
      "id": "M2.8-7.5",
      "title": "Smoke test and docs",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.8-7.4"],
      "files": [
        { "path": "e2e/approval-box.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "the box and lines end to end" },
        { "path": "README.md", "action": "edit", "anchor": "the approval card sentence", "lines": "L49", "why": "the new box" },
        { "path": "docs/tools.md", "action": "edit", "anchor": "Tool approvals, the approval choices table", "lines": "L26-34, L81-83", "why": "the new box, the Denied line" }
      ],
      "read_first": ["e2e/approvals.spec.ts", "e2e/claude-ai-connectors.spec.ts", "e2e/tool-activity.spec.ts"],
      "steps": [
        "Compact, with the fake claude CLI and a fake Gmail connector: '/approve mcp__claude_ai_Gmail__search_threads' shows 'Let Claude use Gmail?' and 'Search threads', the line has the waiting look, and the second line opens the input.",
        "Test each answer: once, for this chat (the next Gmail tool does not ask) and deny (the line says Denied, not Failed). Enter and Esc do the same as Allow once and Deny.",
        "Test a reopened chat: the denied line still says Denied, and a saved chat without the mark says Failed.",
        "Test two requests at once: '1 of 2', then '2 of 2', and the waiting look moves to the second line.",
        "Test a long input with Details open: all three answers are inside the window.",
        "Docs: short and in the existing style."
      ],
      "done_when": "npm test and npm run e2e pass and the docs describe the new box",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.8-7.5: approval box smoke test and docs"
    }
  ]
}
```

</details>
