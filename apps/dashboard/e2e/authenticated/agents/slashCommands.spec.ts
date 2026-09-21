import { expect, type Locator, type Page } from "@playwright/test";
import { countConversationEvents, shortId } from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  conversationRows,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

const slashMenu = (page: Page) => page.getByRole("menu", { name: "Conversation commands" });

const compactItem = (page: Page) =>
  slashMenu(page).getByRole("menuitem", { name: "Compact context" });

const compactedRow = (page: Page) => page.getByText(/Compacted context\./);

const clearComposer = async (input: Locator) => {
  await input.press("ControlOrMeta+a");
  await input.press("Backspace");
};

const runCompactCommand = async (page: Page, input: Locator) => {
  await input.click();
  await input.pressSequentially("/compact");
  await expect(compactItem(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(slashMenu(page)).not.toBeVisible();
  await expect(input).not.toContainText("/compact");
};

test.describe("agent slash commands", () => {
  test("offers Linear before history, adds conversation commands after history, and sends unmatched paths", async ({
    adminPage,
  }) => {
    const input = await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    await input.click();
    await input.pressSequentially("/");
    await expect(slashMenu(adminPage).getByRole("menuitem", { name: /Linear/ })).toBeVisible();
    await expect(compactItem(adminPage)).not.toBeVisible();
    await clearComposer(input);

    const path = `/usr/bin/${shortId()}`;
    await input.pressSequentially(path);
    await expect(slashMenu(adminPage)).not.toBeVisible();
    await input.press("Enter");

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(adminPage.locator("blockquote").getByText(path)).toBeVisible({ timeout: 30_000 });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    await input.click();
    await input.pressSequentially("/");
    await expect(slashMenu(adminPage)).toBeVisible();
    await expect(compactItem(adminPage)).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(slashMenu(adminPage)).not.toBeVisible();
    await clearComposer(input);

    await input.pressSequentially("/comp");
    await expect(compactItem(adminPage)).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await clearComposer(input);
  });

  test("compacts an idle conversation into a checkpoint the next turn builds on", async ({
    adminPage,
  }) => {
    const input = await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const firstPrompt = `Opening line ${shortId()}`;
    await sendAgentPrompt(adminPage, firstPrompt);
    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(adminPage.locator("blockquote").getByText(firstPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const conversationId = conversationIdFromPage(adminPage);
    await expect.poll(() => countConversationEvents(conversationId), { timeout: 15_000 }).toBe(2);

    await runCompactCommand(adminPage, input);

    await expect(adminPage.getByText(/Compact(ing|ed) context/)).toBeVisible({ timeout: 15_000 });
    await expect(compactedRow(adminPage)).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => countConversationEvents(conversationId), { timeout: 15_000 }).toBe(3);
    await expect(sendMessageButton(adminPage)).toBeVisible();

    const secondPrompt = `After the checkpoint ${shortId()}`;
    await sendAgentPrompt(adminPage, secondPrompt);
    await expect(adminPage.locator("blockquote").getByText(secondPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => countConversationEvents(conversationId), { timeout: 15_000 }).toBe(5);
  });

  test("banks /compact behind an active turn and never steers it", async ({ adminPage }) => {
    const input = await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    await sendAgentPrompt(adminPage, `Take your time ${shortId()}`);
    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect(conversationRows(adminPage)).toHaveCount(2);

    await runCompactCommand(adminPage, input);

    const bankedRow = adminPage.getByText("/compact", { exact: true });
    await expect(bankedRow).toBeVisible();
    await expect(stopGeneratingButton(adminPage)).toBeVisible();
    await expect(conversationRows(adminPage)).toHaveCount(2);
    await expect(adminPage.getByText(/Compact(ing|ed) context/)).toHaveCount(0);

    const sendNow = adminPage.getByRole("button", { name: "Send now" });
    await expect(sendNow).toBeDisabled();
    await expect(sendNow).toHaveAttribute("title", "Stop the current turn to compact now");
    await expect(bankedRow).toBeVisible();
    await expect(conversationRows(adminPage)).toHaveCount(2);

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect(bankedRow).toBeVisible();

    await pickAgentModel(adminPage, "Fixture: Echo");
    await adminPage.getByRole("button", { name: "Send now" }).click();

    await expect(compactedRow(adminPage)).toBeVisible({ timeout: 60_000 });
    await expect(bankedRow).toHaveCount(0);
    await expect(conversationRows(adminPage)).toHaveCount(2);

    await input.click();
    await input.pressSequentially("/compact");
    await expect(slashMenu(adminPage)).not.toBeVisible();
    await clearComposer(input);
    await expect(compactedRow(adminPage)).toHaveCount(1);
  });
});
