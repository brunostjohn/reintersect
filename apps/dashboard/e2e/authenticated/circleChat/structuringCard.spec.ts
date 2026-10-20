import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import {
  filedConversationId,
  getConversationCard,
  tagStatusChip,
} from "$e2e/fixtures/circleChatStructuring";
import {
  conversationRow,
  conversationRowStatus,
  selectConversationsDisplay,
} from "$e2e/fixtures/circleChatViews";

const TEST_TIMEOUT_MS = 180_000;
const PLACEMENT_TIMEOUT_MS = 60_000;
const CARD_REFRESH_TIMEOUT_MS = 120_000;

test.describe("Reintersect keeps a conversation's card", () => {
  test("once the conversation goes quiet its card says where it stands, with the Discussing status", async ({
    adminPage,
    chatCircle,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const opening = `Offsite ${topic} budget needs approval this week before Friday`;
    const latest = `Finance wants the offsite budget ${topic} numbers by Thursday`;
    const whereItStands = `Latest: ${latest}`;
    const composer = chatComposer(adminPage);

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await sendChatMessage({ composer, text: opening });
    const openingRow = streamMessage(adminPage, opening);
    await expect(openingRow).toBeVisible();
    const openingId = await chatMessageId(openingRow);

    await sendChatMessage({ composer, text: latest });
    const latestRow = streamMessage(adminPage, latest);
    await expect(latestRow).toBeVisible();
    const latestId = await chatMessageId(latestRow);
    await awaitServerMutations(adminPage);

    await expect
      .poll(
        async () => {
          const [first, second] = await Promise.all([
            getChatMessage(openingId),
            getChatMessage(latestId),
          ]);

          return first.postId !== null && second.postId === first.postId;
        },
        {
          message: "Reintersect files both messages into one conversation",
          timeout: PLACEMENT_TIMEOUT_MS,
        },
      )
      .toBe(true);

    const conversationId = await filedConversationId(openingId);

    await expect
      .poll(async () => (await getConversationCard(conversationId)).whereStands, {
        message: "the card refresh writes where the conversation stands",
        timeout: CARD_REFRESH_TIMEOUT_MS,
      })
      .toBe(whereItStands);
    expect(await getConversationCard(conversationId)).toMatchObject({ phase: "discussing" });

    await expect(tagStatusChip(openingRow)).toHaveAttribute("data-phase", "discussing");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await selectConversationsDisplay(adminPage, "list");

    const row = conversationRow(adminPage, conversationId);
    await expect(row.getByRole("link")).toContainText(topic, { timeout: 30_000 });
    await expect(row.locator("[data-smart-line-text]")).toHaveText(whereItStands);
    await expect(conversationRowStatus(row)).toHaveAttribute("data-phase", "discussing");
    await expect(conversationRowStatus(row)).toHaveText("Discussing");
  });
});
