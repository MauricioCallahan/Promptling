// The local listener for Claude Code's http hooks. Electron-free (node:http only), 127.0.0.1 only.
// It answers before reading the body and never logs or echoes anything from a request.
import http from 'node:http';
import { checkHookRequest, MAX_HOOK_BODY, parseHookBody, type HookEvent } from './hookEvent';

export type HookListenerStatus = { state: 'off' | 'listening' | 'busy' | 'failed'; port?: number; code?: string; address?: string };
export function hookStatusLine(s: HookListenerStatus, enabled: boolean): string | undefined {
  if (!enabled) return undefined;
  if (s.state === 'busy') return `Port ${s.port} is in use: change hooks.port`;
  if (s.state === 'failed') return `Could not listen on port ${s.port}`;
  return undefined;
}
export type HookListenerSettings = { enabled: boolean; port: number; token: string | undefined };

export function createHookListener(o: { onEvent: (e: HookEvent) => void; onStatus?: (s: HookListenerStatus) => void }) {
  let server: http.Server | undefined;
  let token: string | undefined;
  let wantPort: number | undefined; // the port the running server was asked for
  let current: HookListenerStatus = { state: 'off' };
  let chain: Promise<unknown> = Promise.resolve();

  const setStatus = (s: HookListenerStatus): void => {
    const changed = s.state !== current.state || s.port !== current.port || s.code !== current.code;
    current = s;
    if (changed) {
      try {
        o.onStatus?.(s);
      } catch {
        // a throwing status callback must not break the listener
      }
    }
  };

  const handler = (req: http.IncomingMessage, res: http.ServerResponse): void => {
    const verdict = checkHookRequest(req, token);
    if (typeof verdict === 'number') {
      res.writeHead(verdict).end();
      req.resume();
      return;
    }
    res.writeHead(204).end();
    if (verdict === 'self') {
      req.resume();
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let dropped = false;
    req.on('data', (c: Buffer) => {
      if (dropped) return;
      total += c.length;
      if (total > MAX_HOOK_BODY) {
        dropped = true;
        chunks.length = 0;
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (dropped) return;
      const e = parseHookBody(Buffer.concat(chunks).toString('utf8'));
      if (!e) return;
      try {
        o.onEvent(e);
      } catch {
        // a throwing callback must not crash main
      }
    });
    req.on('error', () => {});
  };

  const stop = async (): Promise<void> => {
    const s = server;
    server = undefined;
    wantPort = undefined;
    if (!s) return;
    await new Promise<void>((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections();
    });
  };

  const start = (port: number): Promise<void> =>
    new Promise((resolve) => {
      const s = http.createServer(handler);
      s.headersTimeout = 5000;
      s.requestTimeout = 5000;
      const failed = (err: NodeJS.ErrnoException): void => {
        if (server === s) {
          server = undefined;
          wantPort = undefined;
        }
        s.close();
        setStatus(err.code === 'EADDRINUSE' ? { state: 'busy', port, code: 'EADDRINUSE' } : { state: 'failed', port, code: err.code ?? 'listen' });
        resolve();
      };
      s.once('error', failed);
      server = s;
      wantPort = port;
      s.listen(port, '127.0.0.1', () => {
        // Once listening, a later error (e.g. EMFILE on accept) must neither crash main nor orphan the port: keep a
        // permanent handler and leave the server running; Node keeps accepting once handles free up.
        s.off('error', failed);
        s.on('error', () => {});
        const a = s.address();
        setStatus({ state: 'listening', port: typeof a === 'object' && a ? a.port : port, address: typeof a === 'object' && a ? a.address : undefined });
        resolve();
      });
    });

  const applyNow = async (s: HookListenerSettings): Promise<HookListenerStatus> => {
    if (!s.enabled || !s.token) {
      token = undefined;
      await stop();
      setStatus({ state: 'off' });
      return current;
    }
    token = s.token;
    if (server && wantPort === s.port) return current;
    await stop();
    await start(s.port);
    return current;
  };

  return {
    apply(s: HookListenerSettings): Promise<HookListenerStatus> {
      const next = chain.then(() => applyNow(s));
      chain = next.catch(() => {});
      return next;
    },
    status: (): HookListenerStatus => current,
    close(): Promise<void> {
      const next = chain.then(async () => {
        token = undefined;
        await stop();
        setStatus({ state: 'off' });
      });
      chain = next.catch(() => {});
      return next;
    },
  };
}
