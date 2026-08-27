import { expect } from "@playwright/test";
import {
  conversationListRow,
  createSharedEchoConversation,
  mutedBadge,
  sharePill,
  shareWithMember,
  sidebarConversationMenuItem,
  stopSharingButton,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import { getAgentNotifications, getMemberShareGrants, getMuteRow, shortId } from "$e2e/fixtures";

test.describe("mute notifications", () => {
  test("mute badges and share-notification filtering with a positive control", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Mute filter ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    const shareNotificationCount = async () => {
      const rows = await getAgentNotifications(
        workspaceActors.user.memberId,
        "agent-conversation-shared",
      );

      return rows.filter((notification) => notification.body === title).length;
    };

    await expect.poll(shareNotificationCount, { timeout: 30_000 }).toBe(1);

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });

    const row = conversationListRow(userPage, conversationId);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await userPage.getByRole("menuitem", { name: "Mute notifications" }).click();

    await expect(mutedBadge(row)).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(() => getMuteRow(workspaceActors.user.memberId, conversationId), {
        timeout: 30_000,
      })
      .toBeTruthy();

    await userPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await expect(mutedBadge(sidebarConversationMenuItem(userPage, conversationId))).toBeVisible({
      timeout: 15_000,
    });

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await expect(userPage.getByRole("menuitem", { name: "Unmute notifications" })).toBeVisible();
    await userPage.keyboard.press("Escape");

    await adminPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await sharePill(adminPage).click();
    await stopSharingButton(adminPage, workspaceActors.user.name).click();
    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .not.toContain(workspaceActors.user.memberId);
    await adminPage.keyboard.press("Escape");

    await expect.poll(shareNotificationCount, { timeout: 30_000 }).toBe(0);

    await shareWithMember({ page: adminPage, granteeName: workspaceActors.user.name });
    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .toContain(workspaceActors.user.memberId);

    await adminPage.waitForTimeout(5000);
    expect(await shareNotificationCount()).toBe(0);

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await userPage.getByRole("menuitem", { name: "Unmute notifications" }).click();

    await expect(mutedBadge(row)).toHaveCount(0, { timeout: 15_000 });
    await expect
      .poll(() => getMuteRow(workspaceActors.user.memberId, conversationId), {
        timeout: 30_000,
      })
      .toBeNull();

    await sharePill(adminPage).click();
    await stopSharingButton(adminPage, workspaceActors.user.name).click();
    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .not.toContain(workspaceActors.user.memberId);
    await adminPage.keyboard.press("Escape");

    await shareWithMember({ page: adminPage, granteeName: workspaceActors.user.name });
    await expect.poll(shareNotificationCount, { timeout: 30_000 }).toBe(1);
  });
});
