import { expect, type Locator, type Page } from "@playwright/test";
import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
import {
  connectFixtureModelAuth,
  disconnectFixtureModelAuth,
  fillEditor,
  isolatedTest,
  setConversationTitle,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import { agentTurnRows } from "$e2e/fixtures/agentTurns";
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

export const harnessTest = agentTest.extend<{ codexAuth: undefined }>({
  codexAuth: [
    async ({ workspaceActors }, use) => {
      const { userId } = workspaceActors.admin;

      await connectFixtureModelAuth({ userId, provider: "OpenAICodex" });
      await use(undefined);
      await disconnectFixtureModelAuth({ userId, provider: "OpenAICodex" });
    },
    { auto: true },
  ],
});

export const agentComposerInput = (page: Page) =>
  page.locator("svelte=BottomAccessories").getByRole("textbox");

export const modelSelectorTrigger = (page: Page) =>
  page.locator("svelte=BottomAccessories").getByRole("button", { name: /^Model: / });

export const runSettingsTrigger = (page: Page) => page.getByTestId("runSettingsTrigger");

const FIXTURE_LABEL_PREFIX = "Fixture: ";

export const agentPickerTrigger = (page: Page) =>
  page.locator("svelte=BottomAccessories").getByRole("button", { name: /^Agent: / });

export const agentLabel = (page: Page) => page.locator("svelte=AgentLabel").first();

export type AgentName = "Reintersect" | "Claude Code" | "Codex";

export type HarnessName = Exclude<AgentName, "Reintersect">;

export const HARNESS_DEFAULT_MODELS = {
  "Claude Code": "Fixture: Echo",
  Codex: "Fixture: Codex agent",
} as const satisfies Record<HarnessName, string>;

export const pickAgent = async (page: Page, name: AgentName) => {
  const trigger = agentPickerTrigger(page);
  await trigger.click();

  const menuItem = page.getByRole("menuitemradio", { name, exact: true });
  const sheetRow = page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name, exact: true }) });
  await menuItem.or(sheetRow).first().click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toHaveAccessibleName(`Agent: ${name}`);
};

export const sendMessageButton = (page: Page) =>
  page.getByRole("button", { name: "Send message", exact: true });

export const stopGeneratingButton = (page: Page) =>
  page.getByRole("button", { name: "Stop generating", exact: true });

const TRANSCRIPT_ROW = '[role="log"] [data-vrow-key]';

const TURN_HEAD = "[data-turn-head]";

const COLLAPSED_STEP = '[aria-expanded="false"]:not([aria-busy="true"])';

export const conversationRows = (page: Page) =>
  page.locator(`${TRANSCRIPT_ROW}:not([data-vrow-key*=":"])`);

export const messageRows = (page: Page) =>
  page
    .locator(`${TRANSCRIPT_ROW} > [data-permalink-ring]`)
    .or(page.locator(`${TRANSCRIPT_ROW}[data-vrow-key$=":${TRANSCRIPT_FOOTER_ANCHOR}"]`));

export const latestTurnRows = async (page: Page) => {
  const head = conversationRows(page).last();
  await expect(head.locator(TURN_HEAD)).toBeAttached({ timeout: 30_000 });

  const messageId = await head.getAttribute("data-vrow-key");

  if (messageId === null) throw new Error("The latest turn row has no key");

  return agentTurnRows(page, messageId);
};

export const expandChainStep = async (step: Locator) => {
  const collapsed = step.and(step.page().locator(COLLAPSED_STEP));

  await expect(async () => {
    if ((await collapsed.count()) > 0) await step.click();
    await expect(step).toHaveAttribute("aria-expanded", "true", { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
};

export const slashMenu = (page: Page) => page.getByRole("menu", { name: "Conversation commands" });

export const compactItem = (page: Page) =>
  slashMenu(page).getByRole("menuitem", { name: "Compact context" });

export const compactedRow = (page: Page) => page.getByText(/Compacted context\./);

export const clearComposer = async (input: Locator) => {
  await input.press("ControlOrMeta+a");
  await input.press("Backspace");
};

export const runCompactCommand = async (page: Page, input: Locator) => {
  await input.click();
  await input.pressSequentially("/compact");
  await expect(compactItem(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(slashMenu(page)).not.toBeVisible();
  await expect(input).not.toContainText("/compact");
};

export const openAgentComposer = async (page: Page) => {
  await page.goto("/agents", { waitUntil: "load" });

  const input = agentComposerInput(page);
  await expect(input).toBeVisible({ timeout: 30_000 });
  await expect(input).toBeEditable();

  return input;
};

const modelSheetRow = (page: Page, displayName: string) =>
  page.locator("label").filter({ has: page.getByRole("radio", { name: displayName }) });

const pickPhoneAgentModel = async (page: Page, displayName: string) => {
  const trigger = runSettingsTrigger(page);
  await trigger.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Model\b/ })
    .click();

  const row = modelSheetRow(page, displayName).first();
  const fixturesBranch = page.getByRole("dialog").getByRole("button", { name: "Fixtures" });
  await expect(row.or(fixturesBranch).first()).toBeVisible();
  if (await fixturesBranch.isVisible()) await fixturesBranch.click();
  await row.click();

  await expect(trigger).toContainText(displayName.replace(FIXTURE_LABEL_PREFIX, ""));
};

export const pickAgentModel = async (page: Page, displayName: string) => {
  if (isPhoneViewport(page)) {
    await pickPhoneAgentModel(page, displayName);
    return;
  }

  const trigger = modelSelectorTrigger(page);
  await trigger.click();

  const menuItem = page.getByRole("menuitemradio", { name: displayName });
  await menuItem.or(modelSheetRow(page, displayName)).first().click();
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

interface StartHarnessConversationOptions {
  readonly page: Page;
  readonly agent: HarnessName;
  readonly prompt: string;
}

export const startHarnessConversation = async ({
  page,
  agent,
  prompt,
}: StartHarnessConversationOptions) => {
  await openAgentComposer(page);
  await pickAgent(page, agent);
  await expect(modelSelectorTrigger(page)).toContainText(HARNESS_DEFAULT_MODELS[agent]);
  await sendAgentPrompt(page, prompt);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

  return conversationIdFromPage(page);
};

export const waitForTurnSettled = async (page: Page, conversationId: string) => {
  await expect(sendMessageButton(page)).toBeVisible({ timeout: 30_000 });
  await waitForGenerationSettled(conversationId);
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
