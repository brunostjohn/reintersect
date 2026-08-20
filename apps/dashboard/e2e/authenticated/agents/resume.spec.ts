import { expect } from "@playwright/test";
import { getConversationGenerationState, shortId } from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

test.describe("stream resume", () => {
  test("keeps rendering an ongoing stream after a mid-stream reload", async ({ adminPage }) => {
    test.setTimeout(120_000);

    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    const prompt = `Marathon ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(adminPage.getByText("Taking it slow")).toBeVisible({ timeout: 30_000 });

    await adminPage.reload({ waitUntil: "load" });

    await expect(adminPage.getByText(prompt)).toBeVisible({ timeout: 30_000 });
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });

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
});
