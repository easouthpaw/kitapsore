import { maxManifest } from "./backupLimits";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++)
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

// ZIP v1 and v2 contain exactly one local record followed by one directory entry.
// Check their physical boundaries even if the directory count was forged.
export async function readManifest(file: File) {
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  function check(valid: boolean) {
    if (!valid) throw Error("format");
  }
  let end = file.size - 22;
  const floor = Math.max(0, end - 65535);
  while (
    end >= floor &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== file.size)
  )
    end--;
  check(
    end >= floor &&
      u32(end + 4) === 0 &&
      u16(end + 8) === 1 &&
      u16(end + 10) === 1,
  );
  const dir = u32(end + 16);
  check(
    dir + u32(end + 12) === end &&
      u32(dir) === 0x02014b50 &&
      u32(dir + 42) === 0 &&
      u16(dir + 34) === 0,
  );
  check(dir + 46 + u16(dir + 28) + u16(dir + 30) + u16(dir + 32) === end);
  const name = (start: number, length: number) =>
    new TextDecoder().decode(new Uint8Array(bytes, start, length));
  check(
    u32(0) === 0x04034b50 &&
      name(30, u16(26)) === "library.json" &&
      name(dir + 46, u16(dir + 28)) === "library.json",
  );
  const flags = u16(6),
    method = u16(8);
  check(
    flags === u16(dir + 8) &&
      !(flags & ~0x80e) &&
      method === u16(dir + 10) &&
      (method === 0 || method === 8),
  );
  const crc = u32(dir + 16),
    packed = u32(dir + 20),
    size = u32(dir + 24);
  if (size > maxManifest) throw Error("limit");
  const start = 30 + u16(26) + u16(28),
    stop = start + packed;
  const verify = (i: number) =>
    check(u32(i) === crc && u32(i + 4) === packed && u32(i + 8) === size);
  if (flags & 8) {
    check(dir - stop === 12 || (dir - stop === 16 && u32(stop) === 0x08074b50));
    verify(dir - 12);
  } else {
    check(stop === dir);
    verify(14);
  }
  const stream = file.slice(start, stop).stream();
  const reader = (
    method === 0
      ? stream
      : stream.pipeThrough(new DecompressionStream("deflate-raw"))
  ).getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0,
    sum = 0xffffffff,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxManifest) throw Error("limit");
      check(total <= size);
      for (const byte of value)
        sum = (sum >>> 8) ^ crcTable[(sum ^ byte) & 255];
      text += decoder.decode(value, { stream: true });
    }
    check(total === size && ~sum >>> 0 === crc);
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
}
