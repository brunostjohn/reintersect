import { expect } from "@playwright/test";
import { getConversationGenerationState, shortId } from "$e2e/fixtures";
import { openAgentChain } from "$e2e/fixtures/agentTurns";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  latestTurnRows,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

test.describe.configure({ mode: "default" });

test.describe("stream resume", () => {
  test("keeps rendering an ongoing stream after a mid-stream reload", async ({ adminPage }) => {
    test.setTimeout(120_000);

    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    const prompt = `Marathon ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await openAgentChain(await latestTurnRows(adminPage));
    await expect(adminPage.getByRole("button", { name: /^Taking it slow/ })).toBeVisible({
      timeout: 30_000,
    });

    await adminPage.reload({ waitUntil: "load" });

    await expect(adminPage.getByText(prompt)).toBeVisible({ timeout: 30_000 });
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await openAgentChain(await latestTurnRows(adminPage));
    await expect(adminPage.getByRole("button", { name: /^Taking it slow/ })).toBeVisible();

    const log = adminPage.getByRole("log");
    const lengthAfterReload = (await log.innerText()).length;
    await expect
      .poll(async () => (await log.innerText()).length, { timeout: 30_000 })
      .toBeGreaterThan(lengthAfterReload);

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 15_000,
      })
      .toBeNull();
  });

  test("keeps the cached tail after navigating away and back mid-stream", async ({ adminPage }) => {
    test.setTimeout(120_000);

    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    const prompt = `Wanderer ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await openAgentChain(await latestTurnRows(adminPage));
    await expect(adminPage.getByRole("button", { name: /^Taking it slow/ })).toBeVisible({
      timeout: 30_000,
    });

    await adminPage.locator('a[href="/agents"]').first().click();
    await expect(adminPage).toHaveURL(/\/agents$/);

    await adminPage.locator(`a[href="/agents/${conversationId}"]`).click();
    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    await expect(adminPage.getByRole("button", { name: /^Taking it slow/ })).toBeVisible({
      timeout: 10_000,
    });
    await expect(adminPage.getByText(/couldn't reach|Lost connection/)).toHaveCount(0);
    await expect(stopGeneratingButton(adminPage)).toBeVisible();

    const log = adminPage.getByRole("log");
    const lengthOnReturn = (await log.innerText()).length;
    await expect
      .poll(async () => (await log.innerText()).length, { timeout: 30_000 })
      .toBeGreaterThan(lengthOnReturn);
    await expect(adminPage.getByText(/couldn't reach|Lost connection/)).toHaveCount(0);

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 15_000,
      })
      .toBeNull();
  });
});
