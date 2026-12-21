// Merges Promptling's http hooks into Claude Code's settings.json object.
// Electron-free and pure: every function returns a new object and never
// mutates its input. Only Promptling-tagged http hooks are ever touched.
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
