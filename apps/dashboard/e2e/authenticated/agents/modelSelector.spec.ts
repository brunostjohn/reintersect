import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  getConversationAgent,
  getConversationGenerationState,
  shortId,
} from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  modelSelectorTrigger,
  openAgentComposer,
  pickAgent,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  startHarnessConversation,
  waitForTurnSettled,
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
      await expect(adminPage.getByRole("menuitemradio", { name })).toBeVisible();
    }

    await adminPage.getByRole("menuitemradio", { name: "Fixture: Slow stream" }).click();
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

  test("remembers the picked model separately for each agent", async ({
    adminPage,
    workspaceActors,
  }) => {
    await openAgentComposer(adminPage);
    await pickAgent(adminPage, "Claude Code");
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Echo");
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    await pickAgent(adminPage, "Reintersect");
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Echo");

    await pickAgent(adminPage, "Claude Code");
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Slow stream");

    const storageKey = `reintersect::preferences::agent-model::${workspaceActors.admin.userId}`;
    const readStored = (key: string) =>
      adminPage.evaluate((stored) => localStorage.getItem(stored) ?? "", key);
    await expect.poll(() => readStored(`${storageKey}::claudeCode`)).toContain("fixture:slow");
    expect(await readStored(storageKey)).not.toContain("fixture:slow");
  });

  test("switches a Claude Code conversation's model within Claude Code only", async ({
    adminPage,
  }) => {
    const conversationId = await startHarnessConversation({
      page: adminPage,
      agent: "Claude Code",
      prompt: `Model within the agent ${shortId()}`,
    });
    await waitForTurnSettled(adminPage, conversationId);

    await modelSelectorTrigger(adminPage).click();

    const kitchenSink = adminPage.getByRole("menuitemradio", { name: "Fixture: Kitchen sink" });
    await expect(kitchenSink).toBeVisible();
    await expect(
      adminPage.getByRole("menuitemradio", { name: "Fixture: Codex agent" }),
    ).toHaveCount(0);
    await kitchenSink.click();
    await expect(adminPage.getByRole("menu")).toHaveCount(0);
    await expect(modelSelectorTrigger(adminPage)).toContainText("Fixture: Kitchen sink");
    await awaitServerMutations(adminPage);

    expect(await getConversationAgent(conversationId)).toEqual({
      conversationType: "claudeCode",
      modelId: "fixture:kitchen-sink",
      modelProvider: "AnthropicClaudeCode",
    });
  });

  test.describe("short viewport", () => {
    test("scrolls to the last model when the menu overflows a short viewport", async ({
      adminPage,
    }) => {
      await adminPage.setViewportSize({ width: 1024, height: 260 });
      await openAgentComposer(adminPage);
      await modelSelectorTrigger(adminPage).click();
      await expect(adminPage.getByRole("menuitemradio", { name: "Fixture: Echo" })).toBeVisible();

      const menu = adminPage.getByRole("menu");
      const last = adminPage.getByRole("menuitemradio", { name: "Fixture: Execute run" });

      await expect
        .poll(() => menu.evaluate((node) => node.scrollHeight > node.clientHeight))
        .toBe(true);

      await menu.hover();
      await adminPage.mouse.wheel(0, 400);
      await expect(last).toBeInViewport();

      await adminPage.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);

      await adminPage.mouse.move(0, 0);
      await modelSelectorTrigger(adminPage).click();
      await expect(adminPage.getByRole("menuitemradio", { name: "Fixture: Echo" })).toBeVisible();

      for (const _attempt of Array.from({ length: 10 })) {
        if ((await last.getAttribute("data-highlighted")) !== null) break;

        await adminPage.keyboard.press("ArrowDown");
      }

      await expect(last).toHaveAttribute("data-highlighted");
      await expect(last).toBeInViewport();
    });
  });
});
