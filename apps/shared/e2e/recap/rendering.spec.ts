import { expect, test } from "@playwright/test";
import { layoutShiftScore, recapOpened } from "$e2e/fixtures/recapPage";
import {
  READY_CALL_TITLE,
  READY_RECAP_TOKEN,
  READY_SUMMARY_HEADLINE,
  RECAP_CIRCLE_NAME,
  recapPath,
  SEEDED_TRANSCRIPT_AND_CHAT,
} from "$e2e/fixtures/shareData";

const LAYOUT_SHIFT_BUDGET = 0.01;

test.describe("server-rendered recap", () => {
  test("sends the summary and no transcript, chat or circle in the HTML", async ({ request }) => {
    const response = await request.get(recapPath(READY_RECAP_TOKEN));

    expect(response.status()).toBe(200);

    const html = await response.text();

    expect(html).toContain(READY_CALL_TITLE);
    expect(html).toContain(READY_SUMMARY_HEADLINE);
    expect(SEEDED_TRANSCRIPT_AND_CHAT.filter((text) => html.includes(text))).toEqual([]);
    expect(html).not.toContain(RECAP_CIRCLE_NAME);
  });

  test("hydrates without shifting the layout", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium reports layout shifts");

    const opened = recapOpened(page);

    await page.goto(recapPath(READY_RECAP_TOKEN));
    await opened;

    expect(await layoutShiftScore(page)).toBeLessThan(LAYOUT_SHIFT_BUDGET);
  });
});

test.describe("server-rendered recap without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows the recap and its summary before hydration", async ({ page }) => {
    await page.goto(recapPath(READY_RECAP_TOKEN));

    await expect(page.getByRole("heading", { level: 1 })).toContainText(READY_CALL_TITLE);
    await expect(page.getByText(READY_SUMMARY_HEADLINE, { exact: true })).toBeVisible();
  });
});
