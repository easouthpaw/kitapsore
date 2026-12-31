import type { Book } from "./store";
export function statistics(books: Book[], start: Date, end: Date) {
  let completed = 0,
    pages = 0;
  for (const b of books) {
    const max = new Map<number, number>(),
      finished = new Set<number>();
    for (const e of b.events) {
      const d = new Date(e.date),
        inPeriod = d >= start && d < end;
      const prev = max.get(e.cycle) || 0;
      if (inPeriod) pages += Math.max(0, e.page - prev);
      max.set(e.cycle, Math.max(prev, e.page));
      if (e.status === "read" && !finished.has(e.cycle)) {
        if (inPeriod) completed++;
        finished.add(e.cycle);
      }
    }
  }
  return { completed, pages };
}
