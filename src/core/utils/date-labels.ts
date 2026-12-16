const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const month = new Intl.DateTimeFormat('en-US', { month: 'short' });
const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

const startOfDay = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Fri 4 Dec 2026". */
export const longDate = (d: Date): string =>
  `${weekday.format(d)} ${d.getDate()} ${month.format(d)} ${d.getFullYear()}`;

/** "5:30 PM". */
export const timeLabel = (d: Date): string => time.format(d);

/**
 * Short display date: "Today", "Yesterday", "Mon 30 Nov", or with year
 * when not the current year ("30 Nov 2025").
 */
export function shortDateLabel(date: Date, now: Date = new Date()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.getFullYear() === now.getFullYear()
    ? `${weekday.format(date)} ${date.getDate()} ${month.format(date)}`
    : `${date.getDate()} ${month.format(date)} ${date.getFullYear()}`;
}
