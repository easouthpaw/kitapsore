import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto("http://127.0.0.1:5174/#profile");
  await p.locator(".card").waitFor();
  await p.getByText("Рус", { exact: true }).first().click();
  const email = "reader-" + Date.now() + "@example.com",
    password = crypto.randomUUID();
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
      "http://127.0.0.1:9099/emulator/v1/projects/demo-kitapsore/oobCodes",
    );
    code = (await r.json()).oobCodes.find((o) => o.email === email);
    if (!code) await p.waitForTimeout(200);
  }
  assert.ok(code);
  const res = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-not-a-real-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: code.oobCode }),
    },
  );
  assert.ok(res.ok);
  await p.getByText("Я подтвердил почту").click();
  await p.locator("input[name=name]").fill("Айболат");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".identity h2").getByText("Айболат").waitFor();
  const id = await p.locator(".identity span").innerText();
  assert.match(id, /^#\d+$/);
  await p.reload();
  await p.locator(".identity h2").getByText("Айболат").waitFor();
  await p.locator(".cta").click();
  await p.getByText("Добавить книгу").click();
  await p.getByLabel("Название").fill("Абай жолы");
  await p.getByText("Сохранить", { exact: true }).click();
  await p.locator(".book").waitFor();
  await p.goto("http://127.0.0.1:5174/#profile");
  await p
    .locator(".metrics b")
    .first()
    .getByText("1")
    .or(p.locator(".metrics b").first().filter({ hasText: "1" }))
    .first()
    .waitFor();
  await p.screenshot({ path: "test-results/account.png" });
  await p.getByText("Выйти").click();
  await p.getByText("Войти в KitapSöre").waitFor();
  assert.equal((await p.locator(".metrics b").first().innerText()).trim(), "0");
  await fill();
  await p.getByText("Войти", { exact: true }).click();
  await p.locator(".identity h2").getByText("Айболат").waitFor();
  assert.equal(await p.locator(".identity span").innerText(), id);
  console.log(
    "PASS emulator verification, profile edit, session reload, logout and login",
    id,
  );
  await p.getByText("Выйти").click();
  const popup = p.waitForEvent("popup");
  await p.getByText("Войти через Google").click();
  const win = await popup;
  await win.waitForLoadState();
  await win.getByText("Add new account", { exact: false }).click();
  await win
    .locator("input")
    .first()
    .fill("google-" + Date.now() + "@example.com");
  await win.locator("input").nth(1).fill("Google Reader");
  await win.getByText("Sign in with Google.com", { exact: true }).click();
  await p.locator(".identity h2").getByText("Google Reader").waitFor();
  const googleId = await p.locator(".identity span").innerText();
  assert.notEqual(googleId, id);
  assert.equal((await p.locator(".metrics b").first().innerText()).trim(), "0");
  console.log("PASS Google emulator, distinct profile", googleId);
} finally {
  await browser.close();
}
