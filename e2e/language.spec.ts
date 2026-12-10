import { expect, test, type Page } from "@playwright/test";

const TELUGU = /[ఀ-౿]/;

// Records what the TV would say instead of speaking it.
async function recordSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: { text: string; lang: string }[] };
    w.__spoken = [];
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      voice: unknown = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const voices = [
      { lang: "en-IN", name: "English (India)" },
      { lang: "te-IN", name: "Telugu" },
    ];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => voices,
        cancel: () => undefined,
        speak: (u: FakeUtterance) => w.__spoken.push({ text: u.text, lang: u.lang }),
        addEventListener: () => undefined,
      },
    });
  });
}

const spoken = (page: Page) =>
  page.evaluate(() => (window as unknown as { __spoken: { text: string; lang: string }[] }).__spoken);

test("English by default; the Telugu switch changes the phone and the TV and survives a reload", async ({ page }) => {
  await page.goto("/demo");
  const phone = page.getByRole("region", { name: "Patient's phone" });
  const tv = page.getByRole("region", { name: "Waiting-room TV" });
  const status = phone.getByTestId("patient-status");

  await expect(status).toContainText("people ahead of you");
  await expect(status).not.toContainText(TELUGU);
  await expect(tv.getByText("Now serving").first()).toBeVisible();
  await expect(phone.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");

  await phone.getByRole("button", { name: "తెలుగు" }).click();
  await expect(status).toContainText("మీ ముందు");
  await expect(status).not.toContainText("people ahead");
  // One language at a time, and the TV pane follows the same choice.
  await expect(tv.getByText("ఇప్పుడు").first()).toBeVisible();
  await expect(tv.getByText("Now serving")).toHaveCount(0);

  await page.reload();
  await expect(status).toContainText("మీ ముందు");
  await expect(tv.getByRole("button", { name: "తెలుగు" })).toHaveAttribute("aria-pressed", "true");

  // The full-screen TV and the patient's own page on this device remember it too.
  const tvHref = await tv.getByRole("link", { name: "Open TV" }).getAttribute("href");
  const href = await phone.getByRole("link", { name: "Open page" }).getAttribute("href");
  await page.goto(tvHref!);
  await expect(page.locator("[data-lang]")).toHaveAttribute("data-lang", "te");
  await expect(page.getByText("ఇప్పుడు").first()).toBeAttached();
  await page.goto(href!);
  await expect(page.getByTestId("patient-status")).toContainText("మీ ముందు");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByTestId("patient-status")).toContainText("people ahead of you");
  await expect(page.getByTestId("patient-status")).not.toContainText(TELUGU);
  await page.reload();
  await expect(page.getByTestId("patient-status")).toContainText("people ahead of you");
});

test("the TV call-out is in English by default and in Telugu when the TV is set to Telugu", async ({ page }) => {
  await recordSpeech(page);
  await page.goto("/demo");
  const desk = page.getByRole("region", { name: "Front desk" });
  const tv = page.getByRole("region", { name: "Waiting-room TV" });
  await tv.getByRole("button", { name: "Turn on call-out sound" }).click();

  await desk.getByTestId("call-next").click();
  await expect(desk.getByTestId("current-number")).toHaveText("24");
  await expect.poll(() => spoken(page)).toEqual([
    { text: "Token number 24. Please come to room 1.", lang: "en-IN" },
  ]);

  await tv.getByRole("button", { name: "తెలుగు" }).click();
  await desk.getByTestId("call-next").click();
  await expect(desk.getByTestId("current-number")).toHaveText("25");
  await expect.poll(async () => (await spoken(page)).at(-1)).toEqual({
    text: "టోకెన్ నంబర్ 25. గది 1కి రండి.",
    lang: "te-IN",
  });
});
