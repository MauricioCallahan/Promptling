// Checks and parses the http hooks Claude Code POSTs to the local listener.
// Electron-free. The result keeps only a few small fields; the prompt, tool
// input and assistant text are never copied.
import { timingSafeEqual } from 'node:crypto';
import type { PetState } from './petState';

export const HOOK_EVENTS = [
  'UserPromptSubmit',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'Notification',
  'Stop',
  'StopFailure',
  'Interrupt',
  'SessionEnd',
] as const;
export type HookEventName = (typeof HOOK_EVENTS)[number];

export const MAX_HOOK_BODY = 64 * 1024;

export type HookEvent = {
  event: HookEventName;
  session: string;
  cwd?: string;
  notification?: string;
  error?: string;
};

export type HookRequest = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
};

export type HookVerdict = 'accept' | 'self' | 403 | 404 | 405 | 413 | 415;

function tokenOk(header: string | string[] | undefined, token: string | undefined): boolean {
  if (!token || typeof header !== 'string') return false;
  const a = Buffer.from(header);
  const b = Buffer.from(token);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Looks only at method, path and headers, so the listener can answer before
// reading the body.
export function checkHookRequest(req: HookRequest, token: string | undefined): HookVerdict {
  const h = req.headers;
  if (h.origin !== undefined) return 403;
  if (req.method !== 'POST') return 405;
  if (req.url !== '/hook') return 404;
  if (!tokenOk(h['x-promptling-token'], token)) return 403;
  const ct = h['content-type'];
  const media = typeof ct === 'string' ? ct.split(';')[0].trim().toLowerCase() : '';
  if (media !== 'application/json') return 415;
  const len = h['content-length'];
  if (typeof len === 'string' && Number(len) > MAX_HOOK_BODY) return 413;
  if (h['x-promptling-self'] === '1') return 'self';
  return 'accept';
}

const SESSION = /^[A-Za-z0-9_-]{1,128}$/;
const WORD = /^[a-z_]{1,64}$/;

export function parseHookBody(body: string): HookEvent | null {
  if (Buffer.byteLength(body) > MAX_HOOK_BODY) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const name = o.hook_event_name;
  if (typeof name !== 'string' || !(HOOK_EVENTS as readonly string[]).includes(name)) return null;
  const session = o.session_id;
  if (typeof session !== 'string' || !SESSION.test(session)) return null;
  const out: HookEvent = { event: name as HookEventName, session };
  if (typeof o.cwd === 'string' && o.cwd.length <= 1024) out.cwd = o.cwd;
  if (typeof o.notification_type === 'string' && WORD.test(o.notification_type)) {
    out.notification = o.notification_type;
  }
  if (typeof o.error === 'string' && WORD.test(o.error)) out.error = o.error;
  return out;
}

export function parseHookRequest(
  req: HookRequest & { body: string },
  token: string | undefined,
): HookEvent | null {
  return checkHookRequest(req, token) === 'accept' ? parseHookBody(req.body) : null;
}

// Absolute per-session states, because hook events can arrive out of order or get lost.
export function hookState(e: Pick<HookEvent, 'event' | 'notification'>): PetState | 'ended' | undefined {
  switch (e.event) {
    case 'UserPromptSubmit':
    case 'PostToolUse':
    case 'PostToolUseFailure':
      return 'thinking';
    case 'PreToolUse':
      return 'working';
    case 'PermissionRequest':
      return 'waiting';
    case 'Notification':
      return e.notification === 'permission_prompt' ? 'waiting' : undefined;
    case 'Stop':
      return 'replied';
    case 'StopFailure':
      return 'error';
    case 'Interrupt':
      return 'idle';
    case 'SessionEnd':
      return 'ended';
    default:
      return undefined;
  }
}
