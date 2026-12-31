export async function holdMigration(interrupted) {
  const waiting = interrupted.waitForEvent("console", {
    predicate: (msg) => msg.text() === "manifest pending",
    timeout: 10000,
  });
  await interrupted.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name !== "manifests") return put.apply(this, args);
      // Keep a real IDB request outstanding until the document is destroyed.
      const hold = () => {
        this.count().onsuccess = hold;
      };
      hold();
      console.log("manifest pending");
      return new EventTarget();
    };
    window.commit();
  });
  await waiting;
}
