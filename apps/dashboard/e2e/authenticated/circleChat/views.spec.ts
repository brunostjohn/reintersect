import { expect } from "@playwright/test";
import { createPostReplies, shortId } from "$e2e/fixtures";
import { circleChatTest as base, openCircleChat } from "$e2e/fixtures/circleChat";
import {
  type ChatConversation,
  createChatConversation,
  createChatFile,
} from "$e2e/fixtures/circleChatSeed";

interface SeededViews {
  launch: ChatConversation;
  pricing: ChatConversation;
  fileName: string;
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
    const [deckMessage] = await createPostReplies({
      authorMemberId,
      post: pricing,
      contents: [`Deck for the pricing review ${shortId()}`],
    });

    if (deckMessage === undefined) throw new Error("Expected the seeded pricing reply");

    const file = await createChatFile({
      circle: chatCircle,
      commentId: deckMessage.id,
      fileName: `pricing-review-${shortId()}.pdf`,
      memberId: authorMemberId,
    });
    await use({ launch, pricing, fileName: file.fileName });
    await file.deleteFile();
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

  test("Files shows a shared file with the conversation it belongs to", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "files" });

    const files = adminPage.getByRole("region", { name: "Files", exact: true });
    const fileRow = files.locator("[data-file-row]").filter({ hasText: seeded.fileName });
    await expect(fileRow).toBeVisible({ timeout: 30_000 });
    await expect(fileRow.getByRole("link", { name: seeded.pricing.title })).toBeVisible();
  });
});
