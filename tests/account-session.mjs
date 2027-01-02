import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

// A disposable reader in the isolated CI emulators. Never use a live project.
const origin = "http://127.0.0.1:5274/";
const emulator = "http://127.0.0.1:9299";
const email = "session-" + crypto.randomUUID() + "@example.com";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const context = await browser.newContext();
  context.setDefaultTimeout(14000);
  const tab = await context.newPage();
  await tab.goto(origin + "icon.svg");
  await tab.evaluate(() => {
    localStorage.lang = "ru";
  });
  await tab.goto(origin + "#profile");
  const click = (name) =>
    tab.getByRole("button", { name, exact: true }).click();
  const mail = tab.locator("input[name=email]");
  const password = tab.locator("input[name=password]");
  async function completeEmailAction(type, extra = {}) {
    const response = await fetch(
      emulator + "/emulator/v1/projects/demo-kitapsore-ci/oobCodes",
    );
    assert.equal(response.status, 200);
    const action = (await response.json()).oobCodes.find(
      (item) => item.email === email && item.requestType === type,
    );
    assert.ok(action, type);
    const method = type === "VERIFY_EMAIL" ? "update" : "resetPassword";
    const result = await fetch(
      emulator +
        "/identitytoolkit.googleapis.com/v1/accounts:" +
        method +
        "?key=demo-not-a-real-key",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ oobCode: action.oobCode, ...extra }),
      },
    );
    assert.equal(result.status, 200);
  }
  await click("Регистрация");
  await mail.fill(email);
  await password.fill(crypto.randomUUID());
  await click("Создать аккаунт");
  await tab.getByText("Я подтвердил почту").waitFor();
  await completeEmailAction("VERIFY_EMAIL");
  await click("Я подтвердил почту");
  await tab.locator("input[name=name]").waitFor();
  const number = await tab.locator(".identity span").innerText();
  assert.match(number, /^#\d+$/);
  const second = await context.newPage();
  await second.goto(origin + "#library");
  await second.getByText("Добавить книгу").click();
  await second.getByLabel("Название", { exact: true }).fill("Private title");
  await second.getByRole("button", { name: "Сохранить", exact: true }).click();
  const book = second.getByRole("button", {
    name: "Private title",
    exact: true,
  });
  await book.click();
  await second.locator("dialog").waitFor();
  await click("Выйти");
  await second.getByText("Книг пока нет", { exact: true }).waitFor();
  assert.equal(await second.locator("dialog").count(), 0);
  assert.equal(await second.getByText("Private title").count(), 0);
  await click("Забыли пароль?");
  await mail.fill(email);
  await click("Отправить письмо");
  await tab.getByText("Проверьте почту").waitFor();
  const newPassword = crypto.randomUUID();
  await completeEmailAction("PASSWORD_RESET", { newPassword });
  await click("Войти");
  await mail.fill(email);
  await password.fill(newPassword);
  await click("Войти");
  await tab.locator("input[name=name]").waitFor();
  assert.equal(await tab.locator(".identity span").innerText(), number);
  await second.locator(".book").waitFor({ state: "attached" });
  assert.equal(
    await second.locator(".book").getAttribute("aria-label"),
    "Private title",
  );
  console.log(
    "PASS cross-tab logout closes private details and password reset retains reader number and shelf",
  );
  const signIn = await fetch(
    emulator +
      "/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-not-a-real-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: newPassword,
        returnSecureToken: true,
      }),
    },
  );
  assert.equal(signIn.status, 200);
  const { localId: uid, idToken: token } = await signIn.json();
  const documents =
    "http://127.0.0.1:8280/v1/projects/demo-kitapsore-ci/databases/(default)/documents/";
  const read = (path, bearer = token) =>
    fetch(documents + path, { headers: { authorization: "Bearer " + bearer } });
  const counter = async () =>
    (await (await read("system/profiles", "owner")).json()).fields.last
      .integerValue;
  const before = await counter();
  await tab.locator(".card .round").click();
  await click("Удалить аккаунт");
  const choice = tab.locator('select[name="backup"]');
  assert.equal(
    await choice.evaluate((select) => select.checkValidity()),
    false,
  );
  async function submit(value, accept) {
    await choice.selectOption("discard");
    await password.fill(value);
    tab.once("dialog", (dialog) =>
      accept ? dialog.accept() : dialog.dismiss(),
    );
    await click("Удалить навсегда");
  }
  await submit(newPassword, false);
  assert.equal(await password.inputValue(), newPassword);
  await submit(crypto.randomUUID(), true);
  await tab
    .getByRole("alert")
    .filter({ hasText: "Не удалось выполнить действие" })
    .waitFor();
  assert.equal((await read("profiles/" + uid)).status, 200);
  assert.equal(await book.count(), 1);
  await tab.evaluate(async (id) => {
    const { db } = await import("/src/store.ts");
    for (const key of [id, "guest", "other"]) {
      localStorage["goal:" + key + ":2026"] = "10";
      await db.backgrounds.put({ kind: "reader", position: 30 }, key);
    }
    const transaction = db.transaction.bind(db);
    db.transaction = function (mode, tables, ...args) {
      if (
        mode === "rw" &&
        Array.isArray(tables) &&
        tables.length === db.tables.length
      ) {
        db.transaction = transaction;
        return Promise.reject(Error("simulated cleanup failure"));
      }
      return transaction(mode, tables, ...args);
    };
  }, uid);
  await submit(newPassword, true);
  await second.getByText("Книг пока нет", { exact: true }).waitFor();
  await tab.getByText("Повторить очистку").waitFor();
  await tab.reload();
  await click("Повторить очистку");
  await tab.getByText("Повторить очистку").waitFor({ state: "hidden" });
  assert.deepEqual(
    await tab.evaluate(async (id) => {
      const { db } = await import("/src/store.ts");
      return {
        books: await db.books.where("owner").equals(id).count(),
        goals: [id, "guest", "other"].map((key) =>
          localStorage.getItem("goal:" + key + ":2026"),
        ),
        backgrounds: (await db.backgrounds.toCollection().primaryKeys()).sort(),
        profile: localStorage.getItem("ks-profile:" + id),
        retry: localStorage.getItem("ks-pending-cleanup:" + id),
      };
    }, uid),
    {
      books: 0,
      goals: [null, "10", "10"],
      backgrounds: ["guest", "other"],
      profile: null,
      retry: null,
    },
  );
  for (let i = 0; i < 80; i++) {
    if ((await read("removedReaders/" + uid, "owner")).ok) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal((await read("removedReaders/" + uid, "owner")).status, 200);
  assert.equal((await read("profiles/" + uid, "owner")).status, 404);
  assert.equal((await read("profiles/" + uid)).status, 403);
  // Re-deliver the same deletion to the emulator. Do not initialize the
  // Admin SDK unless both its project and its endpoint are isolated.
  assert.equal(process.env.GCLOUD_PROJECT, "demo-kitapsore-ci");
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8280");
  const { default: handler } = await import("../server/functions/index.cjs");
  const marker = async () =>
    (await (await read("removedReaders/" + uid, "owner")).json()).fields;
  const original = await marker();
  const expires = Date.parse(original.expiresAt.timestampValue);
  await handler.removeReader.run(
    { uid },
    { timestamp: new Date(expires - 7200000).toISOString() },
  );
  assert.deepEqual(await marker(), original);
  assert.equal((await read("profiles/" + uid, "owner")).status, 404);
  assert.equal(await counter(), before);
  console.log(
    "PASS cancellation, reauthentication, Auth event, stale session rejection and scoped cleanup retry",
  );
} finally {
  await browser.close();
}
