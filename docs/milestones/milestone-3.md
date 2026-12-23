# Milestone 3: website and Store

The goal, finish line and limits are in `ROADMAP.md`. The planner adds the bullets and tasks here when the milestone starts.

## Planner notes

These are findings and suggestions, not rules. Check them against the current code and the linked services before relying on them.

**Getting the app ready for the Store**
- Test a Store package before building anything else. Claude Code, approval cards, links and saved files may behave differently inside one.
- Store apps get a private AppData folder that is deleted on uninstall. That's why files move to `%USERPROFILE%\.promptling`. Copy existing chats, settings, pets and `mcp.json` once, and leave the originals.
- `promptling://` links let the website open the app.
- Add a tray switch to start with Windows, and show the version in the tray.

**Pill first**
- `petSettings()` in `src/main/settings.ts` is where the pet's default is set.
- Terminal sessions reuse the alert bell's spot on the pill (Milestone 2.8), one icon at a time:

  | Session is | Icon |
  |---|---|
  | Thinking or working | Lucide `bell`, grey, no movement (new) |
  | Waiting for you | `bell-ring` (exists) |
  | Failed | `triangle-alert` (exists) |
  | Not running | Nothing |

  The most urgent one shows, and an alert always beats the grey bell. Hovering over the grey bell shows which folder is busy.
- A first-launch card checks that Claude Code is installed and signed in, and shows how to fix it.
- A Store uninstall can't run `--remove-hooks`, so people need a clear "Remove hooks" step first.

**Website**
- Pages: home ("Get Promptling", "Open Promptling"), set up Claude, help with a fix for each error, and privacy.
- Keep it in `website/`, not `docs/`, and publish it with GitHub Actions from `production`.

**Release**
- The owner has to open the Microsoft developer account, reserve the name and submit the app.
- Check the Store's rules for AI apps before writing the listing.
- Still missing from the old plan: a linter in CI and a release checklist.
