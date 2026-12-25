// The All chats list: rows grouped by the local calendar day of their last message, and the time shown on a row.
export type Group<T> = { label: 'Today' | 'Yesterday' | 'Earlier'; chats: T[] };

export const dayStart = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

// Keeps the order of `list` and leaves out empty groups. A time in the future counts as Today.
export function groupChats<T extends { updatedAt: number }>(list: T[], now: number): Group<T>[] {
  const today = dayStart(now);
  const yesterday = dayStart(today - 1); // the day before, even across a 23 or 25 hour day
  const groups: Group<T>[] = [
    { label: 'Today', chats: [] },
    { label: 'Yesterday', chats: [] },
    { label: 'Earlier', chats: [] },
  ];
  for (const c of list) {
    const day = dayStart(c.updatedAt);
    groups[day >= today ? 0 : day >= yesterday ? 1 : 2].chats.push(c);
  }
  return groups.filter((g) => g.chats.length);
}

// The time today, else a short date ("Dec 18").
export function rowTime(at: number, now: number, locale?: string): string {
  if (dayStart(at) === dayStart(now)) return new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  return new Date(at).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}
