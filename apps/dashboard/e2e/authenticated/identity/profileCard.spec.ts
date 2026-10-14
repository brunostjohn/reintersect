import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { openCircleChat, streamMessageById } from "$e2e/fixtures/circleChat";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";
import {
  getMemberProfileCard,
  openMemberHoverCard,
  seedChatLine,
  testUserCircleTest as test,
} from "$e2e/fixtures/identity";

const PROFILE_URL = "/settings/profile";

test.describe("Profile card", () => {
  test("a bio and a link set in settings show on the hover card another member sees", async ({
    testUser,
    testUserCircle,
    testUserPage,
    userPage,
  }) => {
    const bio = `Runs pricing and the launch plan ${shortId()}`;
    const handle = `e2e-${shortId()}`;
    const link = `https://github.com/${handle}`;
    const message = await seedChatLine({
      authorMemberId: testUser.memberId,
      circle: testUserCircle,
      text: `Pricing draft is in the doc ${shortId()}`,
    });

    await testUserPage.emulateMedia({ reducedMotion: "reduce" });
    await testUserPage.goto(PROFILE_URL, { waitUntil: "load" });
    await waitForAppStartup(testUserPage);

    const fields = testUserPage.locator("[data-profile-card-fields]");
    const preview = testUserPage.locator("[data-profile-card-preview]");
    await expect(fields).toBeVisible({ timeout: 30_000 });

    await fields.getByLabel("Bio", { exact: true }).fill(bio);
    await fields.getByRole("button", { name: "Add link", exact: true }).click();

    const linkInput = fields.getByRole("textbox", { name: "Link 1", exact: true });
    await expect(linkInput).toBeFocused();
    await linkInput.fill(`github.com/${handle}`);
    await linkInput.press("Tab");

    await expect(preview.locator("[data-member-bio]")).toHaveText(bio);
    await expect(preview.locator('[data-profile-link="github"]')).toHaveAttribute("href", link);
    await expect
      .poll(() => getMemberProfileCard(testUser.memberId), {
        message: "the bio and the link are saved on the member's profile card",
      })
      .toEqual({ bio, links: [link] });

    await userPage.emulateMedia({ reducedMotion: "reduce" });
    await openCircleChat({ page: userPage, circle: testUserCircle });

    const row = streamMessageById(userPage, message.id);
    await expect(row).toBeVisible();

    const card = await openMemberHoverCard({
      page: userPage,
      trigger: row.getByRole("link", { name: testUser.firstName }),
      memberId: testUser.memberId,
    });

    await expect(card.locator("[data-member-bio]")).toHaveText(bio);
    await expect(card.getByRole("link", { name: handle })).toHaveAttribute("href", link);
  });
});
