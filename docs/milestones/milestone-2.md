# Milestone 2: chat with Claude

Goal: replace the fake bridge with Claude Code, so the box holds real, streamed, multi-turn conversations on your Pro plan, and saved chats can be reopened.

Task IDs follow `M2-<bullet>.<task>`. One commit per task. Run /ponytail-review once after each bullet (see CLAUDE.md).

Before starting: run Opus in plan mode once to design the bridge and chat store together (see the model notes in the project thread).

**Done when** you can ask Claude something, watch the reply stream in, ask a follow-up in the same conversation, restart the app, reopen that chat and continue it.

---

## Bullet 1: chat UI for real replies

- [x] **M2-1.1 Streaming render.** Append `reply:chunk` text to the current assistant message as it arrives; auto-scroll unless you have scrolled up.
  _Done when:_ a long fake reply streams smoothly without jumping.
- [x] **M2-1.2 Markdown.** Render assistant messages as Markdown (a small library such as `marked`) and sanitize the HTML (`DOMPurify`). User messages stay plain text.
  _Done when:_ headings, lists, links and code render, and `<script>` in a reply does not run.
- [x] **M2-1.3 Code blocks.** Monospace blocks with a Copy button; optional syntax highlighting only if it is small.
  _Done when:_ Copy puts the exact code on the clipboard.
- [x] **M2-1.4 Links.** Links open in the default browser (`shell.openExternal`, http/https only), never inside the app window.
  _Done when:_ clicking a link opens the browser and the box is unchanged.
- [x] **M2-1.5 Message polish.** Distinguish user and Claude messages, show a timestamp on hover, and add a Copy button for whole replies.
  _Done when:_ a mixed conversation is easy to scan.

## Bullet 2: the Claude Code bridge

- [x] **M2-2.1 Detect Claude Code.** On startup, find the `claude` executable (PATH, then known install locations) and read its version.
  _Done when:_ the app logs the path and version, or reports "not installed".
- [x] **M2-2.2 Spawn and stream.** `ClaudeBridge.send(chatId, text)` runs `claude -p` with `--output-format stream-json` and parses JSON lines into `reply:chunk` / `reply:end`. Same interface as `FakeBridge`.
  _Done when:_ a real question gets a streamed answer in the box.
- [x] **M2-2.3 Continue conversations.** Store the `session_id` from the first reply on the chat and pass `--resume <id>` on follow-ups. New chat starts without it.
  _Done when:_ "what did I just ask?" gets a correct answer.
- [x] **M2-2.4 Cancel and clean up.** Stop kills the child process; quitting the app kills any running process; one process per chat at a time.
  _Done when:_ Stop ends the reply at once, and no `claude` processes are left after Quit.
- [x] **M2-2.5 Bridge tests.** Unit-test the stream parser with recorded JSON lines (normal reply, multi-chunk, error line, truncated line).
  _Done when:_ `npm test` covers the parser cases.

## Bullet 3: chat-only mode

- [x] **M2-3.1 Turn tools off.** Start Claude Code with all tools disabled, so it can only reply with text.
  Also keep your own Claude Code setup out of pet chats (M2-2 review finding 1): skip user settings, hooks and plugins (`--setting-sources ""`), connectors (`--strict-mcp-config`) and skills (`--disable-slash-commands`). Not `--bare`: it never reads the Pro login. Confirm each flag with a real run.
  _Done when:_ asking it to "list my files" gets a text answer, not a tool call, and a reply carries no text from your hooks or plugins.
- [x] **M2-3.2 Neutral working folder.** Run the process in an empty app folder (inside `userData`), not your home or repo folders.
  _Done when:_ the child process's working directory is the app folder.
- [x] **M2-3.3 No permission prompts.** Make sure a prompt can never block the hidden process; if Claude Code asks for permission anyway, end the reply with a clear error.
  _Done when:_ no reply hangs waiting for input.
- [x] **M2-3.4 Model choice.** Read the model from settings (default: Sonnet) and pass it to the bridge; the picker UI comes in v0.2.
  _Done when:_ changing the model in settings changes the model used.
- [x] **M2-3.5 Pet system prompt.** A short built-in instruction that keeps replies concise and suited to a small chat box, plus room for your own custom instructions file.
  _Done when:_ replies fit the box and your custom instructions are followed.

## Bullet 4: clear error messages

- [x] **M2-4.1 Error mapping.** Turn exit codes and error output into known cases: not installed, not signed in, usage limit reached, no network, unknown.
  _Done when:_ each case is recognized in tests with sample output.
- [x] **M2-4.2 Not installed / not signed in.** A friendly message with the exact fix (install link, or "run `claude` once in a terminal to sign in").
  _Done when:_ renaming the executable or signing out shows the right message.
- [x] **M2-4.3 Usage limit.** Say the Pro limit was reached and when it resets, if Claude Code reports it.
  _Done when:_ a recorded limit error shows the message.
- [x] **M2-4.4 Network and timeouts.** No network or no output for a set time ends the reply with an error and a Retry button.
  No network: the 3rd connection-level `api_retry` from Claude Code (one second of lost Wi-Fi still recovers). No output: 15 minutes, since Code mode (v0.3) runs long tools that print nothing. After 60 s with no new reply text, "thinking…" becomes "Still working, this one is taking a while…".
  _Done when:_ going offline mid-reply shows the error, and Retry works once online.
- [x] **M2-4.5 Logging.** Write bridge errors to a log file in `userData` (no message contents) for debugging.
  _Done when:_ errors appear in the log with time and case.

## Bullet 5: previous chats

- [x] **M2-5.1 Chat store.** Grow the M1 stub into a real store in `%APPDATA%\Promptling`: chat id, title, created/updated dates, Claude session id and messages. Writes are atomic (temp file + rename, as in settings).
  _Done when:_ chats and messages survive restarts and a crash mid-write.
- [x] **M2-5.2 Chat list panel.** A list inside the box (toggled from the header) showing chats newest first.
  _Done when:_ you can open the list and see all chats.
- [x] **M2-5.3 Reopen and continue.** Opening a chat loads its messages and resumes its Claude session; the tray's Recent chats uses the same path.
  _Done when:_ a reopened chat continues the same conversation.
- [x] **M2-5.4 Search.** Filter the list by title and message text.
  _Done when:_ typing a word narrows the list to matching chats.
- [x] **M2-5.5 Rename and delete.** Rename a chat inline; delete with a confirm. Deleting removes it from the store and the tray.
  _Done when:_ renamed and deleted chats update everywhere.
