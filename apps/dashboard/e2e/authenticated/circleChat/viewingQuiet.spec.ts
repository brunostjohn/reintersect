import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  getLiveCircleChatViewingMemberIds,
  getLiveDmViewingMemberIds,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";
import { activityLive, createActivityItem, openActivity } from "$e2e/fixtures/activity";
import {
  chatComposer,
  chatMessageId,
  chatStream,
  clickMessageToolbarButton,
  composerReplyChip,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageById,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { TestRuntime } from "$e2e/fixtures/db";
import { dmChatComposer, openDm } from "$e2e/fixtures/dmParity";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";

const TEST_TIMEOUT_MS = 120_000;
const PRESENCE_TIMEOUT_MS = 15_000;
const NOTIFICATION_TIMEOUT_MS = 30_000;
const QUIET_WINDOW_MS = 10_000;
const SAMPLE_INTERVAL_MS = 250;
const INLINE_REPLY = "chat-inline-reply";

interface ReplyRowsOptions {
  readonly memberId: string;
  readonly messageId: string;
}

const inlineReplyRows = ({ memberId, messageId }: ReplyRowsOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.notification.findMany({
      where: {
        memberId,
        notificationType: INLINE_REPLY,
        data: { path: ["messageId"], equals: messageId },
      },
      select: { isRead: true },
    });
  }).pipe(TestRuntime.runPromise);

const notificationToasts = (page: Page) => page.locator("[data-notification-toast]");

const lookAtChat = async (page: Page) => {
  await page.bringToFront();
  await chatStream(page).hover();
  await page.mouse.wheel(0, 2400);
};

interface ViewerOptions {
  readonly circle: Pick<TestCircle, "id">;
  readonly memberId: string;
}

const expectWatching = async ({ circle, memberId }: ViewerOptions) => {
  await expect
    .poll(() => getLiveCircleChatViewingMemberIds(circle.id), {
      message: "the member's open chat counts as watching it",
      timeout: PRESENCE_TIMEOUT_MS,
    })
    .toContain(memberId);
};

const expectNotWatching = async ({ circle, memberId }: ViewerOptions) => {
  await expect
    .poll(() => getLiveCircleChatViewingMemberIds(circle.id), {
      message: "the member left the chat",
      timeout: PRESENCE_TIMEOUT_MS,
    })
    .not.toContain(memberId);
};

const expectNoToastFor = async (page: Page) => {
  const startedAt = Date.now();
  const observed = { toast: false };

  await expect
    .poll(
      async () => {
        observed.toast ||= (await notificationToasts(page).count()) > 0;

        return { held: Date.now() - startedAt >= QUIET_WINDOW_MS, toast: observed.toast };
      },
      {
        intervals: [SAMPLE_INTERVAL_MS],
        message: "no notification toast appears for the whole window",
        timeout: QUIET_WINDOW_MS * 2,
      },
    )
    .toEqual({ held: true, toast: false });
};

interface ReplyInlineOptions {
  readonly page: Page;
  readonly messageId: string;
  readonly text: string;
}

const replyInline = async ({ page, messageId, text }: ReplyInlineOptions) => {
  await clickMessageToolbarButton({ message: streamMessageById(page, messageId), name: "Reply" });
  await expect(composerReplyChip(chatComposer(page))).toBeVisible();
  await sendChatMessage({ composer: chatComposer(page), text });

  const sent = streamMessage(page, text);
  await expect(sent).toBeVisible();
  await awaitServerMutations(page);

  return chatMessageId(sent);
};

test.describe("Circle chat stays quiet for someone already looking", () => {
  test("an inline reply in the chat they're watching sends no toast and leaves nothing unread once read", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const viewer = { circle: chatCircle, memberId: workspaceActors.user.memberId };
    const draft = `the launch copy is in the folder ${shortId()}`;
    const reply = `thanks, reading it now ${shortId()}`;

    await openCircleChat({ page: userPage, circle: chatCircle });
    await openCircleChat({ page: adminPage, circle: chatCircle });

    await sendChatMessage({ composer: chatComposer(userPage), text: draft });
    const sentDraft = streamMessage(userPage, draft);
    await expect(sentDraft).toBeVisible();
    const draftId = await chatMessageId(sentDraft);

    await lookAtChat(userPage);
    await expectWatching(viewer);

    const replyId = await replyInline({ page: adminPage, messageId: draftId, text: reply });

    await expect(streamMessage(userPage, reply)).toBeVisible();
    await expectNoToastFor(userPage);

    await lookAtChat(userPage);
    await expect
      .poll(
        async () =>
          (await inlineReplyRows({ memberId: viewer.memberId, messageId: replyId })).every(
            ({ isRead }) => isRead,
          ),
        {
          message: "a reply the viewer read leaves no unread notification",
          timeout: NOTIFICATION_TIMEOUT_MS,
        },
      )
      .toBe(true);
  });

  test("an inline reply still reaches them with a toast and an unread row when they're elsewhere", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const away = { circle: chatCircle, memberId: workspaceActors.user.memberId };
    const draft = `the launch copy is in the folder ${shortId()}`;
    const reply = `thanks, reading it now ${shortId()}`;

    await openCircleChat({ page: userPage, circle: chatCircle });
    await openCircleChat({ page: adminPage, circle: chatCircle });

    await sendChatMessage({ composer: chatComposer(userPage), text: draft });
    const sentDraft = streamMessage(userPage, draft);
    await expect(sentDraft).toBeVisible();
    const draftId = await chatMessageId(sentDraft);

    await userPage.getByRole("link", { name: "Home", exact: true }).click();
    await expect(userPage).toHaveURL("/");
    await expectNotWatching(away);

    const replyId = await replyInline({ page: adminPage, messageId: draftId, text: reply });

    await expect(notificationToasts(userPage).first()).toBeVisible({
      timeout: NOTIFICATION_TIMEOUT_MS,
    });
    await expect
      .poll(() => inlineReplyRows({ memberId: away.memberId, messageId: replyId }), {
        message: "the reply left them an unread notification",
        timeout: NOTIFICATION_TIMEOUT_MS,
      })
      .toEqual([{ isRead: false }]);
  });

  test("a direct message open in Activity's live pane sends no toast, and one sent after they leave does", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const reader = workspaceActors.user.memberId;
    const sender = workspaceActors.admin.memberId;
    const viewers = () => getLiveDmViewingMemberIds(reader, sender);
    const item = await createActivityItem({
      memberId: reader,
      subjectKind: "dm",
      subjectId: sender,
      reason: "direct",
      reasonActorMemberId: sender,
      verb: "reply",
    });

    await openActivity({ page: userPage, itemId: item.id });
    await expect(activityLive(userPage, "dm")).toBeVisible({ timeout: PRESENCE_TIMEOUT_MS });
    await userPage.bringToFront();
    await expect
      .poll(viewers, {
        message: "the DM in Activity's live pane counts as viewing it",
        timeout: PRESENCE_TIMEOUT_MS,
      })
      .toContain(reader);

    await openDm({ page: adminPage, partnerId: reader });
    await sendChatMessage({
      composer: dmChatComposer(adminPage, reader),
      text: `are you around? ${shortId()}`,
    });
    await expectNoToastFor(userPage);

    await userPage.getByRole("link", { name: "Home", exact: true }).click();
    await expect(userPage).toHaveURL("/");
    await expect
      .poll(viewers, {
        message: "leaving Activity stops viewing the DM",
        timeout: PRESENCE_TIMEOUT_MS,
      })
      .not.toContain(reader);

    await sendChatMessage({
      composer: dmChatComposer(adminPage, reader),
      text: `ping me when back ${shortId()}`,
    });
    await expect(notificationToasts(userPage).first()).toBeVisible({
      timeout: NOTIFICATION_TIMEOUT_MS,
    });
  });
});
