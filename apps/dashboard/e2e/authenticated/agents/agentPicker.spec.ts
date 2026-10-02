import { expect, type Locator, type Page } from "@playwright/test";
import {
  connectFixtureModelAuth,
  disconnectFixtureModelAuth,
  getConversationAgent,
  shortId,
} from "$e2e/fixtures";
import {
  agentComposerInput,
  agentLabel,
  agentPickerTrigger,
  clearComposer,
  compactItem,
  conversationRows,
  harnessTest,
  modelSelectorTrigger,
  openAgentComposer,
  pickAgent,
  sendMessageButton,
  slashMenu,
  startHarnessConversation,
  waitForTurnSettled,
} from "./helpers";

const test = harnessTest;

const LOCKED_TOOLTIP =
  "This conversation runs on Claude Code. You can't switch after the first message.";

const agentMenuItem = (page: Page, name: string) =>
  page.getByRole("menuitemradio", { name, exact: true });

const modelMenuItem = (page: Page, name: string) => page.getByRole("menuitemradio", { name });

const messageAction = (actions: Locator, label: string) =>
  actions.getByLabel(label, { exact: true });

const closeMenu = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
};

const leftEdge = async (locator: Locator) => {
  const box = await locator.boundingBox();

  if (box === null) throw new Error("The control has no layout box");

  return box.x;
};

const conversationActions = (page: Page) =>
  page
    .locator("svelte=ConversationTopbar")
    .first()
    .getByRole("button", { name: "Conversation actions" });

test.describe("agent picker", () => {
  test("a new conversation shows the agent control beside the model menu", async ({
    adminPage: page,
  }) => {
    await openAgentComposer(page);

    const trigger = agentPickerTrigger(page);
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAccessibleName("Agent: Reintersect");
    await expect(modelSelectorTrigger(page)).toBeVisible();
    expect(await leftEdge(trigger)).toBeLessThan(await leftEdge(modelSelectorTrigger(page)));

    await trigger.click();
    await expect(agentMenuItem(page, "Reintersect")).toBeChecked();
    await expect(agentMenuItem(page, "Claude Code")).toBeVisible();
    await expect(agentMenuItem(page, "Codex")).toBeVisible();
    await closeMenu(page);
  });

  test("picking an agent narrows the model menu to that agent's models", async ({
    adminPage: page,
  }) => {
    await openAgentComposer(page);

    await pickAgent(page, "Claude Code");
    await expect(modelSelectorTrigger(page)).toContainText("Fixture: Echo");
    await modelSelectorTrigger(page).click();
    await expect(modelMenuItem(page, "Fixture: Echo")).toBeVisible();
    await expect(modelMenuItem(page, "Fixture: Slow stream")).toBeVisible();
    await expect(modelMenuItem(page, "Fixture: Codex agent")).toHaveCount(0);
    await closeMenu(page);

    await pickAgent(page, "Codex");
    await expect(modelSelectorTrigger(page)).toContainText("Fixture: Codex agent");
    await modelSelectorTrigger(page).click();
    await expect(modelMenuItem(page, "Fixture: Codex agent")).toBeVisible();
    await expect(page.getByRole("menuitemradio")).toHaveCount(1);
    await closeMenu(page);

    await pickAgent(page, "Reintersect");
    await modelSelectorTrigger(page).click();
    await expect(modelMenuItem(page, "Fixture: Echo")).toBeVisible();
    await expect(modelMenuItem(page, "Fixture: Codex agent")).toBeVisible();
    await closeMenu(page);
  });

  test("the first message locks the agent into a label", async ({ adminPage: page }) => {
    const prompt = `Lock the agent ${shortId()}`;
    const conversationId = await startHarnessConversation({ page, agent: "Claude Code", prompt });

    await expect(page.locator("blockquote").getByText(prompt)).toBeVisible({ timeout: 30_000 });
    await expect(agentPickerTrigger(page)).toHaveCount(0);

    const label = agentLabel(page);
    await expect(label).toBeVisible();
    await expect(label).toContainText("Claude Code");
    await expect(async () => {
      await page.mouse.move(0, 0);
      await label.hover();
      await expect(page.getByText(LOCKED_TOOLTIP)).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });

    await label.click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect
      .poll(async () => (await getConversationAgent(conversationId))?.conversationType)
      .toBe("claudeCode");

    await waitForTurnSettled(page, conversationId);
    await page.reload({ waitUntil: "load" });
    await expect(agentComposerInput(page)).toBeVisible({ timeout: 30_000 });
    await expect(agentLabel(page)).toContainText("Claude Code");
    await expect(agentPickerTrigger(page)).toHaveCount(0);
  });

  test("an agent the member hasn't connected offers Connect instead of a choice", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const { userId } = workspaceActors.admin;
    await disconnectFixtureModelAuth({ userId, provider: "OpenAICodex" });
    await openAgentComposer(page);

    await agentPickerTrigger(page).click();
    await expect(agentMenuItem(page, "Claude Code")).toBeVisible();
    await expect(agentMenuItem(page, "Codex")).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Connect Codex", exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);

    const connectDialog = page.getByRole("dialog", { name: "Connect OpenAI Codex" });
    await expect(connectDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(connectDialog).toBeHidden();

    await connectFixtureModelAuth({ userId, provider: "OpenAICodex", refreshFailedAt: new Date() });
    await agentPickerTrigger(page).click();
    await expect(page.getByRole("menuitem", { name: "Reconnect Codex", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(agentMenuItem(page, "Codex")).toHaveCount(0);
    await closeMenu(page);

    await connectFixtureModelAuth({ userId, provider: "OpenAICodex" });
    await agentPickerTrigger(page).click();
    await expect(agentMenuItem(page, "Codex")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("menuitem", { name: /connect codex$/i })).toHaveCount(0);
    await closeMenu(page);
  });

  test("a Codex conversation hides compact, edit, regenerate and copy", async ({
    adminPage: page,
  }) => {
    const prompt = `Codex controls ${shortId()}`;
    const conversationId = await startHarnessConversation({ page, agent: "Codex", prompt });

    await expect(page.locator("blockquote").getByText(prompt)).toBeVisible({ timeout: 30_000 });
    await waitForTurnSettled(page, conversationId);
    await expect(conversationRows(page)).toHaveCount(2);
    await expect(agentLabel(page)).toContainText("Codex");

    const userActions = page.getByTestId("userMessageActions").last();
    await expect(messageAction(userActions, "Copy")).toBeVisible();
    await expect(messageAction(userActions, "Edit")).toHaveCount(0);

    const replyActions = page.getByTestId("assistantMessageActions").last();
    await expect(messageAction(replyActions, "Copy reply")).toBeVisible();
    await expect(messageAction(replyActions, "Regenerate")).toHaveCount(0);

    const input = agentComposerInput(page);
    await input.click();
    await input.pressSequentially("/");
    await expect(slashMenu(page).getByRole("menuitem", { name: /Linear/ })).toBeVisible();
    await expect(compactItem(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await clearComposer(input);

    await input.pressSequentially("/comp");
    await expect(compactItem(page)).toHaveCount(0);
    await clearComposer(input);

    await conversationActions(page).click();
    await expect(page.getByRole("menuitem", { name: "Copy link", exact: true })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Make a copy", exact: true })).toHaveCount(0);
    await closeMenu(page);
    await expect(sendMessageButton(page)).toBeVisible();
  });
});
