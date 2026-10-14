import { expect } from "@playwright/test";
import { CONVERSATIONS_PAGE_SIZE } from "@reintersect/zero";
import { Array } from "effect";
import { shortId } from "$e2e/fixtures";
import { openCircleChat, circleChatTest as test } from "$e2e/fixtures/circleChat";
import {
  conversationsTable,
  createChatConversations,
  postIdsTopToBottom,
  tableColumnHeader,
  tableRowById,
  tableRows,
  tableScroller,
} from "$e2e/fixtures/circleChatPaneViews";
import { expectViewLoaded } from "$e2e/fixtures/circleChatViews";

const PAGING_TIMEOUT_MS = 120_000;

test.describe("Circle chat Table", () => {
  test("Conversation sorts the rows by title and a second click reverses them", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const runId = shortId();
    const [mango, zebra, apple] = await createChatConversations({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      titles: [`Mango rollout ${runId}`, `Zebra review ${runId}`, `Apple pricing ${runId}`],
    });

    if (mango === undefined || zebra === undefined || apple === undefined) {
      throw new Error("Expected three seeded conversations");
    }

    const header = tableColumnHeader(adminPage, "Conversation");
    const rowOrder = () => postIdsTopToBottom(tableRows(adminPage));

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "table" });
    await expectViewLoaded(adminPage, "table");
    await expect.poll(rowOrder).toEqual([apple.id, zebra.id, mango.id]);

    await header.getByRole("button").click();
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await expect.poll(rowOrder).toEqual([apple.id, mango.id, zebra.id]);

    await header.getByRole("button").click();
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await expect.poll(rowOrder).toEqual([zebra.id, mango.id, apple.id]);
  });

  test("scrolling to the bottom loads the conversations past the first page", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(PAGING_TIMEOUT_MS);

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

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "table" });
    await expectViewLoaded(adminPage, "table");
    await expect(tableRowById(adminPage, newest.id)).toBeInViewport();

    await expect(async () => {
      await tableScroller(adminPage).evaluate((scroller) =>
        scroller.scrollTo({ top: scroller.scrollHeight }),
      );
      await expect(tableRowById(adminPage, oldest.id)).toBeInViewport({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });

    await expect(conversationsTable(adminPage)).toHaveAttribute(
      "aria-rowcount",
      String(CONVERSATIONS_PAGE_SIZE + 2),
    );
  });
});
