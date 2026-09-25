import { expect } from "@playwright/test";
import {
  agentComposerInput,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "$e2e/authenticated/agents/helpers";
import {
  createSharedEchoConversation,
  openSharedConversation,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  countConversationEvents,
  getConversationGenerationState,
  getLiveAgentTypingMemberIds,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";

test.describe("turn taking and typing", () => {
  test("typing indicator, foreign-run lock, anyone-can-stop", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Turn taking ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await openSharedConversation(userPage, conversationId);

    const firstReply = `First grantee turn ${shortId()}`;
    await sendAgentPrompt(userPage, firstReply);
    await expect(userPage.locator("blockquote").getByText(firstReply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);

    const draft = `typing probe ${shortId()}`;
    await agentComposerInput(userPage).click();
    await agentComposerInput(userPage).pressSequentially(draft);

    await expect
      .poll(() => getLiveAgentTypingMemberIds(conversationId), { timeout: 15_000 })
      .toContain(workspaceActors.user.memberId);

    const indicator = adminPage
      .locator(".typing-panel")
      .filter({ hasText: `${workspaceActors.user.name} is typing…` });
    await expect(indicator).toBeVisible({ timeout: 15_000 });

    await pickAgentModel(userPage, "Fixture: Slow stream");
    await agentComposerInput(userPage).click();
    await agentComposerInput(userPage).press("ControlOrMeta+a");

    const slowPrompt = `Slow turn ${shortId()}`;
    await agentComposerInput(userPage).pressSequentially(slowPrompt);
    await agentComposerInput(userPage).press("Enter");

    await expect(indicator).toBeHidden({ timeout: 15_000 });

    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 15_000 });
    await expect(sendMessageButton(adminPage)).toHaveCount(0);

    const eventsBefore = await countConversationEvents(conversationId);
    await agentComposerInput(adminPage).click();
    await agentComposerInput(adminPage).pressSequentially("blocked send probe");
    await agentComposerInput(adminPage).press("Enter");
    await expect(stopGeneratingButton(adminPage)).toBeVisible();
    expect(await countConversationEvents(conversationId)).toBe(eventsBefore);

    await stopGeneratingButton(adminPage).click();
    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 30_000,
      })
      .toBeNull();

    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 15_000 });
    await expect(sendMessageButton(userPage)).toBeVisible({ timeout: 15_000 });

    await expect(userPage.locator("[data-permalink-ring]")).toHaveCount(6, { timeout: 15_000 });
    await expect(adminPage.locator("[data-permalink-ring]")).toHaveCount(6, { timeout: 15_000 });
  });
});
