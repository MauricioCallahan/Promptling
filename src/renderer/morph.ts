export type Mode = 'collapsed' | 'compose' | 'working' | 'finished' | 'chat' | 'chats';

// The pill's View chats and the card's View chat open in 225ms (the Figma prototype), and so does the stage pill
// turning into the card; every other morph takes 250ms.
export function morphMs(from: Mode, to: Mode): 225 | 250 {
  const toBox = to === 'chat' || to === 'chats';
  return ((from === 'collapsed' || from === 'finished') && toBox) || (from === 'working' && to === 'finished') ? 225 : 250;
}

// All chats grows out of the collapsed pill, like the input does; from anywhere else it opens as a plain box.
export function pillToList(from: Mode, to: Mode): boolean {
  return from === 'collapsed' && to === 'chats';
}
