import { expect } from "@playwright/test";
import { awaitServerMutations, countConversationEvents, shortId } from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  conversationRows,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "./helpers";

const test = agentTest;

test.describe("agent sends", () => {
  test("renders the user message optimistically and settles at exactly two new events", async ({
    adminPage,
  }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const firstPrompt = `Opening line ${shortId()}`;
    await sendAgentPrompt(adminPage, firstPrompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    const rows = conversationRows(adminPage);
    await expect(adminPage.locator("blockquote").getByText(firstPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => countConversationEvents(conversationId), { timeout: 15_000 }).toBe(2);
    await expect(rows).toHaveCount(2);

    const secondPrompt = `Follow-up ${shortId()}`;
    await sendAgentPrompt(adminPage, secondPrompt);

    await expect(adminPage.getByText(secondPrompt).first()).toBeVisible();
    await expect(rows).toHaveCount(4);

    await expect(adminPage.locator("blockquote").getByText(secondPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await awaitServerMutations(adminPage);
    await expect(rows).toHaveCount(4);
    await expect.poll(() => countConversationEvents(conversationId), { timeout: 15_000 }).toBe(4);
  });

  test("reports progress mid-turn in an ordinary chat", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Execute run");

    await sendAgentPrompt(adminPage, `Chase the follow-ups ${shortId()}`);
    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    await expect(adminPage.getByTestId("agentProgressUpdate")).toContainText(
      /started drafting the follow-ups/,
      { timeout: 30_000 },
    );
    await expect(adminPage.getByText(/I filed the three follow-ups/).first()).toBeVisible({
      timeout: 30_000,
    });

    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect(adminPage.getByTestId("taskOutcome")).toHaveCount(0);
  });

  test("inserts a newline on Mod-Enter instead of sending", async ({ adminPage }) => {
    const input = await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    await input.click();
    await input.pressSequentially("First line");
    await input.press("ControlOrMeta+Enter");
    await input.pressSequentially("Second line");

    await expect(input.locator("p")).toHaveCount(2);
    await expect(input.locator("p").nth(0)).toHaveText("First line");
    await expect(input.locator("p").nth(1)).toHaveText("Second line");
    await expect(adminPage).toHaveURL("/agents");
    await expect(conversationRows(adminPage)).toHaveCount(0);
  });
});
