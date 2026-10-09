import { expect, test } from "@playwright/test";
import viewerCopy from "@reintersect/copy/messages/en/public-links-viewer.json" with {
  type: "json",
};
import { publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
import { PUBLIC_POST_LINK } from "$e2e/fixtures/publicLinkData";
import { MEMBER_STORAGE_STATE } from "$e2e/fixtures/shareData";

test.use({ storageState: MEMBER_STORAGE_STATE });

test("points a signed-in member at the original instead of the sign-up banner", async ({
  page,
}) => {
  await page.goto(publicLinkPath(PUBLIC_POST_LINK));

  const pill = page.getByRole("link", { name: viewerCopy.public_links_viewer_member_note });

  await expect(pill).toBeVisible();
  await expect(pill).toContainText(viewerCopy.public_links_viewer_member_open_in_app);
  await expect(page.getByTestId("connect-viewer-conversion-banner")).toHaveCount(0);
});
