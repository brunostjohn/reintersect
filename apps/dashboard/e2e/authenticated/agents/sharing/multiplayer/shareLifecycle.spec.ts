import { expect } from "@playwright/test";
import { m } from "@reintersect/copy/messages";
import { messageRows, sendAgentPrompt, sendMessageButton } from "$e2e/authenticated/agents/helpers";
import {
  conversationListRow,
  createEchoConversation,
  createSharedEchoConversation,
  openSharedConversation,
  selfUnreadDot,
  shareCommitButton,
  sharedAgentActivityTest,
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
  settlePendingServerMutations,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import {
  activityLive,
  activityRow,
  activityRowReason,
  findActivityItem,
  openActivity,
} from "$e2e/fixtures/activity";
import { waitForAppStartup } from "$e2e/fixtures/circleSurface";

test.describe("share lifecycle", () => {
  sharedAgentActivityTest(
    "share, discover, participate, and unread dot variants",
    async ({ adminPage, userPage, workspaceActors }) => {
      sharedAgentActivityTest.slow();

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

      const userActivityItem = () =>
        findActivityItem({
          memberId: workspaceActors.user.memberId,
          subjectKind: "agentChat",
          subjectId: conversationId,
        });
      await expect
        .poll(userActivityItem, { timeout: 30_000 })
        .toMatchObject({ tier: "worthKnowing", reason: "agentShared" });
      const item = await userActivityItem();
      if (item === null) throw new Error("The share left no Activity item");

      await openActivity({ page: userPage, tab: "worthKnowing" });

      const sharedRow = activityRow(userPage, item.id);
      await expect(sharedRow).toBeVisible({ timeout: 15_000 });
      await expect(activityRowReason(sharedRow)).toHaveText(
        m.activity_reason_agent_shared({ name: workspaceActors.admin.firstName }),
      );
      await expect(userPage).toHaveURL((url) => url.searchParams.get("item") === item.id, {
        timeout: 15_000,
      });
      await expect(activityLive(userPage, "agent")).toBeVisible({ timeout: 15_000 });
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
      expect((await userActivityItem())?.state).not.toBe("done");

      await userPage.reload({ waitUntil: "load" });
      await expect(activityLive(userPage, "agent")).toBeVisible({ timeout: 30_000 });
      await waitForAppStartup(userPage);
      await settlePendingServerMutations(userPage);
      expect((await userActivityItem())?.state).not.toBe("done");

      await userPage.goto("/", { waitUntil: "load" });
      await openActivity({ page: userPage, tab: "worthKnowing", itemId: item.id });
      await expect(activityLive(userPage, "agent")).toBeVisible({ timeout: 15_000 });
      await expect.poll(userActivityItem, { timeout: 30_000 }).toMatchObject({ state: "done" });
      await expect(activityRow(userPage, item.id)).toBeVisible();
      await expect(activityRow(userPage, item.id).locator("[data-row-title]")).toHaveClass(
        /text-muted-foreground/,
      );

      await adminPage.goto("/agents", { waitUntil: "load" });

      await openSharedConversation(userPage, conversationId);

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
      await expect(messageRows(adminPage)).toHaveCount(4, { timeout: 15_000 });
      await expect(
        messageRows(adminPage).nth(0).getByText(workspaceActors.admin.name, { exact: true }),
      ).toBeVisible();
      await expect(
        messageRows(adminPage).nth(2).getByText(workspaceActors.user.name, { exact: true }),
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

      const sharedNotifications = await getAgentNotifications(
        workspaceActors.user.memberId,
        "agent-conversation-shared",
      );
      expect(sharedNotifications.filter((row) => row.body === title)).toHaveLength(0);
    },
  );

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
