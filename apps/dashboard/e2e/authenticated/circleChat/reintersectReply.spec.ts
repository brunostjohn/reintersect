import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  circleChatWorkerTest as base,
  chatComposer,
  chatMessageId,
  messageReplyJump,
  openCircleChat,
  streamMessage,
} from "$e2e/fixtures/circleChat";
import {
  askReintersect,
  CIRCLE_REPLY_FIXTURE_ENDING,
  connectCircleReplyModel,
  getAgentChatReply,
} from "$e2e/fixtures/circleChatStructuring";

const TEST_TIMEOUT_MS = 150_000;
const REPLY_TIMEOUT_MS = 90_000;

const test = base.extend<{ replyModel: undefined }>({
  replyModel: [
    async ({ workspaceActors }, use) => {
      const { disconnect } = await connectCircleReplyModel(workspaceActors.admin.memberId);
      await use(undefined);
      await disconnect();
    },
    { auto: true },
  ],
});

test.describe("Asking Reintersect in a circle chat", () => {
  test("a message that mentions Reintersect gets its answer as an inline reply in the chat", async ({
    adminPage,
    chatCircle,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const question = `which circles am I in for the ${topic} launch?`;

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await askReintersect({ page: adminPage, composer: chatComposer(adminPage), question });

    const asked = streamMessage(adminPage, question).filter({
      hasNotText: CIRCLE_REPLY_FIXTURE_ENDING,
    });
    await expect(asked).toBeVisible();
    const askedId = await chatMessageId(asked);

    const answer = streamMessage(adminPage, CIRCLE_REPLY_FIXTURE_ENDING);
    await expect(answer).toBeVisible({ timeout: REPLY_TIMEOUT_MS });
    await expect(answer).toContainText(topic);
    await expect(messageReplyJump(answer, askedId)).toBeVisible();

    await expect
      .poll(async () => (await getAgentChatReply(askedId)) !== null, {
        message: "Reintersect's answer is stored as an inline reply to the question",
      })
      .toBe(true);
  });
});
