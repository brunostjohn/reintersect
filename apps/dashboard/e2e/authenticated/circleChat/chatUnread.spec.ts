import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import {
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
} from "@reintersect/database/turnState";
import { Effect } from "effect";
import { shortId, type TestCircle, waitForCircleSidebarItem } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  chatStream,
  circleChatViewUrl,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageById,
  streamMessageIn,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import { circleSidebarRow, circleSubNavLink } from "$e2e/fixtures/circleChatViews";
import { circleChatShell } from "$e2e/fixtures/circleSurface";
import { TestRuntime } from "$e2e/fixtures/db";

const CHAT_IDLE_MS = 5000;
const STAYS_CLEAR_MS = CHAT_IDLE_MS + 1000;
const SAMPLE_INTERVAL_MS = 250;
const CAUGHT_UP_TIMEOUT_MS = 15_000;
const PLACEMENT_TIMEOUT_MS = 45_000;
const TEST_TIMEOUT_MS = 120_000;
const UNREAD_MARKS = "[data-chat-unread]";

interface ChatReader {
  circle: Pick<TestCircle, "id">;
  memberId: string;
}

const chatReadState = ({ circle, memberId }: ChatReader) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const membership = yield* db.teamMember.findUniqueOrThrow({
      where: { teamId_memberId: { teamId: circle.id, memberId } },
      select: { ...teamMemberReadStateSelect, team: { select: teamHeadSelect } },
    });

    return {
      chatReadEntryId: teamMemberReadState(membership).chatReadEntryId,
      latestStreamEntryId: teamHead(membership.team).latestStreamEntryId,
    };
  }).pipe(TestRuntime.runPromise);

const expectCaughtUp = async (reader: ChatReader) => {
  await expect
    .poll(
      async () => {
        const { chatReadEntryId, latestStreamEntryId } = await chatReadState(reader);

        return chatReadEntryId !== null && chatReadEntryId === latestStreamEntryId;
      },
      {
        message: "the reader's chat watermark reaches the newest stream entry",
        timeout: CAUGHT_UP_TIMEOUT_MS,
      },
    )
    .toBe(true);
};

const readChatToBottom = async (page: Page) => {
  await page.bringToFront();
  await chatStream(page).hover();
  await page.mouse.wheel(0, 2400);
};

const leaveForHome = async (page: Page) => {
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
};

interface SidebarChat {
  row: Locator;
  item: Locator;
}

interface OpenSidebarChatOptions {
  page: Page;
  circle: Pick<TestCircle, "id" | "name" | "url">;
}

const openSidebarChat = async ({ page, circle }: OpenSidebarChatOptions) => {
  const row = circleSidebarRow(page, circle.id);
  const item = circleSubNavLink(row, "chat");

  await openCircleChat({ page, circle, view: "conversations" });
  await waitForCircleSidebarItem(page, circle.name);
  await expect(item).toBeVisible();
  await expect(page).toHaveURL(circleChatViewUrl(circle, "conversations"));

  return { row, item };
};

const expectChatUnread = async ({ row, item }: SidebarChat) => {
  await expect(row).toHaveAttribute("data-sidebar-ambient", "true");
  await expect(item.locator(UNREAD_MARKS)).toBeVisible();
};

const expectChatClear = async ({ row, item }: SidebarChat) => {
  await expect(item).toBeVisible();
  await expect(row).toHaveAttribute("data-sidebar-unread", "false");
  await expect(row).toHaveAttribute("data-sidebar-ambient", "false");
  await expect(item.locator(UNREAD_MARKS)).toHaveCount(0);
};

const expectChatStaysClear = async (sidebar: SidebarChat) => {
  await expectChatClear(sidebar);

  const startedAt = Date.now();
  const observed = { unread: false };

  await expect
    .poll(
      async () => {
        const [unread, ambient, marks] = await Promise.all([
          sidebar.row.getAttribute("data-sidebar-unread"),
          sidebar.row.getAttribute("data-sidebar-ambient"),
          sidebar.item.locator(UNREAD_MARKS).count(),
        ]);

        observed.unread ||= unread !== "false" || ambient !== "false" || marks > 0;

        return { held: Date.now() - startedAt >= STAYS_CLEAR_MS, unread: observed.unread };
      },
      {
        intervals: [SAMPLE_INTERVAL_MS],
        message: "the Chat sub-item shows no count or dot for the whole window",
        timeout: STAYS_CLEAR_MS * 2,
      },
    )
    .toEqual({ held: true, unread: false });
};

test.describe("Circle chat unread in the sidebar", () => {
  test("the Chat sub-item marks what came in while you were away and stays clear once read", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const reader = { circle: chatCircle, memberId: workspaceActors.user.memberId };
    const greeting = `morning all ${shortId()}`;
    const whileAway = `thanks all ${shortId()}`;

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await sendChatMessage({ composer: chatComposer(adminPage), text: greeting });
    await expect(streamMessage(adminPage, greeting)).toBeVisible();

    await openCircleChat({ page: userPage, circle: chatCircle });
    await expect(streamMessage(userPage, greeting)).toBeVisible();
    await readChatToBottom(userPage);
    await expectCaughtUp(reader);

    await leaveForHome(userPage);
    const sidebar = await openSidebarChat({ page: userPage, circle: chatCircle });
    await expectChatClear(sidebar);

    await sendChatMessage({ composer: chatComposer(adminPage), text: whileAway });
    await expect(streamMessage(adminPage, whileAway)).toBeVisible();
    await expectChatUnread(sidebar);
    await expect(userPage).toHaveURL(circleChatViewUrl(chatCircle, "conversations"));

    await sidebar.item.click();
    await expect(userPage).toHaveURL(chatCircle.url);
    await expect(circleChatShell(userPage, "chat")).toBeVisible();
    await expect(streamMessage(userPage, whileAway)).toBeVisible();
    await readChatToBottom(userPage);
    await expectCaughtUp(reader);
    await expectChatStaysClear(sidebar);

    await leaveForHome(userPage);
    await openSidebarChat({ page: userPage, circle: chatCircle });
    await expectChatStaysClear(sidebar);
  });

  test("a conversation Reintersect derives doesn't bring the dot back for someone caught up", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const reader = { circle: chatCircle, memberId: workspaceActors.user.memberId };
    const text = `Offsite budget needs approval this week e2e-slow-8000 ${shortId()}`;

    await openCircleChat({ page: userPage, circle: chatCircle });
    await openCircleChat({ page: adminPage, circle: chatCircle });
    await sendChatMessage({ composer: chatComposer(adminPage), text });

    const sent = streamMessage(adminPage, text);
    await expect(sent).toBeVisible();
    const messageId = await chatMessageId(sent);

    await expect(streamMessageById(userPage, messageId)).toBeVisible();
    await readChatToBottom(userPage);
    await expectCaughtUp(reader);
    expect(
      (await getChatMessage(messageId)).postId,
      "the reader caught up before Reintersect filed the message",
    ).toBeNull();

    await leaveForHome(userPage);
    const sidebar = await openSidebarChat({ page: userPage, circle: chatCircle });
    await expectChatClear(sidebar);

    await expect
      .poll(async () => (await getChatMessage(messageId)).postId, {
        message: "Reintersect files the message into a conversation it derives",
        timeout: PLACEMENT_TIMEOUT_MS,
      })
      .not.toBeNull();

    const { postId } = await getChatMessage(messageId);
    if (postId === null) throw new Error("The derived conversation has no id");

    await expect(streamMessageIn({ page: adminPage, conversationId: postId, text })).toBeVisible();
    await expectChatStaysClear(sidebar);
  });
});
