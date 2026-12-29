// Merges Promptling's http hooks into Claude Code's settings.json object and
// writes it safely. Electron-free. The merge functions are pure: they return a
// new object and never mutate their input. Only Promptling-tagged http hooks
// are ever touched, and file contents are never logged or returned.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { HOOK_EVENTS } from './hookEvent';

type Obj = Record<string, unknown>;
const isPlain = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export const NOTIFICATION_MATCHER = 'permission_prompt';
const URL_RE = /^http:\/\/127\.0\.0\.1:\d{1,5}\/hook$/;

export function promptlingHook(port: number, token: string): Obj {
  return {
    type: 'http',
    url: `http://127.0.0.1:${port}/hook`,
    timeout: 2,
    headers: { 'X-Promptling-Token': token, 'X-Promptling-Self': '$PROMPTLING_SELF' },
    allowedEnvVars: ['PROMPTLING_SELF'],
  };
}

export function isPromptlingHook(h: unknown): boolean {
  return (
    isPlain(h) &&
    h.type === 'http' &&
    typeof h.url === 'string' &&
    URL_RE.test(h.url) &&
    isPlain(h.headers) &&
    Object.hasOwn(h.headers, 'X-Promptling-Token')
  );
}

function group(event: string, port: number, token: string): Obj {
  const hooks = [promptlingHook(port, token)];
  return event === 'Notification' ? { matcher: NOTIFICATION_MATCHER, hooks } : { hooks };
}

export function withoutPromptlingHooks(json: unknown): Obj | undefined {
  if (!isPlain(json)) return undefined;
  if ('hooks' in json && !isPlain(json.hooks)) return undefined;
  const out: Obj = structuredClone(json);
  if (!isPlain(out.hooks)) return out;
  const hooks = out.hooks;
  let hooksChanged = false;
  for (const ev of Object.keys(hooks)) {
    const groups = hooks[ev];
    if (!Array.isArray(groups)) continue;
    let evChanged = false;
    const kept: unknown[] = [];
    for (const g of groups) {
      if (isPlain(g) && Array.isArray(g.hooks)) {
        const left = g.hooks.filter((h) => !isPromptlingHook(h));
        if (left.length !== g.hooks.length) {
          evChanged = true;
          if (left.length === 0) continue;
          kept.push({ ...g, hooks: left });
          continue;
        }
      }
      kept.push(g);
    }
    if (!evChanged) continue;
    hooksChanged = true;
    if (kept.length === 0) delete hooks[ev];
    else hooks[ev] = kept;
  }
  if (hooksChanged && Object.keys(hooks).length === 0) delete out.hooks;
  return out;
}

export function withPromptlingHooks(json: unknown, port: number, token: string): Obj | undefined {
  if (!isPlain(json)) return undefined;
  if ('hooks' in json) {
    if (!isPlain(json.hooks)) return undefined;
    for (const ev of HOOK_EVENTS) if (ev in json.hooks && !Array.isArray(json.hooks[ev])) return undefined;
  }
  const base = withoutPromptlingHooks(json);
  if (!base) return undefined;
  const hooks: Obj = isPlain(base.hooks) ? { ...base.hooks } : {};
  for (const ev of HOOK_EVENTS) {
    const existing = hooks[ev];
    hooks[ev] = [...(Array.isArray(existing) ? existing : []), group(ev, port, token)];
  }
  return { ...base, hooks };
}

export function hasPromptlingHooks(json: unknown, port: number, token: string): boolean {
  if (!isPlain(json) || !isPlain(json.hooks)) return false;
  const want = promptlingHook(port, token);
  for (const [ev, groups] of Object.entries(json.hooks)) {
    const isOurs = (HOOK_EVENTS as readonly string[]).includes(ev);
    let found = 0;
    if (Array.isArray(groups)) {
      for (const g of groups) {
        if (!isPlain(g) || !Array.isArray(g.hooks)) continue;
        for (const h of g.hooks) {
          if (!isPromptlingHook(h)) continue;
          found++;
          if (!isOurs || !isDeepStrictEqual(h, want)) return false;
          if (ev === 'Notification' ? g.matcher !== NOTIFICATION_MATCHER : 'matcher' in g) return false;
        }
      }
    }
    if (isOurs && found !== 1) return false;
    if (!isOurs && found > 0) return false;
  }
  return (HOOK_EVENTS as readonly string[]).every((ev) => ev in (json.hooks as Obj));
}

export const SETTINGS_FILE = 'settings.json';
export const BACKUP_SUFFIX = '.promptling-backup';

export function claudeConfigDir(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  return env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
}

export type ClaudeSettingsRead =
  | { kind: 'missing'; file: string }
  | { kind: 'ok'; file: string; text: string; json: Obj }
  | { kind: 'unreadable'; code: string };

const codeOf = (e: unknown, fallback: string): string => {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === 'string' ? c : fallback;
};

export function readClaudeSettings(dir: string): ClaudeSettingsRead {
  let file = path.join(dir, SETTINGS_FILE);
  try {
    file = fs.realpathSync(file);
  } catch (e) {
    if (codeOf(e, '') === 'ENOENT') {
      // A link whose target is gone (an unsynced OneDrive path, an unmounted
      // dotfiles drive) must never be replaced by a plain file.
      try {
        fs.lstatSync(file);
        return { kind: 'unreadable', code: 'dangling-link' };
      } catch {
        return { kind: 'missing', file };
      }
    }
    return { kind: 'unreadable', code: codeOf(e, 'read') };
  }
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    return { kind: 'unreadable', code: codeOf(e, 'read') };
  }
  let json: unknown;
  try {
    json = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return { kind: 'unreadable', code: 'parse' };
  }
  if (!isPlain(json)) return { kind: 'unreadable', code: 'not-object' };
  return { kind: 'ok', file, text, json };
}

export type HooksWrite =
  | { ok: true; changed: boolean }
  | { ok: false; reason: 'unreadable' | 'unsupported' | 'write-failed'; code?: string };

// Keeps the file's own indentation (2 spaces for a new file, as Claude Code writes it).
function indentOf(original: string | undefined): string | number {
  const m = original ? /\n([ \t]+)"/.exec(original) : null;
  return m ? m[1] : 2;
}
// Antivirus or an editor can hold the file for a moment on Windows: retry those few codes briefly.
const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES']);
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function retry<T>(fn: () => T): T {
  for (let i = 0; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (i >= 3 || !BUSY.has(codeOf(e, ''))) throw e;
      sleepSync(50);
    }
  }
}

// original undefined = the file does not exist yet: then it is created only if it still doesn't exist (a link of the temp
// file, which fails with EEXIST), so a settings.json Claude Code writes at the same moment is never overwritten.
function writeAtomic(file: string, next: Obj, original: string | undefined, mode: number): HooksWrite {
  const bom = original?.charCodeAt(0) === 0xfeff;
  let body = JSON.stringify(next, null, indentOf(original));
  if (original?.includes('\r\n')) body = body.replace(/\n/g, '\r\n');
  const eol = original === undefined ? '\n' : /\r?\n$/.test(original) ? (original.includes('\r\n') ? '\r\n' : '\n') : '';
  const out = (bom ? '\uFEFF' : '') + body + eol;
  const tmp = path.join(path.dirname(file), `${SETTINGS_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
  try {
    // Flushed to disk before the swap, so a power cut can't leave an empty settings.json behind the rename.
    const fd = fs.openSync(tmp, 'wx', mode);
    try {
      fs.writeSync(fd, out);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (original === undefined) {
      try {
        fs.linkSync(tmp, file);
      } catch (e) {
        if (codeOf(e, '') === 'EEXIST') throw e;
        // No hard links on this drive: create it exclusively instead (still never over an existing file).
        fs.writeFileSync(file, out, { flag: 'wx', mode });
      }
      fs.rmSync(tmp, { force: true });
    } else retry(() => fs.renameSync(tmp, file));
    return { ok: true, changed: true };
  } catch (e) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* ignore */
    }
    return { ok: false, reason: 'write-failed', code: codeOf(e, 'write') };
  }
}

function update(
  dir: string,
  change: (json: Obj) => Obj | undefined,
  skip: (json: Obj) => boolean,
  createIfMissing: boolean | 'retried',
): HooksWrite {
  let r = readClaudeSettings(dir);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable', code: r.code };
  if (r.kind === 'missing') {
    if (!createIfMissing) return { ok: true, changed: false };
    const next = change({});
    if (!next) return { ok: false, reason: 'unsupported' };
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (e) {
      return { ok: false, reason: 'write-failed', code: codeOf(e, 'write') };
    }
    const made = writeAtomic(r.file, next, undefined, 0o600);
    // Claude Code created the file between our read and our write: start over with its file (once).
    if (!made.ok && made.code === 'EEXIST' && createIfMissing !== 'retried') return update(dir, change, skip, 'retried');
    return made;
  }
  if (skip(r.json)) return { ok: true, changed: false };
  let next = change(r.json);
  if (!next) return { ok: false, reason: 'unsupported' };
  try {
    fs.copyFileSync(r.file, r.file + BACKUP_SUFFIX, fs.constants.COPYFILE_EXCL);
  } catch (e) {
    if (codeOf(e, '') !== 'EEXIST') return { ok: false, reason: 'write-failed', code: codeOf(e, 'backup') };
  }
  const first = r;
  const again = readClaudeSettings(dir);
  if (again.kind === 'unreadable') return { ok: false, reason: 'unreadable', code: again.code };
  if (again.kind === 'missing') return { ok: false, reason: 'write-failed', code: 'ENOENT' };
  if (again.text !== first.text) {
    r = again;
    if (skip(r.json)) return { ok: true, changed: false };
    next = change(r.json);
    if (!next) return { ok: false, reason: 'unsupported' };
  }
  let mode = 0o600;
  try {
    mode = fs.statSync(r.file).mode & 0o777 || 0o600;
  } catch {
    /* keep default */
  }
  return writeAtomic(r.file, next, r.text, mode);
}

function hasAnyPromptlingHook(json: Obj): boolean {
  if (!isPlain(json.hooks)) return false;
  for (const groups of Object.values(json.hooks)) {
    if (!Array.isArray(groups)) continue;
    for (const g of groups) {
      if (isPlain(g) && Array.isArray(g.hooks) && g.hooks.some(isPromptlingHook)) return true;
    }
  }
  return false;
}

export function installHooks(dir: string, port: number, token: string): HooksWrite {
  return update(dir, (j) => withPromptlingHooks(j, port, token), (j) => hasPromptlingHooks(j, port, token), true);
}

export function removeHooks(dir: string): HooksWrite {
  return update(dir, (j) => withoutPromptlingHooks(j), (j) => !hasAnyPromptlingHook(j), false);
}

export const newHookToken = (): string => randomBytes(32).toString('hex');

// The text of the consent dialog. It takes no token: the token is never shown.
export function consentText(port: number, file: string): { message: string; detail: string } {
  return {
    message: 'Follow your Claude Code sessions?',
    detail: [
      `Promptling will add one hook for each of these events to ${file}:`,
      HOOK_EVENTS.join(', '),
      `The URL is http://127.0.0.1:${port}/hook`,
      'Claude Code will send each event to Promptling on this PC only. Promptling reads the event name, session id and folder, and drops the rest, including your prompt; nothing is stored or sent anywhere else.',
      'A backup is kept as settings.json.promptling-backup.',
      'Turn this off to remove them.',
    ].join('\n\n'),
  };
}
