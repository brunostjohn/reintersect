import { expect, type Page } from "@playwright/test";
import {
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "$e2e/authenticated/agents/helpers";
import {
  createSharedEchoConversation,
  notificationFeedItem,
  openSharedConversation,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  getAgentNotifications,
  getLatestClientToolPart,
  getLiveAgentViewingMemberIds,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";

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
  test("question fans out to participant grantees and reject settles everyone", async ({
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

    const [adminFirstName] = workspaceActors.admin.name.split(" ");
    const subject = `${adminFirstName}'s agent has a question for you.`;
    await expect
      .poll(
        async () =>
          (
            await attentionRowsFor(
              workspaceActors.user.memberId,
              "agent-needs-attention-shared",
              conversationId,
            )
          ).length,
        { timeout: 30_000 },
      )
      .toBe(1);

    expect(
      await attentionRowsFor(
        workspaceActors.admin.memberId,
        "agent-needs-attention-shared",
        conversationId,
      ),
    ).toHaveLength(0);

    const feedItem = notificationFeedItem(userPage, subject);
    await expect(feedItem).toBeVisible({ timeout: 15_000 });
    await feedItem.getByText(subject).click();

    await expect(userPage).toHaveURL(new RegExp(`/agents/${conversationId}$`), {
      timeout: 15_000,
    });

    await expect
      .poll(
        async () =>
          (
            await attentionRowsFor(
              workspaceActors.user.memberId,
              "agent-needs-attention-shared",
              conversationId,
            )
          ).length,
        { timeout: 30_000 },
      )
      .toBe(0);

    const resolver = userPage.locator("svelte=ClientToolResolver").first();
    await expect(resolver).toBeVisible({ timeout: 15_000 });
    await expect(resolver.getByText("Which environment should I target?")).toBeVisible();

    await resolver.locator('button[aria-label="Skip all questions"]').click();

    await expect
      .poll(async () => (await getLatestClientToolPart(conversationId))?.state, {
        timeout: 30_000,
      })
      .toBe("output-available");

    await expect(sendMessageButton(userPage)).toBeVisible({ timeout: 30_000 });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
  });

  test("viewing participants are suppressed for shared and personal attention", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.setTimeout(180_000);

    const title = `Fanout suppression ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await openSharedConversation(userPage, conversationId);

    const reply = `Suppression participant ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);
    await expect
      .poll(() => getLiveAgentViewingMemberIds(conversationId), { timeout: 15_000 })
      .toContain(workspaceActors.user.memberId);

    await askFixtureQuestion(adminPage, conversationId);

    await userPage.waitForTimeout(SUPPRESSION_WINDOW_MS);

    expect(
      await attentionRowsFor(
        workspaceActors.user.memberId,
        "agent-needs-attention-shared",
        conversationId,
      ),
    ).toHaveLength(0);
    expect(
      await attentionRowsFor(
        workspaceActors.admin.memberId,
        "agent-needs-attention",
        conversationId,
      ),
    ).toHaveLength(0);
  });
});
