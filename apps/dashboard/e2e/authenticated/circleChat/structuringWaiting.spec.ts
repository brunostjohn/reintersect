import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { awaitServerMutations, shortId, type TestCircle } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  clickMessageToolbarButton,
  composerReplyChip,
  messageReplyJump,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageById,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import {
  filedConversationId,
  getConversationCard,
  isWaitingOn,
  tagStatusChip,
} from "$e2e/fixtures/circleChatStructuring";
import {
  conversationRow,
  conversationRowStatus,
  conversationsEmptyState,
  conversationsTabs,
} from "$e2e/fixtures/circleChatViews";

const TEST_TIMEOUT_MS = 180_000;
const PLACEMENT_TIMEOUT_MS = 60_000;
const CARD_REFRESH_TIMEOUT_MS = 120_000;

interface OpenNeedsMeOptions {
  page: Page;
  circle: TestCircle;
}

const openNeedsMe = async ({ page, circle }: OpenNeedsMeOptions) => {
  await openCircleChat({ page, circle, view: "conversations" });

  const tab = conversationsTabs(page).getByRole("button", { name: /^Needs me/ });

  await tab.click();
  await expect(tab).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "needsMe");
};

test.describe("Reintersect marks who a conversation waits on", () => {
  test("an inline question to someone who hasn't answered waits on them, and only they see it in Needs me", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const draft = `The vendor ${topic} contract draft is in the shared folder for everyone`;
    const question = `Can you confirm the vendor ${topic} contract renewal date?`;
    const asked = workspaceActors.user;

    await openCircleChat({ page: userPage, circle: chatCircle });
    await openCircleChat({ page: adminPage, circle: chatCircle });

    await sendChatMessage({ composer: chatComposer(userPage), text: draft });
    const sentDraft = streamMessage(userPage, draft);
    await expect(sentDraft).toBeVisible();
    const draftId = await chatMessageId(sentDraft);

    const draftForAdmin = streamMessageById(adminPage, draftId);
    await expect(draftForAdmin).toContainText(draft);
    await clickMessageToolbarButton({ message: draftForAdmin, name: "Reply" });
    await expect(composerReplyChip(chatComposer(adminPage))).toBeVisible();
    await sendChatMessage({ composer: chatComposer(adminPage), text: question });

    const sentQuestion = streamMessage(adminPage, question);
    await expect(sentQuestion).toBeVisible();
    await expect(messageReplyJump(sentQuestion, draftId)).toBeVisible();
    const questionId = await chatMessageId(sentQuestion);
    await awaitServerMutations(adminPage);

    await expect
      .poll(
        async () => {
          const [first, second] = await Promise.all([
            getChatMessage(draftId),
            getChatMessage(questionId),
          ]);

          return first.postId !== null && second.postId === first.postId;
        },
        {
          message: "the inline question is filed with the message it answers",
          timeout: PLACEMENT_TIMEOUT_MS,
        },
      )
      .toBe(true);

    const conversationId = await filedConversationId(draftId);

    await expect
      .poll(() => isWaitingOn({ postId: conversationId, memberId: asked.memberId }), {
        message: "the card waits on the person who was asked",
        timeout: CARD_REFRESH_TIMEOUT_MS,
      })
      .toBe(true);
    expect(await getConversationCard(conversationId)).toMatchObject({ phase: "waiting" });
    expect(
      await isWaitingOn({ postId: conversationId, memberId: workspaceActors.admin.memberId }),
    ).toBe(false);

    const adminChip = tagStatusChip(draftForAdmin);
    await expect(adminChip).toHaveAttribute("data-phase", "waiting");
    await expect(adminChip).toContainText(`Waiting on ${asked.firstName}`);

    await expect(tagStatusChip(streamMessageById(userPage, draftId))).toContainText(
      "Waiting on you",
    );

    await openNeedsMe({ page: userPage, circle: chatCircle });
    const waitingRow = conversationRow(userPage, conversationId);
    await expect(waitingRow).toBeVisible({ timeout: 30_000 });
    await expect(conversationRowStatus(waitingRow)).toHaveAttribute("data-phase", "waiting");
    await expect(conversationRowStatus(waitingRow)).toHaveText("Waiting on you");

    await openNeedsMe({ page: adminPage, circle: chatCircle });
    await expect(conversationsEmptyState(adminPage)).toHaveAttribute(
      "data-conversations-empty",
      "needsMe",
      { timeout: 30_000 },
    );
    await expect(conversationRow(adminPage, conversationId)).toHaveCount(0);
  });
});
