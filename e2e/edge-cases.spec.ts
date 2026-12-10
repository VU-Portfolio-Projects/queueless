import { expect, test } from "@playwright/test";

test("two desks issuing at the same moment never share a number", async ({ page, context }) => {
  await page.goto("/demo");
  const second = await context.newPage(); // Same cookies, so the same demo clinic.
  await second.goto("/demo");
  const issueA = page.getByTestId("issue-token");
  const issueB = second.getByTestId("issue-token");
  await expect(issueA).toBeVisible();
  await expect(issueB).toBeVisible();
  // Let both pages hydrate before racing them.
  await page.waitForLoadState("networkidle");
  await second.waitForLoadState("networkidle");

  for (let round = 0; round < 3; round++) {
    await Promise.all([issueA.click(), issueB.click()]);
    // Each desk gets its own confirmed slip; between them they hold the two new numbers.
    const pair = [27 + round * 2 + 1, 27 + round * 2 + 2];
    await expect(async () => {
      const got = [
        Number(await page.getByTestId("slip-number").textContent({ timeout: 500 })),
        Number(await second.getByTestId("slip-number").textContent({ timeout: 500 })),
      ].sort((a, b) => a - b);
      expect(got).toEqual(pair);
    }).toPass({ timeout: 15_000 });
  }
  await expect(page.getByTestId("waiting-list").locator("li .num").last()).toHaveText("33");
  const numbers = await page.getByTestId("waiting-list").locator("li .num").allTextContents();
  expect(numbers).toEqual(["24", "25", "26", "27", "28", "29", "30", "31", "32", "33"]);
});

test("doctor break pauses the wait and shows on the TV; closing the day gives a summary", async ({
  page,
  context,
}) => {
  await page.goto("/demo");
  const tv = page.getByRole("region", { name: "Waiting-room TV" });
  const phone = page.getByRole("region", { name: "Patient's phone" });
  const desk = page.getByRole("region", { name: "Front desk" });
  await expect(phone.getByTestId("patient-wait")).toBeVisible();

  // The demo visitor holds both roles, so the doctor console opens directly.
  const doctor = await context.newPage();
  const slug = new URL((await desk.getByRole("link", { name: "Open desk" }).getAttribute("href"))!, page.url())
    .pathname.split("/")[2];
  await doctor.goto(`/c/${slug}/doctor`);
  await doctor.getByRole("button", { name: "Take a break" }).click();
  await expect(doctor.getByRole("button", { name: "End break" })).toBeVisible();
  await expect(doctor.getByTestId("call-next")).toBeDisabled();

  // The other tab hears about it over BroadcastChannel (or its next poll).
  await expect(tv.getByText("Doctor on a break")).toBeVisible();
  await expect(phone.getByText("The wait time is paused")).toBeVisible();
  await expect(phone.getByTestId("patient-wait")).toHaveCount(0);

  await doctor.getByRole("button", { name: "End break" }).click();
  await expect(tv.getByText("Doctor on a break")).toHaveCount(0);
  await expect(phone.getByTestId("patient-wait")).toBeVisible();

  // Close the day from the desk.
  await desk.getByRole("button", { name: "Close the day" }).click();
  await desk.getByRole("button", { name: "Yes, close the day" }).click();
  await expect(desk.getByTestId("day-summary")).toContainText("Tokens issued");
  await expect(tv.getByText("Closed for today").first()).toBeVisible();
  await expect(phone.getByText("The clinic has closed for today.")).toBeVisible();

  // A new session numbers from 1 again.
  await desk.getByRole("button", { name: "Start a new session" }).click();
  await desk.getByTestId("issue-token").click();
  await expect(desk.getByTestId("slip-number")).toHaveText("1");
});

test("the token link has a share image and its feed exposes nobody else", async ({ page, request }) => {
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  await desk.getByLabel("Patient name").fill("Sample Patient");
  await desk.getByTestId("issue-token").click();
  const href = await desk.getByTestId("slip-link").getAttribute("href");
  const id = href!.split("/").pop()!;

  const og = await request.get(`/t/${id}/opengraph-image`);
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toContain("image/png");

  const feed = await request.get(`/api/tokens/${id}`);
  expect(feed.status()).toBe(200);
  const body = JSON.stringify(await feed.json());
  expect(body).toContain("Sample Patient");
  for (const other of ["Chandu", "Usha", "Hari", "Raju", "phone"]) expect(body).not.toContain(other);
});
