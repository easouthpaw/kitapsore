import { expect, test } from "vitest";
import { schema } from "../src/book";
import { chronology, statistics } from "../src/stats";

function event(day: number, page: number, status = "reading", cycle = 1) {
  return {
    date: new Date(2027, 0, day, 12).toISOString(),
    page,
    status,
    cycle,
  };
}
const reader = schema.parse({
  id: "one",
  title: "A",
  status: "wish",
  events: [
    event(4, 60),
    event(0, 30),
    event(1, 20),
    event(3, 45),
    event(5, 100, "read"),
    event(6, 100, "read"),
    event(6, 12, "reading", 2),
    event(7, 100, "read", 2),
    event(9, 200, "read", 3),
    { ...event(1, 999, "read", 4), date: "unknown" },
  ],
});
test("period totals sort imports, preserve prior maxima and count a completion once per cycle", () => {
  const now = new Date(2027, 0, 7, 12);
  const [week, month, year] = statistics([reader], now);
  expect(week).toEqual({
    start: +new Date(2027, 0, 4),
    pages: 155,
    completed: 2,
  });
  expect(month).toEqual({
    start: +new Date(2027, 0, 1),
    pages: 170,
    completed: 2,
  });
  expect(year).toEqual(month);
});
test("local date range includes the last millisecond and excludes the following midnight", () => {
  const boundary = +new Date(2027, 0, 2);
  const book = {
    ...reader,
    events: [-1, 0, 1].map((delta) => ({
      ...event(1, delta + 2),
      date: new Date(boundary + delta).toISOString(),
    })),
  };
  expect(
    chronology([book], "2027-01-01", "2027-01-01", "", false).map(
      (row) => row.event.page,
    ),
  ).toEqual([1]);
  expect(
    chronology([book], "2027-01-02", "", "", true).map((row) => row.event.page),
  ).toEqual([2, 3]);
});
test("unknown dates are shown last, outside dated ranges, and statuses refer to individual events", () => {
  const rows = chronology([reader], "", "", "read", false);
  expect(rows.at(-1)?.event.date).toBe("unknown");
  expect(rows[0].event.cycle).toBe(3);
  expect(
    chronology([reader], "2027-01-05", "2027-01-07", "read", true).map(
      (row) => row.event.cycle,
    ),
  ).toEqual([1, 1, 2]);
});
