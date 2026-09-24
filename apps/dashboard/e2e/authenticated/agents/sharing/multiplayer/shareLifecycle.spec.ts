import { expect } from "@playwright/test";
import { sendAgentPrompt, sendMessageButton } from "$e2e/authenticated/agents/helpers";
import {
  conversationListRow,
  createEchoConversation,
  createSharedEchoConversation,
  notificationFeedItem,
  openSharedConversation,
  selfUnreadDot,
  shareCommitButton,
  sidebarConversationItem,
  sidebarConversationMenuItem,
  sidebarConversationOrder,
  stageShareEntry,
  teammateUnreadDot,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  getAgentNotifications,
  getConversationParticipation,
  getMemberShareGrants,
  getParticipantMemberIds,
  getReadState,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";

test.describe("share lifecycle", () => {
  test("share, discover, participate, and unread dot variants", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Share journey ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(conversationListRow(userPage, conversationId)).toBeVisible({ timeout: 15_000 });
    await expect(sidebarConversationItem(userPage, conversationId)).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      teammateUnreadDot(sidebarConversationMenuItem(userPage, conversationId)),
    ).toBeVisible({ timeout: 15_000 });

    await expect
      .poll(
        async () => {
          const rows = await getAgentNotifications(
            workspaceActors.user.memberId,
            "agent-conversation-shared",
          );

          return rows.filter((row) => row.body === title).length;
        },
        { timeout: 30_000 },
      )
      .toBe(1);

    await userPage.goto("/", { waitUntil: "load" });

    const feedItem = notificationFeedItem(userPage, title);
    await expect(feedItem).toBeVisible({ timeout: 15_000 });
    await expect(feedItem).toContainText("shared an agent conversation with you.");

    await adminPage.goto("/agents", { waitUntil: "load" });

    await openSharedConversation(userPage, conversationId);

    await expect
      .poll(
        async () => {
          const rows = await getAgentNotifications(
            workspaceActors.user.memberId,
            "agent-conversation-shared",
          );

          return rows.filter((row) => row.body === title).length;
        },
        { timeout: 30_000 },
      )
      .toBe(0);

    const reply = `Grantee reply ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);
    await expect
      .poll(() => getParticipantMemberIds(conversationId), { timeout: 30_000 })
      .toContain(workspaceActors.user.memberId);
    await expect
      .poll(
        async () =>
          (await getConversationParticipation(conversationId, workspaceActors.user.memberId))
            ?.sharedReplyAt,
        { timeout: 30_000 },
      )
      .toBeTruthy();

    await expect(sidebarConversationItem(userPage, conversationId)).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      userPage.getByTestId("agentsSidebar").locator('[data-testid="agentButton"]').first(),
    ).toHaveAttribute("href", `/agents/${conversationId}`);

    const adminItem = sidebarConversationMenuItem(adminPage, conversationId);
    await expect(teammateUnreadDot(adminItem)).toBeVisible({ timeout: 15_000 });
    await expect(selfUnreadDot(adminItem)).toHaveCount(0);

    await adminPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await expect(adminPage.locator("[data-permalink-ring]")).toHaveCount(4, { timeout: 15_000 });
    await expect(
      adminPage
        .locator("[data-permalink-ring]")
        .nth(0)
        .getByText(workspaceActors.admin.name, { exact: true }),
    ).toBeVisible();
    await expect(
      adminPage
        .locator("[data-permalink-ring]")
        .nth(2)
        .getByText(workspaceActors.user.name, { exact: true }),
    ).toBeVisible();
    await expect(teammateUnreadDot(adminItem)).toHaveCount(0, { timeout: 15_000 });

    await userPage.goto("/agents/all", { waitUntil: "load" });

    const userRow = conversationListRow(userPage, conversationId);
    await expect(userRow).toBeVisible({ timeout: 15_000 });
    await userRow.getByRole("button", { name: "Conversation actions" }).click();
    await userPage.getByRole("menuitem", { name: "Mark as unread" }).click();

    await expect(selfUnreadDot(userRow)).toBeVisible({ timeout: 15_000 });
    await expect(teammateUnreadDot(userRow)).toHaveCount(0);
    await expect
      .poll(
        async () =>
          (await getReadState(workspaceActors.user.memberId, conversationId))?.markedUnreadAt,
        { timeout: 30_000 },
      )
      .toBeTruthy();

    await userPage.goto("/", { waitUntil: "load" });
    await expect(notificationFeedItem(userPage, title)).toHaveCount(0, { timeout: 15_000 });
  });

  test("a shared conversation climbs the sidebar only once the grantee has replied", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const { conversationId: sharedId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title: `Shared wait ${shortId()}`,
    });

    const granteeParticipation = async () => {
      const row = await getConversationParticipation(sharedId, workspaceActors.user.memberId);

      if (row === null) throw new Error(`No participation row in ${sharedId}`);

      return row;
    };

    await expect
      .poll(async () => (await granteeParticipation()).sharedAt, { timeout: 30_000 })
      .toBeTruthy();

    const shared = await granteeParticipation();
    expect(shared.sharedReplyAt).toBeNull();

    const { conversationId: ownId } = await createEchoConversation({
      page: userPage,
      title: `Own chat ${shortId()}`,
    });

    await userPage.goto("/", { waitUntil: "load" });
    await expect
      .poll(() => sidebarConversationOrder(userPage, [ownId, sharedId]), { timeout: 15_000 })
      .toEqual([ownId, sharedId]);

    await adminPage.goto(`/agents/${sharedId}`, { waitUntil: "load" });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const followUp = `Owner follow-up ${shortId()}`;
    await sendAgentPrompt(adminPage, followUp);
    await expect(adminPage.locator("blockquote").getByText(followUp)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(sharedId);

    const unread = await granteeParticipation();
    expect(unread.sharedReplyAt).toBeNull();
    expect(unread.lastParticipatedAt).toStrictEqual(shared.lastParticipatedAt);

    await userPage.goto("/", { waitUntil: "load" });
    await expect
      .poll(() => sidebarConversationOrder(userPage, [ownId, sharedId]), { timeout: 15_000 })
      .toEqual([ownId, sharedId]);

    await openSharedConversation(userPage, sharedId);

    const reply = `Grantee reply ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({ timeout: 30_000 });
    await waitForGenerationSettled(sharedId);
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const replied = await granteeParticipation();
    expect(replied.sharedReplyAt).toBeTruthy();

    await userPage.goto("/", { waitUntil: "load" });
    await expect
      .poll(() => sidebarConversationOrder(userPage, [ownId, sharedId]), { timeout: 15_000 })
      .toEqual([sharedId, ownId]);

    const secondFollowUp = `Owner follow-up ${shortId()}`;
    await sendAgentPrompt(adminPage, secondFollowUp);
    await expect(adminPage.locator("blockquote").getByText(secondFollowUp)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(sharedId);

    const bumped = await granteeParticipation();
    expect(bumped.lastParticipatedAt.getTime()).toBeGreaterThan(
      replied.lastParticipatedAt.getTime(),
    );
  });

  test("shares from the sidebar item menu dialog", async ({ adminPage, workspaceActors }) => {
    test.slow();

    const title = `Sidebar share ${shortId()}`;
    const { conversationId } = await createEchoConversation({ page: adminPage, title });

    const item = sidebarConversationMenuItem(adminPage, conversationId);
    await item.hover();
    await item.getByRole("button", { name: "Conversation actions" }).click();
    await adminPage.getByRole("menuitem", { name: "Share", exact: true }).click();

    const dialog = adminPage.getByRole("dialog", { name: "Share conversation" });
    await expect(dialog).toBeVisible();

    await stageShareEntry(adminPage, workspaceActors.user.name);
    await shareCommitButton(adminPage).click();
    await expect(shareCommitButton(adminPage)).toHaveCount(0, { timeout: 15_000 });
    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .toContain(workspaceActors.user.memberId);
  });
});
