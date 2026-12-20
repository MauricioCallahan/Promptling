// The compact box's modes, shared by main and the preload. The renderer is built separately and keeps its own
// `type Mode`; modes.test.ts checks that the two lists match.
export const MODES = ['collapsed', 'compose', 'working', 'finished', 'chat', 'chats'] as const;
export type Mode = (typeof MODES)[number];
