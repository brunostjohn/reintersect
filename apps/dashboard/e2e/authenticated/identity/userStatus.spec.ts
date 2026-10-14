import type { MemberPresence, MemberPresenceOverride } from "@reintersect/effect/schema";
import { expect } from "@playwright/test";
import { conversationWith, shortId } from "$e2e/fixtures";
import { openCircleChat, streamMessageById } from "$e2e/fixtures/circleChat";
import {
  type AvailabilityChoice,
  accountMenuButton,
  chooseAvailability,
  dmPartnerPresenceDot,
  getMemberStatus,
  memberDisplayName,
  openAppHome,
  openStatusDialog,
  ownPresenceDot,
  seedChatLine,
  testUserCircleTest as test,
} from "$e2e/fixtures/identity";

const PRESENCE_TIMEOUT_MS = 30_000;
const HOLIDAY_EMOJI = "🌴";

interface AvailabilityStep {
  choice: AvailabilityChoice;
  override: MemberPresenceOverride | null;
  seen: Exclude<MemberPresence, "offline"> | null;
}

const AVAILABILITY_STEPS: ReadonlyArray<AvailabilityStep> = [
  { choice: "dnd", override: "dnd", seen: "dnd" },
  { choice: "idle", override: "idle", seen: "idle" },
  { choice: "invisible", override: "invisible", seen: null },
  { choice: "online", override: null, seen: "online" },
];

test.describe("Member status", () => {
  test("Do not disturb, Idle and Appear offline reach another member, then Online again", async ({
    testUser,
    testUserPage,
    userPage,
  }) => {
    const name = memberDisplayName(testUser);

    await openAppHome(testUserPage);
    await conversationWith({ memberId: testUser.memberId }).navigateTo({ page: userPage });
    await expect(dmPartnerPresenceDot(userPage)).toHaveAttribute("data-presence", "online", {
      timeout: PRESENCE_TIMEOUT_MS,
    });

    for (const step of AVAILABILITY_STEPS) {
      await chooseAvailability({ page: testUserPage, name, choice: step.choice });

      await expect
        .poll(() => getMemberStatus(testUser.memberId), {
          message: `${step.choice} is stored on the member`,
        })
        .toMatchObject({ presenceOverride: step.override, presenceOverrideUntil: null });

      if (step.seen === null) {
        await expect(ownPresenceDot(testUserPage)).toHaveCount(0);
        await expect(dmPartnerPresenceDot(userPage)).toHaveCount(0);
      } else {
        await expect(ownPresenceDot(testUserPage)).toHaveAttribute("data-presence", step.seen);
        await expect(dmPartnerPresenceDot(userPage)).toHaveAttribute("data-presence", step.seen);
      }
    }
  });

  test("a custom status shows after the author's name in chat, and clearing it removes it", async ({
    testUser,
    testUserCircle,
    testUserPage,
    userPage,
  }) => {
    const name = memberDisplayName(testUser);
    const text = `Offsite in Lisbon ${shortId()}`;
    const message = await seedChatLine({
      authorMemberId: testUser.memberId,
      circle: testUserCircle,
      text: `Back on Monday ${shortId()}`,
    });
    const marker = streamMessageById(userPage, message.id).locator("[data-chat-status-marker]");

    await openCircleChat({ page: userPage, circle: testUserCircle });
    await expect(streamMessageById(userPage, message.id)).toBeVisible();
    await expect(marker).toHaveCount(0);

    await openAppHome(testUserPage);

    const dialog = await openStatusDialog({ page: testUserPage, name });
    await dialog.getByRole("button", { name: /^On holiday/ }).click();
    await dialog.getByRole("textbox", { name: "Status", exact: true }).fill(text);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(accountMenuButton(testUserPage, name)).toContainText(text);
    await expect
      .poll(() => getMemberStatus(testUser.memberId), {
        message: "the custom status is stored on the member",
      })
      .toMatchObject({
        customStatusEmoji: HOLIDAY_EMOJI,
        customStatusText: text,
        customStatusUntil: null,
      });
    await expect(marker).toContainText(`Status: ${text}`);

    const editDialog = await openStatusDialog({ page: testUserPage, name });
    await editDialog.getByRole("button", { name: "Clear status", exact: true }).click();
    await expect(editDialog).toBeHidden();

    await expect
      .poll(() => getMemberStatus(testUser.memberId), {
        message: "clearing the status empties it on the member",
      })
      .toMatchObject({ customStatusEmoji: null, customStatusText: null });
    await expect(marker).toHaveCount(0);
    await expect(accountMenuButton(testUserPage, name)).not.toContainText(text);
  });
});
