# Plan: Milestone 2.7, bullet 2 (Working stages)

Checklist and ticks: `docs/milestones/milestone-2.7.md`, bullet 2. The how for the whole milestone: `docs/milestones/m2.7/plan.md`.

The pill walks through the stages Claude goes through for a prompt, from the events Claude Code already streams, so you can see where it is. Branch: `m2.7-2-stages`, from `development` after bullet 1 is merged (it extends bullet 1's `stage.ts`, `#stage` and `working` mode).

**Done when** in the compact box the pill shows "Reading your prompt", then "Thinking", then a tool step such as "Searching the web" when web search runs, then "Writing", each for at least 600ms, with the new label sliding up and the pill's width following it; the pet plays its thinking row, and its working row while a tool runs; with reduced motion the label swaps at once; and `e2e/stages.spec.ts` passes.

## Design source

- Figma Page 1, "M2.7 · Prompt flow" (`48:2`): frames 02 Reading your prompt `48:51` (pill 240 wide), 03 Thinking `48:64` (158), 04 Searching the web `48:77` (225), 05 Writing `48:90` (148). Component Stage pill `48:6`. Colours from the v2 Clay row (`75:118`), already in `style.css` after bullet 1.
- Motion from the animated draft linked in `milestone-2.7.md`: label slide 180ms, width 200ms, curve `cubic-bezier(0.2, 0, 0, 1)`.

## What exists after bullet 1

- `src/renderer/stage.ts`: `nextStage(stage, event)` with `send`, `text`, `slow`, `end`, `error`, `stop`, and `stageWidth(labelPx)`. The renderer's `showStage(e)` writes `#stage-label` only on change and sets `--stage-w` with no transition.
- `#stage` in `#bar` (`.dots`, `#stage-label` `aria-live="polite"`, `#stop`), `working` mode in `src/main/modes.ts`, the renderer and main.
- **Bridge** (`src/main/claudeBridge.ts`): `parseLine()` (L68-128 at 611de57) returns `BridgeEvent` with `chunk`, `tools`, `done`, `sessionId`, `mcp`, `error`, `resetsAt`, `offline`, `denied`. The `system`/`init` line returns `{ sessionId, mcp }`. `stream_event` handles `content_block_start` for `tool_use` and `content_block_delta` `text_delta` only, so thinking blocks are dropped. `ClaudeBridge.send()` (L322-331) yields `{ tool }`, `{ toolDone }` and text strings. `Bridge.send` in `src/main/bridge.ts` yields `string | ToolEvent`.
- **Main** `runReply()` (`src/main/main.ts` L433-489) forwards text as `reply:chunk` and tools as `reply:tool`, and drives `mood` (`tool` → working row, `text` → thinking row).
- **Renderer** `onReplyTool` (L213) already receives every tool start, input update and done, and `toolLabel()` (`src/renderer/toolLabel.ts`) names tools: `running` is long ("Searching the web for "weather in Austin"…").
- **Fake CLI** (`e2e/fixtures/fake-claude.js`) prints an `init` line for every prompt and has `/tool` (a web search with 800ms waits).

## Decisions (suggested defaults; change before 2.1 starts)

1. **A new `reply:stage` IPC channel** carries `'started' | 'thinking'` (main checks the value against that list before sending; the preload's `onReplyStage` passes on only those two strings). The milestone mentioned a typed `reply:event` channel from 2.6, which does not exist; `reply:chunk` and `reply:tool` stay as they are.
2. **The bridge yields stage events as objects:** `Bridge.send` yields `string | ToolEvent | StageEvent`, with `type StageEvent = { stage: 'started' | 'thinking' }`. `FakeBridge` yields `{ stage: 'started' }` at the start of every reply (after its wait), so the stage flow is the same with the fake and the real bridge.
3. **The pill names a tool with a new short `pill` field on `ToolLabel`**, without the query or the trailing "…": "Searching the web", "Reading example.com", "Gmail (claude.ai): list messages", "Using Bash". The activity lines in View chat keep `running`. Labels longer than 260px get a CSS ellipsis.
4. **Thinking from a `thinking` or `redacted_thinking` `content_block_start`.** Only the start counts; thinking deltas are ignored (nothing of the thinking text is shown or stored).
5. **The 600ms clock lives in the renderer**, between `nextStage` and `#stage-label`: `createStageClock({ minMs: 600, show, now, setTimer })`, with injectable time so it is tested without waiting. `end` waits for the current stage's 600ms, then the pill leaves (to `chat` today, `finished` after bullet 3). Stop and errors don't wait.

## Tasks

- [ ] **M2.7-2.1 Stage events from the bridge.** First, on the user's PC, record real lines from Claude Code into `src/main/fixtures/stream/` (`thinks.jsonl`: a prompt that thinks; `searches.jsonl`: one that runs a web search with web search on), with `claude -p --output-format stream-json --verbose --include-partial-messages` and Promptling's chat flags; strip anything personal from them. `BridgeEvent` gets `stage?: 'started' | 'thinking'`. `parseLine` returns `stage: 'started'` on the `system` `init` line (next to `sessionId` and `mcp`) and `{ stage: 'thinking' }` for a `stream_event` `content_block_start` whose block type is `thinking` or `redacted_thinking`. `ClaudeBridge.send()` yields `{ stage }` before tools and text from the same line. `bridge.ts`: `StageEvent` type and the widened `Bridge.send` (decision 2). `runReply()` sends `reply:stage` for stage events (decision 1) and does not touch `mood` for them (send already set the thinking row). Preload: `onReplyStage(cb)`.
  _Done when:_ `claudeBridge.test.ts` covers the init line (stage plus session and mcp still there), a thinking block, a thinking block followed by text, a redacted thinking block, an unknown line staying `null`, and both recorded fixtures parse to the expected event order.
- [ ] **M2.7-2.2 Full stage list.** Extend `stage.ts`: events `started`, `thinking`, `tool` (with its pill label) and `toolDone`, and a `Reading your prompt` stage: send → Reading your prompt; started or thinking → Thinking; tool → its label; toolDone (last running tool) → Thinking; text → Writing; slow → "Still thinking…" only from Thinking. `toolLabel()` gets the `pill` field (decision 3), tested in `toolLabel.test.ts`. The renderer calls `showStage` from `onReplyStage`, `onReplyTool` (start and done; keep a count of running tool ids, as main's `busy` set does) and the existing calls. Labels stay plain text (`textContent` only).
  _Done when:_ `stage.test.ts` covers send → Reading → Thinking → Searching the web → Thinking → Writing → end, two tools at once ending in Thinking only after both are done, a label holding `<script>` kept as text, and `toolLabel.test.ts` covers `pill` for WebSearch, WebFetch, an MCP tool, a claude.ai connector and an unknown tool.
- [ ] **M2.7-2.3 No flicker.** Pure `createStageClock({ minMs, show, now, setTimer, clearTimer })` in `stage.ts` (decision 5): a stage stays at least `minMs` before the next replaces it; while waiting, only the newest queued stage is kept (the ones between are dropped); `end` waits for the current stage's time, then calls `show(null)`; `stop` and `error` flush at once. The renderer puts it between `nextStage` and the DOM, and delays leaving `working` until the clock has shown `null`.
  _Done when:_ tests with a fake clock cover three stages within 100ms showing only the first and the last, an `end` right after send still showing Reading for 600ms, and stop showing nothing more at once.
- [ ] **M2.7-2.4 Label and pill motion.** `#stage-label` becomes two stacked spans; on change the new one slides up from below and the old one slides up and out (180ms, `--ease`), and `#bar`'s width follows `--stage-w` (200ms, centered on the anchor; `transition: width 200ms var(--ease)` only while in `working`, so it does not change the 250ms morph from the input). The pet only follows through its rows: confirm with a `petState` test that a tool start → working row and its done → thinking row (already in `nextState`). Reduced motion: instant, covered by the existing override; check by hand.
  _Done when:_ by hand with `npm run dev` the pill matches the draft (slide and width), and with Windows' "Show animations" off the label swaps at once.
- [ ] **M2.7-2.5 Smoke test.** `/stages` in `fake-claude.js`: prints `init`, a `thinking` `content_block_start`, a `WebSearch` tool start, the `assistant` tool message, its `tool_result`, then text and a `result`, with 700ms waits so each stage clears the 600ms minimum. New `e2e/stages.spec.ts` (compact on, `PROMPTLING_CLAUDE` = the fake CLI, web search on in `settings.json`, reduced motion): records every `#stage-label` text with a `MutationObserver` in the page and checks the order is Reading your prompt, Thinking, Searching the web, Thinking, Writing, then the pill leaves `working`.
  _Done when:_ the spec passes and `npm run e2e` is green.

**Out of scope:** showing any thinking text; a stage for approvals (the 2.6 approval card already takes over the box); the Finished card (bullet 3); the stage line under a reply in View chat (Figma `51:213`, bullet 5 decides).

**Open questions:** decisions 1 to 5. Also: if a recorded `thinks.jsonl` shows no thinking block on the user's plan and model, the pill simply goes Reading → Thinking (from `init`) → Writing, which the milestone's Risks already accept.

<details><summary>Worker manifest</summary>

```json
{
  "goal": "M2.7-2: working stages",
  "branch": "m2.7-2-stages",
  "base": "development",
  "based_on_commit": "set when bullet 1 is merged",
  "note": "Line numbers are from 611de57 (before bullet 1); renderer.ts lines will have moved: go by symbol. Follow 'Decisions' unless the user changed them. Stop and report blocked if bullet 1's stage.ts/showStage/#stage differ from 'What exists after bullet 1'.",
  "tasks": [
    {
      "id": "M2.7-2.1",
      "title": "Stage events from the bridge",
      "type": "feature",
      "area": "bridge",
      "size": "M",
      "risk": "medium",
      "risk_why": "parseLine runs on every line of every reply; a mistake can drop session ids or tool events",
      "wave": 1,
      "depends_on": [],
      "files": [
        { "path": "src/main/fixtures/stream/thinks.jsonl", "action": "create", "anchor": "", "lines": "", "why": "recorded real stream lines, a prompt that thinks" },
        { "path": "src/main/fixtures/stream/searches.jsonl", "action": "create", "anchor": "", "lines": "", "why": "recorded real stream lines, a web search" },
        { "path": "scripts/copy-assets.js", "action": "edit", "anchor": "fs.cpSync", "lines": "L3-6", "why": "only if the tests read fixtures from dist: copy src/main/fixtures to dist/main/fixtures (or read them from src via path.resolve and skip this)" },
        { "path": "src/main/claudeBridge.ts", "action": "edit", "anchor": "interface BridgeEvent, parseLine(), ClaudeBridge.send() loop", "lines": "L51-61, L68-128, L322-331", "why": "stage on init and on thinking blocks; yield { stage }" },
        { "path": "src/main/claudeBridge.test.ts", "action": "edit", "anchor": "parseLine tests", "lines": "", "why": "init, thinking, thinking then text, redacted, unknown, fixtures" },
        { "path": "src/main/bridge.ts", "action": "edit", "anchor": "ToolEvent, Bridge, FakeBridge.send()", "lines": "L12-19, L53-55", "why": "StageEvent type; FakeBridge yields { stage: 'started' } after its wait" },
        { "path": "src/main/main.ts", "action": "edit", "anchor": "runReply() for-await loop", "lines": "L445-466", "why": "send reply:stage for stage events, no mood change" },
        { "path": "src/preload/preload.ts", "action": "edit", "anchor": "onReplyTool", "lines": "L51-60", "why": "onReplyStage(cb) passing only 'started' | 'thinking'" },
        { "path": "src/main/bridge.test.ts", "action": "edit", "anchor": "FakeBridge tests, collect()", "lines": "", "why": "skip stage events in collect() and the abort loop; add a test that FakeBridge yields { stage: 'started' } first (added 2026-12-18, the first worker found it missing)" },
        { "path": "src/main/petState.test.ts", "action": "edit", "anchor": "reply() helper", "lines": "L87-91", "why": "skip stage events like runReply does, so they don't play the working row" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-2-stages.md", "src/main/claudeBridge.ts", "src/main/bridge.ts", "src/main/main.ts"],
      "steps": [
        "Record the two fixtures on the user's PC (Claude Code with their login), keeping only the lines' JSON; replace prompt text and any account data with neutral text.",
        "BridgeEvent: stage?: 'started' | 'thinking'. In parseLine, the init branch returns { stage: 'started', ...sessionId, ...mcp } (always non-null now). In the stream_event branch, before the tool_use check: if event.type === 'content_block_start' and content_block.type is 'thinking' or 'redacted_thinking', return { stage: 'thinking' }.",
        "ClaudeBridge.send loop: if (ev?.stage) yield { stage: ev.stage } before tools/done/chunk.",
        "bridge.ts: export type StageEvent = { stage: 'started' | 'thinking' }; Bridge.send yields string | ToolEvent | StageEvent; FakeBridge yields { stage: 'started' } right after its initial sleep.",
        "main.ts runReply: if (typeof ev === 'object' && 'stage' in ev) { if (ev.stage === 'started' || ev.stage === 'thinking') send('reply:stage', ev.stage); continue } before the tool handling. Code that narrows ev with 'tool' in ev must still compile.",
        "Tests; npm test."
      ],
      "done_when": "claudeBridge.test.ts covers the init line (stage plus session and mcp), a thinking block, thinking then text, redacted thinking, an unknown line staying null, and both fixtures parse in the expected order",
      "verify": ["npm test", "npm run e2e (bridge.spec, tool-activity.spec unchanged)"],
      "commit": "M2.7-2.1: stage events from the bridge"
    },
    {
      "id": "M2.7-2.2",
      "title": "Full stage list",
      "type": "feature",
      "area": "renderer",
      "size": "M",
      "risk": "low",
      "wave": 2,
      "depends_on": ["M2.7-2.1"],
      "files": [
        { "path": "src/renderer/stage.ts", "action": "edit", "anchor": "nextStage()", "lines": "", "why": "started, thinking, tool(label), toolDone, Reading your prompt" },
        { "path": "src/renderer/stage.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "full order, two tools, <script> label" },
        { "path": "src/renderer/toolLabel.ts", "action": "edit", "anchor": "interface ToolLabel, toolLabel()", "lines": "L3-9, L38-60", "why": "add pill (short, no query, no ellipsis)" },
        { "path": "src/renderer/toolLabel.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "pill per tool kind" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "declare const pet, pet.onReplyTool(), showStage()", "lines": "", "why": "onReplyStage; tool start/done feed showStage with a running-tool count" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-2-stages.md", "src/renderer/stage.ts", "src/renderer/toolLabel.ts", "src/renderer/renderer.ts"],
      "steps": [
        "stage.ts: events become a union: 'send' | 'started' | 'thinking' | { tool: string } | 'toolDone' | 'text' | 'slow' | 'end' | 'error' | 'stop'. send -> 'Reading your prompt'; started/thinking -> 'Thinking' (started only from Reading); { tool } -> its label; toolDone -> 'Thinking'; text -> 'Writing'.",
        "toolLabel: pill = 'Searching the web' | `Reading ${site}` | label (MCP, already short()) | `Using ${tool}`.",
        "renderer.ts: const running = new Set<string>(); in onReplyTool, on a start add the id and showStage({ tool: toolLabel(name, input).pill }) (an input update for a known id re-labels it); on done delete it and showStage('toolDone') only when the set is empty. Clear the set on end/error/stop. pet.onReplyStage((s) => showStage(s)).",
        "Tests; npm test."
      ],
      "done_when": "stage.test.ts covers send -> Reading -> Thinking -> Searching the web -> Thinking -> Writing -> end, two tools at once, a <script> label as text; toolLabel.test.ts covers pill",
      "verify": ["npm test"],
      "commit": "M2.7-2.2: full stage list"
    },
    {
      "id": "M2.7-2.3",
      "title": "No flicker: 600ms per stage",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 3,
      "depends_on": ["M2.7-2.2"],
      "files": [
        { "path": "src/renderer/stage.ts", "action": "edit", "anchor": "after nextStage()", "lines": "", "why": "createStageClock({ minMs, show, now, setTimer, clearTimer })" },
        { "path": "src/renderer/stage.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "fake clock cases" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "showStage(), onReplyEnd, onReplyError", "lines": "", "why": "route labels through the clock; leave working only after it shows null" },
        { "path": "e2e/stage-pill.spec.ts", "action": "edit", "anchor": "test('sending shows the stage pill...')", "lines": "", "why": "only if needed: since 2.2 the pill starts on 'Reading your prompt' (added 2026-12-18)" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-2-stages.md", "src/renderer/stage.ts", "src/renderer/renderer.ts"],
      "steps": [
        "createStageClock returns { push(label: string | null), flush() }. push: if nothing shown for minMs yet, keep only this newest label and arm one timer for the rest of minMs; else show now. push(null) is end: same waiting rule, then show(null). flush() (stop, error): cancel the timer and show the newest at once.",
        "renderer: showStage writes through clock.push; show() writes #stage-label and --stage-w; when show(null) runs and the reply has ended, do the end-of-reply mode change (chat today).",
        "Tests with a fake now() and setTimer; npm test."
      ],
      "done_when": "fake-clock tests cover three stages in 100ms showing only first and last, an end right after send still showing Reading for 600ms, and stop showing nothing more",
      "verify": ["npm test", "npm run e2e (stage-pill.spec still passes)"],
      "commit": "M2.7-2.3: each stage shows at least 600ms"
    },
    {
      "id": "M2.7-2.4",
      "title": "Label and pill motion",
      "type": "feature",
      "area": "renderer",
      "size": "S",
      "risk": "low",
      "wave": 4,
      "depends_on": ["M2.7-2.3"],
      "files": [
        { "path": "src/renderer/index.html", "action": "edit", "anchor": "#stage-label", "lines": "", "why": "two stacked spans for the slide (#stage-label stays aria-hidden; the bullet 1 review moved announcements to the always-rendered #stage-live)" },
        { "path": "src/renderer/renderer.ts", "action": "edit", "anchor": "the clock's show()", "lines": "", "why": "swap spans and toggle the slide classes" },
        { "path": "src/renderer/style.css", "action": "edit", "anchor": "#stage rules from 1.1", "lines": "", "why": "180ms slide, 200ms width transition in working only" },
        { "path": "src/main/petState.test.ts", "action": "edit", "anchor": "end of file", "lines": "", "why": "tool start -> working row, done -> thinking row (confirm only)" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-2-stages.md", "docs/milestones/m2.7/plan.md (decision 3)", "src/renderer/style.css"],
      "steps": [
        "Markup: <span id=\"stage-label\" aria-hidden=\"true\"><span class=\"now\"></span><span class=\"old\"></span></span> (announcements stay on #stage-live). On a new label: old.textContent = now.textContent; now.textContent = label; restart the animation by toggling a class with a forced reflow.",
        "CSS: .now animates from translateY(100%) opacity 0 to 0/1; .old from 0/1 to translateY(-100%)/0; 180ms var(--ease). body[data-mode=\"working\"] #bar adds width 200ms var(--ease) to its transition list.",
        "npm test; check by hand against the draft and with reduced motion."
      ],
      "done_when": "by hand the pill matches the draft, and with reduced motion the label swaps at once",
      "verify": ["npm test", "npm run dev: compact on, '/tool' style prompt with web search on"],
      "commit": "M2.7-2.4: stage label slide and pill width motion"
    },
    {
      "id": "M2.7-2.5",
      "title": "Stages smoke test",
      "type": "e2e",
      "area": "e2e",
      "size": "M",
      "risk": "low",
      "wave": 5,
      "depends_on": ["M2.7-2.4"],
      "files": [
        { "path": "e2e/fixtures/fake-claude.js", "action": "edit", "anchor": "after the /tool branch", "lines": "L51-66", "why": "/stages: init, thinking start, WebSearch start, assistant tool message, tool_result, text, result; 700ms waits" },
        { "path": "e2e/stages.spec.ts", "action": "create", "anchor": "", "lines": "", "why": "label order with a MutationObserver" }
      ],
      "read_first": ["docs/milestones/m2.7/bullet-2-stages.md", "e2e/tool-activity.spec.ts", "e2e/fixtures/fake-claude.js"],
      "steps": [
        "fake-claude.js /stages: reuse the /tool shapes; add out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } }, session_id }) after the first wait.",
        "stages.spec.ts: launch like tool-activity.spec.ts with { ui: { compact: true }, tools: { webSearch: true } }; before sending, page.evaluate to push every #stage-label .now text into window.seen via a MutationObserver; send '/stages'; wait for mode to leave 'working'; expect seen (deduplicated in order) to equal ['Reading your prompt', 'Thinking', 'Searching the web', 'Thinking', 'Writing'].",
        "npm run e2e."
      ],
      "done_when": "the spec passes and npm run e2e is green",
      "verify": ["npm test", "npm run e2e"],
      "commit": "M2.7-2.5: stages smoke test"
    }
  ]
}
```

</details>
