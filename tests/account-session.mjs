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
} finally {
  await browser.close();
}
