import { defineConfig } from '@playwright/test';

// The models the real suite runs on, as Claude Code aliases; Fable is left out on purpose.
export const REAL_MODELS = ['haiku', 'sonnet', 'opus'];

// "fake" (npm run e2e) never reaches Claude; "real-<model>" (npm run e2e:real) uses your Claude Code and spends usage.
// Following Claude Code sessions is on by default in the app; every e2e launch inherits this so no spec writes hooks into
// the runner's real ~/.claude (install-hooks.spec.ts turns it back on in a temp CLAUDE_CONFIG_DIR to test the default).
process.env.PROMPTLING_HOOKS_DEFAULT = 'off';
// Alert toasts are recorded in alertStatus() instead of shown, so no spec pops a real notification.
process.env.PROMPTLING_TOASTS = 'off';
// The pet takes alerts as if Windows animations were on; a CI machine may have them off.
process.env.PROMPTLING_REDUCED_MOTION = 'off';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  projects: [
    { name: 'fake', testIgnore: 'real.spec.ts' },
    ...REAL_MODELS.map((model) => ({ name: `real-${model}`, testMatch: 'real.spec.ts', metadata: { model } })),
  ],
});
