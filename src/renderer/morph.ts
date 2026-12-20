export type Mode = 'collapsed' | 'compose' | 'working' | 'finished' | 'chat' | 'chats';

// View chat opens in 225ms from the pill or the card (the Figma prototype), and so does the stage pill turning into
// the card; every other morph takes 250ms, including the pill growing into All chats (the same speed as New chat).
export function morphMs(from: Mode, to: Mode): 225 | 250 {
  return ((from === 'collapsed' || from === 'finished') && to === 'chat') || (from === 'working' && to === 'finished') ? 225 : 250;
}

// All chats grows out of the collapsed pill, like the input does; from anywhere else it opens as a plain box.
export function pillToList(from: Mode, to: Mode): boolean {
  return from === 'collapsed' && to === 'chats';
}
