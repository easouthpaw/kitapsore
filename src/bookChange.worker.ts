import type { Edit, EditReply } from "./bookChange";
import { prepareBookChange } from "./migrationCutover";

const controller = new AbortController();
let commit: (() => Promise<void>) | undefined;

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
      await write();
      send({ status: "saved" });
    } else {
      commit = await prepareBookChange(
        data.owner,
        data.before,
        data.after,
        controller.signal,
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
