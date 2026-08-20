import { expect } from "@playwright/test";
import {
  countConversationUserMessages,
  getConversationGenerationState,
  shortId,
} from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentComposerInput,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

test.describe("new agent conversation", () => {
  test("redirects /agents/new to the new conversation surface", async ({ adminPage }) => {
    await adminPage.goto("/agents/new", { waitUntil: "load" });

    await expect(adminPage).toHaveURL("/agents");
    await expect(adminPage.getByTestId("agentConversationNotFound")).toHaveCount(0);
    await expect(agentComposerInput(adminPage)).toBeVisible();
  });

  test("creates a conversation from the first sent prompt", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const prompt = `Echo pilot ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(
      adminPage.locator(`a[data-testid="agentButton"][href="/agents/${conversationId}"]`),
    ).toBeVisible({ timeout: 15_000 });
    await expect(adminPage.getByTestId("agentSkeleton")).toHaveCount(0);

    await expect(adminPage.getByText("You said:")).toBeVisible({ timeout: 30_000 });
    await expect(adminPage.locator("blockquote").getByText(prompt)).toBeVisible({
      timeout: 15_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
  });

  test("keeps a slow generation stoppable without sending a drafted prompt", async ({
    adminPage,
  }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    const prompt = `Slow burn ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const input = agentComposerInput(adminPage);
    await input.click();
    await input.pressSequentially("A second thought");
    await expect(sendMessageButton(adminPage)).toBeVisible();

    await input.press("ControlOrMeta+a");
    await input.press("Backspace");
    await expect(stopGeneratingButton(adminPage)).toBeVisible();

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 15_000,
      })
      .toBeNull();
    expect(await countConversationUserMessages(conversationId)).toBe(1);
  });
});
