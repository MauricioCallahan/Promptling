# Plan: Milestone 2.7, bullet 9 (step lines that fold into one)

_2026-12-29: the step lines' look now comes from docs/milestones/m2.8/bullet-7-approval-box.md. Fold those cards; don't restyle them (task 9.3)._

## Context

Promptling already shows each tool inline in the reply (M2.6-2: `div.tool` lines placed at the reply-text offset `at`, saved as `Message.tools`) and already gets a `thinking` stage event from the bridge (M2.7-2, `reply:stage`). This bullet turns both into step lines with an icon and folds a run of finished steps into one summary line with a dropdown, as in the Figma flow "AI patterns · one message" (node `130:117`, frames 11 "Reply streams · steps fold" and 14 "Open the steps").

Goal: while Claude works, each thinking block and each tool shows as its own line; once 3 or more of them in a row are done and text follows (or the reply ends), they fold into "Worked through N steps · <time>", which opens to show each one again.

**Done when** a reply that thinks and runs 3 tools shows each step live, then folds them into "Worked through 4 steps · <time>" once text follows or the reply ends; clicking the line opens and closes the list; and a reopened chat shows the same folded line.

Decisions:
- A "step" is a thinking block or a tool call. Text between steps breaks a run.
- `FOLD_AT = 3` (Mauricio said "3 or 4"; one constant, so changing it is one line).
- A run folds only when every step in it is done or failed and something comes after it (text or the end of the reply). A running step is never hidden.
- The fold lives in the DOM of the reply bubble, so the Finished card (which clones the bubble in `fillDone`) gets it for free. The click is handled in `onMessageClick`, which both `#messages` and `#card-body` already listen with.
- Old chats (no `ms`, no `thoughts`) still load: their tools fold too, with no time in the label.

Branch: `m2.7-9-step-folding`, from an up-to-date `development` after bullet 8 (the empty chat). Based on commit `6db73d2` (`claude/project-thread-mqa2p0`); line numbers below are from that commit.

---

## Tasks

- [ ] **M2.7-9.1 Save thinking and step times.** `chats.ts`: `SavedTool` gets an optional `ms` (start to done) and `Message` gets an optional `thoughts: { at, ms }[]`, both checked in `parseMessages` so old and bad files still load. `main.ts` `runReply` times each thinking block (from the `thinking` stage to the next chunk, tool or end) and each tool, and saves them.
  _Done when:_ `chats.test.ts` covers old messages without the fields, good ones, and bad `ms` / `thoughts` values being dropped, and a `/stages` reply's saved message has one thought and a tool with `ms`.
- [ ] **M2.7-9.2 Step labels and the fold rule.** A pure `src/renderer/steps.ts` with `formatDuration(ms)` ("5s", "1m 20s"), `thoughtLabel(ms?)` ("Thinking", "Thought for 5s", "Thought"), `groupLabel(count, ms?)` ("Worked through 4 steps · 1m 20s") and `foldRuns(kinds, min = FOLD_AT)` returning the `[start, end)` ranges of runs of 3 or more steps with no text between them.
  _Done when:_ `steps.test.ts` covers durations, labels, runs of 2, 3 and 5, runs split by text, and a run still running not folding.
- [ ] **M2.7-9.3 Step lines with icons, and a live thinking line.** Tool lines become step lines: a Lucide icon (spinner, check, cross) drawn with CSS masks, the label as text only (no `✓` / `✕` characters), the same `.tool.running|done|failed` classes. A `thinking` stage adds a "Thinking" step line at that spot, which becomes "Thought for Ns" when the next text or tool arrives. Reopened chats rebuild thoughts and tools in order of `at`.
  _Done when:_ `/stages` shows "Thinking", then "Thought for 1s" above the search line, `tool-activity.spec.ts` passes with the new labels, and a reopened chat shows the same lines.
- [ ] **M2.7-9.4 Fold finished runs.** When a run of finished steps reaches `FOLD_AT` and text follows (or the reply ends), its lines move into a `.steps` group: a `button.steps-summary` (`aria-expanded`, `list-checks` icon, `groupLabel`, chevron) and the hidden lines under it. Clicking toggles it, in View chat, the full box and the Finished card. Copy reply still copies only the text. Reopened chats fold the same way.
  _Done when:_ a reply with 4 steps shows one summary line that opens to the 4 lines and closes again, and a reply with 2 steps does not fold.
- [ ] **M2.7-9.5 Smoke test.** `/steps` in `fake-claude.js` (thinking, two web searches, a web fetch, then text, each about 400ms apart). `e2e/steps.spec.ts` with compact on and off: the live lines, the fold to "Worked through 4 steps", opening it, the Finished card having the same summary, and reopening the chat from All chats.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** streaming the thinking text itself (Claude Code's `thinking_delta`; a later bullet if wanted), the stage pill and the pet (unchanged), new tools, Sources and reply actions (bullets 10 and 11), any change to how chats are stored apart from the two optional fields.

**Open questions:**
- Fold at 3 or 4 finished steps? Default **3** (`FOLD_AT`).
- Should the summary sum the step times or show wall time from the first step's start to the last step's end? Default **wall time** (matches "Worked … 1m 20s" in the Figma frame and covers the gaps Claude spends between tools); sum of `ms` only when wall time is unknown (old chats have neither, so no time is shown).

## What could break

- **Saved chats:** both new fields are optional and validated; `parseMessages` drops only the bad entries, never the message (same as `tools` today). A file written by this version still loads in the old one (unknown fields are ignored).
- **`tool-activity.spec.ts` and `approvals.spec.ts`** select `.tool.running|done|failed`; the classes stay. Only the `✓ ` / `✕ ` text prefixes go, so the three `toHaveText` checks in `tool-activity.spec.ts` change in 1.3.
- **Finished card height:** a folded group is one line, so cards get shorter, not taller. `fit()` already re-measures after `fillDone`.
- **Copy reply** reads `rawText` / `partText`, not the DOM, so step lines and the summary never reach the clipboard.
- **XSS:** labels hold Claude's tool input; they stay `textContent` only, as `showTool` does today. Icons are CSS masks with fixed data URIs in `style.css`, never built from Claude data.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-9: step lines that fold into one",
  "branch": "m2.7-9-step-folding",
  "base": "development",
  "based_on_commit": "6db73d2",
  "tasks": [
    {
      "id": "M2.7-9.1",
      "title": "Save thinking and step times",
      "type": "feature",
      "area": "main",
      "size": "M",
      "risk": "medium",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/chats.ts", "action": "edit", "anchor": "SavedTool, Message, isSavedTool, parseMessages()", "lines": "L18-34, L64-80", "why": "optional SavedTool.ms and Message.thoughts, validated" },
        { "path": "src/main/chats.test.ts", "action": "edit", "anchor": "parseMessages tests", "lines": "after the existing tools tests", "why": "old, good and bad ms / thoughts" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "runReply()", "lines": "L438-500", "why": "time thinking blocks and tools, save thoughts and ms" }
      ],
      "read_first": ["src/main/chats.ts", "src/main/main.ts", "src/main/bridge.ts"],
      "steps": [
        "In chats.ts add `ms?: number` to SavedTool and export `interface SavedThought { at: number; ms: number }`; add `thoughts?: SavedThought[]` to Message.",
        "isSavedTool: also require `t.ms === undefined || (Number.isFinite(t.ms) && t.ms >= 0)`; a bad ms drops only that tool entry, like today.",
        "Add `isSavedThought` (integer at >= 0, finite ms >= 0) and in parseMessages keep only good thoughts, leaving the field out when none are left (same pattern as tools on L74-75).",
        "In runReply add `const thoughts: SavedThought[] = []`, `let thinking: { at: number; since: number } | undefined` and a `started = new Map<string, number>()` of tool start times.",
        "On `ev.stage === 'thinking'` set `thinking = { at: reply.length, since: Date.now() }` (keep sending reply:stage as today). Close it (push `{ at, ms: Date.now() - since }`, clear) on the next string chunk, the next tool event, and in finally before saving.",
        "On a tool start record `started.set(id, Date.now())` only the first time an id is seen; on toolDone set `t.ms = Date.now() - started.get(id)`.",
        "In the appendMessage call (L494) add `...(thoughts.length ? { thoughts } : {})`. A reply with only thoughts and no text or tools is not saved (keep the `reply || tools.size` check).",
        "Tests: a message without the fields is unchanged; good ms and thoughts survive; ms -1, 'x', NaN and a thought with a missing at are dropped without dropping the message."
      ],
      "done_when": "chats.test.ts passes the new cases, and by hand (npm run dev with the fake CLI) a /stages reply's chat file has one thought and a tool with ms",
      "verify": ["npm test"],
      "commit": "M2.7-9.1: save thinking blocks and step times"
    },
    {
      "id": "M2.7-9.2",
      "title": "Step labels and the fold rule",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/renderer/steps.ts", "action": "create", "anchor": "formatDuration, thoughtLabel, groupLabel, foldRuns, FOLD_AT", "lines": "new", "why": "pure logic, no DOM" },
        { "path": "src/renderer/steps.test.ts", "action": "create", "anchor": "node --test", "lines": "new", "why": "unit tests" },
        { "path": "package.json", "action": "edit", "anchor": "scripts.test", "lines": "L10", "why": "add dist/renderer/steps.test.js to the list" }
      ],
      "read_first": ["src/renderer/stage.ts", "src/renderer/stage.test.ts", "src/renderer/toolLabel.ts"],
      "steps": [
        "export const FOLD_AT = 3.",
        "formatDuration(ms): under 1s -> '1s'; under 60s -> 'Ns' (rounded); else 'Mm Ss' ('1m 20s', '2m 0s' -> '2m'). Non-finite or negative -> ''.",
        "thoughtLabel(ms?: number, running = false): running -> 'Thinking'; ms known -> 'Thought for 5s'; else 'Thought'.",
        "groupLabel(count, ms?): 'Worked through N steps' plus ' · ' + formatDuration(ms) when ms is known and formatDuration gives text.",
        "export type StepKind = 'step' | 'running' | 'text'. foldRuns(kinds: StepKind[], min = FOLD_AT): [number, number][] gives each maximal run of 'step' items of length >= min that is followed by something (any item or the end of the list counts as an end only when the caller says the reply ended: take a second arg `ended: boolean`). A run that contains or touches a 'running' item never folds.",
        "Tests: formatDuration 0, 400, 5000, 80000, 120000, -1, NaN; both labels; runs of 2, 3, 5; text splitting a run of 4 into 2+2 (no fold); a run of 3 followed by 'running' (no fold); a trailing run of 3 with ended false (no fold) and true (fold)."
      ],
      "done_when": "steps.test.ts covers durations, labels, runs of 2, 3 and 5, runs split by text, and a run still running not folding",
      "verify": ["npm test"],
      "commit": "M2.7-9.2: step labels and the fold rule"
    },
    {
      "id": "M2.7-9.3",
      "title": "Step lines with icons, and a live thinking line",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 2,
      "depends_on": ["M2.7-9.1", "M2.7-9.2"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "type SavedTool / Message, addToolLine(), showTool(), endTools(), dropReply(), onReplyChunk, onReplyStage, onReplyTool, onReplyEnd, onReplyError, showReply()", "lines": "L178-179, L277-300, L301-345, L691-701", "why": "thinking step line, text-only labels, rebuild order by at" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ".tool rules", "lines": "L37-41", "why": "icon masks (loader-circle spinning, circle-check, circle-x), Clay colours, reduced motion" },
        { "path": "e2e/tool-activity.spec.ts", "action": "edit", "anchor": "toHaveText checks", "lines": "L51-73", "why": "labels lose the ✓ / ✕ prefixes" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/steps.ts", "src/renderer/style.css", "e2e/tool-activity.spec.ts"],
      "steps": [
        "Mirror the new optional fields in the renderer's local `SavedTool` (ms) and `Message` (thoughts) types.",
        "showTool: set textContent to the plain label (running label already ends with '…'; done and failed without the ✓ / ✕ prefix). Keep classes `tool running|done|failed`. Add `data-kind=\"tool\"`, and on live lines `data-start` (first time the id is seen) and `data-end` (done or failed), as Date.now() values, for the summary's wall time in 1.4.",
        "Add `thinkingLine: HTMLElement | null` and `thinkingSince`. onReplyStage('thinking'): flush(), then inside growing() add a step line via addToolLine(reply ||= addReply()) with classes `tool running thinking`, text thoughtLabel(undefined, true), and remember the time. Keep calling showStage(s).",
        "A helper endThinking(): when thinkingLine is set, switch it to `tool done thinking` with thoughtLabel(Date.now() - thinkingSince) and clear it. Call it at the top of the chunk handler (before pending += text is fine, it only touches the line), onReplyTool, onReplyEnd, onReplyError and dropReply.",
        "showReply(m): merge `m.thoughts` and `m.tools` into one list sorted by `at` (thoughts first on a tie), then walk it as today: append the text up to `at`, then add either a thinking line (thoughtLabel(ms)) or showTool(..., t).",
        "style.css: `.tool::before` is a 14px box with `background: currentColor` and `-webkit-mask` set to a data-URI Lucide SVG per state (loader-circle for .running, circle-check for .done, circle-x for .failed); .running spins (reuse tool-spin), none with reduced motion; .done icon in the ok green, .failed text and icon in the error red; drop the old border spinner.",
        "Update tool-activity.spec.ts L53, L63, L71-72 to the labels without '✓ ' / '✕ '."
      ],
      "done_when": "/stages shows 'Thinking', then 'Thought for 1s' above the search line; tool-activity.spec.ts passes; a reopened chat shows the same lines in the same order",
      "verify": ["npm test", "npm run e2e -- e2e/tool-activity.spec.ts e2e/stages.spec.ts e2e/approvals.spec.ts"],
      "commit": "M2.7-9.3: step lines with icons and a thinking line"
    },
    {
      "id": "M2.7-9.4",
      "title": "Fold finished runs",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "medium",
      "wave": 3,
      "depends_on": ["M2.7-9.3"],
      "files": [
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "appendText(), onReplyEnd, onReplyError, showReply(), onMessageClick()", "lines": "L220-236, L264-276, L330-365, L691-701", "why": "fold runs when text follows or the reply ends; toggle on click" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": ".tool rules", "lines": "after the 1.3 step rules", "why": ".steps group, .steps-summary button with list-checks icon and chevron, hidden list indented 22px" }
      ],
      "read_first": ["src/renderer/renderer.ts", "src/renderer/steps.ts", "src/renderer/card.ts"],
      "steps": [
        "Add foldSteps(el: HTMLElement, ended: boolean): read el's direct children into kinds ('step' for .tool not .running, 'running' for .tool.running, 'text' for .part; skip existing .steps groups and treat them as 'text'), call foldRuns(kinds, FOLD_AT, ended), and for each range (from the last to the first, so indexes stay valid) wrap those children in a `div.steps` holding `button.steps-summary` and `div.steps-list` (hidden).",
        "The summary: type=button, aria-expanded=false, aria-controls on the list, text groupLabel(count, ms) where ms is wall time from the first step's `data-start` to the last step's `data-end` when the live lines carry them (set in 1.3), else the sum of saved `ms`, else none.",
        "Call foldSteps(reply, false) in appendText when a new `.part` is created right after a step line, and foldSteps(el, true) in onReplyEnd / onReplyError (before replyEl = reply) and at the end of showReply.",
        "onMessageClick: if target.closest('button.steps-summary'), toggle aria-expanded and the list's hidden, then return. It already runs for #messages and #card-body, so the Finished card toggles too; call fit() afterwards when mode is 'finished' so the card's height follows.",
        "Never move .part elements; only step lines go into a group. partText / rawText are untouched, so Copy reply is unchanged.",
        "style.css: .steps-summary looks like a step line (list-checks icon, medium weight, muted time, chevron-right that turns to chevron-down via [aria-expanded=true]); .steps-list indented 22px with 8px gaps; focus ring as on other buttons."
      ],
      "done_when": "a reply with 4 steps shows one 'Worked through 4 steps' line that opens to the 4 lines and closes again, a reply with 2 steps does not fold, and the Finished card shows the same summary and toggles",
      "verify": ["npm test", "npm run e2e -- e2e/tool-activity.spec.ts e2e/finished-card.spec.ts e2e/view-chat.spec.ts"],
      "commit": "M2.7-9.4: fold finished steps into one line"
    },
    {
      "id": "M2.7-9.5",
      "title": "Smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-9.4"],
      "files": [
        { "path": "e2e/fixtures/fake-claude.js", "action": "edit", "anchor": "prompt.startsWith('/stages')", "lines": "L67-87", "why": "add /steps next to /stages" },
        { "path": "e2e/steps.spec.ts", "action": "create", "anchor": "_electron.launch", "lines": "new", "why": "the bullet's smoke spec" }
      ],
      "read_first": ["e2e/stages.spec.ts", "e2e/tool-activity.spec.ts", "e2e/view-chat.spec.ts", "e2e/fixtures/fake-claude.js"],
      "steps": [
        "/steps: init (already printed above), a thinking content_block_start, wait 400ms, two WebSearch tool_use blocks one after another each with its assistant message and tool_result 400ms later, a WebFetch of https://example.com the same way, then say('Done.') and the result line.",
        "e2e/steps.spec.ts, `for (const compact of [false, true])`, one launch each (copy the launch and ask() helpers from tool-activity.spec.ts): send /steps; see 'Thinking' then a running search line; after the text, one `.steps-summary` with text starting 'Worked through 4 steps' and no visible `.tool` lines; click it: 4 visible lines (1 thinking, 3 tools); click again: hidden.",
        "Compact: the Finished card has the same summary and it toggles; View chat shows it too.",
        "Reopen the chat from All chats (compact) or the chat list (full box): the summary is there, folded.",
        "/tool (one step) still shows its single line unfolded."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-9.5: step folding smoke test"
    }
  ]
}
```

</details>
