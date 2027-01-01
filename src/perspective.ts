export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];

export function frame(width: number, height: number): Corners {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Coordinates describe pixel edges, clockwise from the upper left.
export function project(corners: Corners, width: number, height: number) {
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      b = corners[(i + 1) % 4],
      c = corners[(i + 2) % 4];
    if (
      !Number.isFinite(a.x) ||
      !Number.isFinite(a.y) ||
      a.x < 0 ||
      a.x > width ||
      a.y < 0 ||
      a.y > height ||
      distance(a, b) < 1 ||
      (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0
    )
      throw Error("invalid crop");
  }
  const [a, b, c, d] = corners;
  const w = (distance(a, b) + distance(d, c)) / 2;
  const h = (distance(a, d) + distance(b, c)) / 2;
  const ratio = Math.min(1, 1600 / Math.max(w, h));
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y,
    dy2 = d.y - c.y,
    dy3 = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det,
    k = (dx1 * dy3 - dx3 * dy1) / det;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
    ax: b.x - a.x + g * b.x,
    bx: d.x - a.x + k * d.x,
    cx: a.x,
    ay: b.y - a.y + g * b.y,
    by: d.y - a.y + k * d.y,
    cy: a.y,
    g,
    k,
  };
}

export type Pixels = { width: number; height: number; data: Uint8ClampedArray };

// Inverse mapping with bilinear sampling at output pixel centers.
export function straighten(source: Pixels, corners: Corners) {
  const { width, height, data } = source;
  const m = project(corners, width, height);
  const out = new Uint8ClampedArray(m.width * m.height * 4);
  for (let y = 0; y < m.height; y++) {
    const v = (y + 0.5) / m.height;
    for (let x = 0; x < m.width; x++) {
      const u = (x + 0.5) / m.width;
      const divisor = 1 + m.g * u + m.k * v;
      const px = Math.min(
        width - 1,
        Math.max(0, (m.ax * u + m.bx * v + m.cx) / divisor - 0.5),
      );
      const py = Math.min(
        height - 1,
        Math.max(0, (m.ay * u + m.by * v + m.cy) / divisor - 0.5),
      );
      const left = Math.floor(px),
        top = Math.floor(py);
      const a = 4 * (top * width + left),
        b = left === width - 1 ? a : a + 4;
      const down = top === height - 1 ? 0 : 4 * width;
      const fx = px - left,
        fy = py - top;
      for (let i = 0; i < 4; i++) {
        out[4 * (y * m.width + x) + i] =
          (1 - fy) * ((1 - fx) * data[a + i] + fx * data[b + i]) +
          fy * ((1 - fx) * data[a + down + i] + fx * data[b + down + i]);
      }
    }
  }
  return { width: m.width, height: m.height, data: out };
}
