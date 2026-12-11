# Issue #24: Denied tool: Claude answers in one short sentence

https://github.com/MauricioCallahan/Promptling/issues/24 (label: update)

## Goal
When a tool is denied (Deny on the card, a `deny` rule, or the 5-minute timeout), Claude acknowledges it in one short sentence and explains more only when asked.

## Approach
Put the instruction in the deny messages Claude reads as the tool's error (`src/main/approvals.ts`), not in `PET_PROMPT`.
Claude Code keeps a chat's first system prompt (see the comment on `PET_PROMPT` in `src/main/claudeBridge.ts`), so a prompt line would reach new chats only. The tool error reaches every chat, old or new.

Phrase it as the user's preference, not a command: an instruction-like tool result can look like prompt injection to Claude, and a stated preference is more likely to be followed.

```ts
const BRIEF = ' Tell the user in one short sentence; explain more or suggest alternatives only if they ask.';
export const DENIED = 'The user denied this tool call.' + BRIEF;
export const TIMED_OUT = 'The user did not answer within 5 minutes, so the tool was not run.' + BRIEF;
export const RULE_DENIED = 'A rule in Promptling settings denies this tool.' + BRIEF;
```

`STOPPED` stays as it is: Stop kills the reply, so Claude never answers it.

## Scope
- `src/main/approvals.ts`: the three messages above.
- `src/main/approvals.test.ts`: uses the constants, so it is unaffected (confirm).
- `src/main/claudeBridge.test.ts:328` and `e2e/approvals.spec.ts:71`: compare the exact text the fake claude echoes, `WebFetch: denied (The user denied this tool call.)`. Change them to the `DENIED` constant (bridge test) and to a prefix match (e2e).
- UI: the tool row shows `✕ Couldn't read example.com` from `toolLabel`, never the message, so nothing changes on screen.
- README "Tool approvals": no change needed (it doesn't quote the message).

## Not in scope
- The row reading "Couldn't read example.com" for a tool you denied (a "Denied: read example.com" label would be a separate issue).
- Any change to `PET_PROMPT`.

## Tasks
1. Add `BRIEF` and update the three messages.
2. Update the two exact-text tests.
3. `npm test` and `npm run e2e`.
4. By hand with real Claude and `"tools": {"approval": {"WebFetch": "ask"}}`:
   - "read example.com", then Deny: one-sentence reply.
   - Then "why?": the longer explanation.
   - In a chat started before the change: the same one-sentence reply.
5. If real Claude still writes a long reply: fall back to adding the same line to `PET_PROMPT` as well (new chats), and note that old chats keep the old prompt.

## Branch and commit
Branch `issue-24-concise-deny` from `development` after PR #23 is merged (the messages only exist on that branch until then). One commit: `#24: Claude answers a denied tool in one short sentence`. PR into `development`, `Closes #24`.

## Risk
How Claude treats the wording is a model behavior, not something a unit test can prove. Only the manual check in task 4 confirms it.
