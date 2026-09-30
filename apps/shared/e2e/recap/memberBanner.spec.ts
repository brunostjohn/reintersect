import { expect, test } from "@playwright/test";
import recapCopy from "@reintersect/copy/messages/en/calls-recap.json" with { type: "json" };
import { READY_CALL_TITLE, READY_RECAP_TOKEN, recapPath } from "$e2e/fixtures/shareData";

test("shows an anonymous visitor no member banner", async ({ page }) => {
  const viewerChecked = page.waitForResponse((response) =>
    new URL(response.url()).pathname.startsWith("/api/viewer/recap/"),
  );

  await page.goto(recapPath(READY_RECAP_TOKEN));

  const viewer = await viewerChecked;

  expect(await viewer.json()).toEqual({ member: false });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(READY_CALL_TITLE);
  await expect(
    page.getByRole("link", { name: recapCopy.calls_recap_share_member_note }),
  ).toHaveCount(0);
});
