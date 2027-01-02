import type { Book } from "./book";

export function periodStarts(now: Date) {
  const y = now.getFullYear(),
    m = now.getMonth();
  return [
    new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7)),
    new Date(y, m, 1),
    new Date(y, 0, 1),
  ];
}

// Date inputs refer to local calendar days, including the entire final day.
function localDay(value: string, offset = 0) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d + offset).getTime();
}

export function chronology(
  books: Book[],
  from: string,
  to: string,
  status: string,
  oldest: boolean,
) {
  const start = from ? localDay(from) : -Infinity;
  const end = to ? localDay(to, 1) : Infinity;
  return books
    .flatMap((book) =>
      book.events.flatMap((event, i) => {
        if (status && event.status !== status) return [];
        const time = Date.parse(event.date);
        if ((from || to) && !(time >= start && time < end)) return [];
        return [{ event, time, id: book.id, title: book.title, index: i }];
      }),
    )
    .sort((a, b) => {
      if (Number.isNaN(a.time)) return Number.isNaN(b.time) ? 0 : 1;
      if (Number.isNaN(b.time)) return -1;
      return (oldest ? 1 : -1) * (a.time - b.time || a.index - b.index);
    });
}
export function statistics(books: Book[], now: Date) {
  const periods = periodStarts(now).map((start) => ({
    start: +start,
    completed: 0,
    pages: 0,
  }));
  for (const b of books) {
    const max = new Map<number, number>(),
      finished = new Set<number>();
    const dated = b.events
      .map((event) => ({ event, time: Date.parse(event.date) }))
      .filter(({ time }) => time <= +now)
      .sort((a, b) => a.time - b.time);
    for (const { event: e, time } of dated) {
      const prev = max.get(e.cycle) || 0;
      const firstFinish = e.status === "read" && !finished.has(e.cycle);
      for (const period of periods) {
        if (time < period.start) continue;
        period.pages += Math.max(0, e.page - prev);
        if (firstFinish) period.completed++;
      }
      max.set(e.cycle, Math.max(prev, e.page));
      if (firstFinish) finished.add(e.cycle);
    }
  }
  return periods;
}
