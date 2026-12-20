export type HotkeyAction = 'show' | 'compose' | 'reply' | 'toggle';

// What the global hotkey does for the box's current state.
export function hotkeyAction(s: { visible: boolean; focused: boolean; compact: boolean; mode: string }): HotkeyAction {
  if (s.visible && !s.focused) return 'show';
  if (s.compact && s.visible && s.mode === 'collapsed') return 'compose';
  if (s.compact && s.visible && s.mode === 'finished') return 'reply';
  return 'toggle';
}
