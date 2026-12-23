# Promptling

## Canary
At the beginning of each new session, state "beansbeans-27" in your first response.

## Git branch architecture
- `production` is the default branch. Only released milestones are merged into it.
- `development` is the working branch where implementation happens.
- Branch only off an up-to-date `development`, named `m<milestone>-<bullet>-<short-name>` (e.g. `m1-3-hotkey`).
- Both branches are protected: changes reach them only through a PR with a green `test` check.

## Planning
- Tasks live in `docs/milestones/milestone-<N>.md`. Break every milestone bullet into 5 tasks, numbered `M<milestone>-<bullet>.<task>` (e.g. M1-3.2). Tick tasks off as they land.
- Each bullet's full plan and worker manifest go in `docs/milestones/m<N>/bullet-<b>-<short-name>.md`.
- Plans for GitHub issues go in `docs/issues/issue-<number>-<short-name>.md`.

## Running a milestone
When I say "Run M3" (or any milestone), plan and build all of it yourself. `ROADMAP.md` gives the goal, finish line and guardrails; the milestone doc's planner notes are suggestions.

Milestones 3 and 4 share one branch, `m3-m4-website-and-ai`, based on `development`. Commit straight to it, with no bullet branches. This replaces the branch and PR rules below for these two milestones.

1. Check that Milestones 2.7 and 2.8 are in `development`, then merge the latest `development` into the shared branch. If they aren't merged yet, stop and tell me.
2. Read the guardrails, the notes and the current code. Split the milestone into bullets and add them to `docs/milestones/milestone-<N>.md`.
3. For each bullet, run the **planner** agent with the shared branch as the manifest `branch`, and commit the plan. Then follow steps 2 to 4 of "Implementing a bullet".
4. Give the **reviewer** agent the bullet's first and last commits, so it only reviews that bullet. Fix Must fix findings. Fix Should fix findings if they are small, and list the rest in the milestone doc instead of asking.
5. When the milestone is done, push the branch and give me a short list of things to check by hand.
6. Open one PR into `development` when both milestones are finished. I merge it.

Settle open questions with the simplest option and write down why in the plan. Only stop to ask me when:
- it would break a guardrail or change the goal
- it needs my account, money or identity
- it can't be undone, like publishing or deleting
- the same problem beats you twice

## Implementing a bullet (main session runs this)
1. Create the bullet branch from an up-to-date `development`, using the manifest `branch` name.
2. Run the **worker** agent once per task, **one task at a time**, wave by wave in manifest order. Workers share one branch and working tree, so never run two at once.
3. After each worker, read its report. On `done`: tick the task in `docs/milestones/milestone-<N>.md` and start the next task. On `blocked`: stop and show me the report.
4. When all 5 tasks are committed, run the "After the bullet" step in Verify.

## Commits and PRs
- One commit per task: `M1-3.2: <short summary>`. Fold fixes into the task's commit, no separate "fix" commits.
- Task commits carry no `Co-Authored-By` line. The PR description ends with one Claude/model note instead.
- PR into `development` titled `M1-3: <bullet summary>`. Description: one line per commit. I squash merge; do not merge it yourself.

## Verify
- Each task: `npm test` passes and the task's "done when" works.
- After the bullet: `npm run e2e` and `npm run e2e:real` pass, then run the **reviewer** agent on the bullet branch, passing it the workers' reports.
- Review findings: **Must fix** (bugs, security, data loss, crashes, privacy, broken plan) get fixed without asking, in one `M1-3 review: <summary>` commit. Should fix and Nice to have: list them numbered and ask.
- A PR is ready only when the `test` check is green. If it fails, fix on the same branch and push again.