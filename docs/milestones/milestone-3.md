# Milestone 3: ship it

Goal: install Promptling like any Windows app and have it start with Windows.

Task IDs follow `M3-<bullet>.<task>`. One commit per task. Run the reviewer agent once after each bullet (see CLAUDE.md).

**Done when** a fresh Windows PC can follow the README, install the pet, and chat with Claude without opening the Claude app.

---

## Bullet 1: installer and start with Windows

- [ ] **M3-1.1 electron-builder.** Add electron-builder with an NSIS target, app id, product name and icon.
  _Done when:_ `npm run dist` produces an installer `.exe`.
- [ ] **M3-1.2 Installer options.** Per-user install (no admin), Start menu shortcut, uninstaller that offers to keep or remove saved chats. The uninstaller runs `Promptling.exe --remove-hooks` first, so Claude Code keeps no Promptling hooks (M2.8-2.4).
  _Done when:_ install and uninstall work on a clean user account.
- [ ] **M3-1.3 Start with Windows.** A tray menu toggle using `app.setLoginItemSettings`, starting hidden in the tray.
  _Done when:_ after a reboot the pet is in the tray, and the toggle turns it off.
- [ ] **M3-1.4 App version and About.** Show the version in the tray menu; read it from `package.json`.
  _Done when:_ the tray shows the installed version.
- [ ] **M3-1.5 Smoke test the installer.** Install, chat, reopen a chat, quit, uninstall on a clean Windows user. Note results in the README.
  _Done when:_ every step passes and is written down.

## Bullet 2: README and setup guide

- [ ] **M3-2.1 Setup steps.** Install Node and Claude Code, sign in with `claude`, then install the pet.
  _Done when:_ someone new can follow it without help.
- [ ] **M3-2.2 Usage.** Hotkey, tray menu, chat list, stopping a reply.
  _Done when:_ every MVP feature is described in one or two lines.
- [ ] **M3-2.3 Troubleshooting.** One entry per error from M2-4 with its fix.
  _Done when:_ every error message the app shows has a README entry.
- [ ] **M3-2.4 Known issues and privacy.** The Ctrl+, conflicts, usage limits, and where chats are stored on disk.
  _Done when:_ the section is accurate against the current build.
- [ ] **M3-2.5 Screenshots.** One screenshot of the chat box and one of the tray menu.
  _Done when:_ the images show in the README on GitHub.

## Bullet 3: build pipeline and tests

- [ ] **M3-3.1 CI build.** GitHub Actions on `windows-latest`: install, build, test on every push and pull request.
  _Done when:_ a push shows a green check.
- [ ] **M3-3.2 Lint.** Add a linter and formatter with a `lint` script and run it in CI.
  _Done when:_ `npm run lint` passes locally and in CI.
- [ ] **M3-3.3 Test coverage of risky logic.** Make sure the bridge parser, error mapping, chat store and bounds clamping each have a test.
  _Done when:_ each area has at least one test that fails when it breaks.
- [ ] **M3-3.4 Release artifact.** CI builds the installer on version tags and attaches it to a GitHub Release.
  _Done when:_ pushing tag `v0.1.0` creates a release with the `.exe`.
- [ ] **M3-3.5 Release checklist.** A short `docs/release.md`: bump the version, tag, check the release, smoke test.
  _Done when:_ v0.1.0 is released by following it.
