import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { circleChatTest as base, openCircleChat } from "$e2e/fixtures/circleChat";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";

interface SeededViews {
  launch: ChatConversation;
  pricing: ChatConversation;
}

const test = base.extend<{ seeded: SeededViews }>({
  seeded: async ({ chatCircle, workspaceActors }, use) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const launch = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const pricing = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    await use({ launch, pricing });
  },
});

test.describe("Circle chat views", () => {
  test("Conversations lists the circle's conversations", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });

    for (const conversation of [seeded.launch, seeded.pricing]) {
      await expect(
        adminPage
          .locator(`[data-conversation-row="${conversation.id}"]`)
          .getByRole("link", { name: conversation.title }),
      ).toBeVisible({ timeout: 30_000 });
    }
  });

  test("Board puts the conversations in the Discussing lane", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "board" });

    const discussing = adminPage.getByRole("region", { name: /^Discussing/ });
    for (const conversation of [seeded.launch, seeded.pricing]) {
      await expect(discussing.getByRole("link", { name: conversation.title })).toBeVisible({
        timeout: 30_000,
      });
    }
  });

  test("Table has a row per conversation with its status", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "table" });

    for (const conversation of [seeded.launch, seeded.pricing]) {
      const row = adminPage.getByRole("row").filter({ hasText: conversation.title });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expect(row).toContainText("Discussing");
    }
  });
});
