import { expect } from "@playwright/test";
import { awaitServerMutations, getConversationGenerationState, shortId } from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  modelSelectorTrigger,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "./helpers";

const test = agentTest;

const FIXTURE_MODEL_NAMES = [
  "Fixture: Echo",
  "Fixture: Kitchen sink",
  "Fixture: Slow stream",
  "Fixture: Flaky",
  "Fixture: Always fails",
] as const;

test.describe("model selector", () => {
  test("lists the fixture models and remembers the picked model", async ({
    adminPage,
    workspaceActors,
  }) => {
    await openAgentComposer(adminPage);
    await modelSelectorTrigger(adminPage).click();

    for (const name of FIXTURE_MODEL_NAMES) {
      await expect(adminPage.getByRole("menuitemcheckbox", { name })).toBeVisible();
    }

    await adminPage.getByRole("menuitemcheckbox", { name: "Fixture: Slow stream" }).click();
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Slow stream");
    await expect(
      adminPage
        .locator("svelte=BottomAccessories")
        .getByRole("button", { name: "Low" })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();

    const storageKey = `reintersect::preferences::agent-model::${workspaceActors.admin.userId}`;
    await expect
      .poll(() => adminPage.evaluate((key) => localStorage.getItem(key), storageKey))
      .toContain("fixture:slow");
  });

  test("falls back to the first available model when the remembered one is gone", async ({
    adminPage,
    workspaceActors,
  }) => {
    const storageKey = `reintersect::preferences::agent-model::${workspaceActors.admin.userId}`;
    const remembered = JSON.stringify({
      modelId: "claude-opus-4-5",
      provider: "AnthropicClaudeCode",
    });
    await adminPage.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      storageKey,
      remembered,
    ] as const);

    await openAgentComposer(adminPage);

    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Echo");
  });

  test("persists a conversation model change durably", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const prompt = `Model anchor ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(adminPage.locator("blockquote").getByText(prompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await awaitServerMutations(adminPage);

    const afterSend = await getConversationGenerationState(conversationId);
    expect(afterSend.modelId).toBe("fixture:echo");
    expect(afterSend.modelProvider).toBe("AnthropicClaudeCode");

    await pickAgentModel(adminPage, "Fixture: Kitchen sink");
    await awaitServerMutations(adminPage);

    const afterSwitch = await getConversationGenerationState(conversationId);
    expect(afterSwitch.modelId).toBe("fixture:kitchen-sink");
    expect(afterSwitch.modelProvider).toBe("AnthropicClaudeCode");
  });
});
