import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { openCircleChat, streamMessageById } from "$e2e/fixtures/circleChat";
import {
  memberDisplayName,
  openAppHome,
  openMemberHoverCard,
  seedChatLine,
  setMemberCustomStatus,
  testUserCircleTest as test,
} from "$e2e/fixtures/identity";

const PRESENCE_TIMEOUT_MS = 30_000;

test.describe("Member hover card", () => {
  test("hovering an author's name shows who they are, their presence and status, and Message opens the DM", async ({
    adminPage,
    testUser,
    testUserCircle,
    testUserPage,
  }) => {
    const name = memberDisplayName(testUser);
    const status = `Heads down on pricing ${shortId()}`;
    const message = await seedChatLine({
      authorMemberId: testUser.memberId,
      circle: testUserCircle,
      text: `Pricing draft is in the doc ${shortId()}`,
    });

    await setMemberCustomStatus({ memberId: testUser.memberId, emoji: "🎧", text: status });
    await openAppHome(testUserPage);
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openCircleChat({ page: adminPage, circle: testUserCircle });

    const row = streamMessageById(adminPage, message.id);
    await expect(row).toBeVisible();

    const card = await openMemberHoverCard({
      page: adminPage,
      trigger: row.getByRole("link", { name: testUser.firstName }),
      memberId: testUser.memberId,
    });

    await expect(card).toHaveAttribute("aria-label", `About ${name}`);
    await expect(card).toContainText(name);
    await expect(card.locator("[data-member-presence]")).toHaveAttribute(
      "data-member-presence",
      "online",
      { timeout: PRESENCE_TIMEOUT_MS },
    );
    await expect(card.locator('[data-member-status="custom"]')).toContainText(status);

    await card.getByRole("link", { name: "Message", exact: true }).click();

    await expect(adminPage).toHaveURL(`/people/${testUser.memberId}`);
    await expect(adminPage.getByTestId("dmPartner")).toContainText(name);
    await expect(adminPage.getByTestId("sendMessageButton")).toBeVisible();
  });
});
