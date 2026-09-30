import { expect, test } from "@playwright/test";
import recapCopy from "@reintersect/copy/messages/en/calls-recap.json" with { type: "json" };
import {
  MEMBER_STORAGE_STATE,
  READY_RECAP_TOKEN,
  RECAP_CIRCLE_NAME,
  recapPath,
} from "$e2e/fixtures/shareData";

const LINKED_SEGMENT = 12;

test.use({ storageState: MEMBER_STORAGE_STATE });

test("shows a signed-in member the way back to the recap in Reintersect", async ({ page }) => {
  await page.goto(`${recapPath(READY_RECAP_TOKEN)}?segment=${LINKED_SEGMENT}`);

  const banner = page.getByRole("link", { name: recapCopy.calls_recap_share_member_note });

  await expect(banner).toBeVisible();
  await expect(banner).toContainText(RECAP_CIRCLE_NAME);
  await expect(banner).toHaveAttribute("href", /[?&]source=share(?:&|$)/u);
  await expect(banner).toHaveAttribute(
    "href",
    new RegExp(`[?&]segment=${LINKED_SEGMENT}(?:&|$)`, "u"),
  );
});

test("keeps the pill hidden for this link for the rest of the session", async ({ page }) => {
  const viewerChecks: string[] = [];

  await page.goto(recapPath(READY_RECAP_TOKEN));

  const banner = page.getByRole("link", { name: recapCopy.calls_recap_share_member_note });

  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: recapCopy.calls_recap_share_member_dismiss }).click();
  await expect(banner).toHaveCount(0);

  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/viewer/"))
      viewerChecks.push(request.url());
  });
  await page.reload({ waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(viewerChecks).toEqual([]);
});
