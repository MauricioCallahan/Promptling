# Plan: Milestone 2.6, bullet 1 (web tools in chat)

## Context
Pet chats are tool-free today (`CHAT_ONLY` passes `--tools ""`). This bullet adds the read-only web tools (WebSearch, WebFetch) behind settings that are off by default. Task lists and the "done when" checks are in `docs/milestones/milestone-2.6.md`. Bullet 2 is planned in `docs/milestones/m2.6/bullet-2-tool-activity.md`.

Goal: with `tools.webSearch` on, the pet can search the web. With it off, chats work exactly as before.

Decision made with the user: the deny message uses the doc's wording ("…Turn it on in Tools and connectors."), even though that menu only arrives in bullet 6.

Precondition: HEAD's tree is identical to `origin/development`, so M2.5 is merged.

**One branch and one PR for bullets 1 and 2 (your call, overriding CLAUDE.md's PR per bullet):**
- Branch `m2.6-1-2-web-tools` from a freshly pulled `development`.
- All 10 tasks are committed on it, one commit each.
- The review and the PR come after bullet 2 (see "After both bullets" in the bullet 2 plan).

Design note for bullets 3 and 4: `buildArgs` gets one new `tools` field now. Later, `mcpConfig` and the approval flag are added next to it, and `--permission-prompts none` stays until bullet 3.

---

## Tasks

**M2.6-1.1 Tool settings.** `src/main/settings.ts`: add `tools?: unknown` to `Settings`. Add `export type ToolSettings = { webSearch: boolean; webFetch: boolean }` and `toolSettings(s)`, built the same way as `petSettings`: object check, then `=== true` for each key, so `"true"`, `null` and typos all count as off. Add a comment like the one on `pet` saying "save the whole object", because bullet 3 adds `tools.approval` to it. Tests in `settings.test.ts`: missing key, a typo key, `"true"`, `null`, a non-object `tools`, and `{webSearch:true}` turning on search only.

**M2.6-1.2 Pass the tools.** `src/main/claudeBridge.ts`:
- Add a fixed map `WEB_TOOLS = { webSearch: 'WebSearch', webFetch: 'WebFetch' }`. Only these names ever become arguments.
- Remove `'--tools', ''` from `CHAT_ONLY`. In chat mode, `buildArgs` pushes `--tools <names joined with ,>`, or `''` when none are on. When at least one is on, it also pushes `--allowedTools <same list>`. Code mode is unchanged.
- `buildArgs` gets a new `tools?: ToolSettings` argument. `ClaudeBridgeOptions` gets `tools: () => ToolSettings`, read on every send like `model`.
- `main.ts`: `tools: () => toolSettings(loadSettings())`. The bridge test in `claudeBridge.test.ts` also gets `tools: () => ({webSearch:false, webFetch:false})`.
- Tests: none, search only, fetch only, both (checking `--tools` and `--allowedTools`), and code mode ignoring tools. The existing "turns off tools" test keeps passing.

**M2.6-1.3 Pet prompt.** Replace the last `PET_PROMPT` sentence with "Use a tool only when it clearly helps; if you need one that isn't available, say so plainly." Add a test that `PET_PROMPT` contains the new sentence and no longer contains "no tools". Check by hand with the real CLI in M2.6-1.5.

**M2.6-1.4 Denied tool message.** `src/main/errors.ts`: add a pure `deniedMessage(tool: string)`. WebSearch gives "Web search is off. Turn it on in Tools and connectors.", WebFetch gives "Web fetch is off. …", and anything else gives today's "Claude Code asked to use X, but tools are off in pet chats.". `parseLine` calls it. Tests go in `errors.test.ts`, and the `claudeBridge.test.ts` deny test stays. `e2e/fixtures/fake-claude.js` changes so that `/deny <Tool>` uses the word after `/deny` as the tool name, with `Bash` as the default. Add a `WebFetch` case to `chat-only.spec.ts` next to the existing Bash one.

**M2.6-1.5 Smoke test.** New `e2e/web-tools.spec.ts`, in the same pattern as `chat-only.spec.ts` (fake CLI, full box, `/args`):
1. With no `tools` setting, the args contain `--tools ""` and no `--allowedTools`.
2. After writing `tools: {webSearch:true}` into settings.json, with no restart, the args contain `--tools WebSearch` and `--allowedTools WebSearch`, and the reply ends (Send comes back).

Then a manual check with real Claude: ask for today's news in the compact box.

---

## Per task (CLAUDE.md)
Do only that task, then run `npm test` and check its "done when". Commit once as `M2.6-1.<t>: …` with the Co-Authored-By line, and tick the task in `docs/milestones/milestone-2.6.md`. No review per task. Go straight on to bullet 2 after M2.6-1.5.

## Verification
- Unit: `npm test` (it builds too) after every task.
- e2e: the new `web-tools.spec.ts`, and the `chat-only.spec.ts` deny cases.
- Real, by hand: turn on webSearch and ask for today's news in the compact box. With tools off, the pet says it can't browse.

## Risks / not covered
- The manual checks spend a little real usage.
- The deny message names a menu that doesn't exist until bullet 6.
- `parseLine` can only report a denied WebSearch or WebFetch in a setup Promptling never produces, since a turned-off tool isn't even offered to Claude. So the 1.4 message is mostly a guard for bullets 3 and 4.
