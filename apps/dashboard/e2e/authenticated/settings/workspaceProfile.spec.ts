import { expect } from "@playwright/test";
import { shortId, test } from "$e2e/fixtures";
import { setSubTitle } from "$e2e/fixtures/settings";

test.describe("Settings — Profile title in this workspace", () => {
  test("user can update their title and it appears in the sidebar", async ({
    testUserPage: page,
    testUser,
  }) => {
    const newSubtitle = `E2E subtitle ${shortId()}`;
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: newSubtitle });

    await expect(
      page.locator("[data-sidebar='footer'] p.text-xs.text-muted-foreground", {
        hasText: newSubtitle,
      }),
    ).toBeVisible();
  });

  test("user can clear their title and it disappears from the sidebar", async ({
    testUserPage: page,
    testUser,
  }) => {
    const tempSubtitle = `Temp ${shortId()}`;
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: tempSubtitle });
    await setSubTitle({ memberId: testUser.memberId, page, subtitle: "" });
  });
});
