# Promptling roadmap

**The idea:** a small chat bar on your Windows desktop that lets you talk to your AI from anywhere, without opening another app or a browser. It starts with Claude, and other AIs come later.

This file gives each milestone a goal, a finish line and limits. It doesn't list tasks on purpose: Claude plans and builds those itself (see "Running a milestone" in `.claude/CLAUDE.md`).

## How it works

```
You ──▶ Promptling (Electron) ──▶ Claude Code (hidden, in the background) ──▶ Claude
          chat bar, optional pet      your own sign-in, conversation memory
```

Only the bridge talks to the AI. The rest of the app doesn't know which AI is behind it, so more can be added without rebuilding it.

## Guardrails for every milestone

1. **Private:** chats, settings and keys stay on the PC. There's no Promptling server or account, and logs never contain message text.
2. **Safe:** a tool only runs if the user approved it or turned it on.*
3. **Nothing gets lost:** old chats and settings must still work after every update.
4. **Official sign-ins only:** never copy or reuse another app's login.
5. **Free to run:** no paid services.
6. **Small:** build the simplest version that meets the goal, with no extras.

_* Exception: when the user has turned on auto mode, the AI can approve some tools itself without asking each time. Promptling doesn't have auto mode yet._

## Milestones 1 to 2.8

The chat box, saved chats, pets, tools and connectors, the new look, terminal sessions and bell alerts. Details are in `docs/milestones/`.

## Milestone 3: website and Store

- **Goal:** anyone can find Promptling on a website, install it from the Microsoft Store and start chatting with Claude.
- **Done when:** someone on a fresh PC gets a first Claude reply without help.
- **Limits:**
  - Claude only.
  - No separate Windows installer.
  - The website starts on GitHub Pages, at the free GitHub address.
  - The pet is off by default, but anyone who already chose a pet or hid it keeps that choice.
  - Terminal sessions show as bell icons on the pill, not a dot.
  - Files live in `.promptling` in the user's folder and survive an uninstall.

Planner notes: `docs/milestones/milestone-3.md`.

## Milestone 4: any AI

- **Goal:** use ChatGPT, Gemini and others from the same pill.
- **Done when:** Claude, ChatGPT and Gemini all work, and each chat remembers its AI.
- **Limits:**
  - Test each connection before building on it.
  - One shared connection layer, with a small file per connection type, not per brand.
  - Keys are stored encrypted on the PC.
  - Claude keeps working exactly as before.

Planner notes: `docs/milestones/milestone-4.md`.

## Later

- **Comfort:** settings panel, reply length (`docs/milestones/v0.2-reply-detail.md`), pasting images, resizable chat box.
- **VS Code:** work on your open project from the pill.
- **Skills:** use Claude Code skills in chats.
- **More pets:** easier ways to add them.
- **Mac version.**
