import DOMPurify from './vendor/purify.es.mjs';
import { addCopyButtons, codeToCopy } from './codeBlocks.js';
import { renderMarkdown } from './markdown.js';
import { shouldStick } from './scroll.js';
import { nextStage, stageWidth, createToolCount, createStageClock, type StageEvent } from './stage.js';
import { toolLabel } from './toolLabel.js';
import { doneStatus, doneTime, type Ending } from './card.js';
import { groupChats, rowTime } from './groups.js';
import { morphMs, pillToList } from './morph.js';
import { iconSvg } from './icons.js';

const purify = DOMPurify(window);

const messages = document.getElementById('messages')!;
const form = document.getElementById('form') as HTMLFormElement;
const input = document.getElementById('input') as HTMLTextAreaElement;
const thinking = document.getElementById('thinking')!;
const sendButton = document.getElementById('send')!;
const sendLabel = sendButton.querySelector('.label')!;
const stopButton = document.getElementById('stop')!;
const bar = document.getElementById('bar')!; // holds the form; in compact mode also the pill, and it morphs
let chatId: string = crypto.randomUUID();
let endKind: Ending = 'end'; // how the running reply ended, for the card's header
let lastText = ''; // what Retry sends again

// The UI is drawn from this one value; call setState instead of toggling elements.
type State = 'idle' | 'thinking' | 'error';
let state: State = 'idle';
const THINKING = 'thinking…';
const SLOW_MS = 60_000;
let slow = 0;
const replyButton = document.getElementById('card-reply') as HTMLButtonElement;

// The stage pill's label: only written when it changes, so a screen reader announces each stage once. The visible label is
// aria-hidden and #stage-live (always rendered) carries the announcement: text set in a still-hidden pill is not read.
const stageBox = document.getElementById('stage-label')!; // holds two stacked spans for the slide
const label = stageBox.querySelector<HTMLElement>('.now')!;
const labelOld = stageBox.querySelector<HTMLElement>('.old')!;
const live = document.getElementById('stage-live')!;
const chatStage = document.getElementById('chat-stage')!; // the stage line under the reply in View chat
const chatStageLabel = document.getElementById('chat-stage-label')!;
let stage: string | null = null;
const runningTools = createToolCount(); // ids of the tools running now: the pill leaves a tool step when the last is done
const measure = document.createElement('span'); // hidden twin of the label, to size the pill to it
measure.setAttribute('aria-hidden', 'true');
measure.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;white-space:nowrap;pointer-events:none;font-size:14px;font-weight:500';
measure.style.fontFamily = getComputedStyle(stageBox).fontFamily;
document.body.appendChild(measure);
let oldTimer = 0; // the slid-out label leaves the DOM once its 180ms are over (also with reduced motion, where no animation runs)
let shownLabel: string | null = null; // what the pill shows now; the clock holds each label for at least 600ms
let ending = false; // the reply has ended: leave working once the clock has shown null
const clock = createStageClock({
  minMs: 600,
  now: () => Date.now(),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t as number),
  show(s) {
    shownLabel = s;
    if (s !== null && label.textContent !== s) {
      labelOld.textContent = label.textContent; // the old label slides out, the new one slides in
      clearTimeout(oldTimer);
      oldTimer = window.setTimeout(() => { labelOld.textContent = ''; }, 200);
      label.textContent = s;
      stageBox.classList.remove('swap');
      void stageBox.offsetWidth; // forced reflow restarts the animation
      stageBox.classList.add('swap');
    } else if (s === null) {
      label.textContent = '';
      labelOld.textContent = '';
      stageBox.classList.remove('swap');
    }
    if (compact) live.textContent = s ?? ''; // the full box announces through #thinking
    measure.textContent = s ?? '';
    chatStageLabel.textContent = s ?? ''; // View chat shows the same stage under the reply
    chatStage.hidden = s === null;
    refit();
    if (s) document.body.style.setProperty('--stage-w', `${stageWidth(measure.offsetWidth)}px`);
    if (s === null) finishEnding();
  },
});
function showStage(e: StageEvent): void {
  if (e === 'send') ending = false; // a new reply cancels a pill that was waiting to leave
  else if (stage === null) return; // a late text/tool/slow event after the end or Stop must not bring a stage back
  if (e === 'send' || e === 'end' || e === 'error' || e === 'stop') runningTools.clear();
  const s = nextStage(stage, e);
  if (s === stage) return;
  stage = s;
  clock.push(s);
  if (e === 'stop' || e === 'error') clock.flush(); // these don't wait
}
// The end-of-reply mode change waits for the pill to show null (the last stage had its 600ms).
function finishEnding(): void {
  if (!ending || shownLabel !== null || stage !== null) return;
  ending = false;
  endWorking();
}
// Restarted by every chunk, so the note only shows while the reply is visibly stuck.
function armSlow(): void {
  clearTimeout(slow);
  if (thinking.textContent !== THINKING) thinking.textContent = THINKING; // unchanged text must not be re-announced
  slow = window.setTimeout(() => {
    if (compact && (mode === 'working' || mode === 'chat')) showStage('slow'); // the pill and View chat's stage line has room for a few words, not the long sentence
    else thinking.textContent = 'Still working, this one is taking a while…';
  }, SLOW_MS);
}
function setState(s: State): void {
  state = s;
  clearTimeout(slow);
  // Stays in the page and only its text changes: screen readers announce text changes in a live region, not unhiding.
  if (s === 'thinking') armSlow();
  else thinking.textContent = '';
  sendLabel.textContent = s === 'thinking' ? 'Stop' : 'Send';
  sendButton.classList.toggle('stop', s === 'thinking'); // compact mode draws the button as an icon
  // The card's Reply can't send while any reply runs (the box has one reply at a time): dulled and disabled until it ends.
  const running = s === 'thinking';
  replyButton.disabled = running;
  replyButton.setAttribute('aria-disabled', String(running));
  replyButton.classList.toggle('dull', running);
}

// User and error text goes in with textContent; Claude's replies are untrusted Markdown, rendered only through renderMarkdown (sanitized).
function addMessage(text: string, who: 'user' | 'claude', scroll = true, at = Date.now()): HTMLElement {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  el.textContent = text;
  el.title = new Date(at).toLocaleTimeString(); // hover shows when it was sent
  messages.appendChild(el);
  if (scroll) messages.scrollTop = messages.scrollHeight;
  return el;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state === 'thinking') {
    showStage('stop');
    endKind = 'stop';
    pet.stopReply(); // the button reads Stop while a reply is running
    return;
  }
  const text = input.value.trim();
  if (!text) return;
  if (compact && mode === 'compose' && !replying) resetChat(crypto.randomUUID()); // the new chat starts with its first message; a reply stays in the current chat
  addMessage(text, 'user');
  input.value = '';
  if (compact && mode !== 'chat') setMode('working'); // the input morphs into the stage pill; the Finished card shows when the reply ends. In View chat it streams there, under the stage line
  send(text);
});
stopButton.addEventListener('click', () => {
  showStage('stop');
  endKind = 'stop';
  pet.stopReply();
}); // the pill's Stop, same path as the form's

function send(text: string, retry = false): void {
  messages.querySelectorAll('button.retry').forEach((b) => b.remove()); // only the latest error can be retried
  lastText = text;
  endKind = 'end';
  if (!(compact && mode === 'chat')) doneKept = false; // sent from View chat: the old card stays for Esc, dulled, until this reply ends
  pet.sendMessage(chatId, text, retry);
  showStage('send');
  setState('thinking'); // main answers with reply:start/chunk/end
}

// Enter sends, Shift+Enter inserts a newline.
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (state !== 'thinking') form.requestSubmit(); // Enter must not act as Stop
  }
});

// The main process turns close into hide-to-tray.
document.getElementById('close')!.addEventListener('click', () => window.close());

// Sent by main on reply:error; link opens in the browser (via will-navigate), retry resends the last message.
type ReplyError = { message: string; link?: string; retry?: boolean };

type ChatSummary = { id: string; title: string; updatedAt: number; preview?: string };
type SavedTool = { name: string; input?: unknown; at: number; isError: boolean };
type Message = { role: 'user' | 'claude'; text: string; at: number; tools?: SavedTool[] };
type ToolEvent = { tool: { id: string; name: string; input: unknown } } | { toolDone: { id: string; isError: boolean } };
type Card = { id: string; toolName: string; input: unknown; index: number; total: number };

// Provided by the preload script.
declare const pet: {
  onNewChat(cb: () => void): void;
  onOpenChat(cb: (id: string) => void): void;
  onFocusInput(cb: () => void): void;
  sendMessage(chatId: string, text: string, retry: boolean): void;
  listChats(query?: string): Promise<ChatSummary[]>;
  openChat(id: string): void;
  loadChat(id: string): Promise<Message[]>;
  renameChat(id: string, title: string): void;
  deleteChat(id: string): void;
  onChatDeleted(cb: (id: string) => void): void;
  stopReply(): void;
  newChat(): void;
  copyText(text: string): void;
  onReplyStart(cb: () => void): void;
  onReplyChunk(cb: (text: string) => void): void;
  onReplyStage(cb: (stage: 'started' | 'thinking') => void): void;
  onReplyTool(cb: (event: ToolEvent) => void): void;
  onReplyEnd(cb: () => void): void;
  onApproval(cb: (card: Card | null) => void): void;
  answerApproval(id: string, answer: 'once' | 'chat' | 'deny'): void;
  onReplyError(cb: (error: ReplyError) => void): void;
  isCompact(): Promise<boolean>;
  fitBox(mode: Mode, height: number): void;
  setMouseInside(inside: boolean): void;
  dragBox(phase: 'start' | 'move' | 'end'): void;
  onCompose(cb: () => void): void;
  onReply(cb: () => void): void;
  onCollapse(cb: (instant: boolean) => void): void;
  onRestore(cb: () => void): void;
  onAlert(cb: (a: unknown) => void): void;
  onAlertOpen(cb: () => void): void;
  dismissAlert(): void;
  onToolsState(cb: (state: ToolsState) => void): void;
  setToolOn(key: string, on: boolean): void;
};
type ToolsState = { count: number; items: { key: string; label: string; on: boolean; mark: string }[] };

// One listener for every Copy button, including ones created by later renders.
function onMessageClick(e: Event): void {
  const target = e.target as HTMLElement;
  if (target.closest('button.retry')) {
    if (compact && mode === 'finished') setMode('working'); // Retry on the card: back to the stage pill, like any send
    send(lastText, true); // no new user bubble, and no second copy in the store: the message is already there
    return;
  }
  const code = codeToCopy(target);
  if (code === null) return;
  pet.copyText(code);
  const button = target;
  button.textContent = 'Copied';
  setTimeout(() => (button.textContent = 'Copy'), 1500);
}
messages.addEventListener('click', onMessageClick);

// The reply bubble grows as chunks arrive.
let reply: HTMLElement | null = null;
const partText = new WeakMap<HTMLElement, string>(); // the Markdown source of each text part
const toolOf = new WeakMap<HTMLElement, { name: string; input?: unknown }>(); // what each tool line shows
const toolLines = new Map<string, HTMLElement>(); // the running reply's tool lines, by tool id
let pending = ''; // chunks wait here so the DOM is written once per frame
let frame = 0;
// Decide before growing: follow the reply only if the reader is at the bottom.
function growing(change: () => void): void {
  const stick = shouldStick(messages.scrollTop, messages.clientHeight, messages.scrollHeight);
  change();
  if (stick) messages.scrollTop = messages.scrollHeight;
}
function flush(): void {
  cancelAnimationFrame(frame);
  frame = 0;
  if (!pending) return;
  growing(() => {
    reply ||= addReply(); // created on the first word or tool, so no empty bubble while waiting
    appendText(reply, pending);
  });
  pending = '';
}
// A reply bubble: text parts and tool lines in the order they came.
function addReply(at?: number): HTMLElement {
  return addMessage('', 'claude', false, at);
}
// Text after a tool line starts a new part, so the line stays where the tool ran.
function appendText(el: HTMLElement, text: string): void {
  let part = el.lastElementChild as HTMLElement | null;
  if (!part?.classList.contains('part')) {
    part = document.createElement('div');
    part.className = 'part';
    el.append(part);
  }
  const raw = (partText.get(part) ?? '') + text;
  partText.set(part, raw);
  // shortcut: re-parses the whole part each frame, quadratic for very long replies; stream-parse if that shows up
  part.innerHTML = renderMarkdown(raw, purify);
  addCopyButtons(part);
}
function addToolLine(el: HTMLElement): HTMLElement {
  const line = document.createElement('div');
  el.append(line);
  return line;
}
// The label holds Claude's tool input: textContent only, never HTML.
function showTool(line: HTMLElement, status: 'running' | 'done' | 'failed', tool: { name: string; input?: unknown } = toolOf.get(line)!): void {
  const label = toolLabel(tool.name, tool.input);
  toolOf.set(line, tool);
  line.className = `tool ${status}`;
  line.textContent = status === 'running' ? label.running : status === 'done' ? `✓ ${label.done}` : `✕ ${label.failed}`;
}
// Tools still running when the reply ends were cut off (Stop, an error).
function endTools(): void {
  for (const line of toolLines.values()) if (line.classList.contains('running')) showTool(line, 'failed');
  toolLines.clear();
}
function dropReply(): void {
  cancelAnimationFrame(frame);
  frame = 0;
  pending = '';
  reply = null;
  toolLines.clear();
}
pet.onReplyStart(() => setState('thinking'));
pet.onReplyChunk((text) => {
  pending += text;
  showStage('text');
  if (state === 'thinking') armSlow();
  frame ||= requestAnimationFrame(flush);
});
// A start shows the line at once; the same id again fills in its label, and a done event finishes it.
pet.onReplyStage((s) => showStage(s));
pet.onReplyTool((ev) => {
  flush(); // the text so far goes above the line
  if ('tool' in ev) {
    runningTools.start(ev.tool.id);
    showStage({ tool: toolLabel(ev.tool.name, ev.tool.input).pill }); // an input update re-labels the same tool
  } else if (runningTools.done(ev.toolDone.id)) showStage('toolDone');
  if (state === 'thinking') armSlow();
  growing(() => {
    if ('tool' in ev) {
      const { id, name, input } = ev.tool;
      reply ||= addReply();
      const line = toolLines.get(id) ?? addToolLine(reply);
      toolLines.set(id, line);
      if (!line.className || line.classList.contains('running')) showTool(line, 'running', { name, input });
    } else {
      const line = toolLines.get(ev.toolDone.id);
      if (line) showTool(line, ev.toolDone.isError ? 'failed' : 'done');
    }
  });
});
pet.onReplyEnd(() => {
  flush();
  endTools();
  replyEl = reply;
  reply = null;
  ending = true;
  showStage('end');
  setState('idle');
  finishEnding(); // at once when the pill already shows nothing (after Stop); otherwise when the clock shows null
});
pet.onReplyError((error) => {
  flush();
  endTools();
  reply = null;
  const el = addMessage(error.message, 'claude');
  replyEl = el;
  if (error.link) {
    const a = document.createElement('a');
    a.href = error.link;
    a.textContent = error.link;
    el.append(' ', a);
  }
  if (error.retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'retry';
    button.textContent = 'Retry';
    el.append(' ', button);
  }
  endKind = 'error';
  ending = true;
  showStage('error');
  setState('error');
  finishEnding();
});

// The reply ended or failed while the stage pill showed: the pill morphs into the Finished card, or into the Reply input
// when there is nothing to show (Stop before any text).
let doneKept = false; // the card stays reopenable (hotkey, hide/show) until a new chat starts or the next send
let replyEl: HTMLElement | null = null; // the bubble of the reply that just ended (or its error), shown on the card
const doneBody = document.getElementById('card-body')!;
const doneStatus_ = document.getElementById('card-status')!;
const doneTime_ = document.getElementById('card-time')!;
// The alert bell after All chats: main decides which alert shows (a reply that ended unseen, an approval, an outside session).
type AlertView = { kind: 'needs-you' | 'error' | 'ready'; source: 'approval' | 'reply' | 'outside'; label: string; n: number };
const alertBell = document.getElementById('alert-bell')!;
let shownAlert: AlertView | null = null;
let rung = 0; // the last alert that rang, so each new one rings once
function ringBell(): void {
  if (!shownAlert || shownAlert.kind !== 'needs-you' || shownAlert.n === rung || mode !== 'collapsed' || reducedMotion()) return;
  rung = shownAlert.n;
  alertBell.removeAttribute('data-ring');
  void alertBell.offsetWidth; // restart the animation
  alertBell.setAttribute('data-ring', '');
}
alertBell.addEventListener('animationend', () => alertBell.removeAttribute('data-ring'));
function showAlert(a: unknown): void {
  const o = a as Partial<AlertView> | null;
  const ok =
    !!o && typeof o === 'object' &&
    (o.kind === 'needs-you' || o.kind === 'error' || o.kind === 'ready') &&
    (o.source === 'approval' || o.source === 'reply' || o.source === 'outside') &&
    typeof o.label === 'string' && typeof o.n === 'number';
  shownAlert = ok ? { kind: o.kind!, source: o.source!, label: o.label!.slice(0, 120), n: o.n! } : null;
  alertBell.hidden = !shownAlert;
  if (!shownAlert) {
    delete document.body.dataset.alert;
    alertBell.removeAttribute('data-ring');
    alertBell.replaceChildren();
    return;
  }
  alertBell.dataset.kind = shownAlert.kind;
  alertBell.setAttribute('aria-label', shownAlert.label);
  alertBell.title = shownAlert.label;
  alertBell.replaceChildren(iconSvg(shownAlert.kind === 'needs-you' ? 'bell-ring' : shownAlert.kind === 'ready' ? 'bell-dot' : 'triangle-alert', document));
  document.body.dataset.alert = '';
  ringBell();
}
function openAlert(): void {
  if (!shownAlert) return;
  // The full box has no modes: showing the window (main already did) is enough, and setMode would apply compact styling.
  if (!compact && shownAlert.source !== 'outside') return;
  if (shownAlert.source === 'approval') expand('chat');
  else if (shownAlert.source === 'reply') {
    if (ending && !doneKept && replyEl?.isConnected) fillDone(replyEl); // the bell can beat the stage pill's last 600ms: build the card now
    doneKept ? setMode('finished') : openList();
  }
  else pet.dismissAlert();
}
function fillDone(el: HTMLElement): void {
  const copy = el.cloneNode(true) as HTMLElement; // the rendered Markdown, tool lines and Copy buttons come along
  copy.removeAttribute('title');
  copy.classList.remove('msg');
  doneBody.replaceChildren(copy);
  const status = doneStatus(endKind);
  doneStatus_.textContent = status.text;
  doneStatus_.dataset.tone = status.tone;
  doneTime_.textContent = doneTime(Date.now());
  fitted = ''; // the header text changed the card's height
  doneKept = true;
  doneBody.scrollTop = 0;
  if (mode === 'finished') fit();
}
function showDone(el: HTMLElement): void {
  fillDone(el);
  setMode('finished');
  doneBody.scrollTop = 0;
  fit();
}
function endWorking(): void {
  if (!compact) return;
  const shown = !!replyEl?.isConnected && !!(replyEl.textContent?.trim() || replyEl.querySelector('.tool'));
  if (mode === 'working') {
    if (shown) showDone(replyEl!);
    else openReply(); // nothing to show: the input opens in the same chat
  } else if (shown && (mode === 'chat' || mode === 'finished' || mode === 'collapsed' || mode === 'chats')) {
    fillDone(replyEl!);
    // a reply sent from View chat ended there (or behind Esc): the card Esc shows now has the new reply, and Reply is on again
  }
}
doneBody.addEventListener('click', onMessageClick); // Copy and Retry work on the card too
document.getElementById('card-view')!.addEventListener('click', () => expand('chat'));

// The approval card: a tool call waiting for an answer. Main sends the card to show (null for none) and checks every answer.
// The tool name and input come from Claude: textContent only, never HTML.
const approval = document.getElementById('approval')!;
const approvalTitle = document.getElementById('approval-title')!;
const approvalCount = document.getElementById('approval-count')!;
const approvalDetails = document.getElementById('approval-details')!;
const approvalInput = document.getElementById('approval-input')!;
const allowOnce = approval.querySelector<HTMLButtonElement>('[data-answer="once"]')!;
const allowChat = approval.querySelector<HTMLButtonElement>('[data-answer="chat"]')!;
let card: Card | null = null;
let approvalFrom: Mode | null = null; // the mode the box was in before an approval opened the chat box
const MAX_DETAILS = 4000;
function inputText(input: unknown): string {
  const text = JSON.stringify(input, null, 2) ?? String(input);
  return text.length > MAX_DETAILS ? `${text.slice(0, MAX_DETAILS)}…` : text;
}
function showDetails(open: boolean): void {
  approvalInput.hidden = !open;
  approvalDetails.setAttribute('aria-expanded', String(open));
}
pet.onApproval((c) => {
  const fresh = c?.id !== card?.id;
  card = c;
  approval.hidden = !c;
  if (c) {
    const label = toolLabel(c.toolName, c.input);
    approvalTitle.textContent = `Claude wants to ${label.ask}`;
    // An MCP tool's "for this chat" covers its whole server or connector, so the button names it.
    allowChat.textContent = label.server ? `Allow ${label.server} for this chat` : 'Allow for this chat';
    approvalCount.textContent = c.total > 1 ? `${c.index} of ${c.total}` : '';
    if (fresh) {
      approvalInput.textContent = inputText(c.input);
      showDetails(false);
    }
    if (compact && mode !== 'chat') {
      approvalFrom = mode;
      setMode('chat'); // the compact box grows to hold the card
    }
    if (fresh) allowOnce.focus();
  } else {
    if (approval.contains(document.activeElement)) input.focus();
    // The last card was answered and the reply runs on: back to the stage pill, so it ends on the Finished card.
    if (compact && mode === 'chat' && approvalFrom === 'working' && state === 'thinking') setMode('working');
    approvalFrom = null;
  }
  refit();
});
function answer(a: 'once' | 'chat' | 'deny'): void {
  if (card) pet.answerApproval(card.id, a); // main answers with the next card, or null
}
approval.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === approvalDetails) return showDetails(approvalDetails.getAttribute('aria-expanded') !== 'true');
  const a = t.closest<HTMLElement>('[data-answer]')?.dataset.answer;
  if (a === 'once' || a === 'chat' || a === 'deny') answer(a);
});
// Enter = Allow once (a focused button keeps its own Enter), Esc = Deny and does not also collapse the box.
approval.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    answer('deny');
  } else if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) {
    e.preventDefault();
    answer('once');
  }
});

// The chat list takes the place of the conversation while it is open.
const chatsButton = document.getElementById('chats-button')!;
const chatsPanel = document.getElementById('chats')!;
const chatList = document.getElementById('chat-list')!;
const search = document.getElementById('search') as HTMLInputElement;
async function showList(open: boolean): Promise<void> {
  if (open && !toolsPanel.hidden) toolsOpen(false); // one panel at a time
  chatsPanel.hidden = !open;
  messages.hidden = thinking.hidden = open;
  // Only the pill morphs into the list; from + or View chat the bar goes at once, as before (mode is still the old one here).
  bar.hidden = open && !(compact && mode === 'collapsed');
  chatsButton.setAttribute('aria-expanded', String(open));
  if (!open) return input.focus();
  search.value = '';
  search.focus();
  await renderList();
}
let listed = 0; // only the latest search may draw, even if an older one answers last
async function renderList(): Promise<void> {
  const ask = ++listed;
  const found = await pet.listChats(search.value);
  if (ask !== listed) return;
  const now = Date.now();
  const row = (c: ChatSummary): HTMLElement => {
    const li = document.createElement('li');
    li.dataset.id = c.id;
    li.dataset.title = c.title;
    if (compact && c.id === chatId) {
      li.classList.add('current');
      li.setAttribute('aria-current', 'true');
    }
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'open';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = c.title; // titles come from user text: never innerHTML
    open.append(title);
    if (compact && c.preview) {
      const preview = document.createElement('span');
      preview.className = 'preview';
      preview.textContent = c.preview; // a slice of Claude's reply, as text
      open.append(preview);
    }
    const time = document.createElement('time');
    time.dateTime = new Date(c.updatedAt).toISOString();
    time.textContent = compact ? rowTime(c.updatedAt, now) : new Date(c.updatedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
    if (!compact) open.append(time); // the full box keeps the time inside the row's button, as before
    li.append(open, ...(compact ? [time] : [button('rename', '✎', 'Rename')]), button('delete', '🗑', 'Delete')); // the compact list has no Rename: a click on the row opens it
    return li;
  };
  const rows: HTMLElement[] = [];
  if (!compact) rows.push(...found.map(row));
  else {
    // Compact: Today / Yesterday / Earlier, or one Results group while searching.
    const groups = search.value.trim() ? (found.length ? [{ label: 'Results', chats: found }] : []) : groupChats(found, now);
    for (const g of groups) {
      const head = document.createElement('li');
      head.className = 'group';
      head.textContent = g.label;
      rows.push(head, ...g.chats.map(row));
    }
  }
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = search.value.trim() ? 'No matching chats.' : 'No chats yet.';
    if (compact && !search.value.trim()) {
      const start = button('start', 'Start a chat');
      start.removeAttribute('aria-label');
      li.append(start);
    }
    rows.push(li);
  }
  chatList.replaceChildren(...rows);
  refit(); // the list's height sets the window's
}
let searchTimer = 0;
search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => void renderList(), 150); // one search per pause in typing, not per key
});
function button(className: string, text: string, label = text): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.setAttribute('aria-label', label);
  return b;
}
// Rename and delete swap the row's content in place; any re-render puts the normal row back.
// Opening goes through main, the same path as the tray's Recent chats.
chatList.addEventListener('click', (e) => {
  let action = (e.target as HTMLElement).closest('button')?.className;
  const li = (e.target as HTMLElement).closest('li');
  // Compact list: a click anywhere on a row opens it, except on a button or inside the delete confirm.
  if (!action && compact && li?.dataset.id && !li.querySelector('.yes')) action = 'open';
  if (action === 'start') return compose(); // the empty list's Start a chat
  const id = li?.dataset.id;
  if (!li || !id) return;
  if (action === 'open' && id === chatId && state === 'thinking') {
    void showList(false); // the chat whose reply is streaming: reopening it through main would stop that reply
    return expand('chat');
  }
  if (action === 'open') pet.openChat(id);
  else if (action === 'rename') {
    const field = document.createElement('input');
    field.className = 'rename-field';
    field.value = li.dataset.title ?? '';
    field.setAttribute('aria-label', 'New title');
    li.replaceChildren(field);
    field.select();
  } else if (action === 'delete') {
    const ask = document.createElement('span');
    ask.textContent = 'Delete this chat?';
    const no = button('no', 'No');
    li.replaceChildren(ask, button('yes', 'Yes'), no);
    no.focus(); // the safe answer is the default
  } else if (action === 'yes') pet.deleteChat(id); // main answers with chat:deleted
  else if (action === 'no') void renderList();
});
chatList.addEventListener('keydown', (e) => {
  const field = e.target as HTMLInputElement;
  if (!field.classList.contains('rename-field')) return;
  if (e.key === 'Enter') pet.renameChat(field.closest('li')!.dataset.id!, field.value);
  if (e.key !== 'Enter' && e.key !== 'Escape') return;
  e.stopPropagation(); // Esc cancels the rename, not the whole list
  void renderList();
});
chatsButton.addEventListener('click', () => void showList(chatsButton.getAttribute('aria-expanded') !== 'true'));
chatsPanel.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation(); // Esc handles the list only; the document's handler must not also collapse
  if (compact) listEscape();
  else void showList(false);
});
// Esc in the compact list: the search first, then the pill.
function listEscape(): void {
  if (!search.value) return collapse();
  search.value = '';
  search.focus();
  void renderList();
}
document.getElementById('list-new')!.addEventListener('click', compose);

// The tools indicator: the count of tools and connectors that are on, and a panel listing them with an On checkbox each.
// Main sends the state and checks every change; the box can only switch a listed item on or off. Text only, no HTML.
const toolsButtons = [document.getElementById('tools-button')!];
const toolsPanel = document.getElementById('tools')!;
const toolsList = document.getElementById('tools-list')!;
let toolsFrom: Mode = 'collapsed';
let toolsOpener: HTMLElement = toolsButtons[0];
function toolsOpen(open: boolean): void {
  toolsPanel.hidden = !open;
  for (const b of toolsButtons) b.setAttribute('aria-expanded', String(open));
  refit();
}
function renderTools(state: ToolsState): void {
  const label = `${state.count} tools and connectors on`;
  for (const b of toolsButtons) {
    b.textContent = String(state.count);
    b.setAttribute('aria-label', label);
    b.hidden = state.count === 0;
  }
  if (state.count === 0 && !toolsPanel.hidden) closeTools(); // nothing left to show
  const focused = (document.activeElement as HTMLInputElement | null)?.dataset?.key;
  toolsList.replaceChildren(
    ...state.items.map((item) => {
      const li = document.createElement('li');
      const row = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = item.on;
      box.dataset.key = item.key;
      const text = document.createElement('span');
      text.textContent = item.mark ? `${item.mark} ${item.label}` : item.label;
      row.append(box, text);
      li.append(row);
      if (item.key === focused) queueMicrotask(() => box.focus());
      return li;
    }),
  );
}
function closeTools(): void {
  toolsOpen(false);
  if (compact && mode !== 'collapsed') setMode(toolsFrom);
  const back = toolsOpener.hidden || toolsOpener.offsetParent === null ? input : toolsOpener;
  back.focus();
}
function toggleTools(opener: HTMLElement): void {
  if (!toolsPanel.hidden) return closeTools();
  toolsOpener = opener;
  if (!chatsPanel.hidden) void showList(false);
  toolsFrom = mode === 'chats' ? 'collapsed' : mode; // the list was just closed above
  toolsOpen(true);
  if (compact) setMode('chat'); // the box grows to hold the panel
  toolsList.querySelector<HTMLInputElement>('input')?.focus();
}
toolsButtons.forEach((b) => b.addEventListener('click', () => toggleTools(b)));
toolsList.addEventListener('change', (e) => {
  const box = e.target as HTMLInputElement;
  if (box.dataset.key) pet.setToolOn(box.dataset.key, box.checked); // main answers with the new state
});
toolsPanel.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation(); // Esc closes the panel only, it does not also collapse the compact box
  closeTools();
});
pet.onToolsState(renderTools);

// A saved reply: its text cut at each tool's offset, so the lines come back where they ran.
function showReply(m: Message): void {
  const el = addReply(m.at);
  let pos = 0;
  for (const t of m.tools ?? []) {
    const at = Math.max(pos, Math.min(t.at, m.text.length));
    if (at > pos) appendText(el, m.text.slice(pos, at));
    pos = at;
    showTool(addToolLine(el), t.isError ? 'failed' : 'done', t);
  }
  if (pos < m.text.length) appendText(el, m.text.slice(pos));
}
function resetChat(id: string, history: Message[] = []): void {
  replying = false;
  chatId = id;
  doneKept = false;
  dropReply(); // a reply cut off by New chat must not write into the new chat
  setState('idle');
  void showList(false);
  messages.replaceChildren();
  for (const m of history) {
    if (m.role === 'user') addMessage(m.text, 'user', false, m.at);
    else showReply(m);
  }
  if (!history.length && !compact) addMessage("Hi, I'm Promptling.", 'claude'); // the compact box would only grow for it
  messages.scrollTop = messages.scrollHeight;
  input.value = '';
  input.focus();
}
pet.onNewChat(() => {
  resetChat(crypto.randomUUID());
  if (compact) compose(); // the tray's New chat
});
pet.onOpenChat(async (id) => {
  resetChat(id, await pet.loadChat(id));
  if (compact) expand('chat'); // after the history is drawn, so the box fits it at once
});
// The hotkey or tray opened the box: straight to a waiting card, else the input.
pet.onFocusInput(() => {
  if (!card) return input.focus();
  if (compact && mode !== 'chat') setMode('chat');
  allowOnce.focus();
});
pet.onChatDeleted((id) => {
  if (id === chatId) {
    resetChat(crypto.randomUUID());
    if (!compact) return;
    if (mode === 'chats') openList(); // deleted from the list: the list stays, without it
    else compose(); // not an empty chat box
  } else if (!chatsPanel.hidden) void renderList();
});

// Compact mode (ui.compact): the box is a bar in a transparent window that main sizes for the mode.
// The window lets clicks through, except while the mouse is over the drawn part.
type Mode = 'collapsed' | 'compose' | 'working' | 'finished' | 'chat' | 'chats';
let compact = false;
let mode: Mode = 'collapsed';
let replying = false; // the compose input is a reply in the current chat, not a new chat
const placeholder = (m: Mode) => (m === 'compose' ? (replying ? 'Reply…' : 'Ask Promptling…') : m === 'chat' ? 'Reply…' : '');
// The tallest drawn part per mode; main clamps the same. Keep in step with MODE_MAX in src/main/bounds.ts.
const MODE_MAX: Record<string, number> = { finished: 220, chat: 400, chats: 400 };
const CARD_MAX = MODE_MAX.finished;
const CHAT_MAX = MODE_MAX.chat;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let leaving = 0; // a pending chat → collapsed fade-out; any mode change cancels it
let holdFit = 0; // while the card shrinks into the pill, the window keeps its size until the bar's height has finished
function setMode(m: Mode): void {
  const shrinkFromCard = mode === 'finished' && (m === 'collapsed' || m === 'compose') && !reducedMotion();
  leaving++;
  holdFit++;
  document.body.classList.remove('leaving');
  document.body.style.setProperty('--morph', `${morphMs(mode, m)}ms`);
  if (pillToList(mode, m)) document.body.dataset.morph = 'list';
  else delete document.body.dataset.morph;
  mode = m;
  document.body.dataset.mode = m;
  input.placeholder = placeholder(m);
  if (m === 'chat') refreshTitle();
  if (m === 'collapsed' || m === 'working' || m === 'finished') input.blur(); // keys must not type into the hidden input
  if (shrinkFromCard) {
    // The bar is the card here: shrinking the window first would cut off its top while it morphs back.
    const ask = holdFit;
    const release = () => {
      bar.removeEventListener('transitionend', onEnd);
      clearTimeout(timer);
      if (ask !== holdFit) return;
      holdFit = 0;
      fit();
    };
    const onEnd = (e: TransitionEvent) => e.target === bar && e.propertyName === 'height' && release();
    const timer = setTimeout(release, 600); // no height transition to wait for (already that size)
    bar.addEventListener('transitionend', onEnd);
  } else holdFit = 0;
  fit();
  checkInside();
  if (m === 'collapsed') ringBell(); // an alert that came while the box was open rings when the pill is back
}
// Chat mode: the box is as tall as its messages, up to CHAT_MAX (then #messages scrolls). Measured from the
// bottom of the last message, not scrollHeight, which never drops below the box's current height.
const chatHead = document.getElementById('chat-head')!;
const chatTitle = document.getElementById('chat-title')!;
// The header's title: the chat's saved title (it may have been renamed), else the first message cut like main does.
function refreshTitle(): void {
  const first = (messages.querySelector('.msg.user')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  chatTitle.textContent = first.length > 40 ? first.slice(0, 39) + '…' : first || 'New chat';
  const id = chatId;
  void pet.listChats().then((all) => {
    const saved = all.find((c) => c.id === id)?.title;
    if (saved && id === chatId) chatTitle.textContent = saved;
  });
}
function chatHeight(): number {
  const last = messages.lastElementChild as HTMLElement | null; // offsetTop counts from #messages (position: relative)
  const content = last ? last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(messages).paddingBottom) : 0;
  return chatHead.offsetHeight + content + approval.offsetHeight + thinking.offsetHeight + chatStage.offsetHeight + form.offsetHeight; // the form, not the bar: the bar may still be morphing
}
// The All chats list: its header, search and rows, up to MODE_MAX.chats (then #chat-list scrolls). Measured from the last row.
function listHeight(): number {
  const last = chatList.lastElementChild as HTMLElement | null; // offsetTop counts from #chat-list (position: relative)
  return Math.min(chatList.offsetTop + (last ? last.offsetTop + last.offsetHeight : 0) + 8, MODE_MAX.chats);
}
// Finished mode: the card is its header, reply and actions, up to CARD_MAX; the reply scrolls inside the rest.
function cardHeight(): number {
  const fixed = document.getElementById('card')!.offsetHeight - doneBody.offsetHeight; // head, actions, paddings, gaps
  const h = Math.min(fixed + doneBody.scrollHeight, CARD_MAX);
  document.body.style.setProperty('--card-h', `${h}px`);
  document.body.style.setProperty('--card-body-max', `${Math.max(h - fixed, 0)}px`);
  return h;
}
let fitted = ''; // the last size sent, so a streamed reply resizes the window only when its height changes
function fit(): void {
  if (!compact || holdFit) return;
  const height = mode === 'finished' ? cardHeight() : mode === 'chats' ? listHeight() : mode !== 'chat' ? 0 : chatsPanel.hidden && toolsPanel.hidden ? chatHeight() : CHAT_MAX;
  if (`${mode} ${height}` === fitted) return;
  fitted = `${mode} ${height}`;
  pet.fitBox(mode, height);
}
let fitFrame = 0;
const refit = () => (fitFrame ||= requestAnimationFrame(() => ((fitFrame = 0), fit())));
const watch = { childList: true, subtree: true, characterData: true };
new MutationObserver(refit).observe(messages, watch); // messages, streamed text, Retry and copy buttons
new MutationObserver(refit).observe(thinking, watch);
// Leave the chat box or the card, to the pill or the input bar. The contents fade out first, then the window shrinks and the bar morphs.
function leave(to: 'collapsed' | 'compose' | 'finished' = 'collapsed'): void {
  if (!chatsPanel.hidden) void showList(false);
  if (!toolsPanel.hidden) toolsOpen(false);
  if ((mode !== 'chat' && mode !== 'finished') || reducedMotion()) return setMode(to);
  document.body.classList.add('leaving');
  const ask = ++leaving;
  setTimeout(() => ask === leaving && setMode(to), 150);
}
const collapse = () => leave('collapsed');
// The pill stretches into the input bar; focus moves in once it has (at once if it already has, or with reduced motion).
function expand(m: 'compose' | 'chat'): void {
  setMode(m);
  if (m === 'chat') {
    messages.scrollTop = messages.scrollHeight; // View chat opens at the newest message, again once the window has grown
    requestAnimationFrame(() => requestAnimationFrame(() => mode === 'chat' && (messages.scrollTop = messages.scrollHeight)));
  }
  if (bar.offsetWidth === form.offsetWidth || reducedMotion()) return input.focus();
  bar.addEventListener('transitionend', function done(e) {
    if (e.propertyName !== 'width') return;
    bar.removeEventListener('transitionend', done);
    if (mode !== 'collapsed') input.focus();
  });
}
// Reply on the card: the same chat, so no resetChat; the input opens once the bar has morphed.
function openReply(): void {
  if (replyButton.disabled) return; // a reply is running: Reply is dulled until it ends
  replying = true;
  leave('compose');
  if (reducedMotion() || (mode === 'compose' && bar.offsetWidth === form.offsetWidth)) return input.focus(); // no size change, so no transitionend
  bar.addEventListener('transitionend', function done(e) {
    if (e.target !== bar || (e.propertyName !== 'width' && e.propertyName !== 'height')) return; // card -> input only changes height
    bar.removeEventListener('transitionend', done);
    if (mode === 'compose') input.focus();
  });
}
replyButton.addEventListener('click', openReply);
// Esc, Collapse and a click outside: the newest card if the chat has one (dulled while a reply streams), else the pill.
const leaveChat = () => (doneKept ? leave('finished') : collapse());
document.getElementById('head-collapse')!.addEventListener('click', leaveChat);
// A new chat ends the running reply (it is saved so far), as the tray's New chat does, so Enter can send.
function compose(): void {
  if (!chatsPanel.hidden) void showList(false); // from the list's New chat or Start a chat
  if (state === 'thinking') pet.stopReply();
  doneKept = false; // a new chat drops the old card: the hotkey on the pill now opens compose
  replying = false;
  pet.newChat();
  expand('compose');
}
// From main: a click outside the box (animated, like Esc). The chat, its messages and any unsent text stay.
pet.onCollapse((instant) => {
  if (!instant && mode === 'working') return; // the pill stays until the reply ends or Stop
  if (!instant && card) return; // a click elsewhere must not hide a card Claude is waiting on; Esc denies it
  if (!instant && mode === 'chat') return leaveChat();
  collapse();
});
// From main: the box was hidden. Working: stay on the pill, the reply keeps running (if it ends while hidden,
// onReplyEnd has already moved to the card or the Reply input, so that is what shows). A kept card stays; any other mode collapses at once.
pet.onRestore(() => {
  if (mode === 'working') return;
  if (mode === 'finished' && doneKept) {
    leaving++; // cancel a pending fade-out: hiding is not a click outside
    document.body.classList.remove('leaving');
    return;
  }
  if (mode === 'chat' && chatsPanel.hidden && toolsPanel.hidden) {
    leaving++; // View chat stays as it was: hiding is not a click outside
    document.body.classList.remove('leaving');
    return;
  }
  document.body.classList.add('instant');
  if (mode === 'compose' && replying && doneKept) {
    setMode('finished'); // hide/show from Reply opens the card, typed text kept
    void bar.offsetWidth;
    document.body.classList.remove('instant');
    return;
  }
  if (!chatsPanel.hidden) void showList(false);
  if (!toolsPanel.hidden) toolsOpen(false);
  setMode('collapsed');
  void bar.offsetWidth; // apply the collapsed size before transitions come back
  document.body.classList.remove('instant');
});
document.getElementById('new-chat')!.addEventListener('click', compose);
pet.onReply(() => {
  if (mode === 'finished' && !replyButton.disabled) openReply(); // the hotkey, pressed on the focused Finished card
});
pet.onCompose(() => (doneKept ? setMode('finished') : compose())); // the hotkey, pressed again on the collapsed bar: the kept card, else a new chat
// The All chats list is its own mode; Esc there clears the search, then collapses.
function openList(): void {
  void showList(true);
  setMode('chats'); // after the list is unhidden, so the box grows to hold it
  search.focus(); // again: the list was not displayed yet when showList focused it
}
document.getElementById('plus')!.addEventListener('click', openList);
document.getElementById('head-chats')!.addEventListener('click', openList); // the way to the list from View chat
// The pill's All chats button always opens the list; the bell opens what raised the alert.
document.getElementById('view-chats')!.addEventListener('click', openList);
alertBell.addEventListener('click', openAlert);
pet.onAlert(showAlert);
pet.onAlertOpen(openAlert);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !compact || mode === 'collapsed' || mode === 'working') return;
  if (mode === 'compose' && replying && doneKept) return setMode('finished'); // Esc from Reply: back to the card, typed text kept; a second Esc collapses
  if (mode === 'chat') return leaveChat();
  if (mode === 'chats') return listEscape();
  collapse();
});
let inside = false;
let dragging = false;
let mouse = { x: -1, y: -1 }; // the last (forwarded) mouse position; off the page once it left the window
// Re-checked on every move and mode change, so the click-through state can't go stale.
function checkInside(): void {
  if (!compact) return;
  const now = dragging || !!document.elementFromPoint(mouse.x, mouse.y)?.closest(mode === 'chat' || mode === 'chats' ? '#box' : '#bar');
  if (now !== inside) pet.setMouseInside((inside = now));
}
document.addEventListener('mousemove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  checkInside();
});
document.documentElement.addEventListener('mouseleave', () => {
  mouse = { x: -1, y: -1 };
  checkInside();
});
// The drawn part (the bar, and in chat mode the whole box) drags the window from anywhere but its controls, the
// message text (kept selectable) and a scrollbar; main moves the window to follow the cursor.
const boxEl = document.getElementById('box')!;
boxEl.addEventListener('pointerdown', (e) => {
  const t = e.target as HTMLElement;
  if (!compact || e.button !== 0 || !t.closest(mode === 'chat' || mode === 'chats' ? '#box' : '#bar')) return;
  if (t.closest('button, textarea, input, a, .msg, #chat-list') || (t.scrollHeight > t.clientHeight && e.offsetX > t.clientWidth)) return;
  boxEl.setPointerCapture(e.pointerId);
  dragging = true;
  pet.dragBox('start');
});
document.addEventListener('selectstart', (e) => dragging && e.preventDefault()); // a drag across the messages selects nothing
boxEl.addEventListener('pointermove', () => {
  if (dragging) pet.dragBox('move');
});
function endDrag(): void {
  if (!dragging) return;
  dragging = false;
  pet.dragBox('end');
  checkInside();
}
boxEl.addEventListener('pointerup', endDrag);
boxEl.addEventListener('lostpointercapture', endDrag);

compact = await pet.isCompact();
if (compact) setMode('collapsed');
resetChat(chatId);
