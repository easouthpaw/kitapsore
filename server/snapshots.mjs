import { createServer } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { html } from "../src/publicSnapshot.ts";
const publicBooks = z
  .array(
    z.strictObject({
      title: z.string().min(1).max(500),
      author: z.string().max(1000),
      status: z.enum(["unread", "reading", "read"]).optional(),
      current: z.number().int().nonnegative().optional(),
      pages: z.number().int().nonnegative().optional(),
      review: z.string().max(30000).optional(),
      quotes: z.array(z.string().max(1500)).max(300).optional(),
    }),
  )
  .min(1)
  .max(5000);
const digest = (s) => createHash("sha256").update(s).digest();
const random = () => randomBytes(32).toString("base64url");
export function createSnapshotServer(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS snapshots (id TEXT PRIMARY KEY, token BLOB, books TEXT, created INTEGER)",
  );
  const limits = new Map();
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    );
    const send = (status, data = {}) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    try {
      const now = Date.now(),
        addr = req.socket.remoteAddress;
      for (const [ip, v] of limits) if (v.until < now) limits.delete(ip);
      if (!limits.has(addr)) limits.set(addr, { until: now + 60000, n: 0 });
      if (++limits.get(addr).n > 80) return send(429);
      const match = /^\/(api\/snapshots|s)(?:\/([\w-]{43}))?$/.exec(req.url);
      if (!match) return send(404);
      const [, route, id] = match;
      const row =
        id && db.prepare("SELECT * FROM snapshots WHERE id=?").get(id);
      if (id && !row) return send(404);
      if (req.method === "GET" && row) {
        const list = JSON.parse(row.books);
        if (route === "s") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(html(list, new Date(row.created)));
          return;
        }
        return send(200, { books: list });
      }
      if (
        route === "s" ||
        !["POST", "PUT", "DELETE"].includes(req.method) ||
        !id !== (req.method === "POST")
      )
        return send(405);
      if (row) {
        if (
          !timingSafeEqual(row.token, digest(req.headers.authorization || ""))
        )
          return send(403);
        if (req.method === "DELETE") {
          db.prepare("DELETE FROM snapshots WHERE id=?").run(id);
          return send(200);
        }
      }
      if (req.headers["content-type"] !== "application/json") return send(415);
      let size = 0;
      const chunks = [];
      for await (const c of req) {
        size += c.length;
        if (size > 2000000) return send(413);
        chunks.push(c);
      }
      const books = JSON.stringify(
        publicBooks.parse(JSON.parse(Buffer.concat(chunks).toString())),
      );
      if (row) {
        db.prepare("UPDATE snapshots SET books=?, created=? WHERE id=?").run(
          books,
          now,
          id,
        );
        return send(200, { id });
      }
      const key = random(),
        token = random();
      db.prepare("INSERT INTO snapshots VALUES (?,?,?,?)").run(
        key,
        digest("Bearer " + token),
        books,
        now,
      );
      return send(201, { id: key, token });
    } catch {
      return send(400);
    }
  });
  server.on("close", () => db.close());
  return server;
}
if (import.meta.main)
  createSnapshotServer(".private/publications.sqlite").listen(
    8787,
    "127.0.0.1",
  );
