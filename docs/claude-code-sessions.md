# Claude Code sessions

Promptling's pet can follow Claude Code that you run yourself. The [main README](../README.md#claude-code-sessions) has the short version.

## What it does

When you use `claude` in a terminal, VS Code or JetBrains, the pet reacts:

| What Claude Code is doing | The pet |
|---|---|
| You sent a prompt, or a tool finished | Thinking |
| A tool is running | Working |
| It needs your permission | Waiting |
| It finished | Done, then idle after a few seconds |
| It failed (an API error) | Failed, until you see it (or for 10 minutes) |
| You pressed Esc to stop it | Idle |

- Your Promptling chat comes first. While a reply in Promptling is running, outside sessions do not change the pet, except when a session needs you or failed: then the alert shows.
- With several sessions, the pet shows the most urgent one. Waiting beats failed, failed beats working, and so on.
- Promptling's own replies are never counted twice.
- A permission prompt shows on the pet. If you can't see the pet, or Windows animations are off, it shows in the chat bar. If the chat box is hidden, Windows shows a notification a few seconds later that names the folder only. An alert you have not seen goes away after 10 minutes. With [Alerts](../README.md#alerts) Off or snoozed you get no alert, and the pet does not hold a failed session.
- The tray menu lists each session as `folder: state`. It shows five at most, then "N more".

## On by default

The first time Promptling starts, it adds the hooks and shows a balloon.

To turn it off, do one of these:

- Untick **Follow Claude Code sessions** in the tray menu. This removes exactly what was added.
- Or set `"hooks": { "enabled": false }` in `%APPDATA%\Promptling\settings.json`.

Turning it back on from the tray asks you first.

## What is written

The hooks are in the file only while Promptling runs. Quitting takes them out and the next start puts them back.

Promptling edits one file: `%CLAUDE_CONFIG_DIR%\settings.json` if that variable is set, else `%USERPROFILE%\.claude\settings.json`.

It adds one `http` hook for each of these 10 events: `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `Notification`, `Stop`, `StopFailure`, `Interrupt` and `SessionEnd`. Each one looks like this:

```json
{
  "type": "http",
  "url": "http://127.0.0.1:47811/hook",
  "timeout": 2,
  "headers": { "X-Promptling-Token": "<token>", "X-Promptling-Self": "$PROMPTLING_SELF" },
  "allowedEnvVars": ["PROMPTLING_SELF"]
}
```

- `PermissionRequest` fires as soon as a permission prompt shows. `Notification` is a fallback that comes a few seconds later. Promptling only watches: it never answers a prompt.
- The token is made by Promptling. It stops other programs on this PC from sending fake events.
- Before the first change, a backup is kept as `settings.json.promptling-backup`.
- Your other settings and hooks are left as they are.

## Privacy

- Claude Code sends each event to Promptling on this PC only (`127.0.0.1`).
- Promptling keeps the event name, the folder name and the state. It drops the rest, including your prompt and tool input.
- Nothing is stored, logged or sent anywhere.
- The tray shows the folder name only, never the full path.

## Port

The port is `47811`. If another program uses it, set `"hooks": { "port": 50000 }` in `settings.json` (1024 to 65535). The tray tells you when the port is in use. A new port rewrites the hooks on the next start.

## Removing it

- **Tray:** untick **Follow Claude Code sessions**.
- **Command line:** run `Promptling.exe --remove-hooks`. The uninstaller does this for you.
- **By hand:** open the settings file above. Delete every hook whose `url` is `http://127.0.0.1:<port>/hook` and which has an `X-Promptling-Token` header. Then delete any group left empty.

If Promptling was killed or crashed, the hooks stay behind and Claude Code shows `ECONNREFUSED` hook errors (it still works). Start Promptling and quit it from the tray to clear them. If you already set `enabled` to `false` by hand, run `Promptling.exe --remove-hooks` instead.

## Limits

The pet gets no events, and nothing tells you, when:

- `disableAllHooks` is `true` in your Claude Code settings.
- `allowedHttpHookUrls` is set and does not include `http://127.0.0.1:47811/hook`.
- Your organization uses managed hooks only (`allowManagedHooksOnly`).
