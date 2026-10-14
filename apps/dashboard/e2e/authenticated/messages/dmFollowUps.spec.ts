import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { dmMessageById, shortId } from "$e2e/fixtures";
import { openChatMessageMenu, circleChatTest as test } from "$e2e/fixtures/circleChat";
import { findFollowUp, openDm, openSubmenu } from "$e2e/fixtures/dmParity";
import { createDmThread, type SeededDmMessage } from "$e2e/fixtures/dmSeed";

interface SetReminderOptions {
  page: Page;
  message: SeededDmMessage;
  trigger: string;
  preset: string;
}

const setReminder = async ({ page, message, trigger, preset }: SetReminderOptions) => {
  const menu = await openChatMessageMenu({
    page,
    message: dmMessageById(page, message.id),
    text: message.text,
  });
  const item = page.getByRole("menuitem", { name: preset, exact: true });

  await openSubmenu({
    page,
    trigger: menu.getByRole("menuitem", { name: trigger, exact: true }),
    item,
  });
  await item.click();
  await expect(page.getByRole("menu")).toHaveCount(0);
};

interface CancelReminderOptions {
  page: Page;
  message: SeededDmMessage;
}

const cancelReminder = async ({ page, message }: CancelReminderOptions) => {
  const menu = await openChatMessageMenu({
    page,
    message: dmMessageById(page, message.id),
    text: message.text,
  });

  await menu.getByRole("menuitem", { name: "Cancel reminder", exact: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
};

test.describe("Reminders on direct messages", () => {
  test("a reminder about their message shows on it and cancelling clears it", async ({
    adminPage,
    testUser,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const [message] = await createDmThread({
      memberIds: [admin, partner],
      messages: [{ fromMemberId: partner, text: `Can you review the budget sheet ${shortId()}` }],
    });

    if (message === undefined) throw new Error("Expected the seeded message");

    const reminder = { memberId: admin, messageId: message.id };
    const marker = dmMessageById(adminPage, message.id).locator("[data-chat-follow-up]");

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    await setReminder({
      page: adminPage,
      message,
      trigger: "Remind me about this",
      preset: "Tomorrow morning",
    });

    await expect(marker).toContainText("Reminder");
    await expect
      .poll(() => findFollowUp(reminder), { message: "the reminder is saved for tomorrow" })
      .toMatchObject({
        kind: "remindMe",
        partnerMemberId: partner,
        status: "pending",
      });

    const saved = await findFollowUp(reminder);
    expect(saved?.dueAt.getTime()).toBeGreaterThan(Date.now());
    await expect(marker).toHaveAttribute("data-chat-follow-up", saved?.id ?? "");

    await cancelReminder({ page: adminPage, message });

    await expect(marker).toHaveCount(0);
    await expect
      .poll(async () => (await findFollowUp(reminder))?.status, {
        message: "cancelling closes the reminder on the server",
      })
      .toBe("cancelled");
  });

  test("a reminder on your own message waits for a reply", async ({
    adminPage,
    testUser,
    workspaceActors,
  }) => {
    const admin = workspaceActors.admin.memberId;
    const partner = testUser.memberId;
    const [message] = await createDmThread({
      memberIds: [admin, partner],
      messages: [{ fromMemberId: admin, text: `Did the contract come back yet ${shortId()}` }],
    });

    if (message === undefined) throw new Error("Expected the seeded message");

    const reminder = { memberId: admin, messageId: message.id };

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openDm({ page: adminPage, partnerId: partner });

    await setReminder({
      page: adminPage,
      message,
      trigger: "Remind me if no reply",
      preset: "Later today",
    });

    await expect(
      dmMessageById(adminPage, message.id).locator("[data-chat-follow-up]"),
    ).toContainText("if no reply");
    await expect
      .poll(() => findFollowUp(reminder), { message: "the reminder waits for their reply" })
      .toMatchObject({
        kind: "noReplyBy",
        partnerMemberId: partner,
        status: "pending",
      });
  });
});
