import { expect, type Page } from "@playwright/test";
import {
  countConversationUserMessages,
  createUnfinishedAgentConversation,
  getConversationGenerationState,
  shortId,
} from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentComposerInput,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

const CONTINUITY_OVERFLOW_CONVERSATIONS = 5;

const starterCards = (page: Page) => page.getByTestId("agentStarterCard");

const starterTitles = (page: Page) => starterCards(page).locator("span.font-medium");

const readStarterTitles = async (page: Page) =>
  (await starterTitles(page).allInnerTexts()).map((title) => title.trim());

test.describe("new agent conversation", () => {
  test("redirects /agents/new to the new conversation surface", async ({ adminPage }) => {
    await adminPage.goto("/agents/new", { waitUntil: "load" });

    await expect(adminPage).toHaveURL("/agents");
    await expect(adminPage.getByTestId("agentConversationNotFound")).toHaveCount(0);
    await expect(agentComposerInput(adminPage)).toBeVisible();
  });

  test("fills the composer from a starter card without sending", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const card = adminPage.getByTestId("agentStarterCard").first();
    await expect(card).toBeVisible({ timeout: 15_000 });

    const promptText = (await card.getByTestId("agentStarterPrompt").innerText()).trim();
    await card.click();

    await expect(agentComposerInput(adminPage)).toContainText(promptText);
    await expect(adminPage).toHaveURL("/agents");
    await expect(sendMessageButton(adminPage)).toBeEnabled();
    await expect(adminPage.getByText("You said:")).toHaveCount(0);
  });

  test("lists an unfinished conversation and opens it", async ({ adminPage, workspaceActors }) => {
    const title = `Unfinished ${shortId()}`;
    const unfinished = await createUnfinishedAgentConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title,
    });

    try {
      await openAgentComposer(adminPage);

      const row = adminPage.getByTestId("agentContinuityRow").filter({ hasText: title });
      await expect(row).toBeVisible({ timeout: 15_000 });
      await expect(row).toContainText("Last reply failed");

      await row.click();
      await expect(adminPage).toHaveURL(`/agents/${unfinished.id}`);
    } finally {
      await unfinished.cleanup();
    }
  });

  test("creates a conversation from the first sent prompt", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const prompt = `Echo pilot ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(
      adminPage.locator(`a[data-testid="agentButton"][href="/agents/${conversationId}"]`),
    ).toBeVisible({ timeout: 15_000 });
    await expect(adminPage.getByTestId("agentSkeleton")).toHaveCount(0);

    await expect(adminPage.getByText("You said:")).toBeVisible({ timeout: 30_000 });
    await expect(adminPage.locator("blockquote").getByText(prompt)).toBeVisible({
      timeout: 15_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
  });

  test("keeps a slow generation stoppable without sending a drafted prompt", async ({
    adminPage,
  }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Slow stream");

    const prompt = `Slow burn ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

    const conversationId = conversationIdFromPage(adminPage);
    await expect(stopGeneratingButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const input = agentComposerInput(adminPage);
    await input.click();
    await input.pressSequentially("A second thought");
    await expect(
      adminPage.getByRole("button", { name: "Queue message", exact: true }),
    ).toBeVisible();

    await input.press("ControlOrMeta+a");
    await input.press("Backspace");
    await expect(stopGeneratingButton(adminPage)).toBeVisible();

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    await expect
      .poll(async () => (await getConversationGenerationState(conversationId)).ongoingStreamId, {
        timeout: 15_000,
      })
      .toBeNull();
    expect(await countConversationUserMessages(conversationId)).toBe(1);
  });

  test("shuffling deals a different set of starters", async ({ adminPage }) => {
    await openAgentComposer(adminPage);

    await expect(starterCards(adminPage).first()).toBeVisible({ timeout: 30_000 });

    const firstTitles = await readStarterTitles(adminPage);
    expect(firstTitles.length).toBeGreaterThan(0);

    await adminPage.getByTestId("agentStarterShuffle").click();

    await expect
      .poll(
        async () =>
          (await readStarterTitles(adminPage)).filter((title) => !firstTitles.includes(title)),
        { timeout: 15_000 },
      )
      .not.toHaveLength(0);
    await expect(starterCards(adminPage)).toHaveCount(firstTitles.length);
  });

  test("dismissing a starter removes it and keeps it away after a reload", async ({
    adminPage,
  }) => {
    await openAgentComposer(adminPage);

    await expect(starterCards(adminPage).first()).toBeVisible({ timeout: 30_000 });

    const dismissedTitle = (await starterTitles(adminPage).first().innerText()).trim();
    expect(dismissedTitle.length).toBeGreaterThan(0);

    await starterCards(adminPage).first().hover();
    await adminPage.getByRole("button", { name: "Don't suggest this" }).first().click();

    await expect(starterTitles(adminPage).filter({ hasText: dismissedTitle })).toHaveCount(0, {
      timeout: 10_000,
    });

    await adminPage.reload({ waitUntil: "load" });

    await expect(starterCards(adminPage).first()).toBeVisible({ timeout: 30_000 });
    await expect(starterTitles(adminPage).filter({ hasText: dismissedTitle })).toHaveCount(0);
  });

  test("the continuity section links to every conversation", async ({
    adminPage,
    workspaceActors,
  }) => {
    const title = `Continuity ${shortId()}`;
    const target = await createUnfinishedAgentConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title,
    });
    const overflow = await Promise.all(
      Array.from({ length: CONTINUITY_OVERFLOW_CONVERSATIONS - 1 }, () =>
        createUnfinishedAgentConversation({
          memberId: workspaceActors.admin.memberId,
          organizationId: workspaceActors.workspace.id,
          title: `Overflow ${shortId()}`,
        }),
      ),
    );

    try {
      await openAgentComposer(adminPage);

      const seeAll = adminPage.getByRole("link", { name: "See all", exact: true });
      await expect(seeAll).toBeVisible({ timeout: 15_000 });
      await expect(seeAll).toHaveAttribute("href", "/agents/all");

      await seeAll.click();
      await expect(adminPage).toHaveURL("/agents/all");

      const row = adminPage.locator(
        `[data-testid="agentConversationRow"][data-conversation-id="${target.id}"]`,
      );
      await expect(row).toBeVisible({ timeout: 15_000 });
      await expect(row).toContainText(title);
    } finally {
      await Promise.all([target, ...overflow].map((conversation) => conversation.cleanup()));
    }
  });
});
