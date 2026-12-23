# Milestone 4: any AI

The goal, finish line and limits are in `ROADMAP.md`. The planner adds the bullets and tasks here when the milestone starts.

## Planner notes

These are findings and suggestions from December 2026, not rules. Sign-in terms and command-line flags change, so check them again first.

**Quick tests first**
- Sign in with ChatGPT and stream one reply. It's a preview for open-source local apps, so an OpenAI key is the backup.
- Run the Antigravity (Google) and Codex (OpenAI) command-line tools in the background, with file and command tools off.
- Get replies from Gemini and Ollama with the same code.
- Save an encrypted key and read it back in the Store version.

**Shape of the code**
- Turn today's `Bridge` (`src/main/bridge.ts`) into one shared `Provider`.
- One file per connection type:
  - `cliRunner.ts`, with small adapters for Claude Code, Antigravity and maybe Codex
  - `anthropic.ts` for Claude by key
  - `openai.ts` for OpenAI by key and ChatGPT sign-in
  - `openaiCompatible.ts` for Gemini, OpenRouter, Ollama and similar
- Save the AI and model with each chat. A chat without one is a Claude Code chat. The AI can't change after the first message.
- API keys don't remember chats, so earlier messages have to be sent again each time.

**Sign-in limits**
- Other apps can't offer a claude.ai login. Use the user's own Claude Code, or an API key.
- Keys are pasted in the app, never on the website, and stored with Electron's `safeStorage`.

**Connect your AI**
- One window with a card per AI: sign in or paste a key, test it, remove it.
- Choose the AI when starting a chat, and grey out tools that only work with Claude.
- A website page that opens the right card.
