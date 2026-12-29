// Main's end of the approval channel. Electron-free, so node --test can load it.
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { toVerdict, type Verdict } from '../approval/decide';
import type { Rule, Rules } from './settings';

// The read-only web tools run without a card unless a rule says otherwise; everything else asks.
const ALLOWED_BY_DEFAULT = new Set(['WebSearch', 'WebFetch']);

// A rule for the exact tool wins, then one for its whole MCP server (mcp__<server>__<tool> → mcp__<server>).
export function ruleFor(name: string, rules: Rules): Rule {
  if (Object.hasOwn(rules, name)) return rules[name];
  const server = /^(mcp__.+?)__./.exec(name)?.[1];
  if (server && Object.hasOwn(rules, server)) return rules[server];
  return ALLOWED_BY_DEFAULT.has(name) ? 'allow' : 'ask';
}

// What "Allow for this chat" covers: a whole MCP server or connector (every Gmail tool: a task like "read my last
// emails" uses several), or one built-in tool.
export const chatScope = (name: string): string => /^(mcp__.+?)__./.exec(name)?.[1] ?? name;

export interface ApprovalRequest {
  toolName: string;
  input: unknown;
  toolUseId?: string;
}
type Handler = (req: ApprovalRequest) => Promise<Verdict>;

// One reply's view of the channel: the env for the approval server, the tool calls that got an answer, and end().
export interface ApprovalSession {
  env: Record<string, string>;
  answered: Set<string>; // tool_use ids; a denial among these was the user's (or a rule's), not a tool that is off
  end(): void;
}
export interface ApprovalHost {
  server: { command: string; args: string[] }; // how Claude Code starts the approval server
  begin(chatId: string): ApprovalSession;
}

// What the approval card shows; index/total count the requests that came together ("1 of 2").
export interface Card {
  id: string;
  toolName: string;
  input: unknown;
  index: number;
  total: number;
}

// Claude reads these as the tool's error. The brief-reply wish rides along because a resumed chat keeps its
// first system prompt; it is worded as the user's preference, since a command inside a tool result reads like injection.
const BRIEF = ' The user prefers a one-sentence acknowledgement; explain more or suggest alternatives only if they ask.';
export const DENIED = 'The user denied this tool call.' + BRIEF;
export const STOPPED = 'The reply was stopped before the user answered.'; // Claude never answers this one
export const TIMED_OUT = 'The user did not answer within 5 minutes, so the tool was not run.' + BRIEF;
export const RULE_DENIED = 'A rule in Promptling settings denies this tool.' + BRIEF;
export const ANSWER_MS = 5 * 60_000; // below MCP_TOOL_TIMEOUT_MS, so Promptling always answers first

interface Pending {
  card: string;
  chatId: string;
  token: string;
  req: ApprovalRequest;
  resolve: (v: Verdict) => void;
}

// A deny rule decides first, then an allow rule or "Allow for this chat", then the card.
// Claude can ask for two tools at once: requests queue, and the card shows the first until it is answered.
export class Approvals implements ApprovalHost {
  private queue: Pending[] = [];
  private answeredInBatch = 0; // requests answered since the queue was last empty, for "2 of 2"
  private allowedInChat = new Map<string, Set<string>>(); // "Allow for this chat" scopes by chat: memory only, never saved

  constructor(
    private pipe: ApprovalPipe,
    readonly server: { command: string; args: string[] },
    private show: (card: Card | undefined) => void, // undefined: no card
    private o: { rules?: () => Rules; answerMs?: number } = {},
  ) {}

  begin(chatId: string): ApprovalSession {
    const answered = new Set<string>();
    const token = this.pipe.open(async (req) => {
      const v = await this.decide(chatId, token, req);
      if (req.toolUseId) answered.add(req.toolUseId);
      return v;
    });
    return {
      env: { PROMPTLING_PIPE: this.pipe.name, PROMPTLING_TOKEN: token },
      answered,
      // Stop, New chat, another chat, Quit or the reply ending: its cards are answered deny and go away.
      end: () => {
        this.pipe.close(token);
        this.settle((p) => p.token === token, { allow: false, message: STOPPED });
      },
    };
  }

  // From the card. Only the card on screen can be answered; a stale or made-up id does nothing.
  // "Allow for this chat" also lets every waiting call in its scope (chatScope) in that chat through.
  answer(card: unknown, a: unknown): boolean {
    const head = this.queue[0];
    if (!head || card !== head.card || (a !== 'once' && a !== 'chat' && a !== 'deny')) return false;
    if (a === 'chat') {
      const scope = chatScope(head.req.toolName);
      const scopes = this.allowedInChat.get(head.chatId) ?? new Set<string>();
      this.allowedInChat.set(head.chatId, scopes.add(scope));
      this.settle((p) => p.chatId === head.chatId && chatScope(p.req.toolName) === scope, { allow: true });
    } else this.settle((p) => p === head, a === 'deny' ? { allow: false, message: DENIED } : { allow: true });
    return true;
  }

  // Whether "Ask me again in this chat" has anything to undo.
  hasAllowed(chatId: string): boolean {
    return !!this.allowedInChat.get(chatId)?.size;
  }

  // The chat was deleted: its "Allow for this chat" goes with it.
  forget(chatId: string): void {
    this.allowedInChat.delete(chatId);
  }

  private decide(chatId: string, token: string, req: ApprovalRequest): Promise<Verdict> {
    const rule = ruleFor(req.toolName, this.o.rules?.() ?? {});
    // A deny rule goes first: allowing a connector for the chat must not let through one of its tools a rule denies.
    if (rule === 'deny') return Promise.resolve({ allow: false, message: RULE_DENIED });
    if (rule === 'allow' || this.allowedInChat.get(chatId)?.has(chatScope(req.toolName))) return Promise.resolve({ allow: true });
    return new Promise<Verdict>((resolve) => {
      const p: Pending = { card: crypto.randomUUID(), chatId, token, req, resolve };
      // No answer in time: deny, so the hidden process never waits for ever.
      const timer = setTimeout(() => this.settle((q) => q === p, { allow: false, message: TIMED_OUT }), this.o.answerMs ?? ANSWER_MS);
      p.resolve = (v) => (clearTimeout(timer), resolve(v));
      this.enqueue(p);
    });
  }

  private enqueue(p: Pending): void {
    this.queue.push(p);
    this.render();
  }

  private settle(match: (p: Pending) => boolean, v: Verdict): void {
    const done = this.queue.filter(match);
    if (!done.length) return;
    this.queue = this.queue.filter((p) => !match(p));
    this.answeredInBatch += done.length;
    for (const p of done) p.resolve(v);
    this.render();
  }

  private render(): void {
    const head = this.queue[0];
    if (!head) this.answeredInBatch = 0;
    this.show(head && { id: head.card, toolName: head.req.toolName, input: head.req.input, index: this.answeredInBatch + 1, total: this.answeredInBatch + this.queue.length });
  }
}

const MAX_LINE = 1_000_000; // a request carries one tool's input; more than this is refused, not buffered
const REFUSED: Verdict = { allow: false, message: 'Not a Promptling approval request.' };

// One pipe for the app's life; each reply gets its own token, valid only while that reply runs.
// Any local process can connect to the pipe, so a request without a live token is denied.
export class ApprovalPipe {
  readonly name =
    process.platform === 'win32' ? `\\\\.\\pipe\\promptling-${crypto.randomBytes(8).toString('hex')}` : path.join(os.tmpdir(), `promptling-${crypto.randomBytes(8).toString('hex')}.sock`);
  private handlers = new Map<string, Handler>();
  private sockets = new Set<net.Socket>();
  private server = net.createServer((socket) => {
    this.sockets.add(socket);
    socket.once('close', () => this.sockets.delete(socket));
    this.serve(socket);
  });

  listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.name, () => resolve());
    });
  }

  // A new token for one reply; requests carrying it go to handler until close(token).
  open(handler: Handler): string {
    const token = crypto.randomBytes(24).toString('hex');
    this.handlers.set(token, handler);
    return token;
  }

  close(token: string): void {
    this.handlers.delete(token);
  }

  // Quit: open requests are cut off (the approval server answers deny), so nothing keeps the app alive.
  dispose(): void {
    this.handlers.clear();
    for (const s of this.sockets) s.destroy();
    this.server.close();
  }

  private serve(socket: net.Socket): void {
    let buf = '';
    const reply = (v: Verdict) => socket.end(JSON.stringify(v) + '\n');
    socket.setEncoding('utf8');
    socket.on('error', () => {}); // the server gave up (Claude Code killed): nothing to answer
    socket.on('data', (d: string) => {
      if (buf.includes('\n')) return; // one request per connection
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) {
        if (buf.length > MAX_LINE) reply(REFUSED);
        return;
      }
      let m: any;
      try {
        m = JSON.parse(buf.slice(0, nl));
      } catch {
        return reply(REFUSED);
      }
      const handler = typeof m?.token === 'string' ? this.handlers.get(m.token) : undefined;
      if (!handler || typeof m.tool_name !== 'string') return reply(REFUSED);
      const req: ApprovalRequest = { toolName: m.tool_name, input: m.input ?? {}, toolUseId: typeof m.tool_use_id === 'string' ? m.tool_use_id : undefined };
      handler(req).then(
        (v) => reply(toVerdict(v)),
        () => reply({ allow: false, message: 'Promptling could not ask about this tool.' }),
      );
    });
  }
}
