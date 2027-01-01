import { test, expect } from "vitest";
import { frame, project, straighten } from "../src/perspective";

test("a full crop retains every channel and a narrow spine stays narrow", () => {
  const data = Uint8ClampedArray.from(
    { length: 4 * 8 * 64 },
    (_, i) => i % 256,
  );
  const source = { data, width: 8, height: 64 };
  expect(straighten(source, frame(8, 64))).toEqual(source);
  const cut = straighten(source, [
    { x: 3, y: 0 },
    { x: 5, y: 0 },
    { x: 5, y: 64 },
    { x: 3, y: 64 },
  ]);
  expect([cut.width, cut.height]).toEqual([2, 64]);
  expect(cut.data.slice(0, 8)).toEqual(data.slice(12, 20));
});
test("projective mapping reaches all four edges of a skewed cover", () => {
  const points = frame(120, 170);
  points[0] = { x: 30, y: 10 };
  points[2] = { x: 110, y: 140 };
  const m = project(points, 120, 170);
  frame(1, 1).forEach(({ x: u, y: v }, i) => {
    const z = 1 + u * m.g + v * m.k;
    expect((u * m.ax + v * m.bx + m.cx) / z).toBeCloseTo(points[i].x);
    expect((u * m.ay + v * m.by + m.cy) / z).toBeCloseTo(points[i].y);
  });
});
test("crossed, out-of-bounds and degenerate crops are rejected", () => {
  const [a, b, c, d] = frame(10, 20);
  expect(() => project([a, c, b, d], 10, 20)).toThrow();
  expect(() => project([a, b, b, d], 10, 20)).toThrow();
  expect(() => project([a, b, c, d], 9, 20)).toThrow();
});
