import type { Edit, EditReply } from "./bookChange";
import { prepareBookChange } from "./migrationCutover";
import Dexie from "dexie";

const controller = new AbortController();
let commit: Awaited<ReturnType<typeof prepareBookChange>> | undefined;

function send(reply: EditReply) {
  self.postMessage(reply);
}

self.onmessage = async ({ data }: MessageEvent<Edit | "commit" | "cancel">) => {
  try {
    if (data === "cancel") {
      controller.abort();
    } else if (data === "commit") {
      if (!commit) throw Error("edit not prepared");
      const write = commit;
      commit = undefined;
      const shelf = await write();
      send({ status: "saved", shelf });
    } else {
      // Dynamic open never creates or upgrades the user's database.
      const connection = new Dexie(
        data.live ? "KitapSore" : "KitapSore-CutoverTest",
      );
      await connection.open();
      if (connection.verno !== 4) throw Error("inactive");
      commit = await prepareBookChange(
        data.owner,
        data.before,
        data.after,
        controller.signal,
        connection,
      );
      send({ status: "ready" });
    }
  } catch (error) {
    const cause =
      error instanceof Error || error instanceof DOMException
        ? error
        : new Error("edit failed");
    send({ status: "error", name: cause.name, message: cause.message });
  }
};
