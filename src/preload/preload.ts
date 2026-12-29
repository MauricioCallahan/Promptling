import { contextBridge, ipcRenderer } from 'electron';

import type { Layout } from '../main/bounds';
import type { Mode } from '../main/modes';

type ReplyError = { message: string; link?: string; retry?: boolean };

// Expose narrow callbacks only, never ipcRenderer itself.
contextBridge.exposeInMainWorld('pet', {
  onNewChat: (cb: () => void): void => {
    ipcRenderer.on('chat:new', () => cb());
  },
  onOpenChat: (cb: (id: string) => void): void => {
    ipcRenderer.on('chat:open', (_e, id: string) => cb(id));
  },
  onFocusInput: (cb: () => void): void => {
    ipcRenderer.on('chat:focus', () => cb());
  },
  sendMessage: (chatId: string, text: string, retry: boolean): void => {
    ipcRenderer.send('chat:message', chatId, text, retry);
  },
  listChats: (query = ''): Promise<{ id: string; title: string; updatedAt: number; preview?: string }[]> => ipcRenderer.invoke('chats:list', query),
  openChat: (id: string): void => {
    ipcRenderer.send('chat:open', id);
  },
  loadChat: (id: string): Promise<{ role: 'user' | 'claude'; text: string; at: number }[]> => ipcRenderer.invoke('chat:load', id),
  renameChat: (id: string, title: string): void => {
    ipcRenderer.send('chat:rename', id, title);
  },
  deleteChat: (id: string): void => {
    ipcRenderer.send('chat:delete', id);
  },
  onChatDeleted: (cb: (id: string) => void): void => {
    ipcRenderer.on('chat:deleted', (_e, id: string) => cb(id));
  },
  stopReply: (): void => {
    ipcRenderer.send('chat:stop');
  },
  // The box started a new chat that has no message yet, so the tray's "Reset approvals for this chat" has none.
  newChat: (): void => {
    ipcRenderer.send('chat:new');
  },
  copyText: (text: string): void => {
    // Via main: navigator.clipboard needs focus and a secure context, and Electron's sandboxed preload has no clipboard.
    ipcRenderer.send('clipboard:write', text);
  },
  // Reply lifecycle: start, then any number of chunks, then end or error.
  onReplyStart: (cb: () => void): void => {
    ipcRenderer.on('reply:start', () => cb());
  },
  onReplyChunk: (cb: (text: string) => void): void => {
    ipcRenderer.on('reply:chunk', (_e, text: string) => cb(text));
  },
  onReplyStage: (cb: (stage: 'started' | 'thinking') => void): void => {
    ipcRenderer.on('reply:stage', (_e, stage: unknown) => {
      if (stage === 'started' || stage === 'thinking') cb(stage);
    });
  },
  onReplyTool: (cb: (event: unknown) => void): void => {
    ipcRenderer.on('reply:tool', (_e, event: unknown) => cb(event));
  },
  // The approval card: main shows one (or null for none), the box answers it by id.
  onApproval: (cb: (card: unknown) => void): void => {
    ipcRenderer.on('approval:show', (_e, card: unknown) => cb(card));
  },
  answerApproval: (id: string, answer: 'once' | 'chat' | 'deny'): void => {
    ipcRenderer.send('approval:answer', id, answer);
  },
  onReplyEnd: (cb: () => void): void => {
    ipcRenderer.on('reply:end', () => cb());
  },
  onReplyError: (cb: (error: ReplyError) => void): void => {
    ipcRenderer.on('reply:error', (_e, error: ReplyError) => cb(error));
  },
  // Compact box (ui.compact): main sizes and moves the window, the renderer says what it needs.
  isCompact: (): Promise<boolean> => ipcRenderer.invoke('ui:compact'),
  fitBox: (mode: Mode, height: number): void => {
    ipcRenderer.send('box:fit', mode, height);
  },
  // Where main put the pill inside the fixed window, and which way the surfaces grow.
  onBoxLayout: (cb: (layout: Layout) => void): void => {
    ipcRenderer.on('box:layout', (_e, layout: Layout) => cb(layout));
  },
  // The drawn part's rect in window pixels; main makes everything else click-through.
  setShape: (rect: { x: number; y: number; width: number; height: number }): void => {
    ipcRenderer.send('box:shape', rect);
  },
  setMouseInside: (inside: boolean): void => {
    ipcRenderer.send('box:mouse', inside);
  },
  dragBox: (phase: 'start' | 'move' | 'end'): void => {
    ipcRenderer.send('box:drag', phase);
  },
  // The tools indicator: main pushes the state and checks everything the box asks for.
  onToolsState: (cb: (state: unknown) => void): void => {
    ipcRenderer.on('tools:state', (_e, state: unknown) => cb(state));
  },
  setToolOn: (key: string, on: boolean): void => {
    ipcRenderer.send('tools:set', key, on);
  },
  // 'auto' is saved only after main's own dialog.
  setToolApproval: (key: string, mode: 'ask' | 'auto' | 'deny'): void => {
    ipcRenderer.send('tools:approval', key, mode);
  },
  toolsAction: (id: 'reload' | 'reset-chat'): void => {
    ipcRenderer.send('tools:action', id);
  },
  onCompose: (cb: () => void): void => {
    ipcRenderer.on('chat:compose', () => cb());
  },
  onReply: (cb: () => void): void => {
    ipcRenderer.on('chat:reply', () => cb());
  },
  onCollapse: (cb: (instant: boolean) => void): void => {
    ipcRenderer.on('box:collapse', (_e, instant: boolean) => cb(instant === true));
  },
  onRestore: (cb: () => void): void => {
    ipcRenderer.on('box:restore', () => cb());
  },
  // Main pushes the bell and decides what a click on it opens.
  onAlert: (cb: (a: unknown) => void): void => {
    ipcRenderer.on('alert:show', (_e, a: unknown) => cb(a));
  },
  onAlertSay: (cb: (a: unknown) => void): void => {
    ipcRenderer.on('alert:say', (_e, a: unknown) => cb(a));
  },
  onAlertOpen: (cb: (source: 'approval' | 'reply') => void): void => {
    ipcRenderer.on('alert:open', (_e, source: unknown) => {
      if (source === 'approval' || source === 'reply') cb(source);
    });
  },
  openAlert: (): void => {
    ipcRenderer.send('alert:click');
  },
  // The strip's Dismiss: n says which alert, so main never drops a newer one.
  dismissAlert: (n: number): void => {
    ipcRenderer.send('alert:dismiss', n);
  },
});
