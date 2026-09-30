import { expect, test } from "@playwright/test";
import recapCopy from "@reintersect/copy/messages/en/calls-recap.json" with { type: "json" };
import {
  EXPIRED_RECAP_TOKEN,
  recapPath,
  UNKNOWN_RECAP_TOKEN,
  WRITING_RECAP_TOKEN,
} from "$e2e/fixtures/shareData";

test.describe("recap link states", () => {
  for (const [name, token] of [
    ["an unknown", UNKNOWN_RECAP_TOKEN],
    ["an expired guest", EXPIRED_RECAP_TOKEN],
  ] as const) {
    test(`answers ${name} link with the missing page and a 404`, async ({ page }) => {
      const response = await page.goto(recapPath(token));

      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        recapCopy.calls_recap_share_missing_title,
      );
      await expect(page.getByText(recapCopy.calls_recap_share_missing_hint)).toBeVisible();
    });
  }

  test("tells a visitor the recap is still being written", async ({ page }) => {
    const response = await page.goto(recapPath(WRITING_RECAP_TOKEN));

    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      recapCopy.calls_recap_share_not_ready_title,
    );
    await expect(page.getByText(recapCopy.calls_recap_share_not_ready_hint)).toBeVisible();
    await expect(page.getByText(recapCopy.calls_recap_writing_summary)).toBeVisible();
  });
});
