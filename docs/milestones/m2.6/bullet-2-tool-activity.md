# Plan: Milestone 2.6, bullet 2 (tool activity in the chat and the pet)

## Context
After bullet 1 (`docs/milestones/m2.6/bullet-1-web-tools.md`), the pet can use web tools, but nothing shows while they run. This bullet shows what Claude is doing: activity lines in the reply and a busy pet. Task lists and the "done when" checks are in `docs/milestones/milestone-2.6.md`.

Goal: while a tool runs, the chat shows "Searching the web…" inline, which later turns into "✓ Searched…", and the pet plays its busy row.

Decision made with the user: activity lines sit **inline, in order** inside the reply bubble. Each saved line keeps the reply-text offset where its tool ran.

Same branch as bullet 1 (`m2.6-1-2-web-tools`). Work continues straight after M2.6-1.5, and one review and one PR cover both bullets.

---

## Tasks

**M2.6-2.1 Parse tool events.** `BridgeEvent` gets `tools?: ToolUse[]` (`{id, name, input}`) and `done?: ToolDone[]` (`{id, isError}`). They are arrays because one message can hold two tools or two results.
- A `stream_event` with `content_block_start` and `content_block.type === 'tool_use'` gives `tools:[{id,name,input:{}}]`, so the line shows at once.
- An `assistant` message gives every `tool_use` block with its full input, so the label can be filled in. Text blocks there stay ignored, since they were already streamed.
- A `user` message gives `tool_result` blocks as `done`.
- `id` and `name` must be strings, otherwise the block is skipped. Unknown shapes stay `null`.
- Fixtures: record a real WebSearch run with `claude -p` and the M2.6-1 flags. For the MCP call, use a throwaway stdio echo server kept in the scratchpad, not committed (bullet 4.5 adds the real fixture). The recorded lines go into the tests trimmed and inlined, like the existing "Recorded from claude 2.1.x" tests.
- Tests: a tool start, a full assistant `tool_use`, a result, an error result, an assistant message with text plus a tool (only the tool comes back), two tools in one message, and bad shapes.

**M2.6-2.2 Friendly labels.** New `src/renderer/toolLabel.ts` and `toolLabel.test.ts`, added to the `npm test` list. `toolLabel(name, input)` returns `{ running, done, failed }` strings:
- WebSearch: `Searching the web for "q"`, `Searched the web for "q"`, `Web search failed`.
- WebFetch: `Reading example.com` / `Read example.com`. The host comes from `new URL`, `www.` is stripped, and a bad URL becomes "a web page".
- `mcp__<server>__<tool>` (split at the first `__` after the prefix): `Server: tool in words`, with underscores turned into spaces and the first letter capitalized.
- Anything else: `Using <name>`.
- Inputs collapse whitespace and are capped at about 60 characters with `…`. The result is plain text that the renderer only ever sets with `textContent`. Tests cover each built-in tool, an MCP name with underscores, a long query, `<script>` staying literal, and a missing or odd input.

**M2.6-2.3 Activity lines in the chat.**
- `src/main/bridge.ts`: `Bridge.send` now yields `string | ToolEvent`, where `ToolEvent = {tool: ToolUse} | {toolDone: ToolDone}`. `ClaudeBridge` yields one event for each tool and each done. `FakeBridge` gets a `/tool` case (start, done, then echo text) with a `bridge.test.ts` test, so UI work without the CLI can see the line.
- `main.ts` `runReply`: strings work as today. Tool events are sent as `reply:tool` and kept in a list keyed by id: `{name, input, at: reply.length, isError}`. The `input` is dropped when its JSON is over 2000 characters. The pet hooks into the same place (2.4). On save, tools that never finished are stored as `isError: true`. A reply with tools and no text is still saved (`reply || tools.length`).
- `src/main/chats.ts`: `Message` gets `tools?: {name: string; input?: unknown; at: number; isError: boolean}[]`. `parseMessages` keeps the message and drops any bad tool entries, so old files still load. Tests go in `chats.test.ts`.
- `src/preload/preload.ts`: add `onReplyTool(cb)`.
- `src/renderer/renderer.ts`: the reply bubble holds an ordered list of text segments and tool lines.
  - A tool event flushes pending text, then adds `div.tool.running` with a CSS spinner and the `running` label (or updates the line with the same id).
  - The next chunk starts a new text segment. `rawText` still holds the whole reply for Copy reply.
  - A done event switches the line to `✓ done` or `✕ failed`.
  - The bubble is now also created by a tool event, not only by the first word.
  - When a reply ends, a stop or error marks any line still running as failed.
  - Reopening a chat splits the saved text at each tool's `at` and rebuilds the same order.
  - A tool event also re-arms the "still working" timer.
- `src/renderer/style.css`: a small grey `.tool` line with a spinner that respects reduced motion, and a quieter done state.

**M2.6-2.4 Pet shows work.** `src/main/petState.ts`:
- Add the state `working` and the events `tool` and `text`.
- `tool` moves thinking or working to working. `text` moves working back to thinking. `end` from working gives replied.
- `STATE_ROW` becomes `Record<PetState, number[]>`, a list of rows to try in order, with `working: [1, 7]`.
- `playableRow` in `petFormat.ts` takes that list and returns the first row the sheet has, else 0. `playRow` and `current` in `petWindow.ts` hold the list too.
- `main.ts` sends `mood.event('tool')` on a tool start, and `mood.event('text')` on a chunk and when the last running tool is done (a small Set of running ids).
- Update `petState.test.ts`: the table rows, thinking → working → thinking → replied, a 1-row sheet giving 0 for every state, and working falling back to 7 on a sheet without row 1.
- Update the README rows table (row 1 = working) and the missing-row sentence.

**M2.6-2.5 Smoke test.**
- `fake-claude.js` gets a `/tool [fail]` command: init, a pause of about 500 ms, `content_block_start` tool_use (WebSearch), the assistant message with the full input, a pause of about 800 ms, the user tool_result (`is_error` set by `fail`), the text, then the result.
- New `e2e/tool-activity.spec.ts` runs once with the full box and once with the compact box (`for (const compact of [false, true])`, one launch each). It checks:
  - the running line with the label, then the `✓` line,
  - `/tool fail` giving the `✕` line,
  - the pet rows polling 7 → 1 → 7 → 3 (the same `row()` helper as `pet.spec.ts`),
  - reopening the chat from the list showing the line again.

---

## Per task (CLAUDE.md)
Do only that task, then run `npm test` and check its "done when". Commit once as `M2.6-2.<t>: …` with the Co-Authored-By line, and tick the task in `docs/milestones/milestone-2.6.md`. No review per task.

## After both bullets
1. Run `npm test`, `npm run e2e` and `npm run e2e:real`.
2. Run `/ponytail-review` once over `git diff development...HEAD`.
3. I fix must-fix findings without asking. Should-fix and nice-to-have findings come back to you as a numbered list.
4. All fixes go in one commit, `M2.6-1+2 review: …`, with the findings listed in its body.
5. Push and open the PR `M2.6-1+2: web tools and tool activity` into `development`. I don't merge it.

## Verification
- Unit: `npm test` (it builds too) after every task.
- e2e: `npm run e2e`, including the new `web-tools.spec.ts` and `tool-activity.spec.ts`.
- Real: `npm run e2e:real`, plus by hand: turn on webSearch, ask "what's the weather in Austin today?" in the compact box, and see the inline line and the busy pet.

## Risks / not covered
- Recording the fixtures (2.1) and the manual checks spend a little real usage.
