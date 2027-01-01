import Dexie from "dexie";
import { readProfileShelf, RepairRequired } from "./migrationCutover";
import type { ShelfReply } from "./shelfJob";

self.onmessage = async ({
  data,
}: MessageEvent<{ database: string; owner: string }>) => {
  // Dynamic open cannot create a missing database or upgrade a legacy one.
  const db = new Dexie(data.database);
  let reply: ShelfReply;
  try {
    await db.open();
    if (db.verno !== 4) throw Error("inactive");
    const signal = new AbortController().signal;
    reply = {
      books: await readProfileShelf(db, data.owner, signal, "readonly"),
    };
  } catch (error) {
    const cause = error instanceof Error ? error : Error("shelf read failed");
    reply =
      cause instanceof RepairRequired
        ? { repair: true }
        : { error: cause.message, name: cause.name };
  } finally {
    db.close();
  }
  self.postMessage(reply);
};
