import { expect } from "@playwright/test";
import { prose } from "@reintersect/database/agentFixtures";
import {
  conversationRows,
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
import { getConversationGenerationState, shortId } from "$e2e/fixtures";

const SLOW_REPLY_OPENING = prose({ paragraphs: 1, seed: 7 }).split(" ").slice(0, 6).join(" ");

test.describe("foreign reply isolation", () => {
  test("a watcher streams a teammate's reply without the previous reply in it", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title: `Foreign reply ${shortId()}`,
    });

    await openSharedConversation(userPage, conversationId);
    await pickAgentModel(userPage, "Fixture: Slow stream");
    await sendAgentPrompt(userPage, `Slow teammate turn ${shortId()}`);

    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 15_000 });
    await expect(adminPage.getByText(SLOW_REPLY_OPENING)).toBeVisible({ timeout: 30_000 });

    await expect(adminPage.locator("blockquote")).toHaveCount(1);
    await expect(adminPage.getByText("You said:")).toHaveCount(1);
    await expect(conversationRows(adminPage)).toHaveCount(4);

    await stopGeneratingButton(userPage).click();
    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 30_000,
      })
      .toBeNull();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 15_000 });

    await expect(adminPage.locator("blockquote")).toHaveCount(1);
    await expect(adminPage.getByText("You said:")).toHaveCount(1);
    await expect(conversationRows(adminPage)).toHaveCount(4);
  });
});
