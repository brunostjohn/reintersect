import { expect, type Locator, type Page } from "@playwright/test";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "$e2e/authenticated/agents/helpers";
import {
  awaitServerMutations,
  connectFixtureModelAuth,
  getMemberShareGrants,
  isolatedTest,
  setConversationTitle,
  shortId,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import { createWorkspaceActors } from "$e2e/fixtures/workspaceActors";

export const SHARED_ACTIVE_URL = "/agents/ltcvsharedactive";
export const SHARED_INVITE_URL = "/agents/ltcvsharedinvite";
export const SHARED_CIRCLE_URL = "/agents/ltcvsharedcircle";
export const SHARED_ACTIVE_ID = "ltcvsharedactive";
export const SHARED_INVITE_ID = "ltcvsharedinvite";
export const SHARED_CIRCLE_ID = "ltcvsharedcircle";

export const sharedAgentTest = isolatedTest.extend<{ modelAuth: undefined }>({
  modelAuth: [
    async ({ workspaceActors }, use) => {
      await Promise.all([
        connectFixtureModelAuth({ userId: workspaceActors.admin.userId }),
        connectFixtureModelAuth({ userId: workspaceActors.user.userId }),
      ]);
      await use(undefined);
    },
    { auto: true },
  ],
});

export const sharedAgentActivityTest = sharedAgentTest.extend({
  workspaceActors: [
    async ({ playwright }, use, workerInfo) => {
      const { actors, cleanup } = await createWorkspaceActors({
        apiRequest: playwright.request,
        circleChat: "workerOn",
        workerIndex: workerInfo.workerIndex,
      });
      await use(actors);
      await cleanup();
    },
    { scope: "worker" },
  ],
});

export const sharePill = (page: Page) =>
  page.getByRole("button", { name: "Share conversation", exact: true });

export const shareCommitButton = (page: Page) =>
  page.getByRole("button", { name: "Share", exact: true });

export const shareSearchInput = (page: Page) => page.getByTestId("shareSearchInput");

export const shareAccessRow = (page: Page, name: string) =>
  page.getByTestId("shareAccessRow").filter({ hasText: name });

export const stopSharingButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `Stop sharing with ${name}` });

export const agentFilterTrigger = (page: Page) => page.getByRole("button", { name: /^Filter: / });

export const chooseAgentFilter = async (page: Page, name: RegExp | string) => {
  await agentFilterTrigger(page).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("menu")).toBeHidden();
};

export const conversationListRow = (page: Page, conversationId: string) =>
  page.locator(`[data-testid="agentConversationRow"][data-conversation-id="${conversationId}"]`);

export const sidebarConversationItem = (page: Page, conversationId: string) =>
  page.locator(`[data-testid="agentButton"][href="/agents/${conversationId}"]`);

export const sidebarConversationOrder = async (page: Page, conversationIds: readonly string[]) => {
  const hrefs = await page
    .getByTestId("agentsSidebar")
    .locator('[data-testid="agentButton"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));

  return hrefs.flatMap((href) => {
    const id = href?.startsWith("/agents/") === true ? href.slice("/agents/".length) : undefined;

    return id !== undefined && conversationIds.includes(id) ? [id] : [];
  });
};

export const sidebarConversationMenuItem = (page: Page, conversationId: string) =>
  page
    .getByTestId("agentsSidebar")
    .locator('li[data-sidebar="menu-item"]')
    .filter({
      has: page.locator(`[data-testid="agentButton"][href="/agents/${conversationId}"]`),
    })
    .first();

export const teammateUnreadDot = (scope: Locator | Page) =>
  scope.getByText("Unread response from a teammate", { exact: true });

export const selfUnreadDot = (scope: Locator | Page) =>
  scope.getByText("Unread response", { exact: true });

export const mutedBadge = (scope: Locator | Page) => scope.getByLabel("Notifications muted");

export const messageActionButton = (scope: Locator, label: string) =>
  scope.locator(`button[aria-label="${label}"]`);

export const stageShareEntry = async (page: Page, granteeName: string) => {
  const [searchTerm] = granteeName.split(" ");

  await shareSearchInput(page).fill(searchTerm ?? granteeName);
  await page.getByRole("option", { name: granteeName }).click();
};

interface ShareWithMemberOptions {
  page: Page;
  granteeName: string;
}

export const shareWithMember = async ({ page, granteeName }: ShareWithMemberOptions) => {
  await sharePill(page).click();
  await page.getByRole("button", { name: "Add people or circles" }).click();
  await stageShareEntry(page, granteeName);
  await shareCommitButton(page).click();
  await expect(shareCommitButton(page)).toHaveCount(0, { timeout: 15_000 });
};

interface CreateEchoConversationOptions {
  page: Page;
  title: string;
}

export const createEchoConversation = async ({ page, title }: CreateEchoConversationOptions) => {
  await openAgentComposer(page);
  await pickAgentModel(page, "Fixture: Echo");

  const prompt = `Kickoff ${shortId()}`;
  await sendAgentPrompt(page, prompt);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

  const conversationId = conversationIdFromPage(page);
  await expect(page.locator("blockquote").getByText(prompt)).toBeVisible({ timeout: 30_000 });
  await expect(sendMessageButton(page)).toBeVisible({ timeout: 30_000 });
  await waitForGenerationSettled(conversationId);
  await setConversationTitle(conversationId, title);

  return { conversationId, prompt };
};

export const settleExpectedRejections = (page: Page) =>
  awaitServerMutations(page).catch(() => undefined);

export const openSharedConversation = async (page: Page, conversationId: string) => {
  await page.goto(`/agents/${conversationId}`, { waitUntil: "load" });
  await expect(sharePill(page)).toBeVisible({ timeout: 15_000 });
};

interface CreateSharedEchoConversationOptions {
  page: Page;
  granteeName: string;
  title: string;
}

export const createSharedEchoConversation = async ({
  page,
  granteeName,
  title,
}: CreateSharedEchoConversationOptions) => {
  const { conversationId, prompt } = await createEchoConversation({ page, title });

  await shareWithMember({ page, granteeName });
  await expect
    .poll(() => getMemberShareGrants(conversationId), { timeout: 30_000 })
    .not.toHaveLength(0);

  return { conversationId, prompt };
};
