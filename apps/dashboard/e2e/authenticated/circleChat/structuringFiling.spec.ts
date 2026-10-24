import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  chatStream,
  openCircleChat,
  sendChatMessage,
  streamMessage,
  streamMessageIn,
  circleChatWorkerTest as test,
} from "$e2e/fixtures/circleChat";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import { filedConversationId, switchTag } from "$e2e/fixtures/circleChatStructuring";
import { conversationRow, unengagedToggle } from "$e2e/fixtures/circleChatViews";

const TEST_TIMEOUT_MS = 150_000;
const PLACEMENT_TIMEOUT_MS = 60_000;

interface SendOptions {
  page: Page;
  text: string;
}

const send = async ({ page, text }: SendOptions) => {
  await sendChatMessage({ composer: chatComposer(page), text });

  const message = streamMessage(page, text);
  await expect(message).toBeVisible();

  return chatMessageId(message);
};

interface SentIds {
  opening: string;
  joining: string;
  greeting: string;
  elsewhere: string;
  returning: string;
}

const filingOf = async (sent: SentIds) => {
  const [opening, joining, greeting, elsewhere, returning] = await Promise.all([
    getChatMessage(sent.opening),
    getChatMessage(sent.joining),
    getChatMessage(sent.greeting),
    getChatMessage(sent.elsewhere),
    getChatMessage(sent.returning),
  ]);
  const topic = opening.postId;

  return {
    openingStartsAConversation: opening.filing === "machine" && topic !== null,
    sharedWordsJoinIt: topic !== null && joining.postId === topic,
    greetingIsSmallTalk: greeting.filing === "machine" && greeting.postId === null,
    newTopicOpensAnother: elsewhere.postId !== null && elsewhere.postId !== topic,
    returnJoinsTheFirst: topic !== null && returning.postId === topic,
  };
};

test.describe("Reintersect files circle chat into conversations", () => {
  test("a topic opens a conversation, a message on it joins, small talk stays out and a switch back is tagged", async ({
    adminPage,
    chatCircle,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const other = shortId();
    const opening = `Offsite ${topic} budget needs approval this week before Friday`;
    const joining = `Who approves the offsite budget ${topic}?`;
    const greeting = `morning all ${shortId()}`;
    const elsewhere = `The pricing ${other} page copy is ready for review today`;
    const returning = `Finance signed off the offsite budget ${topic}`;

    await openCircleChat({ page: adminPage, circle: chatCircle });

    const sent = {
      opening: await send({ page: adminPage, text: opening }),
      joining: await send({ page: adminPage, text: joining }),
      greeting: await send({ page: adminPage, text: greeting }),
      elsewhere: await send({ page: adminPage, text: elsewhere }),
      returning: await send({ page: adminPage, text: returning }),
    };
    await awaitServerMutations(adminPage);

    await expect
      .poll(() => filingOf(sent), {
        message: "Reintersect files every message by the fake model's rules",
        timeout: PLACEMENT_TIMEOUT_MS,
      })
      .toEqual({
        openingStartsAConversation: true,
        sharedWordsJoinIt: true,
        greetingIsSmallTalk: true,
        newTopicOpensAnother: true,
        returnJoinsTheFirst: true,
      });

    const budgetId = await filedConversationId(sent.opening);
    const pricingId = await filedConversationId(sent.elsewhere);

    const openingRow = streamMessageIn({
      page: adminPage,
      conversationId: budgetId,
      text: opening,
    });
    await expect(openingRow).toBeVisible();
    await expect(switchTag(openingRow, budgetId)).toBeVisible();
    await expect(switchTag(openingRow, budgetId)).toContainText(topic);

    const joiningRow = streamMessageIn({
      page: adminPage,
      conversationId: budgetId,
      text: joining,
    });
    await expect(joiningRow).toBeVisible();
    await expect(joiningRow.locator("[data-switch-tag]")).toHaveCount(0);

    await expect(
      chatStream(adminPage)
        .locator("[data-chat-row]:not([data-chat-conversation])")
        .filter({ hasText: greeting }),
    ).toHaveCount(1);
    await expect(streamMessage(adminPage, greeting).locator("[data-switch-tag]")).toHaveCount(0);

    const elsewhereRow = streamMessageIn({
      page: adminPage,
      conversationId: pricingId,
      text: elsewhere,
    });
    await expect(elsewhereRow).toBeVisible();
    await expect(switchTag(elsewhereRow, pricingId)).toBeVisible();

    const returningRow = streamMessageIn({
      page: adminPage,
      conversationId: budgetId,
      text: returning,
    });
    await expect(returningRow).toBeVisible();
    await expect(switchTag(returningRow, budgetId)).toBeVisible();

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });

    await expect(conversationRow(adminPage, budgetId).getByRole("link")).toContainText(topic, {
      timeout: 30_000,
    });
    await expect(conversationRow(adminPage, pricingId)).toHaveCount(0);
    await expect(unengagedToggle(adminPage)).toHaveAttribute(
      "data-conversations-unengaged",
      "hidden",
    );

    await unengagedToggle(adminPage).click();

    await expect(conversationRow(adminPage, pricingId).getByRole("link")).toContainText(other);
  });
});
