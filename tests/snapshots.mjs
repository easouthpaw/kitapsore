import { strict as assert } from "node:assert";
import { createSnapshotServer } from "../server/snapshots.mjs";
const server = createSnapshotServer();
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const post = (method, books, id = "", token = "") =>
  fetch(base + "/api/snapshots" + (id ? "/" + id : ""), {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(books),
  });
try {
  const books = [{ title: "A", author: "B" }];
  assert.equal(
    (await post("POST", [{ ...books[0], passport: "hidden" }])).status,
    400,
  );
  const { id, token } = await (await post("POST", books)).json();
  assert.ok(id && token);
  const publicUrl = base + "/s/" + id;
  const result = await (await fetch(publicUrl)).text();
  assert.ok(result.includes("A · B") && !result.includes(token));
  assert.equal((await post("PUT", books, id, "bad")).status, 403);
  assert.equal((await post("DELETE", [], id)).status, 403);
  assert.equal(
    (await post("PUT", [{ title: "C", author: "D" }], id, token)).status,
    200,
  );
  assert.ok((await (await fetch(publicUrl)).text()).includes("C · D"));
  assert.equal((await post("DELETE", [], id, token)).status, 200);
  assert.equal((await fetch(publicUrl)).status, 404);
  console.log("PASS allowlist, management, revoke");
} finally {
  server.close();
}
