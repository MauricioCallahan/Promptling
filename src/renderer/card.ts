// The Finished card's header: how a reply ended, and when.
export type Ending = 'end' | 'stop' | 'error';
export type DoneTone = 'ok' | 'muted' | 'error';

export function doneStatus(e: Ending): { text: string; tone: DoneTone } {
  if (e === 'stop') return { text: 'Stopped', tone: 'muted' };
  if (e === 'error') return { text: "Couldn't reply", tone: 'error' };
  return { text: 'Finished', tone: 'ok' };
}

// Short local time, e.g. "2:41 PM" (the locale decides the format; undefined uses the system's).
export function doneTime(at: number, locale?: string): string {
  return new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}
