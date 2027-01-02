const integration = process.env.KS_INTEGRATION === "1";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CI ? "chromium" : "chrome",
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto(
    integration
      ? "http://127.0.0.1:5274/#profile"
      : "http://127.0.0.1:5174/#profile",
  );
  await p.locator(".card").waitFor();
  await p.getByText(/Қонақ сөресі бөлек сақталады/).waitFor();
  await p.getByText("Рус", { exact: true }).first().click();
  await p.getByText(/Аккаунт не синхронизирует полку/).waitFor();
  await p.getByText(/Гостевая полка хранится отдельно/).waitFor();
  const profileUrl = p.url();
  await p.locator(".cta").click();
  await p.getByText("Добавить книгу").click();
  await p.getByLabel("Название").fill("Гостевая книга");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".book").waitFor();
  await p.goto(profileUrl);
  await p.locator(".metrics b").first().filter({ hasText: "1" }).waitFor();
  const email = integration
      ? process.env.KS_EMAIL
      : "reader-" + Date.now() + "@example.com",
    password = integration ? process.env.KS_PASSWORD : crypto.randomUUID();
  await p.getByText("Регистрация").click();
  const fill = async () => {
    await p.locator("[name=email]").fill(email);
    await p.locator("[name=password]").fill(password);
  };
  await fill();
  await p.getByText("Создать аккаунт").click();
  await p.getByText("Я подтвердил почту").waitFor();
  assert.equal(
    await p.locator(".identity span").innerText(),
    "Локальная полка",
  );
  let code;
  for (let i = 0; i < 20 && !code; i++) {
    const r = await fetch(
      integration
        ? "http://127.0.0.1:9299/emulator/v1/projects/demo-kitapsore-ci/oobCodes"
        : "http://127.0.0.1:9099/emulator/v1/projects/demo-kitapsore/oobCodes",
    );
    code = (await r.json()).oobCodes.find((o) => o.email === email);
    if (!code) await p.waitForTimeout(200);
  }
  assert.ok(code);
  const res = await fetch(
    (integration ? "http://127.0.0.1:9299" : "http://127.0.0.1:9099") +
      "/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-not-a-real-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: code.oobCode }),
    },
  );
  assert.ok(res.ok);
  await p.getByText("Я подтвердил почту").click();
  await p.locator("input[name=name]").fill("Test Reader");
  assert.equal((await p.locator(".metrics b").first().innerText()).trim(), "0");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".identity h2").getByText("Test Reader").waitFor();
  const id = await p.locator(".identity span").innerText();
  assert.match(id, /^#\d+$/);
  await p.reload();
  await p.locator(".identity h2").getByText("Test Reader").waitFor();
  await p.locator(".cta").click();
  await p.getByText("Добавить книгу").click();
  await p.getByLabel("Название").fill("Абай жолы");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".book").waitFor();
  await p.goto(
    integration
      ? "http://127.0.0.1:5274/#profile"
      : "http://127.0.0.1:5174/#profile",
  );
  await p
    .locator(".metrics b")
    .first()
    .getByText("1")
    .or(p.locator(".metrics b").first().filter({ hasText: "1" }))
    .first()
    .waitFor();

  await p.screenshot({ path: "test-results/account.png" });
  await p.locator(".card .round").click();
  await p.locator(".presets").getByText("Степь").click();
  await p.locator(".card .bg-steppe").waitFor();
  await p
    .locator(".background-picker input[type=file]")
    .setInputFiles("public/reader.png");
  await p.locator(".card .bg-custom img").waitFor();
  await p.reload();
  await p.locator(".card .bg-custom img").waitFor();
  await p.getByText("Удалить фото").click();
  await p.locator(".card .bg-reader").waitFor();
  await p.locator(".presets").getByText("Книги").click();
  await p.locator(".card .bg-books").waitFor();
  await p.locator('aside a[href="#profile"]').click();

  await p.evaluate(async () => {
    const { prepareMigration } = await import("/src/migrationStore.ts");
    window.pendingMigration = await prepareMigration(
      new AbortController().signal,
    );
  });
  await p.getByText("Выйти").click();
  await p.getByText("Войти в KitapSöre").waitFor();
  assert.equal((await p.locator(".metrics b").first().innerText()).trim(), "1");
  await p.locator(".cta").click();
  await p.locator(".book").waitFor();
  assert.equal(
    await p.locator(".book").getAttribute("aria-label"),
    "Гостевая книга",
  );
  await p.goto(profileUrl);
  console.log("PASS separate guest shelf after registration and logout");
  await fill();
  await p.getByText("Войти", { exact: true }).click();
  await p.locator(".identity h2").getByText("Test Reader").waitFor();

  const migration = await p.evaluate(async () => {
    try {
      await window.pendingMigration.save();
      return "unexpected commit";
    } catch (error) {
      return error.name;
    } finally {
      delete window.pendingMigration;
    }
  });
  assert.equal(migration, "AbortError");
  console.log(
    "PASS logout invalidates migration even after login to the same account",
  );

  assert.equal(await p.locator(".identity span").innerText(), id);
  await p.locator(".card .bg-books").waitFor();
  console.log("PASS local profile background upload, delete and persistence");

  console.log(
    "PASS emulator verification, profile edit, session reload, logout and login",
    id,
  );
  await p.getByText("Выйти").click();
  // The emulator registers handlers after a blocking, optional CDN script.
  const styles =
    /^https:\/\/(?:unpkg\.com\/material-components-web@10\/|fonts\.googleapis\.com\/)/;
  await p.context().route(styles, (route) => route.abort());
  const popup = p.waitForEvent("popup");
  await p.getByText("Войти через Google").click();
  const win = await popup;
  await win.waitForLoadState("domcontentloaded");
  await p.context().unroute(styles);
  await win.getByText("Add new account", { exact: false }).click();
  const googleEmail = "google-" + Date.now() + "@example.com";
  await win.locator("input").first().fill(googleEmail);
  await win.locator("input").nth(1).fill("Google Reader");
  await win.getByText("Sign in with Google.com", { exact: true }).click();
  await p.locator(".identity h2").getByText("Google Reader").waitFor();
  const googleId = await p.locator(".identity span").innerText();
  assert.notEqual(googleId, id);
  assert.equal((await p.locator(".metrics b").first().innerText()).trim(), "0");

  console.log("PASS Google emulator, distinct profile", googleId);
  await p.locator(".card .bg-reader").waitFor();
  await p.locator(".card .round").click();
  const download = p.waitForEvent("download");
  await p.locator(".sample-link").click();
  const file = await download;
  await file.saveAs("test-results/sample.zip");
  for (let i = 0; i < 2; i++) {
    await p
      .locator('input[accept=".zip,.json"]')
      .setInputFiles("test-results/sample.zip");
    await p.getByText("Объединить", { exact: true }).click();
    await p.locator("dialog").waitFor({ state: "hidden" });
  }
  await p.locator(".cta").click();
  await p.locator(".book").last().waitFor();
  assert.equal(await p.locator(".book").count(), 12);
  await p.getByRole("button", { name: "Показать обложки" }).click();
  await p.locator(".grid .cover").first().waitFor();
  await p
    .locator(".grid .cover")
    .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
  await p.screenshot({ path: "test-results/sample-library.png" });
  console.log("PASS 12 imported covers, idempotent merge, profile isolation");
  if (integration) {
    await p.goto(profileUrl.replace("#profile", "#settings"));
    await p
      .getByRole("button", { name: "Удалить аккаунт", exact: true })
      .click();
    await p.locator('select[name="backup"]').selectOption("saved");
    await p.getByText("Подтвердите вход через Google.").waitFor();
    await p.context().route(styles, (route) => route.abort());
    const challenge = p.waitForEvent("popup");
    p.once("dialog", (dialog) => dialog.accept());
    await p.getByRole("button", { name: "Удалить навсегда" }).click();
    const reauth = await challenge;
    await reauth.getByText(googleEmail, { exact: false }).click();
    await p.locator(".identity h2").getByText("Гость").waitFor();
    await p.locator(".cta").click();
    await p
      .getByRole("button", { name: "Гостевая книга", exact: true })
      .waitFor();
    assert.equal(await p.locator(".book").count(), 1);
    console.log(
      "PASS Google reauthentication and guest shelf after account deletion",
    );
  }
} finally {
  await browser.close();
}
