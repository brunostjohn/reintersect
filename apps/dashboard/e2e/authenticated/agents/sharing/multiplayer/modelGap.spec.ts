import { expect } from "@playwright/test";
import {
  agentComposerInput,
  modelSelectorTrigger,
  sendAgentPrompt,
} from "$e2e/authenticated/agents/helpers";
import {
  createSharedEchoConversation,
  openSharedConversation,
  sharedAgentTest as test,
} from "$e2e/authenticated/agents/sharing/helpers";
import {
  getConversationGenerationState,
  setConversationModel,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";

test.describe("model gap", () => {
  test("gated grantee switches the conversation model inline and unblocks everyone", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.slow();

    const title = `Model gap ${shortId()}`;
    const { conversationId } = await createSharedEchoConversation({
      page: adminPage,
      granteeName: workspaceActors.user.name,
      title,
    });

    await setConversationModel(conversationId, {
      modelProvider: "OpenAICodex",
      modelId: "gpt-5-codex",
    });

    await openSharedConversation(userPage, conversationId);

    const gate = userPage.getByTestId("no-model-provider");
    await expect(gate).toBeVisible({ timeout: 15_000 });
    await expect(gate.getByText("This conversation runs on OpenAI Codex")).toBeVisible();
    await expect(
      gate.getByText("Switch it to a model from a provider you've connected to reply."),
    ).toBeVisible();
    await expect(gate.getByRole("button", { name: "Connect a provider" })).toHaveCount(0);
    await expect(agentComposerInput(userPage)).toHaveCount(0);

    await openSharedConversation(adminPage, conversationId);
    await expect(adminPage.getByTestId("no-model-provider")).toBeVisible({ timeout: 15_000 });

    await gate.getByRole("button", { name: /^Model: / }).click();
    await userPage.getByRole("menuitemradio", { name: "Fixture: Echo" }).click();

    await expect
      .poll(
        async () => {
          const conversation = await getConversationGenerationState(conversationId);

          return `${conversation.modelProvider}:${conversation.modelId}`;
        },
        { timeout: 30_000 },
      )
      .toBe("AnthropicClaudeCode:fixture:echo");

    await expect(userPage.getByTestId("no-model-provider")).toHaveCount(0, { timeout: 15_000 });
    await expect(agentComposerInput(userPage)).toBeVisible({ timeout: 15_000 });

    await expect(adminPage.getByTestId("no-model-provider")).toHaveCount(0, { timeout: 15_000 });
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Echo", {
      timeout: 15_000,
    });

    const reply = `Post-switch reply ${shortId()}`;
    await sendAgentPrompt(userPage, reply);
    await expect(userPage.locator("blockquote").getByText(reply)).toBeVisible({
      timeout: 30_000,
    });
    await waitForGenerationSettled(conversationId);
  });
});
