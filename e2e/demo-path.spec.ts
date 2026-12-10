import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Expected while the test itself has cut the network.
    if (/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::ERR/.test(text)) return;
    errors.push(text);
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  return errors;
}

test("the 60-second demo path", async ({ page, browser }) => {
  const errors = trackConsoleErrors(page);

  // 1. Open /demo: three screens side by side.
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  const tv = page.getByRole("region", { name: "Waiting-room TV" });
  const phonePane = page.getByRole("region", { name: "Patient's phone" });
  await expect(desk).toBeVisible();
  await expect(tv).toBeVisible();
  await expect(phonePane).toBeVisible();
  const tvNow = tv.getByTestId("tv-now").first();
  await expect(tvNow).toHaveText("23");

  // 2. Issue a token. The slip appears and the TV queue grows.
  await desk.getByTestId("issue-token").click();
  const slip = desk.getByTestId("issued-slip");
  await expect(slip).toBeVisible();
  await expect(slip.getByTestId("slip-number")).toHaveText("28");
  await expect(tv.getByTestId("tv-next").first()).toContainText("28");
  await expect(phonePane.getByTestId("patient-number")).toHaveText("28");

  // 3. "Scan" the slip's QR: the code is a real PNG and the link opens with no login.
  const href = await slip.getByTestId("slip-link").getAttribute("href");
  expect(href).toMatch(/^\/t\/[A-Za-z0-9_-]{16,}$/);
  const qr = await page.request.get(`/api/qr/${href!.split("/").pop()}`);
  expect(qr.status()).toBe(200);
  expect(qr.headers()["content-type"]).toBe("image/png");

  const phoneContext = await browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await phoneContext.newPage();
  const phoneErrors = trackConsoleErrors(phone);
  await phone.goto(href!);
  await expect(phone.getByTestId("patient-number")).toHaveText("28");
  await expect(phone.getByTestId("patient-status")).toContainText("4 people ahead of you");
  await expect(phone.getByTestId("patient-wait")).toContainText(/About \d+ to \d+ min/);
  // No sideways scroll at 360px.
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // 4. Call next: the TV rolls and the phone updates within a beat.
  await desk.getByTestId("call-next").click();
  await expect(tvNow).toHaveText("24");
  await expect(phonePane.getByTestId("patient-status")).toContainText("3 people ahead of you");
  await expect(phone.getByTestId("patient-status")).toContainText("3 people ahead of you", {
    timeout: 8_000,
  });
  await expect(phone.getByTestId("patient-now")).toHaveText("24");

  // 5. Kill the phone's network: it says so, then recovers.
  await phoneContext.setOffline(true);
  await expect(phone.getByTestId("reconnecting")).toContainText(/Last updated \d+s ago, reconnecting/, {
    timeout: 15_000,
  });
  await desk.getByTestId("call-next").click();
  await expect(tvNow).toHaveText("25");
  await phoneContext.setOffline(false);
  await expect(phone.getByTestId("live-ok")).toBeVisible({ timeout: 15_000 });
  await expect(phone.getByTestId("patient-status")).toContainText("2 people ahead of you");

  expect(errors, "console errors on /demo").toEqual([]);
  expect(phoneErrors, "console errors on the patient page").toEqual([]);
  await phoneContext.close();
});
