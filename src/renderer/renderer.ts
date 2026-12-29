import DOMPurify from './vendor/purify.es.mjs';
import { addCopyButtons, codeToCopy } from './codeBlocks.js';
import { renderMarkdown } from './markdown.js';
import { shouldStick } from './scroll.js';
import { nextStage, stageWidth, createToolCount, createStageClock, type StageEvent } from './stage.js';
import { toolLabel } from './toolLabel.js';
import { doneStatus, doneTime, type Ending } from './card.js';
import { groupChats, rowTime } from './groups.js';
import { ago, recentChats } from './recent.js';
import { morphMs, pillToList, surfaceTop, drawnRect, union, slide, type Layout, type Rect } from './morph.js';
import { STARTERS } from './suggestions.js';
import { iconSvg, type IconName } from './icons.js';
import { pageRows, backTo, awaited, type MenuState, type Page, type Row } from './plusMenu.js';
import { parseAlert, stripAction, ALERT_ICON, PILL_TEXT, type AlertView } from './alertView.js';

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
let stageW = 160; // the stage pill's width, as --stage-w (the CSS default is 160px)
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
    if (s) {
      const from = compact && mode === 'working' ? currentRect() : undefined; // the pill's rect before it resizes
      stageW = stageWidth(measure.offsetWidth);
      document.body.style.setProperty('--stage-w', `${stageW}px`);
      if (from && stageW !== from.width) reportShape(from); // the pill follows the label over 200ms
    }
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
}

// User and error text goes in with textContent; Claude's replies are untrusted Markdown, rendered only through renderMarkdown (sanitized).
function addMessage(text: string, who: 'user' | 'claude', scroll = true, at = Date.now()): HTMLElement {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  el.textContent = text;
  el.title = new Date(at).toLocaleTimeString(); // hover shows when it was sent
  messages.querySelector('.empty')?.remove(); // the first message takes the empty chat's place
  messages.appendChild(el);
  if (scroll) messages.scrollTop = messages.scrollHeight;
  return el;
}

// An empty compact chat, the home screen: a title, a hint, the starter prompts, then the recent chats and All chats.
function addEmpty(): void {
  const part = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  };
  const starters = part('div', 'empty-starters');
  for (const text of STARTERS) {
    const b = part('button', 'starter', text);
    b.type = 'button';
    starters.append(b);
  }
  const empty = part('div', 'empty');
  empty.append(part('div', 'empty-title', 'What should we build?'), part('div', 'empty-hint', 'Pick a starter, or type below.'), starters);
  messages.append(empty);
  const id = chatId;
  void pet.listChats().then((all) => {
    if (!empty.isConnected || id !== chatId) return; // a message or another chat took its place meanwhile
    const rows = recentChats(all, id);
    if (!rows.length) return;
    const list = part('div', 'recent-list');
    for (const c of rows) {
      const row = part('button', 'recent');
      row.type = 'button';
      row.dataset.id = c.id;
      const time = part('time', 'recent-time', ago(c.updatedAt, Date.now()));
      time.dateTime = new Date(c.updatedAt).toISOString();
      row.append(part('span', 'recent-title', c.title), time); // titles come from user text: textContent only
      list.append(row);
    }
    const link = part('button', 'all-chats-link', 'All chats →');
    link.type = 'button';
    link.setAttribute('aria-label', 'All chats');
    empty.append(part('div', 'recent-label', 'Recent'), list, link);
  });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state === 'thinking') {
    showStage('stop');
    endKind = 'stop';
    queued = null; // as for the pill's Stop
    pet.stopReply(); // the button reads Stop while a reply is running
    return;
  }
  const text = input.value.trim();
  if (!text) return;
  addMessage(text, 'user');
  input.value = '';
  send(text); // the reply streams where it was sent: in the chat box, under the stage line
  if (compact) {
    input.placeholder = placeholder(mode); // the chat is no longer empty
    refreshTitle(); // a new chat gets its title from this message
  }
});
stopButton.addEventListener('click', () => {
  showStage('stop');
  endKind = 'stop';
  queued = null; // a send still waiting on the stopped reply is never sent; that reply's end ends this one
  pet.stopReply();
}); // the pill's Stop, same path as the form's

// New chat stopped a reply that main is still ending: its late chunks, tools and end belong to the old chat, and main
// drops a message sent before that end, so a send made meanwhile waits for it.
let stale = false;
let queued: { text: string; retry: boolean } | null = null;
function send(text: string, retry = false): void {
  messages.querySelectorAll('button.retry').forEach((b) => b.remove()); // only the latest error can be retried
  lastText = text;
  endKind = 'end';
  doneKept = false; // the old card is for the old reply
  if (stale) queued = { text, retry };
  else pet.sendMessage(chatId, text, retry);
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
  onBoxLayout(cb: (layout: Layout) => void): void;
  setShape(rect: Rect): void;
  setMouseInside(inside: boolean): void;
  dragBox(phase: 'start' | 'move' | 'end'): void;
  onCompose(cb: () => void): void;
  onReply(cb: () => void): void;
  onCollapse(cb: (instant: boolean) => void): void;
  onRestore(cb: () => void): void;
  onAlert(cb: (a: unknown) => void): void;
  onAlertSay(cb: (a: unknown) => void): void;
  onAlertOpen(cb: (source: 'approval' | 'reply') => void): void;
  openAlert(): void;
  dismissAlert(n: number): void;
  onToolsState(cb: (state: ToolsState) => void): void;
  setToolOn(key: string, on: boolean): void;
  setToolApproval(key: string, mode: 'ask' | 'auto' | 'deny'): void;
  toolsAction(id: 'reload' | 'reset-chat'): void;
};
type ToolsState = MenuState & { count: number };

// One listener for every Copy button, including ones created by later renders.
function onMessageClick(e: Event): void {
  const target = e.target as HTMLElement;
  const recent = target.closest<HTMLElement>('button.recent');
  if (recent?.dataset.id) return pet.openChat(recent.dataset.id); // through main, like a row in All chats
  if (target.closest('button.all-chats-link')) return openList();
  const starter = target.closest('button.starter');
  if (starter) {
    input.value = starter.textContent ?? '';
    form.requestSubmit(); // the same path as typing it
    input.focus(); // the clicked button is gone with the empty chat
    return;
  }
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
pet.onReplyStart(() => !stale && setState('thinking'));
// The stopped reply's end: send what waited for it. With nothing waiting (or it was stopped), a send that is
// still showing Stop ends here like any other reply.
function staleEnd(): boolean {
  if (!stale) return false;
  stale = false;
  const q = queued;
  queued = null;
  if (q) pet.sendMessage(chatId, q.text, q.retry);
  return !!q || state !== 'thinking';
}
pet.onReplyChunk((text) => {
  if (stale || state !== 'thinking') return; // a late chunk of a reply that New chat stopped
  pending += text;
  showStage('text');
  if (state === 'thinking') armSlow();
  frame ||= requestAnimationFrame(flush);
});
// A start shows the line at once; the same id again fills in its label, and a done event finishes it.
pet.onReplyStage((s) => !stale && showStage(s));
pet.onReplyTool((ev) => {
  if (stale || state !== 'thinking') return; // as for chunks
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
  if (staleEnd()) return;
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
  if (staleEnd()) return; // the stopped reply failed while it ended: that is the old chat's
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
// The chat bar alert, on the Ask pill and in the chat box's strip: main decides which alert shows (a reply that ended
// unseen, an approval, an outside session).
const askButton = document.getElementById('ask')!;
const askLabel = askButton.querySelector('.ask-label')!;
const askText = askLabel.textContent; // what the pill says without an alert, as index.html has it
const askName = askButton.getAttribute('aria-label')!;
const alertBell = document.getElementById('alert-bell')!;
const strip = document.getElementById('alert-strip')!;
const stripIcon = document.getElementById('strip-icon')!;
const stripText = document.getElementById('strip-text')!;
const stripButton = document.getElementById('strip-action')!;
let shownAlert: AlertView | null = null;
let heard = 0; // the raise counter of the last alert a screen reader was told about
let announced = '';
// Once per alert, however often main re-routes it.
function say(label: string, n: number): void {
  if (n === heard) return;
  heard = n;
  live.textContent = announced = label;
}
function showAlert(a: unknown): void {
  shownAlert = parseAlert(a);
  showPillAlert(shownAlert);
  showStrip(shownAlert);
  if (!shownAlert) {
    if (announced && live.textContent === announced) live.textContent = ''; // not a stage label written since
  } else say(shownAlert.label, shownAlert.n);
}
function showPillAlert(a: AlertView | null): void {
  alertBell.hidden = !a;
  askLabel.textContent = a ? PILL_TEXT[a.kind] : askText;
  askButton.setAttribute('aria-label', a ? `${PILL_TEXT[a.kind]}: ${a.label}` : askName);
  if (!a) {
    askButton.removeAttribute('title');
    delete document.body.dataset.alert;
    delete alertBell.dataset.kind;
    alertBell.replaceChildren();
    return;
  }
  askButton.title = a.label;
  document.body.dataset.alert = a.kind;
  alertBell.dataset.kind = a.kind;
  const arcs = ['left', 'right'].map((side) => {
    const arc = document.createElement('span');
    arc.className = `arc ${side}`;
    return arc;
  });
  alertBell.replaceChildren(iconSvg(ALERT_ICON[a.kind], document), ...arcs);
}
function showStrip(a: AlertView | null): void {
  const action = a && stripAction(a);
  const focused = strip.contains(document.activeElement); // asked before hiding, which drops the focus
  strip.hidden = !action;
  if (a && action) {
    strip.dataset.kind = a.kind;
    stripIcon.replaceChildren(iconSvg(ALERT_ICON[a.kind], document));
    stripText.textContent = a.label; // holds a folder name: textContent only
    stripButton.textContent = action;
  } else if (focused) input.focus();
  refit(); // the strip is part of the chat box's height
}
stripButton.addEventListener('click', () => {
  if (!shownAlert) return;
  if (stripAction(shownAlert) === 'Open') pet.openAlert();
  else pet.dismissAlert(shownAlert.n);
});
// What main opens after a click on the pet, the pill, the strip or a notification. It does not read shownAlert: that is
// null when the pet has the alert.
function openAlert(source: 'approval' | 'reply'): void {
  // The full box has no modes: showing the window (main already did) is enough, and setMode would apply compact styling.
  if (!compact) return;
  if (source === 'approval') {
    if (mode !== 'chat') setMode('chat');
    allowOnce.focus();
    return;
  }
  if (mode === 'chat' || mode === 'finished') return; // the reply is on screen
  if (!chatsPanel.hidden) void showList(false);
  if (ending && !doneKept && replyEl?.isConnected) fillDone(replyEl); // a click can beat the stage pill's last 600ms: build the card now
  doneKept ? setMode('finished') : expand('chat');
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
  } else if (shown && (mode === 'finished' || mode === 'collapsed' || mode === 'chats')) { // a reply that ends in the chat box fills no card
    fillDone(replyEl!);
  }
}
doneBody.addEventListener('click', onMessageClick); // Copy and Retry work on the card too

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
let clicksFrom = 0; // a card that took the menu's place ignores clicks until then: they were meant for a menu row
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
  if (c && fresh && !toolsPanel.hidden) {
    hideMenu(); // at once, so the menu never covers a new card
    clicksFrom = performance.now() + 500;
  }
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
  if ((e as MouseEvent).detail > 0 && performance.now() < clicksFrom) return; // keys have detail 0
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
  if (open && !toolsPanel.hidden) hideMenu(); // one panel at a time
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
    li.append(open, ...(compact ? [time] : [button('rename', '✎', 'Rename')]), compact ? binButton() : button('delete', '🗑', 'Delete')); // the compact list has no Rename: a click on the row opens it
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
// The compact list's Delete: a line drawing like the other icons, not an emoji.
function binButton(): HTMLButtonElement {
  const b = button('delete', '', 'Delete');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5');
  svg.append(path);
  b.append(svg);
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

// The + menu (the full box opens it from its count button): tools, connectors and their approvals, a page at a time.
// plusMenu.ts says what each page shows; main sends the state and checks every change. Text goes in with textContent only.
const toolsButton = document.getElementById('tools-button')!; // the full box's count
const plusButton = document.getElementById('plus')!;
const toolsButtons = [toolsButton, plusButton];
const toolsPanel = document.getElementById('tools')!;
plusButton.replaceChildren(iconSvg('plus', document));
const EASE = 'cubic-bezier(0.2, 0, 0, 1)'; // --ease
let menuState: ToolsState | undefined;
let menuPage: Page = 'menu';
let shownPage: HTMLElement | undefined; // the drawn .menu-page
let menuOpen = false; // false already while the card fades out
let menuOpener: HTMLElement = toolsButton;
let closeTimer = 0;
let collapseTimer = 0; // "Ask me again" is collapsing

function part<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}
function rowButton(id: string, className: string, ...children: (Node | string)[]): HTMLButtonElement {
  const b = part('button', className, ...children);
  b.type = 'button';
  b.dataset.id = id;
  return b;
}
function dotted(className: string, text: string, dot?: string): HTMLElement {
  const el = part('span', className);
  if (dot) {
    const mark = part('span', 'dot');
    mark.dataset.dot = dot;
    mark.setAttribute('aria-hidden', 'true');
    el.append(mark);
  }
  el.append(part('span', 'words', text));
  return el;
}
function toggle(key: string, on: boolean, name: string): HTMLInputElement {
  const box = part('input', 'switch');
  box.type = 'checkbox';
  box.setAttribute('role', 'switch');
  box.setAttribute('aria-label', name);
  box.checked = on;
  box.dataset.key = key;
  box.dataset.id = `switch:${key}`;
  return box;
}
function tile(content: Node | string): HTMLElement {
  const el = part('span', 'tile', content);
  el.setAttribute('aria-hidden', 'true');
  return el;
}
const icon = (name: IconName) => iconSvg(name, document);
// A long name is cut off with "…", so hovering shows all of it.
function titled(className: string, text: string): HTMLElement {
  const el = part('span', className, text);
  el.title = text;
  return el;
}
const itemText = (label: string, status: string, dot?: string) => part('span', 'text', titled('name', label), dotted('status', status, dot));

function menuRow(row: Row, title: string): HTMLElement {
  switch (row.kind) {
    case 'nav':
      return rowButton(`nav:${row.key}`, 'row', icon(row.icon), part('span', 'label', row.label), dotted('value', row.value, row.dot), icon('chevron-right'));
    case 'tool':
      return part('label', 'row item', tile(icon(row.icon)), itemText(row.label, row.status), toggle(row.key, row.on, row.label));
    case 'connector':
      return part('div', 'row item', rowButton(`open:${row.key}`, 'open', tile(row.letter), itemText(row.label, row.status, row.dot)), toggle(row.key, row.on, row.label));
    case 'switch':
      return part('label', 'row', part('span', 'label', row.label), toggle(row.key, row.on, `${title}: ${row.label}`));
    case 'choice': {
      const radio = part('input', 'sr-only');
      radio.type = 'radio';
      radio.name = 'approval';
      radio.value = row.key;
      radio.checked = row.checked;
      radio.disabled = row.disabled;
      radio.dataset.id = `choice:${row.key}`;
      const el = part('label', row.disabled ? 'row choice disabled' : 'row choice', radio, icon(row.icon), part('span', 'label', row.label));
      if (row.checked) el.append(icon('check'));
      return el;
    }
    case 'action':
      return rowButton(`action:${row.key}`, 'row', icon(row.icon), part('span', 'label', row.label));
    case 'link': {
      const a = part('a', 'row', icon(row.icon), part('span', 'label', row.label));
      a.href = row.href; // createWindow() opens web links in the default browser
      a.target = '_blank';
      a.rel = 'noreferrer';
      a.dataset.id = `link:${row.label}`;
      return a;
    }
    case 'notice': {
      const el = dotted(row.dot ? 'notice marked' : 'notice', row.label, row.dot);
      el.setAttribute('role', 'status');
      return el;
    }
    case 'section':
      return part('div', 'section', row.label);
    case 'divider': {
      const el = part('div', 'divider');
      el.setAttribute('role', 'separator');
      return el;
    }
  }
}
function buildPage(page: Page, title: string | undefined, rows: Row[]): HTMLElement {
  const el = part('div', 'menu-page');
  el.dataset.page = typeof page === 'string' ? page : `connector:${page.connector}`;
  if (title !== undefined) {
    const back = rowButton('back', 'row back', icon('chevron-left'), titled('label', title));
    back.setAttribute('aria-label', `Back: ${title}`);
    el.append(back);
  }
  // A long connector list scrolls; the divider, the link and Reload under it stay put.
  const cut = rows.some((r) => r.kind === 'connector') ? rows.map((r) => r.kind).lastIndexOf('divider') : -1;
  const list = part('div', 'menu-list');
  let group: HTMLElement = list;
  for (const row of cut < 0 ? rows : rows.slice(0, cut)) {
    if (row.kind === 'section') {
      // the approval choices are one radio group, named by the section label
      group = part('div', 'group');
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', row.label);
      list.append(group);
    }
    group.append(menuRow(row, title ?? ''));
  }
  el.append(list);
  if (cut >= 0) el.append(part('div', 'menu-foot', ...rows.slice(cut).map((r) => menuRow(r, title ?? ''))));
  return el;
}
// A redraw of the same page changes it in place, so focus, the list's scroll and a sliding switch knob survive.
function patchChildren(old: Node, next: Node): void {
  const kids = [...next.childNodes];
  if (old.childNodes.length !== kids.length) return (old as Element).replaceChildren(...kids);
  [...old.childNodes].forEach((kid, i) => patch(kid, kids[i]));
}
function patch(old: ChildNode, next: ChildNode): void {
  if (old.nodeName !== next.nodeName) return old.replaceWith(next);
  if (old instanceof Text) {
    if (old.data !== (next as Text).data) old.data = (next as Text).data;
    return;
  }
  const was = old as Element;
  const now = next as Element;
  for (const { name } of [...was.attributes]) if (!now.hasAttribute(name)) was.removeAttribute(name);
  for (const { name, value } of [...now.attributes]) if (was.getAttribute(name) !== value) was.setAttribute(name, value);
  if (was instanceof HTMLInputElement) was.checked = (now as HTMLInputElement).checked;
  patchChildren(was, now);
}
function focusRow(id: string): void {
  if (!shownPage) return;
  const target = shownPage.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]:not(:disabled)`) ?? shownPage.querySelector<HTMLElement>('button, input:not(:disabled), a');
  target?.focus({ preventScroll: true });
  // A row far down a long list is scrolled to; scrollIntoView could scroll the card too.
  const list = target?.closest<HTMLElement>('.menu-list');
  if (!target || !list) return;
  const row = target.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  else if (row.top < box.top) list.scrollTop -= box.top - row.top;
}
// The card goes to the new page's size while the two pages cross-fade.
function changePage(old: HTMLElement, next: HTMLElement): void {
  const from = { width: toolsPanel.offsetWidth, height: toolsPanel.offsetHeight }; // mid-move: where it is now
  for (const a of toolsPanel.getAnimations()) a.cancel();
  toolsPanel.querySelectorAll('.menu-page.old').forEach((el) => el.remove());
  toolsPanel.classList.toggle('one', typeof menuPage !== 'string');
  if (reducedMotion()) return old.replaceWith(next);
  old.style.width = `${old.offsetWidth}px`;
  old.style.height = `${old.offsetHeight}px`;
  old.classList.add('old');
  old.inert = true;
  toolsPanel.append(next);
  const to = { width: toolsPanel.offsetWidth, height: toolsPanel.offsetHeight };
  // Held at its final size while the card moves, so its rows don't reflow or grow a scrollbar on the way.
  next.style.width = `${next.offsetWidth}px`;
  next.style.height = `${next.offsetHeight}px`;
  next.style.flexShrink = '0';
  const px = (s: { width: number; height: number }) => ({ width: `${s.width}px`, height: `${s.height}px` });
  toolsPanel.animate([px(from), px(to)], { duration: 200, easing: EASE });
  next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: EASE });
  old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EASE, fill: 'forwards' });
  setTimeout(() => {
    old.remove();
    next.style.cssText = '';
  }, 200);
}
// The "Ask me again" row and its divider shrink away; then the menu is drawn without them.
function collapseReset(row: HTMLElement): void {
  for (const el of [row.previousElementSibling as HTMLElement, row]) {
    el.animate(
      [{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: '0px', minHeight: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 }],
      { duration: 200, easing: EASE, fill: 'forwards' },
    );
  }
  collapseTimer = window.setTimeout(() => {
    collapseTimer = 0;
    renderMenu(undefined, false);
  }, 200);
}
// `focus` names the row to focus; without it, focus stays on its row, and never moves in from outside the menu.
function renderMenu(focus?: string, collapse = true): void {
  if (!menuState || (shownPage && awaited(menuState, menuPage))) return;
  const view = pageRows(menuState, menuPage);
  menuPage = view.page; // a connector that is gone gives the connectors page
  const next = buildPage(menuPage, view.title, view.rows);
  const held = toolsPanel.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
  const samePage = shownPage?.dataset.page === next.dataset.page;
  const reset = shownPage?.querySelector<HTMLElement>('[data-id="action:reset-chat"]');
  if (samePage && reset && !next.querySelector('[data-id="action:reset-chat"]') && collapse && !reducedMotion()) {
    if (!collapseTimer) collapseReset(reset);
    return;
  }
  clearTimeout(collapseTimer);
  collapseTimer = 0;
  if (samePage) patchChildren(shownPage!, next);
  else {
    if (shownPage) changePage(shownPage, next);
    else {
      toolsPanel.classList.toggle('one', typeof menuPage !== 'string');
      toolsPanel.replaceChildren(next);
    }
    shownPage = next;
  }
  if (focus !== undefined) focusRow(focus);
  else if (held !== undefined && !shownPage!.contains(document.activeElement)) focusRow(held);
}
function goTo(page: Page, focus: string): void {
  menuPage = page;
  renderMenu(focus);
}
function goBack(): void {
  const from = menuPage;
  const up = backTo(from);
  if (up) goTo(up, typeof from === 'string' ? `nav:${from}` : `open:${from.connector}`);
}
function expanded(open: boolean): void {
  for (const b of toolsButtons) b.setAttribute('aria-expanded', String(open));
}
// Gone at once: for whatever takes the menu's place.
function hideMenu(): void {
  menuOpen = false;
  clearTimeout(closeTimer);
  clearTimeout(collapseTimer);
  collapseTimer = 0;
  for (const a of toolsPanel.getAnimations()) a.cancel();
  toolsPanel.hidden = true;
  toolsPanel.inert = false;
  toolsPanel.replaceChildren();
  shownPage = undefined;
  expanded(false);
  refit();
}
// Fades out and drops, then hides. A timer, not the animation's end, so it also hides while the window isn't drawn.
function closeMenu(refocus = true): void {
  if (!menuOpen) return;
  menuOpen = false;
  expanded(false);
  if (refocus) (menuOpener.offsetParent === null ? input : menuOpener).focus();
  if (reducedMotion()) return hideMenu();
  toolsPanel.inert = true;
  toolsPanel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 120, easing: EASE, fill: 'forwards' });
  closeTimer = window.setTimeout(hideMenu, 120);
}
function openMenu(opener: HTMLElement): void {
  if (!menuState) return;
  if (!chatsPanel.hidden) void showList(false);
  hideMenu(); // an open during the fade-out wins
  menuOpener = opener;
  menuOpen = true;
  menuPage = 'menu';
  toolsPanel.hidden = false;
  expanded(true);
  renderMenu('nav:tools');
  if (!reducedMotion()) toolsPanel.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: EASE });
  refit(); // the compact box grows to its full height to hold the card
}
function renderTools(state: ToolsState): void {
  menuState = state;
  toolsButton.textContent = String(state.count);
  toolsButton.setAttribute('aria-label', `${state.count} tools and connectors on`);
  toolsButton.hidden = false; // also at 0: it is the full box's only way back in
  if (menuOpen) renderMenu();
}
toolsButtons.forEach((b) => b.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu(b))));
toolsPanel.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('button[data-id]')?.dataset.id;
  if (!id) return;
  if (id === 'back') goBack();
  else if (id === 'nav:tools') goTo('tools', 'back');
  else if (id === 'nav:connectors') goTo('connectors', 'back');
  else if (id.startsWith('open:')) goTo({ connector: id.slice('open:'.length) }, 'back');
  else if (id === 'action:reload') pet.toolsAction('reload');
  else if (id === 'action:reset-chat') pet.toolsAction('reset-chat');
});
toolsPanel.addEventListener('change', (e) => {
  const box = e.target as HTMLInputElement; // main answers each with the new state
  if (box.dataset.key) pet.setToolOn(box.dataset.key, box.checked);
  else if (box.type === 'radio' && typeof menuPage !== 'string') pet.setToolApproval(menuPage.connector, box.value as 'ask' | 'auto' | 'deny');
});
// A browser's radios pick as the arrows move, which would pass "Run without asking" (and its dialog) on the way to Deny.
// Here the arrows only move; Space or Enter picks.
toolsPanel.addEventListener('keydown', (e) => {
  const radio = e.target as HTMLInputElement;
  if (radio.type !== 'radio') return;
  if (e.key === 'Enter') {
    e.preventDefault();
    radio.click();
    return;
  }
  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const group = [...radio.closest('.group')!.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  group[(group.indexOf(radio) + step + group.length) % group.length].focus();
});
// A click elsewhere in the box closes it; focus goes wherever the click puts it.
document.getElementById('box')!.addEventListener('pointerdown', (e) => {
  const t = e.target as Node;
  if (menuOpen && !toolsPanel.contains(t) && !toolsButtons.some((b) => b.contains(t))) closeMenu(false);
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
  if (!history.length) {
    if (compact) addEmpty();
    else addMessage("Hi, I'm Promptling.", 'claude');
  }
  messages.scrollTop = messages.scrollHeight;
  input.value = '';
  input.focus();
}
pet.onNewChat(() => {
  if (compact) compose(); // the tray's New chat
  else resetChat(crypto.randomUUID());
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
type Mode = 'collapsed' | 'working' | 'finished' | 'chat' | 'chats';
let compact = false;
let mode: Mode = 'collapsed';
const placeholder = (m: Mode) => (m !== 'chat' ? '' : messages.querySelector('.msg') ? 'Reply…' : 'Ask Promptling…');
// The tallest drawn part per mode; main clamps the same. Keep in step with MODE_MAX in src/main/bounds.ts.
const MODE_MAX: Record<string, number> = { finished: 220, chat: 400, chats: 400 };
const CARD_MAX = MODE_MAX.finished;
const CHAT_MAX = MODE_MAX.chat;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let leaving = 0; // a pending chat → collapsed fade-out; any mode change cancels it

// Where the window's drawn part is (main sends the layout; until the first one arrives, a pill at the bottom center).
// The surface is #box in every mode: --surface-top / --surface-h place it, and the pill modes make it the pill's 44px row.
let layout: Layout = { vertical: 'bottom', horizontal: 'center', pillX: 192, pillY: 368 };
let layoutSeen = false;
let surface = { top: 368, h: 44 }; // what --surface-top / --surface-h hold now
let placing = 0;
const sameLayout = (a: Layout, b: Layout) => a.vertical === b.vertical && a.horizontal === b.horizontal && a.pillX === b.pillX && a.pillY === b.pillY;
const currentRect = () => drawnRect(layout, mode, surface.h, stageW);

// The input shape (main makes the rest of the window click-through): the drawn rect at rest, and for the length of a morph the
// union of where it started and where it ends, so the shape never clips it.
const MORPH_END_MS = 400; // longer than every morph (250ms)
let shapeHold: Rect | null = null;
let shapeTimer = 0;
let shapeSent = '';
function sendShape(r: Rect): void {
  const key = `${r.x} ${r.y} ${r.width} ${r.height}`;
  if (key === shapeSent) return;
  shapeSent = key;
  pet.setShape(r);
}
function reportShape(from?: Rect): void {
  if (!compact) return;
  const now = currentRect();
  if (!from && !shapeHold) return sendShape(now);
  if (reducedMotion()) {
    shapeHold = null;
    clearTimeout(shapeTimer);
    return sendShape(now);
  }
  shapeHold = union(shapeHold ? union(shapeHold, now) : now, from ?? now); // a fit during the morph keeps the union
  sendShape(shapeHold);
  clearTimeout(shapeTimer);
  shapeTimer = window.setTimeout(() => {
    shapeHold = null;
    sendShape(currentRect());
  }, MORPH_END_MS);
}
function setSurface(h: number): void {
  surface = { top: surfaceTop(layout, h), h };
  document.body.style.setProperty('--surface-top', `${surface.top}px`);
  document.body.style.setProperty('--surface-h', `${h}px`);
}
function applyLayout(): void {
  const body = document.body;
  body.style.setProperty('--pill-x', `${layout.pillX}px`);
  body.style.setProperty('--pill-y', `${layout.pillY}px`);
  body.dataset.vertical = layout.vertical;
  body.dataset.horizontal = layout.horizontal;
  if (!compact) return;
  shapeHold = null; // main reset the shape to the whole window: report again, whatever was sent before
  clearTimeout(shapeTimer);
  shapeSent = '';
  setSurface(surface.h);
  reportShape();
  checkInside();
}
pet.onBoxLayout((l) => {
  const first = !layoutSeen;
  const changed = !sameLayout(layout, l);
  layoutSeen = true;
  layout = l;
  if (!changed || first || !compact) return applyLayout();
  // A drop flipped or moved the window: place the pill at once, unseen, so it is never at a wrong spot for a frame.
  const body = document.body;
  body.classList.add('instant', 'placing');
  delete body.dataset.slide; // a leftover slide would start over when the animations come back
  applyLayout();
  cancelAnimationFrame(placing);
  placing = requestAnimationFrame(() => (placing = requestAnimationFrame(() => body.classList.remove('instant', 'placing'))));
});

function setMode(m: Mode): void {
  const from = compact ? currentRect() : undefined; // before anything changes
  if (m !== 'chat' && !toolsPanel.hidden) hideMenu(); // the menu only fits the chat box
  const before = surface;
  leaving++;
  document.body.classList.remove('leaving');
  document.body.style.setProperty('--morph', `${morphMs(mode, m)}ms`);
  if (pillToList(mode, m)) document.body.dataset.morph = 'list';
  else delete document.body.dataset.morph;
  // With the box growing down, its input bar rides the box's bottom edge from the previous surface's rect (style.css).
  const sl = slide(mode, m);
  if (sl) {
    document.body.dataset.slide = sl;
    document.body.style.setProperty('--from-top', `${before.top}px`);
    document.body.style.setProperty('--from-h', `${before.h}px`);
  } else delete document.body.dataset.slide;
  mode = m;
  document.body.dataset.mode = m;
  input.placeholder = placeholder(m);
  if (m === 'chat') refreshTitle();
  if (m === 'collapsed' || m === 'working' || m === 'finished') input.blur(); // keys must not type into the hidden input
  fit(from);
  checkInside();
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
  // Unrounded and then rounded up: offsetTop + offsetHeight can lose a pixel to fractional line margins.
  const end = last ? last.getBoundingClientRect().bottom - messages.getBoundingClientRect().top + messages.scrollTop : 0;
  const content = last ? Math.ceil(end + parseFloat(getComputedStyle(messages).paddingBottom)) : 0;
  const box = chatHead.parentElement!; // #box: its border takes height from #messages too
  const border = box.offsetHeight - box.clientHeight;
  const card = approval.hidden ? 0 : approval.offsetHeight + parseFloat(getComputedStyle(approval).marginBottom);
  const alert = strip.hidden ? 0 : strip.offsetHeight + parseFloat(getComputedStyle(strip).marginTop);
  return border + chatHead.offsetHeight + alert + content + card + thinking.offsetHeight + chatStage.offsetHeight + form.offsetHeight; // the form, not the bar: the bar may still be morphing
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
// `from`: the drawn rect before a mode change, so the input shape covers the whole morph.
function fit(from?: Rect): void {
  if (!compact) return;
  const height = mode === 'finished' ? cardHeight() : mode === 'chats' ? listHeight() : mode !== 'chat' ? 0 : chatsPanel.hidden && toolsPanel.hidden ? chatHeight() : CHAT_MAX;
  const pill = mode === 'collapsed' || mode === 'working';
  const h = pill ? 44 : Math.min(Math.max(height, 52), MODE_MAX[mode]); // main clamps the same way
  const resized = h !== surface.h;
  setSurface(h); // every time: a layout or a mode change moves the surface without changing its height
  if (resized || from) reportShape(from);
  if (`${mode} ${height}` === fitted) return;
  fitted = `${mode} ${height}`;
  pet.fitBox(mode, height);
}
let fitFrame = 0;
const refit = () => (fitFrame ||= requestAnimationFrame(() => ((fitFrame = 0), fit())));
const watch = { childList: true, subtree: true, characterData: true };
new MutationObserver(refit).observe(messages, watch); // messages, streamed text, Retry and copy buttons
new MutationObserver(refit).observe(thinking, watch);
// Leave the chat box or the card, to a pill. The contents fade out first, then the window shrinks and the bar morphs.
function leave(to: 'collapsed' | 'working' = 'collapsed'): void {
  if (!chatsPanel.hidden) void showList(false);
  if (!toolsPanel.hidden) hideMenu();
  if ((mode !== 'chat' && mode !== 'finished') || reducedMotion()) return setMode(to);
  document.body.classList.add('leaving');
  const ask = ++leaving;
  setTimeout(() => {
    if (ask !== leaving) return;
    setMode(to);
    // The reply ended during the fade, while the mode was still the chat box: the stage pill would wait for ever.
    if (to === 'working' && state !== 'thinking' && !ending) endWorking();
  }, 150);
}
const collapse = () => leave('collapsed');
// The bar stretches into the chat box's input; focus moves in once it has (at once if it already has, or with reduced motion).
function expand(m: 'chat'): void {
  setMode(m);
  messages.scrollTop = messages.scrollHeight; // the box opens at the newest message, again once the window has grown
  requestAnimationFrame(() => requestAnimationFrame(() => mode === 'chat' && (messages.scrollTop = messages.scrollHeight)));
  if ((bar.offsetWidth === form.offsetWidth && bar.offsetHeight === form.offsetHeight) || reducedMotion()) return input.focus();
  bar.addEventListener('transitionend', function done(e) {
    if (e.target !== bar || (e.propertyName !== 'width' && e.propertyName !== 'height')) return; // card -> input only changes height
    bar.removeEventListener('transitionend', done);
    if (mode === 'chat') input.focus();
  });
}
// Reply on the card: the same chat, so no resetChat.
function openReply(): void {
  expand('chat');
}
replyButton.addEventListener('click', openReply);
// Esc, Collapse and a click outside: the stage pill while a reply runs (it ends on the card), else the collapsed pill.
const leaveChat = () => (state === 'thinking' ? leave('working') : collapse());
document.getElementById('head-collapse')!.addEventListener('click', leaveChat);
// A new chat ends the running reply (it is saved so far), as the tray's New chat does, so Enter can send.
function compose(): void {
  if (!chatsPanel.hidden) void showList(false); // from the list's New chat or Start a chat
  if (!toolsPanel.hidden) hideMenu();
  if (state === 'thinking') {
    showStage('stop');
    stale = true;
    queued = null; // a send that waited on an earlier stop goes with the old chat
    pet.stopReply();
  }
  const draft = input.value; // unsent text goes along into the new chat
  resetChat(crypto.randomUUID()); // the empty chat; the old card is dropped with the old chat
  input.value = draft;
  pet.newChat();
  expand('chat');
}
// From main: a click outside the box (animated, like Esc). The chat, its messages and any unsent text stay.
pet.onCollapse((instant) => {
  if (!instant && mode === 'working') return; // the pill stays until the reply ends or Stop
  if (!instant && card) return; // a click elsewhere must not hide a card Claude is waiting on; Esc denies it
  if (!instant && mode === 'chat') return leaveChat();
  collapse();
});
// From main: the box was hidden. Working: stay on the pill, the reply keeps running (if it ends while hidden,
// onReplyEnd has already moved to the card or the chat box, so that is what shows). A kept card stays; any other mode collapses at once.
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
  if (!chatsPanel.hidden) void showList(false);
  if (!toolsPanel.hidden) hideMenu();
  setMode('collapsed');
  void bar.offsetWidth; // apply the collapsed size before transitions come back
  delete document.body.dataset.slide; // an animation named now would start when the class goes
  document.body.classList.remove('instant');
});
pet.onReply(() => {
  if (mode === 'finished') openReply(); // the hotkey, pressed on the focused Finished card
});
pet.onCompose(() => (doneKept ? setMode('finished') : compose())); // the hotkey, pressed again on the collapsed pill: the kept card, else a new chat
// The All chats list is its own mode; Esc there clears the search, then collapses.
function openList(): void {
  void showList(true);
  setMode('chats'); // after the list is unhidden, so the box grows to hold it
  search.focus(); // again: the list was not displayed yet when showList focused it
}
document.getElementById('head-chats')!.addEventListener('click', openList); // the way to the list from View chat
// The Ask pill opens the empty chat, or, while it shows an alert, what raised it.
askButton.addEventListener('click', () => {
  if (askHeld) return void (askHeld = false); // the press was a hold or a drag: it moved the box instead
  if (shownAlert) return pet.openAlert();
  compose();
});
pet.onAlert(showAlert);
// An alert the pet has: nothing to draw here, only to announce.
pet.onAlertSay((a) => {
  const { label, n } = (a ?? {}) as { label?: unknown; n?: unknown };
  if (typeof label === 'string' && typeof n === 'number') say(label.slice(0, 120), n);
});
pet.onAlertOpen(openAlert);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuOpen) return menuPage === 'menu' ? closeMenu() : goBack(); // the menu first: Esc does not also collapse
  if (e.key !== 'Escape' || !compact || mode === 'collapsed' || mode === 'working') return;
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
// The Ask pill fills the collapsed pill, so it is the handle too: a quick click opens the chat, while holding it
// past HOLD_MS or moving past DRAG_PX turns the press into a drag, and the click that follows is dropped.
const HOLD_MS = 200;
const DRAG_PX = 4;
let askPress: { x: number; y: number; id: number; timer: number } | null = null;
let askHeld = false;
function askToDrag(): void {
  if (!askPress) return;
  clearTimeout(askPress.timer);
  try { boxEl.setPointerCapture(askPress.id); } catch { /* the press already ended */ } // captured only now: capturing at pointerdown would retarget a plain click away from #ask
  askPress = null;
  askHeld = true;
  dragging = true; // the grab point was taken at pointerdown, so the box doesn't jump
}
// A press released anywhere (even off the box, as it isn't captured yet) is not a drag.
document.addEventListener('pointerup', () => {
  if (!askPress) return;
  clearTimeout(askPress.timer);
  askPress = null;
});
boxEl.addEventListener('pointerdown', (e) => {
  const t = e.target as HTMLElement;
  if (!compact || e.button !== 0 || !t.closest(mode === 'chat' || mode === 'chats' ? '#box' : '#bar')) return;
  if (mode === 'collapsed' && t.closest('#ask')) {
    askHeld = false;
    pet.dragBox('start'); // only records the grab point; nothing moves until the press becomes a drag
    askPress = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: window.setTimeout(askToDrag, HOLD_MS) };
    return;
  }
  if (t.closest('button, textarea, input, a, .msg, #chat-list, #tools') || (t.scrollHeight > t.clientHeight && e.offsetX > t.clientWidth)) return;
  boxEl.setPointerCapture(e.pointerId);
  dragging = true;
  pet.dragBox('start');
});
document.addEventListener('selectstart', (e) => dragging && e.preventDefault()); // a drag across the messages selects nothing
boxEl.addEventListener('pointermove', (e) => {
  if (askPress && Math.hypot(e.clientX - askPress.x, e.clientY - askPress.y) > DRAG_PX) askToDrag();
  if (dragging && !(e.buttons & 1)) return endDrag(); // the release was missed (the box was hidden while held)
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
