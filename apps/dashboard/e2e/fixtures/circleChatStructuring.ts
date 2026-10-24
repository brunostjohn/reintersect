import type { ProactiveCase } from "@reintersect/database/generatedClient";
import type { ChatConversation } from "$e2e/fixtures/circleChatSeed";
import { createId } from "@paralleldrive/cuid2";
import { expect, type Locator, type Page } from "@playwright/test";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { Duration, Effect } from "effect";
import { chatStream, composerSendButton, composerTextbox } from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { getChatMessage } from "$e2e/fixtures/circleChatSeed";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";
import { dmComposer } from "$e2e/fixtures/messages";

export const CIRCLE_REPLY_FIXTURE_ENDING =
  "this is the scripted answer from the Reintersect fixture model";

const CIRCLE_REPLY_FIXTURE_MODEL_ID = "fixture:circle-reply";

const MENTION_QUERY = "@rein";

const COMPOSER_TIMEOUT_MS = 30_000;

const AGREEMENT_HELD_FOR = Duration.minutes(15);

export const connectCircleReplyModel = async (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const model = {
      provider: ModelProvider.AnthropicClaudeCode,
      modelId: CIRCLE_REPLY_FIXTURE_MODEL_ID,
    };

    yield* db.circleAgentMemberModel.upsert({
      where: { memberId },
      create: { memberId, ...model },
      update: model,
    });

    return {
      disconnect: () =>
        db.circleAgentMemberModel
          .deleteMany({ where: { memberId, modelId: CIRCLE_REPLY_FIXTURE_MODEL_ID } })
          .pipe(TestRuntime.runPromise),
    };
  }).pipe(TestRuntime.runPromise);

export const filedConversationId = async (messageId: string) => {
  const { postId } = await getChatMessage(messageId);

  if (postId === null) throw new Error(`Chat message ${messageId} isn't filed in a conversation`);

  return postId;
};

export const getConversationCard = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.conversationCard.findUniqueOrThrow({
      where: { id: postId },
      select: {
        agreedAt: true,
        agreedMessageId: true,
        agreedStatement: true,
        engaged: true,
        phase: true,
        titleText: true,
        whereStands: true,
      },
    });
  }).pipe(TestRuntime.runPromise);

interface ConversationMemberOptions {
  postId: string;
  memberId: string;
}

export const isWaitingOn = ({ postId, memberId }: ConversationMemberOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const member = yield* db.conversationMember.findUnique({
      where: { postId_memberId: { postId, memberId } },
      select: { waitingOn: true },
    });

    return member?.waitingOn ?? false;
  }).pipe(TestRuntime.runPromise);

export const backdateAgreement = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.conversationCard.update({
      where: { id: postId },
      data: { agreedAt: new Date(Date.now() - Duration.toMillis(AGREEMENT_HELD_FOR)) },
    });
  }).pipe(TestRuntime.runPromise);

export const hasDismissedAgreed = ({ postId, memberId }: ConversationMemberOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const dismissal = yield* db.memberConversationNudgeDismissal.findUnique({
      where: { memberId_postId_nudge: { memberId, postId, nudge: "agreed" } },
      select: { id: true },
    });

    return dismissal !== null;
  }).pipe(TestRuntime.runPromise);

export const getAgentChatReply = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPostComment.findFirst({
      where: { replyToMessageId: messageId, author: { kind: "agent" } },
      select: { id: true, postId: true },
    });
  }).pipe(TestRuntime.runPromise);

export const getAgentDmReply = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.memberChatMessage.findFirst({
      where: { replyToMessageId: messageId, kind: "agent" },
      select: { id: true },
    });
  }).pipe(TestRuntime.runPromise);

const ensureAgentActor = () =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.actor.createMany({
      data: [{ id: CIRCLE_AGENT_ACTOR_ID, kind: "agent", displayName: CIRCLE_AGENT_DISPLAY_NAME }],
      skipDuplicates: true,
    });
  }).pipe(TestRuntime.runPromise);

interface CreateProactiveMessageOptions {
  circle: Pick<TestCircle, "id">;
  conversation: Pick<ChatConversation, "id">;
  text: string;
  kind?: ProactiveCase;
}

export const createProactiveMessage = async ({
  circle,
  conversation,
  text,
  kind = "stuck",
}: CreateProactiveMessageOptions) => {
  await ensureAgentActor();

  const [message] = await createChatMessages({
    circle,
    messages: [{ authorMemberId: CIRCLE_AGENT_ACTOR_ID, conversation, filing: "machine", text }],
  });

  if (message === undefined) throw new Error("Expected the seeded proactive message");

  return Effect.gen(function* () {
    const db = yield* PrismaService;

    const proactive = yield* db.proactiveMessage.create({
      data: {
        id: createId(),
        teamId: circle.id,
        messageId: message.id,
        kind,
        postId: conversation.id,
        citations: [],
      },
    });

    return {
      getState: () =>
        db.proactiveMessage
          .findUniqueOrThrow({
            where: { id: proactive.id },
            select: { dismissedAt: true, feedback: true },
          })
          .pipe(TestRuntime.runPromise),
      id: proactive.id,
      messageId: message.id,
    };
  }).pipe(TestRuntime.runPromise);
};

export const proactiveAnnotation = (page: Page, messageId: string) =>
  chatStream(page).locator(`[data-proactive-annotation][data-chat-message="${messageId}"]`);

export const switchTag = (scope: Locator, conversationId: string) =>
  scope.locator(`[data-switch-tag="${conversationId}"]`);

export const tagStatusChip = (message: Locator) =>
  message.locator("[data-chat-tag] [data-status-chip]");

export const dmChatComposer = (page: Page) =>
  page.locator("[data-chat-composer]").filter({ has: dmComposer(page) });

interface AskReintersectOptions {
  page: Page;
  composer: Locator;
  question: string;
}

export const askReintersect = async ({ page, composer, question }: AskReintersectOptions) => {
  const textbox = composerTextbox(composer);
  const suggestions = page.getByLabel("Mention suggestions", { exact: true });

  await expect(composer).toHaveAttribute("data-reintersect-mention", "available", {
    timeout: COMPOSER_TIMEOUT_MS,
  });
  await expect(textbox).toBeEditable({ timeout: COMPOSER_TIMEOUT_MS });
  await textbox.click();
  await textbox.pressSequentially(MENTION_QUERY);
  await expect(suggestions.getByRole("option").first()).toHaveAttribute(
    "data-mention-type",
    "reintersect",
  );
  await page.keyboard.press("Enter");
  await expect(suggestions).toBeHidden();
  await expect(
    textbox.locator('[data-type="mention"][data-mention-type="reintersect"]'),
  ).toHaveCount(1);

  await textbox.pressSequentially(` ${question}`);
  await expect(textbox).toContainText(question);
  await composerSendButton(composer).click();
};
