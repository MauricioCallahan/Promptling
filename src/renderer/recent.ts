// The home screen's recent chats: which rows to show, and the short time on each.
import { dayStart } from './groups.js';

// `list` is newest first, as main sends it.
export function recentChats<T extends { id: string }>(list: T[], currentId: string, n = 3): T[] {
  return list.filter((c) => c.id !== currentId).slice(0, n);
}

// "now", "2m", "3h", "Yesterday", "Mon", "Dec 18". A time in the future counts as now.
export function ago(at: number, now: number, locale?: string): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000); // rounded: a day can be 23 or 25 hours
  if (days === 0) return `${Math.floor(minutes / 60)}h`;
  if (days === 1) return 'Yesterday';
  const format: Intl.DateTimeFormatOptions = days <= 6 ? { weekday: 'short' } : { month: 'short', day: 'numeric' };
  return new Date(at).toLocaleDateString(locale, format);
}
