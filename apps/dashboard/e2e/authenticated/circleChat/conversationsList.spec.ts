import { expect } from "@playwright/test";
import { CONVERSATIONS_PAGE_SIZE } from "@reintersect/zero";
import { Array } from "effect";
import { shortId } from "$e2e/fixtures";
import { openCircleChat, circleChatTest as test } from "$e2e/fixtures/circleChat";
import { createChatConversations } from "$e2e/fixtures/circleChatPaneViews";
import { conversationRow, conversationsScroll } from "$e2e/fixtures/circleChatViews";

const LIST_TIMEOUT_MS = 120_000;

test.describe("Circle chat Conversations list", () => {
  test("scrolling to the bottom reaches older conversations", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(LIST_TIMEOUT_MS);

    const runId = shortId();
    const conversations = await createChatConversations({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      titles: Array.makeBy(
        CONVERSATIONS_PAGE_SIZE + 1,
        (index) => `Paged ${runId} ${String(index).padStart(3, "0")}`,
      ),
    });
    const oldest = conversations.at(0);
    const newest = conversations.at(-1);

    if (oldest === undefined || newest === undefined) {
      throw new Error("Expected the seeded conversations");
    }

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expect(conversationRow(adminPage, newest.id)).toBeVisible();

    await conversationsScroll(adminPage).evaluate((scroller) =>
      scroller.scrollTo({ top: scroller.scrollHeight }),
    );
    await expect(conversationRow(adminPage, oldest.id)).toBeInViewport();
  });
});
