import { expect } from "@playwright/test";
import { conversationWith, dmMessage, dmMessageId, shortId } from "$e2e/fixtures";
import { circleChatWorkerTest as base, messageReplyJump } from "$e2e/fixtures/circleChat";
import {
  askReintersect,
  CIRCLE_REPLY_FIXTURE_ENDING,
  connectCircleReplyModel,
  dmChatComposer,
  getAgentDmReply,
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

test.describe("Asking Reintersect in a direct message", () => {
  test("a DM that mentions Reintersect gets an inline answer both people can see", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);

    const topic = shortId();
    const question = `what did we decide about the ${topic} offsite?`;

    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });
    await askReintersect({ page: adminPage, composer: dmChatComposer(adminPage), question });

    const asked = dmMessage(adminPage, question).filter({
      hasNotText: CIRCLE_REPLY_FIXTURE_ENDING,
    });
    await expect(asked).toBeVisible();
    const askedId = await dmMessageId(asked);

    const answer = dmMessage(adminPage, CIRCLE_REPLY_FIXTURE_ENDING);
    await expect(answer).toBeVisible({ timeout: REPLY_TIMEOUT_MS });
    await expect(answer).toContainText(topic);
    await expect(messageReplyJump(answer, askedId)).toBeVisible();

    await expect
      .poll(async () => (await getAgentDmReply(askedId)) !== null, {
        message: "Reintersect's answer is stored as an agent row replying to the question",
      })
      .toBe(true);

    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: userPage,
    });
    await expect(
      dmMessage(userPage, CIRCLE_REPLY_FIXTURE_ENDING).filter({ hasText: topic }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
