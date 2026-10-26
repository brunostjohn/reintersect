import { expect, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  awaitServerMutations,
  connectFixtureModelAuth,
  isolatedTest,
  seededTest,
  setConversationTitle,
  waitForGenerationSettled,
} from "$e2e/fixtures";
import { openAgentComposer, pickAgentModel, sendAgentPrompt } from "./helpers";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const waitForConversationRead = (conversationId: string) =>
  expect
    .poll(
      async () => {
        const [conversation, readState] = await Promise.all([
          prisma.memberAgentConversation.findUnique({
            where: { id: conversationId },
            select: { lastRespondedAt: true },
          }),
          prisma.memberAgentConversationRead.findFirst({
            where: { conversationId },
            orderBy: { lastReadAt: "desc" },
          }),
        ]);

        if (!(conversation?.lastRespondedAt && readState)) return false;

        return readState.lastReadAt.getTime() >= conversation.lastRespondedAt.getTime();
      },
      { timeout: 30_000 },
    )
    .toBe(true);

const createEchoConversation = async (page: Page, prompt: string) => {
  await openAgentComposer(page);
  await pickAgentModel(page, "Fixture: Echo");
  await sendAgentPrompt(page, prompt);

  await page.waitForURL(/\/agents\/[a-z0-9]{20,}$/);
  await expect(page.getByText("You said:")).toBeVisible({ timeout: 30_000 });

  const conversationId = new URL(page.url()).pathname.split("/").at(-1);
  if (!conversationId) throw new Error("Conversation id missing from the URL");

  await waitForGenerationSettled(conversationId);

  return conversationId;
};

const conversationRow = (page: Page, conversationId: string) =>
  page.locator(`[data-testid="agentConversationRow"][data-conversation-id="${conversationId}"]`);

const sidebarConversationLink = (page: Page, conversationId: string) =>
  page
    .getByTestId("agentsSidebar")
    .locator(`a[data-testid="agentButton"][href="/agents/${conversationId}"]`);

const activeSidebarItem = (page: Page) =>
  page
    .getByTestId("agentsSidebar")
    .locator('li[data-sidebar="menu-item"]')
    .filter({ has: page.locator('[data-testid="agentButton"][data-active="true"]') })
    .first();

const expectSidebarRenameDisabled = async (page: Page, conversationId: string) => {
  await page.goto(`/agents/${conversationId}`, { waitUntil: "load" });

  const item = activeSidebarItem(page);

  await expect(item.getByTestId("agentButton")).toContainText("New chat", { timeout: 30_000 });
  await item.hover();
  await item.getByRole("button", { name: "Conversation actions" }).click();

  const rename = page.getByRole("menuitem", { name: "Rename" });

  await expect(rename).toBeVisible();
  await expect(rename).toHaveAttribute("aria-disabled", "true");

  await page.keyboard.press("Escape");
  await expect(rename).not.toBeVisible();
};

seededTest.describe("seeded rename gating", () => {
  seededTest("disables rename for the untitled seeded conversation", async ({ adminPage }) => {
    await expectSidebarRenameDisabled(adminPage, "ltcvnotitle");
  });

  seededTest("disables rename for the literal New Chat seeded title", async ({ adminPage }) => {
    await expectSidebarRenameDisabled(adminPage, "ltcvliteralnewchat");
  });
});

isolatedTest.describe("owned conversation row actions", () => {
  isolatedTest(
    "renames an owned conversation and cancels an edit with Escape",
    async ({ adminPage, workspaceActors }) => {
      isolatedTest.slow();
      await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
      const conversationId = await createEchoConversation(adminPage, "Echo the rename prompt");
      await setConversationTitle(conversationId, "Billing pipeline recap");

      await adminPage.goto("/agents/all", { waitUntil: "load" });

      const row = conversationRow(adminPage, conversationId);
      await expect(row).toContainText("Billing pipeline recap", { timeout: 30_000 });

      await row.getByRole("button", { name: "Conversation actions" }).click();
      await adminPage.getByRole("menuitem", { name: "Rename" }).click();

      const titleInput = adminPage.getByLabel("Conversation title");
      await expect(titleInput).toBeVisible();
      await titleInput.fill("Retry ladder deep dive");
      await titleInput.press("Enter");

      await expect(row).toContainText("Retry ladder deep dive");
      await awaitServerMutations(adminPage);

      const sidebarLink = sidebarConversationLink(adminPage, conversationId);
      await expect(sidebarLink).toBeVisible();
      await expect(sidebarLink).toContainText("Retry ladder deep dive");

      await row.getByRole("button", { name: "Conversation actions" }).click();
      await adminPage.getByRole("menuitem", { name: "Rename" }).click();
      await expect(titleInput).toBeVisible();
      await titleInput.fill("Discarded draft title");
      await titleInput.press("Escape");

      await expect(row).toContainText("Retry ladder deep dive");
      await expect(adminPage.getByText("Discarded draft title")).toHaveCount(0);
    },
  );

  isolatedTest(
    "toggles the unread badge from the row menu",
    async ({ adminPage, workspaceActors }) => {
      isolatedTest.slow();
      await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
      const conversationId = await createEchoConversation(adminPage, "Echo the unread prompt");
      await waitForConversationRead(conversationId);

      await adminPage.goto("/agents/all", { waitUntil: "load" });

      const row = conversationRow(adminPage, conversationId);
      await expect(row).toBeVisible({ timeout: 30_000 });

      const unreadBadge = row.getByText("Unread response");
      await expect(unreadBadge).toHaveCount(0);

      await row.getByRole("button", { name: "Conversation actions" }).click();

      const markUnread = adminPage.getByRole("menuitem", { name: "Mark as unread" });
      await expect(markUnread).not.toHaveAttribute("aria-disabled", "true");
      await markUnread.click();
      await expect(unreadBadge).toHaveCount(1);

      await row.getByRole("button", { name: "Conversation actions" }).click();
      await adminPage.getByRole("menuitem", { name: "Mark as read" }).click();
      await expect(unreadBadge).toHaveCount(0);

      await awaitServerMutations(adminPage);
    },
  );

  isolatedTest(
    "archives the active conversation, then deletes it from the archived list",
    async ({ adminPage, workspaceActors }) => {
      isolatedTest.slow();
      await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
      const conversationId = await createEchoConversation(adminPage, "Echo the archive prompt");

      const item = activeSidebarItem(adminPage);
      await item.hover();
      await item.getByRole("button", { name: "Conversation actions" }).click();
      await expect(adminPage.getByRole("menuitem", { name: "Delete", exact: true })).toHaveCount(0);
      await adminPage.getByRole("menuitem", { name: "Archive", exact: true }).click();

      await expect(adminPage.getByText("Conversation archived")).toBeVisible();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(sidebarConversationLink(adminPage, conversationId)).toHaveCount(0);
      await awaitServerMutations(adminPage);

      await adminPage.goto("/agents/all", { waitUntil: "load" });
      await expect(sidebarConversationLink(adminPage, conversationId)).toHaveCount(0);
      await expect(conversationRow(adminPage, conversationId)).toHaveCount(0);

      await adminPage.goto("/agents/all?filter=archived", { waitUntil: "load" });

      const row = conversationRow(adminPage, conversationId);
      await expect(row).toBeVisible({ timeout: 30_000 });

      await row.getByRole("button", { name: "Conversation actions" }).click();
      await adminPage.getByRole("menuitem", { name: "Delete", exact: true }).click();

      const dialog = adminPage.getByRole("alertdialog", { name: "Delete conversation" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).not.toBeVisible();
      await expect(row).toBeVisible();

      await row.getByRole("button", { name: "Conversation actions" }).click();
      await adminPage.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();

      await expect(row).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await expect
        .poll(async () => {
          const conversation = await prisma.memberAgentConversation.findUnique({
            where: { id: conversationId },
            select: { deletedAt: true },
          });

          return conversation?.deletedAt != null;
        })
        .toBe(true);
    },
  );

  isolatedTest(
    "archives the open conversation from the chat header, then Undo returns to it",
    async ({ adminPage, workspaceActors }) => {
      isolatedTest.slow();
      await connectFixtureModelAuth({ userId: workspaceActors.admin.userId });
      const conversationId = await createEchoConversation(
        adminPage,
        "Echo the header archive prompt",
      );

      await adminPage
        .locator("svelte=ConversationTopbar")
        .first()
        .getByRole("button", { name: "Conversation actions" })
        .click();
      await adminPage.getByRole("menuitem", { name: "Archive", exact: true }).click();

      const archivedToast = adminPage
        .getByRole("region", { name: /^Notifications/ })
        .getByRole("listitem")
        .filter({ hasText: "Conversation archived" });

      await expect(archivedToast).toBeVisible();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(sidebarConversationLink(adminPage, conversationId)).toHaveCount(0);

      await archivedToast.getByRole("button", { name: "Undo" }).click();

      await expect(adminPage).toHaveURL(new RegExp(`/agents/${conversationId}$`));
      await expect(sidebarConversationLink(adminPage, conversationId)).toHaveCount(1);
      await awaitServerMutations(adminPage);
      await expect
        .poll(async () => {
          const conversation = await prisma.memberAgentConversation.findUnique({
            where: { id: conversationId },
            select: { archivedAt: true },
          });

          return conversation !== null && conversation.archivedAt === null;
        })
        .toBe(true);
    },
  );
});
