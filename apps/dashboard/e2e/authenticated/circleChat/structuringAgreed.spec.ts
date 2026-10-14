import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  agreedNudge,
  chatComposer,
  chatMessageId,
  clickMessageToolbarButton,
  composerReplyChip,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageById,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import {
  backdateAgreement,
  filedConversationId,
  getConversationCard,
  hasDismissedAgreed,
} from "$e2e/fixtures/circleChatStructuring";
import { conversationRow, conversationRowStatus } from "$e2e/fixtures/circleChatViews";

const TEST_TIMEOUT_MS = 180_000;
const PLACEMENT_TIMEOUT_MS = 60_000;
const CARD_REFRESH_TIMEOUT_MS = 120_000;

test.describe("Reintersect notices when a conversation sounds agreed", () => {
  test("a proposal someone else accepts turns Agreed, and the nudge offers a decision once the agreement holds", async ({
    adminPage,
    userPage,
    chatCircle,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const proposal = `We should ship the beta ${topic} on Friday`;
    const acceptance = `Agreed, ship it ${topic}`;

    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await openCircleChat({ page: adminPage, circle: chatCircle });
    await openCircleChat({ page: userPage, circle: chatCircle });

    await sendChatMessage({ composer: chatComposer(adminPage), text: proposal });
    const sentProposal = streamMessage(adminPage, proposal);
    await expect(sentProposal).toBeVisible();
    const proposalId = await chatMessageId(sentProposal);

    const proposalForUser = streamMessageById(userPage, proposalId);
    await expect(proposalForUser).toContainText(proposal);
    await clickMessageToolbarButton({ message: proposalForUser, name: "Reply" });
    await expect(composerReplyChip(chatComposer(userPage))).toBeVisible();
    await sendChatMessage({ composer: chatComposer(userPage), text: acceptance });
    const sentAcceptance = streamMessage(userPage, acceptance);
    await expect(sentAcceptance).toBeVisible();
    const acceptanceId = await chatMessageId(sentAcceptance);
    await awaitServerMutations(userPage);

    await expect
      .poll(
        async () => {
          const [first, second] = await Promise.all([
            getChatMessage(proposalId),
            getChatMessage(acceptanceId),
          ]);

          return first.postId !== null && second.postId === first.postId;
        },
        {
          message: "the acceptance is filed with the proposal it answers",
          timeout: PLACEMENT_TIMEOUT_MS,
        },
      )
      .toBe(true);

    const conversationId = await filedConversationId(proposalId);

    await expect
      .poll(async () => (await getConversationCard(conversationId)).phase, {
        message: "the card refresh and Jev's second key agree the proposal",
        timeout: CARD_REFRESH_TIMEOUT_MS,
      })
      .toBe("agreed");

    const card = await getConversationCard(conversationId);
    expect(card.agreedMessageId).toBe(proposalId);
    expect(card.agreedStatement).toContain(topic);

    await expect(agreedNudge(adminPage, conversationId)).toHaveCount(0);

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    const row = conversationRow(adminPage, conversationId);
    await expect(conversationRowStatus(row)).toHaveAttribute("data-phase", "agreed", {
      timeout: 30_000,
    });
    await expect(conversationRowStatus(row)).toHaveText("Agreed");

    await backdateAgreement(conversationId);
    await openCircleChat({ page: adminPage, circle: chatCircle });

    const nudge = agreedNudge(adminPage, conversationId);
    await expect(nudge).toBeVisible({ timeout: 30_000 });
    await expect(nudge.locator("[data-agreed-statement]")).toContainText(topic);
    await expect(
      nudge.getByRole("button", { name: "Make it a decision", exact: true }),
    ).toBeVisible();

    await nudge.getByRole("button", { name: "Not yet", exact: true }).click();
    await expect(nudge).toHaveCount(0);

    await awaitServerMutations(adminPage);
    expect(
      await hasDismissedAgreed({
        postId: conversationId,
        memberId: workspaceActors.admin.memberId,
      }),
    ).toBe(true);
  });
});
