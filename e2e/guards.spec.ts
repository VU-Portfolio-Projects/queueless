import { expect, test } from "@playwright/test";

test("landing page explains the app and leads to the demo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByTestId("try-demo").click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByRole("region", { name: "Front desk" })).toBeVisible();
});

test("staff routes need a sign-in, and one click provides it", async ({ page }) => {
  await page.goto("/c/sri-sai/desk");
  await expect(page).toHaveURL(/\/signin\?clinic=sri-sai&role=desk/);
  await page.getByRole("button", { name: /Continue as front desk/ }).click();
  await expect(page).toHaveURL(/\/c\/sri-sai\/desk$/);
  await expect(page.getByRole("heading", { name: "Front desk" })).toBeVisible();

  // A desk sign-in is not a doctor sign-in.
  await page.goto("/c/sri-sai/doctor");
  await expect(page).toHaveURL(/\/signin\?clinic=sri-sai&role=doctor/);
});

test("the staff feed is closed to the public and public feeds carry no names", async ({ request }) => {
  const staff = await request.get("/api/clinics/sri-sai/state?view=staff");
  expect(staff.status()).toBe(401);

  const pub = await request.get("/api/clinics/sri-sai/state");
  expect(pub.status()).toBe(200);
  const body = JSON.stringify(await pub.json());
  expect(body).not.toMatch(/name":"(?!Sri Sai Clinic|Dr\.)/);
  expect(body).not.toContain("phone");
  expect(body).not.toContain("publicId");
});

test("a double tap on Issue token makes one token", async ({ page }) => {
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  await expect(desk.getByTestId("issue-token")).toBeVisible();
  await desk.getByTestId("issue-token").dblclick();
  await expect(desk.getByTestId("slip-number")).toHaveText("28");
  // Give a second token every chance to show up, then check it did not.
  await page.waitForTimeout(2500);
  const numbers = await desk.getByTestId("waiting-list").locator("li .num").allTextContents();
  expect(numbers).toEqual(["24", "25", "26", "27", "28"]);
});

test("desk keys: N starts a token, Space calls next", async ({ page }) => {
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  await expect(desk.getByTestId("current-number")).toHaveText("23");
  // The key handler attaches on hydration, so retry until it lands.
  await expect(async () => {
    await page.locator("body").press("n");
    await expect(desk.getByLabel("Patient name")).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.type("Sample Patient");
  await page.keyboard.press("Enter");
  await expect(desk.getByTestId("slip-number")).toHaveText("28");
  await desk.getByLabel("Patient name").blur();
  await page.locator("body").press("Space");
  await expect(desk.getByTestId("current-number")).toHaveText("24");
});

test("a skipped patient tells the desk they are back; the desk puts them front, after 3, or at the end", async ({
  page,
}) => {
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  const phone = page.getByRole("region", { name: "Patient's phone" });
  const line = () => desk.getByTestId("waiting-list").locator("li .num").allTextContents();
  // The desk draws each change at once; wait for the Server Action itself to answer,
  // so the reload below cannot cancel one still in flight.
  const act = async (target: ReturnType<typeof desk.getByRole>) => {
    const answered = page.waitForResponse((r) => r.request().headers()["next-action"] !== undefined);
    await target.click();
    await answered;
  };

  // The phone follows token 27 (the newest slip). Call until 27 is up, then skip it.
  for (const n of ["24", "25", "26", "27"]) {
    await desk.getByTestId("call-next").click();
    await expect(desk.getByTestId("current-number")).toHaveText(n);
  }
  await expect(phone.getByTestId("patient-status")).toContainText("Your turn now");
  // English first, Telugu underneath.
  await expect(phone.getByTestId("patient-status").locator("p").first()).toHaveText(/^Your turn now/);
  await expect(phone.getByTestId("patient-status").locator("p").nth(1)).toHaveClass(/\bte\b/);
  await desk.getByRole("button", { name: "Skip", exact: true }).click();
  await phone.getByTestId("tell-desk").click();
  await expect(desk.getByTestId("skipped-list")).toContainText("Says they're back");

  // Make a line: 28 to 35.
  for (let n = 28; n <= 35; n++) {
    await desk.getByTestId("issue-token").click();
    await expect(desk.getByTestId("slip-number")).toHaveText(String(n));
  }

  // A few places down: after the next 3 waiting.
  await act(desk.getByRole("button", { name: "Put token 27 after the next 3 waiting" }));
  await expect.poll(line).toEqual(["28", "29", "30", "27", "31", "32", "33", "34", "35"]);

  // End of the line: call 28, skip it (29 is called), put 28 at the end.
  await act(desk.getByTestId("call-next"));
  await expect(desk.getByTestId("current-number")).toHaveText("28");
  await act(desk.getByRole("button", { name: "Skip", exact: true }));
  await expect(desk.getByTestId("current-number")).toHaveText("29");
  await act(desk.getByRole("button", { name: "Put token 28 at the end of the line" }));
  await expect.poll(line).toEqual(["30", "27", "31", "32", "33", "34", "35", "28"]);

  // Front of the line: skip 29 (30 is called), put 29 at the front.
  await act(desk.getByRole("button", { name: "Skip", exact: true }));
  await expect(desk.getByTestId("current-number")).toHaveText("30");
  await act(desk.getByRole("button", { name: "Put token 29 at the front of the line" }));
  await expect.poll(line).toEqual(["29", "27", "31", "32", "33", "34", "35", "28"]);

  // The server agrees after a reload, and calls in that order.
  await page.reload();
  await expect.poll(line).toEqual(["29", "27", "31", "32", "33", "34", "35", "28"]);
  for (const n of ["29", "27"]) {
    await desk.getByTestId("call-next").click();
    await expect(desk.getByTestId("current-number")).toHaveText(n);
  }
});

test("unknown pages and tokens get the custom 404", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "This number isn't in the queue" })).toBeVisible();
  await page.goto("/t/AAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "This number isn't in the queue" })).toBeVisible();
});

test("no sideways scroll at 360px on the main screens", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  for (const path of ["/", "/demo", "/signin", "/c/sri-sai/display"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `${path} is ${width}px wide`).toBeLessThanOrEqual(360);
  }
  await context.close();
});
