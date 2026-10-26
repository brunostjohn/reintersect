import { expect, type Page } from "@playwright/test";
import {
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "$e2e/authenticated/agents/helpers";
import {
  createSharedEchoConversation,
  openSharedConversation,
  sharedAgentActivityTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  getAgentNotifications,
  getLatestClientToolPart,
  getLiveAgentViewingMemberIds,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import { activityLive, activityRow, findActivityItem, openActivity } from "$e2e/fixtures/activity";

const SUPPRESSION_WINDOW_MS = 10_000;

const attentionRowsFor = async (
  memberId: string,
  notificationType: string,
  conversationId: string,
) => {
  const rows = await getAgentNotifications(memberId, notificationType);

  return rows.filter((row) => JSON.stringify(row.data).includes(conversationId));
};

const askFixtureQuestion = async (page: Page, conversationId: string) => {
  await pickAgentModel(page, "Fixture: Question");
  await sendAgentPrompt(page, `Question turn ${shortId()}`);

  const resolver = page.locator("svelte=ClientToolResolver").first();
  await expect(resolver).toBeVisible({ timeout: 30_000 });
  await expect(resolver.getByText("Which environment should I target?")).toBeVisible();
  await expect(sendMessageButton(page)).toHaveCount(0);

  await waitForGenerationSettled(conversationId);
  await expect
    .poll(async () => (await getLatestClientToolPart(conversationId))?.state, {
      timeout: 30_000,
    })
    .toBe("input-available");
};

test.describe("attention fan-out", () => {
  test("a question asks only the turn starter and leaves participant grantees alone", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const title = `Fanout ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await openSharedConversation(userPage, conversationId);

    const reply = `Fanout participant ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);

    await userPage.getByRole("link", { name: "Home" }).click();
    await expect(userPage).toHaveURL("/");
    await expect
      .poll(() => getLiveAgentViewingMemberIds(conversationId), { timeout: 15_000 })
      .not.toContain(workspaceActors.user.memberId);

    await askFixtureQuestion(adminPage, conversationId);

    const ownerActivityItem = () =>
      findActivityItem({
        memberId: workspaceActors.admin.memberId,
        subjectKind: "agentChat",
        subjectId: conversationId,
      });
    await expect.poll(ownerActivityItem, { timeout: 30_000 }).toMatchObject({ tier: "needsYou" });

    for (const notificationType of ["agent-needs-attention", "agent-needs-attention-shared"]) {
      expect(
        await attentionRowsFor(workspaceActors.user.memberId, notificationType, conversationId),
      ).toHaveLength(0);
    }
    const granteeItem = await findActivityItem({
      memberId: workspaceActors.user.memberId,
      subjectKind: "agentChat",
      subjectId: conversationId,
    });
    expect(granteeItem?.tier).not.toBe("needsYou");

    const ownerQuestion = await ownerActivityItem();
    if (ownerQuestion === null) throw new Error("The question left no Activity item");

    await openActivity({ page: adminPage });
    const row = activityRow(adminPage, ownerQuestion.id);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.click();

    await expect(adminPage).toHaveURL((url) => url.searchParams.get("item") === ownerQuestion.id);
    const conversation = activityLive(adminPage, "agent");
    await expect(conversation).toBeVisible({ timeout: 15_000 });

    const resolver = conversation.locator("svelte=ClientToolResolver").first();
    await expect(resolver).toBeVisible({ timeout: 15_000 });
    await expect(resolver.getByText("Which environment should I target?")).toBeVisible();

    await resolver.locator('button[aria-label="Skip all questions"]').click();

    await expect
      .poll(async () => (await getLatestClientToolPart(conversationId))?.state, {
        timeout: 30_000,
      })
      .toBe("output-available");
    await expect
      .poll(ownerActivityItem, { timeout: 30_000 })
      .toMatchObject({ tier: "worthKnowing" });
    await expect(activityRow(adminPage, ownerQuestion.id)).toBeVisible();
    await expect(activityRow(adminPage, ownerQuestion.id).locator("[data-row-title]")).toHaveClass(
      /text-muted-foreground/,
    );

    await openSharedConversation(userPage, conversationId);

    await expect(sendMessageButton(userPage)).toBeVisible({ timeout: 30_000 });
  });

  test("a turn starter watching the conversation gets no attention row", async ({
    adminPage,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const title = `Fanout suppression ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await expect
      .poll(() => getLiveAgentViewingMemberIds(conversationId), { timeout: 15_000 })
      .toContain(workspaceActors.admin.memberId);

    await askFixtureQuestion(adminPage, conversationId);

    await adminPage.waitForTimeout(SUPPRESSION_WINDOW_MS);

    expect(
      await attentionRowsFor(
        workspaceActors.admin.memberId,
        "agent-needs-attention",
        conversationId,
      ),
    ).toHaveLength(0);
  });
});
