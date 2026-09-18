import { expect } from "@playwright/test";
import { sendAgentPrompt } from "$e2e/authenticated/agents/helpers";
import {
  conversationListRow,
  createEchoConversation,
  openSharedConversation,
  settleExpectedRejections,
  shareAccessRow,
  shareCommitButton,
  sharedAgentTest,
  sharePill,
  sidebarConversationItem,
  stageShareEntry,
  stopSharingButton,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  createCircle,
  getCircleShareGrants,
  getMemberShareGrants,
  getParticipantMemberIds,
  shortId,
  type TestCircle,
  waitForGenerationSettled,
} from "$e2e/fixtures";

const test = sharedAgentTest.extend<{ circle: TestCircle }>({
  circle: async ({ workspaceActors, testUser }, use) => {
    const circle = await createCircle({
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await circle.deleteCircle();
  },
});

test.describe("circle shares and revocation", () => {
  test("multi-chip commit, circle discovery, leave, and stop sharing", async ({
    adminPage,
    userPage,
    testUserPage,
    workspaceActors,
    circle,
  }) => {
    test.slow();

    const title = `Circle share ${shortId()}`;
    const { conversationId } = await createEchoConversation({ page: adminPage, title });

    await sharePill(adminPage).click();
    await adminPage.getByRole("button", { name: "Add people or circles" }).click();
    await stageShareEntry(adminPage, workspaceActors.user.name);
    await stageShareEntry(adminPage, circle.name);
    await shareCommitButton(adminPage).click();
    await expect(shareCommitButton(adminPage)).toHaveCount(0, { timeout: 15_000 });

    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .toContain(workspaceActors.user.memberId);
    await expect
      .poll(() => getCircleShareGrants(conversationId), { timeout: 30_000 })
      .toContain(circle.id);

    await testUserPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(conversationListRow(testUserPage, conversationId)).toBeVisible({
      timeout: 15_000,
    });

    await testUserPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await expect(testUserPage.locator("[data-permalink-ring]")).toHaveCount(2, {
      timeout: 15_000,
    });

    await openSharedConversation(userPage, conversationId);

    const reply = `Circle grantee reply ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);

    await sharePill(userPage).click();
    await userPage.getByRole("button", { name: "Leave conversation", exact: true }).click();
    const confirmation = userPage.getByRole("alertdialog", { name: "Leave conversation?" });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole("button", { name: "Leave conversation", exact: true }).click();

    await userPage.waitForURL(/\/agents$/, { timeout: 15_000 });
    await expect
      .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
      .not.toContain(workspaceActors.user.memberId);
    await expect
      .poll(() => getParticipantMemberIds(conversationId), { timeout: 30_000 })
      .not.toContain(workspaceActors.user.memberId);
    await expect(sidebarConversationItem(userPage, conversationId)).toHaveCount(0, {
      timeout: 15_000,
    });

    await userPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });
    await expect(userPage.getByTestId("agentConversationNotFound")).toBeVisible({
      timeout: 15_000,
    });
    await userPage.goto("/", { waitUntil: "load" });
    await settleExpectedRejections(userPage);

    await sharePill(adminPage).click();
    await expect(shareAccessRow(adminPage, workspaceActors.user.name)).toHaveCount(0);
    await stopSharingButton(adminPage, circle.name).click();

    await expect
      .poll(() => getCircleShareGrants(conversationId), { timeout: 30_000 })
      .not.toContain(circle.id);

    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage.getByTestId("agentConversationNotFound")).toBeVisible({
      timeout: 15_000,
    });

    await testUserPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });
    await expect(conversationListRow(testUserPage, conversationId)).toHaveCount(0, {
      timeout: 15_000,
    });
    await testUserPage.goto("/", { waitUntil: "load" });
    await settleExpectedRejections(testUserPage);
  });
});
