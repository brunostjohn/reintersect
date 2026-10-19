import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import { openCircleChat, openMenuFrom, circleChatTest as test } from "$e2e/fixtures/circleChat";
import { dragBoardCard, getConversationCardState } from "$e2e/fixtures/circleChatPaneViews";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import {
  boardCard,
  boardLane,
  expectViewLoaded,
  selectConversationsDisplay,
} from "$e2e/fixtures/circleChatViews";

test.describe("Circle chat Board moves", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("dragging a card to another lane sets the conversation's status", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const discussing = boardLane(adminPage, "discussing");
    const waiting = boardLane(adminPage, "waiting");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await selectConversationsDisplay(adminPage, "board");
    await expectViewLoaded(adminPage, "board");

    const card = boardCard(discussing, conversation.id);
    await expect(card).toBeVisible();

    await dragBoardCard({ page: adminPage, card, lane: waiting });

    await expect(boardCard(waiting, conversation.id)).toBeVisible();
    await expect(boardCard(discussing, conversation.id)).toHaveCount(0);

    await awaitServerMutations(adminPage);
    await expect
      .poll(() => getConversationCardState(conversation.id))
      .toMatchObject({ phase: "waiting", phaseSource: "person" });
  });

  test("Move to on a card's menu sets the conversation's status", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    const discussing = boardLane(adminPage, "discussing");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await selectConversationsDisplay(adminPage, "board");
    await expectViewLoaded(adminPage, "board");

    const card = boardCard(discussing, conversation.id);
    const menu = await openMenuFrom({
      page: adminPage,
      trigger: card.getByRole("button", { name: "Conversation actions", exact: true }),
    });
    await menu.getByRole("menuitem", { name: "Doing", exact: true }).click();
    await expect(menu).toHaveCount(0);

    await expect(boardCard(boardLane(adminPage, "doing"), conversation.id)).toBeVisible();
    await expect(card).toHaveCount(0);

    await awaitServerMutations(adminPage);
    await expect
      .poll(() => getConversationCardState(conversation.id))
      .toMatchObject({ phase: "doing", phaseSource: "person" });
  });
});
