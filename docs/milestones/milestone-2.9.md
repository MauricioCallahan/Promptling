# Milestone 2.9: agent activity in the chat

Goal: show what Claude does for a reply the way modern AI chats do, using the patterns from shadcn AI Elements (https://ui.shadcn.com/docs/ai-elements). Thinking and tool steps get a clear line each, and once 3 or more are done they fold into one "Worked through N steps" line with a dropdown. Replies get Sources and a row of actions. View chat gets a jump-to-latest button and starter suggestions. Approvals sit inline in the thread. The input shows the model, the effort and how full the context is.

Scope: View chat (`chat` mode), the Finished card and the full box (`ui.compact` off). The pill, the stage pill and the pet keep working as in 2.7. Only features Promptling's chat mode already has are drawn: thinking, web search, web fetch, connectors (MCP) and approvals. Nothing here turns on new Claude Code tools.

Task IDs follow `M2.9-<bullet>.<task>`. One commit per task. Run the reviewer agent once after each bullet (see CLAUDE.md). Start after M2.7 (View chat, Finished card, `card.ts`) and M2.8 are in `development`.

Look: Figma "ClaudePet-ChatBars", page "Promptling · Chat bars v2":
- board "Promptling · AI chat patterns" (node `125:117`), all 21 patterns in the Clay theme with their states: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=125-117
- section "AI chat patterns · one message, animated" (node `130:117`), 15 Smart Animate frames, flow "AI patterns · one message". Frames 11 to 14 show the step fold: https://www.figma.com/design/HTnMMqGS3EOUU6k7f6Qh57/ClaudePet-ChatBars?node-id=130-117

Icons are Lucide (ISC, already in `THIRD_PARTY_NOTICES.md`): `circle-check`, `loader-circle`, `circle-x`, `list-checks`, `chevron-right`/`chevron-down`, `globe`, `arrow-up-right`, `arrow-down`, `copy`, `check`, `refresh-ccw`, `pencil`.

**Done when** in View chat a prompt that thinks and searches the web shows "Thinking", then each search as its own line, and once the reply streams the finished steps fold into "Worked through 4 steps · 1m 20s", which opens to show each one; the reply ends with "Used N sources" and Copy / Retry actions; scrolling up shows a ↓ button; a tool that asks shows Deny / Allow inline and then becomes a "Denied …" or "Searched …" line; and the input shows the model, the effort and "N% context". A reopened chat looks the same. With `ui.compact` off the full box shows the same lines.

**Patterns left out** (they need Claude Code tools that chat mode never turns on; they come with the IDE / code milestone): Terminal, Test results, Stack trace, File tree, Plan, Queue, Task, Subagent, Checkpoint (needs session rewind), Inline citation (Claude Code text has no citation markers), Attachments (chat mode has no Read tool), Good / Bad response (no place to send the feedback).

Order: 1, 3, 2, 4, 5. Bullet 1 has a full plan. Bullets 2 to 5 get their plan file from the planner when each one starts; the tasks below are the outline.

---

## Bullet 1: step lines that fold into one

Thinking and every tool get a step line with an icon, and a run of 3 or more finished steps folds into one summary line with a dropdown (Figma frames 11 and 14). Reuses 2.6's tool lines (`showTool`, `SavedTool.at`) and 2.7's `thinking` stage event. Branch: `m2.9-1-step-folding`.

Plan: docs/milestones/m2.9/bullet-1-step-folding.md

**Done when** a reply that thinks and runs 3 tools shows each step live, then folds them into "Worked through 4 steps · <time>" once text follows or the reply ends; clicking the line opens and closes the list; and a reopened chat shows the same folded line.

- [ ] **M2.9-1.1 Save thinking and step times.** `chats.ts`: `SavedTool` gets an optional `ms` (start to done) and `Message` gets an optional `thoughts: { at, ms }[]`, both checked in `parseMessages` so old and bad files still load. `main.ts` `runReply` times each thinking block (from the `thinking` stage to the next chunk, tool or end) and each tool, and saves them.
  _Done when:_ `chats.test.ts` covers old messages without the fields, good ones, and bad `ms` / `thoughts` values being dropped, and a `/stages` reply's saved message has one thought and a tool with `ms`.
- [ ] **M2.9-1.2 Step labels and the fold rule.** A pure `src/renderer/steps.ts` with `formatDuration(ms)` ("5s", "1m 20s"), `thoughtLabel(ms?)` ("Thinking", "Thought for 5s", "Thought"), `groupLabel(count, ms?)` ("Worked through 4 steps · 1m 20s") and `foldRuns(kinds, min = FOLD_AT)` returning the `[start, end)` ranges of runs of 3 or more steps with no text between them.
  _Done when:_ `steps.test.ts` covers durations, labels, runs of 2, 3 and 5, runs split by text, and a run still running not folding.
- [ ] **M2.9-1.3 Step lines with icons, and a live thinking line.** Tool lines become step lines: a Lucide icon (spinner, check, cross) drawn with CSS masks, the label as text only (no `✓` / `✕` characters), the same `.tool.running|done|failed` classes. A `thinking` stage adds a "Thinking" step line at that spot, which becomes "Thought for Ns" when the next text or tool arrives. Reopened chats rebuild thoughts and tools in order of `at`.
  _Done when:_ `/stages` shows "Thinking", then "Thought for 1s" above the search line, `tool-activity.spec.ts` passes with the new labels, and a reopened chat shows the same lines.
- [ ] **M2.9-1.4 Fold finished runs.** When a run of finished steps reaches `FOLD_AT` and text follows (or the reply ends), its lines move into a `.steps` group: a `button.steps-summary` (`aria-expanded`, `list-checks` icon, `groupLabel`, chevron) and the hidden lines under it. Clicking toggles it, in View chat, the full box and the Finished card. Copy reply still copies only the text. Reopened chats fold the same way.
  _Done when:_ a reply with 4 steps shows one summary line that opens to the 4 lines and closes again, and a reply with 2 steps does not fold.
- [ ] **M2.9-1.5 Smoke test.** `/steps` in `fake-claude.js` (thinking, two web searches, a web fetch, then text, each about 400ms apart). `e2e/steps.spec.ts` with compact on and off: the live lines, the fold to "Worked through 4 steps", opening it, the Finished card having the same summary, and reopening the chat from All chats.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** streaming the thinking text itself, the pill and the pet, new tools.
**Open questions:** fold at 3 or at 4 finished steps? Default 3 (`FOLD_AT`, one constant).

## Bullet 2: Sources under the reply

The links Claude read or searched, listed under the reply (Figma "Sources" card). Branch: `m2.9-2-sources`.

- [ ] **M2.9-2.1 Source links from the bridge.** `parseLine` takes the URLs from WebFetch inputs and WebSearch `tool_result` content (recorded fixture from a real `claude -p` web search), as `{ sources: { url, title? }[] }`; only `http(s)` URLs pass the existing link filter.
- [ ] **M2.9-2.2 Save and merge sources.** `Message.sources?` in `chats.ts` (checked in `parseMessages`), merged in `runReply` with repeats dropped and a cap of 20.
- [ ] **M2.9-2.3 Sources line.** A pure `sources.ts` (`sourceRows(list)`: title or host, deduped) and a `.sources` step line "Used N sources" under the reply that opens to rows with a globe, title, host and ↗; links open in the browser through the existing link handler.
- [ ] **M2.9-2.4 Card and reopen.** The Finished card shows the closed Sources line too; reopened chats rebuild it; the Copy reply text has no sources in it.
- [ ] **M2.9-2.5 Smoke test.** `/tool` in the fixture returns two result links; `e2e/sources.spec.ts` checks the line, opening it, a link going through the link handler, and reopen.

## Bullet 3: reply actions, jump to latest and suggestions

Actions under the reply, the ↓ button and starter prompts (Figma "Message", "Chat" and "Suggestion" cards). Branch: `m2.9-3-reply-actions`.

- [ ] **M2.9-3.1 Action row.** Under each finished reply in View chat and the full box: Copy (icon turns into a check for 2s) and, on the newest reply only, Retry (re-sends the last prompt like the error Retry does). Icons have tooltips and `aria-label`s.
- [ ] **M2.9-3.2 Edit your last message.** A pencil on your newest message puts its text back in the input with focus; sending it is an ordinary new message (no rewind).
- [ ] **M2.9-3.3 Jump to latest.** A round ↓ button floats above the input when `shouldStick()` (in `scroll.ts`) is false and a reply is streaming or there is more below; clicking scrolls to the bottom and the view follows again.
- [ ] **M2.9-3.4 Starter suggestions.** An empty View chat or full box shows "What should we build?" and up to 3 one-click prompts from a pure `suggestions.ts` list (sent as typed); they hide once the chat has a message.
- [ ] **M2.9-3.5 Smoke test.** `e2e/reply-actions.spec.ts`: copy (clipboard and check icon), Retry on the newest reply only, Edit filling the input, the ↓ button showing after a scroll up during `/long` and hiding at the bottom, a suggestion sending.

## Bullet 4: approvals inline in the thread

The approval card moves into the thread at the tool's spot (Figma "Confirmation" card) and becomes a step line after the answer. Branch: `m2.9-4-inline-approvals`.

- [ ] **M2.9-4.1 Denied state.** `toolLabel` gets a `denied` label ("Denied <tool>") and the renderer a `.tool.denied` line, from the denials main already tracks (`denied` on the result, the card's answer).
- [ ] **M2.9-4.2 Card in the thread.** In View chat and the full box the existing `#approval` card renders inside the reply at the tool line's spot, with the same buttons, keys and checks in main; compact `working` keeps today's card.
- [ ] **M2.9-4.3 Card becomes a line.** After the answer the card is replaced by the tool's step line (running, then done or denied), which then folds like any other step (bullet 1).
- [ ] **M2.9-4.4 Two at once.** Two cards waiting show one at a time in order ("1 of 2" as today), each at its own tool's spot.
- [ ] **M2.9-4.5 Smoke test.** `approvals.spec.ts` gains View chat cases: the card inline, Allow giving a done line, Deny giving "Denied …", and two cards in order.

## Bullet 5: model, effort and context on the input

The input's toolbar shows the model, the effort and how full the context is (Figma "Model selector" and "Context" cards). Branch: `m2.9-5-input-controls`.

- [ ] **M2.9-5.1 Spike: effort and usage.** Check `claude --help` for an effort flag and record a `result` line with `usage` and `modelUsage` (context window). Write the answers into the bullet plan; if there is no effort flag, 5.3 drops the effort menu.
- [ ] **M2.9-5.2 Context use.** `parseLine` returns `{ usage: { used, limit } }` from the result line; a pure `context.ts` turns it into a percent and "16k / 200k"; main sends it on `reply:usage` and keeps it per chat.
- [ ] **M2.9-5.3 Model and effort menus.** Two small menus on the View chat and full-box input (Sonnet / Haiku / Opus aliases, Low / Medium / High), saved to `settings.model` and a new `settings.effort`, read on the next send like today's model.
- [ ] **M2.9-5.4 Context button.** "N% context" on the input opens a 256px card on hover or focus (10ms open, 100ms close) with "Context", "used / limit" and a bar.
- [ ] **M2.9-5.5 Smoke test.** `e2e/input-controls.spec.ts`: the menus change the args the fake claude echoes (`/args`), and a fake result with usage shows the percent and the card.
