import { expect, type Page } from "@playwright/test";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import {
  connectFixtureModelAuth,
  fillEditor,
  isolatedTest,
  setConversationTitle,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import { isPhoneViewport } from "$e2e/fixtures/browserContext";

export const AGENT_CONVERSATION_URL_PATTERN = /\/agents\/[a-z0-9]{20,}$/;

export const NO_SANDBOX_BODY =
  "The shell opens once the agent has a sandbox for this conversation.";

export const titlePattern = (title: string) =>
  new RegExp(`^(\\(\\d+\\+?\\) )?${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} - Reintersect$`);

export const agentTest = isolatedTest.extend<{ modelAuth: undefined }>({
  modelAuth: [
    async ({ workspaceActors }, use) => {
      await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
      await use(undefined);
    },
    { auto: true },
  ],
});

export const agentComposerInput = (page: Page) =>
  page.locator("svelte=BottomAccessories").getByRole("textbox");

export const modelSelectorTrigger = (page: Page) =>
  page
    .locator("svelte=BottomAccessories")
    .locator('button:not([aria-label="Add attachment"])')
    .first();

export const sendMessageButton = (page: Page) =>
  page.getByRole("button", { name: "Send message", exact: true });

export const stopGeneratingButton = (page: Page) =>
  page.getByRole("button", { name: "Stop generating", exact: true });

const TRANSCRIPT_ROW = '[role="log"] [data-vrow-key]';

export const conversationRows = (page: Page) =>
  page.locator(`${TRANSCRIPT_ROW}:not([data-vrow-key*=":"])`);

export const messageRows = (page: Page) =>
  page
    .locator(`${TRANSCRIPT_ROW} > [data-permalink-ring]`)
    .or(page.locator(`${TRANSCRIPT_ROW}[data-vrow-key$=":${TRANSCRIPT_FOOTER_ANCHOR}"]`));

export const openAgentComposer = async (page: Page) => {
  await page.goto("/agents", { waitUntil: "load" });

  const input = agentComposerInput(page);
  await expect(input).toBeVisible({ timeout: 30_000 });
  await expect(input).toBeEditable();

  return input;
};

export const pickAgentModel = async (page: Page, displayName: string) => {
  const trigger = modelSelectorTrigger(page);
  await trigger.click();

  const menuItem = page.getByRole("menuitemradio", { name: displayName });
  const sheetRow = page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: displayName }) });
  await menuItem.or(sheetRow).first().click();
  await expect(trigger).toContainText(displayName);
};

export const submitAgentComposer = async (page: Page) => {
  if (isPhoneViewport(page)) {
    await sendMessageButton(page).click();
    return;
  }

  await agentComposerInput(page).press("Enter");
};

export const sendAgentPrompt = async (page: Page, text: string) => {
  const input = agentComposerInput(page);
  await input.click();
  await input.pressSequentially(text);
  await expect(input).toContainText(text);
  await submitAgentComposer(page);
};

export const conversationIdFromPage = (page: Page) => {
  const id = new URL(page.url()).pathname.split("/").at(-1);

  if (id === undefined || id.length === 0) {
    throw new Error(`No conversation id in ${page.url()}`);
  }

  return id;
};

interface CreateTitledConversationOptions {
  readonly page: Page;
  readonly prompt: string;
  readonly titlePrefix: string;
}

export const createTitledConversation = async ({
  page,
  prompt,
  titlePrefix,
}: CreateTitledConversationOptions) => {
  await openAgentComposer(page);
  await fillEditor({ locator: page.locator("body"), text: prompt });
  await page.getByRole("button", { name: "Send message" }).click();

  await page.waitForURL(AGENT_CONVERSATION_URL_PATTERN);
  await expect(page.getByText("You said:")).toBeVisible({ timeout: 30_000 });

  const conversationId = conversationIdFromPage(page);
  const title = `${titlePrefix} ${shortId()}`;

  await waitForGenerationSettled(conversationId);
  await setConversationTitle(conversationId, title);

  return { conversationId, title };
};
