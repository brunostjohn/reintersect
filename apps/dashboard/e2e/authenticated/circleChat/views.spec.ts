import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { circleChatTest as base, openCircleChat } from "$e2e/fixtures/circleChat";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import {
  conversationRow,
  expectViewLoaded,
  selectConversationsDisplay,
  tableRow,
} from "$e2e/fixtures/circleChatViews";

interface SeededViews {
  launch: ChatConversation;
  pricing: ChatConversation;
  whereStands: string;
}

const test = base.extend<{ seeded: SeededViews }>({
  seeded: async ({ chatCircle, workspaceActors }, use) => {
    const authorMemberId = workspaceActors.admin.memberId;
    const whereStands = `Waiting for the launch date ${shortId()}`;
    const launch = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
      card: { phase: "discussing", whereStands },
    });
    const pricing = await createChatConversation({
      authorMemberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    await use({ launch, pricing, whereStands });
  },
});

test.describe("Circle chat views", () => {
  test("Conversations lists the circle's conversations", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });

    const row = conversationRow(adminPage, seeded.launch.id);
    await expect(row.getByRole("link", { name: seeded.launch.title })).toBeVisible({
      timeout: 30_000,
    });
    await expect(row).toContainText("Discussing");
    await expect(row.getByText(seeded.whereStands, { exact: true })).toBeVisible();

    await expect(
      conversationRow(adminPage, seeded.pricing.id).getByRole("link", {
        name: seeded.pricing.title,
      }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test("Board puts the conversations in the Discussing lane", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await selectConversationsDisplay(adminPage, "board");

    const discussing = adminPage.getByRole("region", { name: /^Discussing/ });
    for (const conversation of [seeded.launch, seeded.pricing]) {
      await expect(discussing.getByRole("link", { name: conversation.title })).toBeVisible({
        timeout: 30_000,
      });
    }
  });

  test("Table shows each conversation and status in aligned rows", async ({
    adminPage,
    chatCircle,
    seeded,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await selectConversationsDisplay(adminPage, "table");
    await expectViewLoaded(adminPage, "table");

    for (const conversation of [seeded.launch, seeded.pricing]) {
      const row = tableRow(adminPage, conversation.id);
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expect(row).toContainText("Discussing");
    }
  });
});
