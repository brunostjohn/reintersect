import type { ConversationType, ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ReplyMember } from "#circleAgent/replyTypes";
import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { updateConversationState } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import {
  aiExecuteClientMutators,
  circleAgentMutators,
  commentClientMutators,
} from "@reintersect/zero/mutations";
import { acquireGenerationLock, ServerZero, withScheduleRollback } from "@reintersect/zero/server";
import { Effect } from "effect";
import { createTranscriptRows } from "#ai/transcript/index";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import { decisionSummaryText } from "#decisions/decisionText";
import { recordPostResolutionActivityInTransaction } from "#decisions/resolutionActivity";
import {
  DECISION_TITLE,
  decisionDocument,
  runNote,
  settledRunMessage,
} from "./circleAgentShowcaseDocuments.ts";

export interface ShowcaseRunModel {
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort;
}

export const STORED_RUN_MODEL: ShowcaseRunModel = {
  modelProvider: "AnthropicClaudeCode",
  modelId: "claude-opus-4-5",
  reasoningEffort: "high",
};

export const LIVE_RUN_MODEL: ShowcaseRunModel = {
  modelProvider: "AnthropicClaudeCode",
  modelId: "fixture:execute-run",
  reasoningEffort: "high",
};

export interface ShowcaseMember {
  readonly ctx: AgentWriteMember;
  readonly reply: ReplyMember;
  readonly email: string;
}

export interface ShowcaseTeam {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly latestActivityId: string | null;
}

export interface Scene {
  readonly postId: string;
  readonly team: ShowcaseTeam;
  readonly owner: ShowcaseMember;
  readonly second: ShowcaseMember;
  readonly at: (slot: number) => number;
}

export interface ShowcaseRun {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly assistantMessageId: string;
  readonly assistantEventId: string;
  readonly streamId: string;
  readonly startedAt: number;
  readonly model: ShowcaseRunModel;
}

interface MemberReplyOptions {
  readonly scene: Scene;
  readonly author: ShowcaseMember;
  readonly repliesToId: string | null;
  readonly document: JSONContent;
  readonly slot: number;
}

export const postMemberReply = Effect.fn("circleAgentShowcase.postMemberReply")(function* ({
  scene,
  author,
  repliesToId,
  document,
  slot,
}: MemberReplyOptions) {
  const zero = yield* ServerZero;

  const content = yield* validateTiptapDocument({ type: "comments", document });
  const id = createId();
  const createdAt = scene.at(slot);

  yield* zero.runMutator(commentClientMutators.create, {
    args: {
      id,
      postId: scene.postId,
      content,
      ...(repliesToId !== null && { repliesToId }),
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: author.ctx,
  });

  return id;
});

interface AgentReplyOptions {
  readonly scene: Scene;
  readonly trigger: ShowcaseMember;
  readonly repliesToId: string;
  readonly content: JSONContent;
  readonly slot: number;
}

export const postAgentReply = Effect.fn("circleAgentShowcase.postAgentReply")(function* ({
  scene,
  trigger,
  repliesToId,
  content,
  slot,
}: AgentReplyOptions) {
  const zero = yield* ServerZero;

  const createdAt = scene.at(slot);

  yield* zero.runMutator(circleAgentMutators.postReply, {
    args: {
      id: createId(),
      postId: scene.postId,
      repliesToId,
      content,
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: trigger.ctx,
  });
});

interface StartShowcaseRunOptions {
  readonly scene: Scene;
  readonly focusReplyId: string;
  readonly brief: string;
  readonly title: string;
  readonly model: ShowcaseRunModel;
  readonly slot: number;
}

export const startShowcaseRun = Effect.fn("circleAgentShowcase.startRun")(function* ({
  scene,
  focusReplyId,
  brief,
  title,
  model,
  slot,
}: StartShowcaseRunOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  const note = yield* validateTiptapDocument({ type: "resolutionNote", document: runNote(brief) });
  const startedAt = scene.at(slot);
  const run = {
    conversationId: createId(),
    assistantMessageId: createId(),
    assistantEventId: createUlid(startedAt + 1),
    streamId: createId(),
    startedAt,
    model,
  };

  yield* zero.runMutator(aiExecuteClientMutators.executePost, {
    args: {
      postId: scene.postId,
      conversationId: run.conversationId,
      participantId: createId(),
      shareId: createId(),
      systemEventId: createId(),
      eventId: createUlid(startedAt),
      assistantMessageId: run.assistantMessageId,
      assistantEventId: run.assistantEventId,
      streamId: run.streamId,
      startedAt,
      ...model,
      focusReplyId,
      note,
    },
    ctx: scene.owner.ctx,
  });
  const { conversationType } = yield* db.memberAgentConversation.update({
    where: { id: run.conversationId },
    data: { title },
    select: { conversationType: true },
  });

  return { ...run, conversationType };
});

export const scheduleShowcaseGeneration = Effect.fn("circleAgentShowcase.scheduleGeneration")(
  function* (scene: Scene, run: ShowcaseRun) {
    const scheduling = yield* CircleAgentScheduling;

    const unlockId = yield* acquireGenerationLock(run.conversationId);

    yield* withScheduleRollback(
      scheduling.scheduleRunGeneration({
        memberId: scene.owner.ctx.memberId,
        chatId: run.conversationId,
        conversationType: run.conversationType,
        ...run.model,
        streamId: run.streamId,
        unlockId,
        assistantMessageId: run.assistantMessageId,
        assistantEventId: run.assistantEventId,
      }),
      { conversationId: run.conversationId, unlockId },
    );
  },
);

export const markRunSettled = Effect.fn("circleAgentShowcase.markRunSettled")(function* (
  run: ShowcaseRun,
  finishedAt: number,
) {
  const db = yield* PrismaService;

  const message = settledRunMessage({
    id: run.assistantMessageId,
    startedAt: run.startedAt,
    finishedAt,
  });
  const parentEvent = yield* db.memberAgentConversationEvent.findUniqueOrThrow({
    where: { id: run.assistantEventId },
    select: { id: true, sortPath: true },
  });
  const rows = transcriptRows({
    conversationId: run.conversationId,
    parentEvent,
    message,
    settled: true,
  });

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.memberAgentConversationAssistantSegment.deleteMany({
        where: { assistantMessageId: run.assistantMessageId },
      });
      yield* db.memberAgentConversationAssistantItem.deleteMany({
        where: { assistantMessageId: run.assistantMessageId },
      });
      yield* db.memberAgentConversationAssistantMessage.update({
        where: { id: run.assistantMessageId },
        data: transcriptMessageData({ message, rows, seededAt: new Date(finishedAt) }),
        select: { id: true },
      });
      yield* createTranscriptRows(rows);
    }),
  );
  yield* updateConversationState({
    conversationId: run.conversationId,
    data: { generationRequestedAt: null },
  });
  yield* db.memberAgentConversation.update({
    where: { id: run.conversationId },
    data: { lastRespondedAt: new Date(finishedAt) },
    select: { id: true },
  });
});

export const startShowcaseDecision = Effect.fn("circleAgentShowcase.startDecision")(function* (
  scene: Scene,
) {
  const zero = yield* ServerZero;

  const run = { decisionRunId: createId(), resultDecisionId: createId() };

  yield* zero.runMutator(circleAgentMutators.startDecision, {
    args: { postId: scene.postId, ...run },
    ctx: scene.owner.ctx,
  });

  return run;
});

interface PublishDecisionOptions {
  readonly scene: Scene;
  readonly decisionRunId: string;
  readonly resultDecisionId: string;
  readonly slot: number;
}

export const publishShowcaseDecision = Effect.fn("circleAgentShowcase.publishDecision")(function* ({
  scene,
  decisionRunId,
  resultDecisionId,
  slot,
}: PublishDecisionOptions) {
  const db = yield* PrismaService;

  const document = yield* validateTiptapDocument({ type: "decisions", document: decisionDocument });
  const summaryText = yield* decisionSummaryText(document);
  const publishedAt = new Date(scene.at(slot));

  yield* db.$transaction(
    Effect.gen(function* () {
      const decision = yield* db.teamMessageBoardPostDecision.create({
        data: {
          id: resultDecisionId,
          postId: scene.postId,
          sourceRunId: decisionRunId,
          titleText: DECISION_TITLE,
          document,
          summaryText,
          resolvedById: scene.owner.ctx.memberId,
          createdAt: publishedAt,
          participants: {
            create: [
              { id: createId(), memberId: scene.owner.ctx.memberId, role: "action_owner", rank: 1 },
              { id: createId(), memberId: scene.second.ctx.memberId, role: "contributor", rank: 2 },
            ],
          },
        },
      });

      yield* db.teamMessageBoardPost.update({
        where: { id: scene.postId },
        data: { currentDecisionId: decision.id },
        select: { id: true },
      });
      yield* recordPostResolutionActivityInTransaction({ decision, teamId: scene.team.id });
      yield* db.teamMessageBoardPostDecisionRun.update({
        where: { id: decisionRunId },
        data: { status: "published", completedAt: publishedAt },
        select: { id: true },
      });
    }),
  );
});
