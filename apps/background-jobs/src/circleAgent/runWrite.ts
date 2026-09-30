import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  AnalyticsService,
  RedisClientService,
  validateModelSelection,
} from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { aiExecuteClientMutators } from "@reintersect/zero/mutations";
import { acquireGenerationLock, ServerZero, withScheduleRollback } from "@reintersect/zero/server";
import { Array, Clock, Effect, HashSet, Option, pipe, String } from "effect";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import {
  AgentRunModelUnavailableError,
  type AgentWriteMember,
  type StartCircleRunOptions,
} from "#circleAgent/writeTypes";
import { initiationModel } from "#memory/initiations/model";

const RUN_NOTE_LEAD = "Requested by mentioning Reintersect in this conversation.";

const EXECUTE_LEDGER_COUNT_LIMIT = 50;

const runNote = (brief: string) =>
  textDocument([
    RUN_NOTE_LEAD,
    ...pipe(String.split(brief, "\n"), Array.map(String.trim), Array.filter(String.isNonEmpty)),
  ]);

const circleRunModel = Effect.fn("circleAgent.circleRunModel")(function* ({
  memberId,
  orgId,
  userId,
}: AgentWriteMember) {
  const found = yield* initiationModel({ memberId, organizationId: orgId, userId });
  const model = yield* Option.match(found, {
    onNone: () => Effect.fail(new AgentRunModelUnavailableError({ memberId, reason: "no_model" })),
    onSome: Effect.succeed,
  });

  yield* validateModelSelection({ ...model, userId }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "credentials_missing" }),
      ModelNotAvailableError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "model_not_available" }),
      ReasoningEffortUnsupportedError: () =>
        new AgentRunModelUnavailableError({ memberId, reason: "reasoning_effort_unsupported" }),
    }),
  );

  return model;
});

interface ExecuteLedgerCountsOptions {
  readonly postId: string;
  readonly memberId: string;
}

const executeLedgerCounts = Effect.fn("circleAgent.executeLedgerCounts")(function* ({
  postId,
  memberId,
}: ExecuteLedgerCountsOptions) {
  const db = yield* PrismaService;

  const inAccessibleTeam = {
    team: { teamMembers: { some: { memberId, disabled: false, member: { deactivated: false } } } },
  };
  const [resourceRows, outgoingLinks, incomingLinks] = yield* Effect.all([
    db.postResource.findMany({
      where: { postId, dismissedAt: null },
      select: { boundBy: true },
      take: EXECUTE_LEDGER_COUNT_LIMIT,
    }),
    db.postLink.findMany({
      where: { fromPostId: postId, dismissedAt: null, toPost: inAccessibleTeam },
      select: { toPostId: true },
      take: EXECUTE_LEDGER_COUNT_LIMIT,
    }),
    db.postLink.findMany({
      where: { toPostId: postId, dismissedAt: null, fromPost: inAccessibleTeam },
      select: { fromPostId: true },
      take: EXECUTE_LEDGER_COUNT_LIMIT,
    }),
  ]);
  const linkedPostIds = HashSet.fromIterable([
    ...Array.map(outgoingLinks, ({ toPostId }) => toPostId),
    ...Array.map(incomingLinks, ({ fromPostId }) => fromPostId),
  ]);

  return {
    resource_count: Array.countBy(resourceRows, ({ boundBy }) => boundBy !== "dismissed"),
    linked_post_count: HashSet.size(linkedPostIds),
  };
});

export const startCircleRun = Effect.fn("circleAgent.startCircleRun")(function* ({
  turn,
  member,
  brief,
}: StartCircleRunOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const redis = yield* RedisClientService;
  const scheduling = yield* CircleAgentScheduling;
  const analytics = yield* AnalyticsService;

  const { postId, runConversationId: conversationId } = turn;

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": postId,
    "gen_ai.conversation.id": conversationId,
  });

  const existing = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) return;

  const model = yield* circleRunModel(member);
  const note = yield* validateTiptapDocument({ type: "resolutionNote", document: runNote(brief) });
  const unlockId = yield* acquireGenerationLock(conversationId);
  const startedAt = yield* Clock.currentTimeMillis;
  const shareId = createId();
  const streamId = createId();
  const assistantMessageId = createId();
  const assistantEventId = createUlid(startedAt + 1);

  yield* zero
    .runMutator(aiExecuteClientMutators.executePost, {
      args: {
        postId,
        conversationId,
        participantId: createId(),
        shareId,
        systemEventId: createId(),
        eventId: createUlid(startedAt),
        assistantMessageId,
        assistantEventId,
        streamId,
        startedAt,
        modelProvider: model.modelProvider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort,
        ...(turn.sourceReplyId !== null && { focusReplyId: turn.sourceReplyId }),
        note,
      },
      ctx: member,
    })
    .pipe(
      Effect.onError(() =>
        redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore),
      ),
    );

  yield* withScheduleRollback(
    scheduling.scheduleRunGeneration({
      memberId: member.memberId,
      chatId: conversationId,
      modelProvider: model.modelProvider,
      modelId: model.modelId,
      reasoningEffort: model.reasoningEffort,
      streamId,
      unlockId,
      assistantMessageId,
      assistantEventId,
    }),
    { conversationId, unlockId },
  );

  const share = yield* db.sharedCircleToMemberAgentConversation
    .findUnique({ where: { id: shareId }, select: { teamId: true } })
    .pipe(Effect.map(Option.fromNullable));
  const counts = yield* executeLedgerCounts({ postId, memberId: member.memberId });

  yield* Option.match(share, {
    onNone: () => Effect.void,
    onSome: ({ teamId }) =>
      analytics.forSubject({ circleId: teamId, ...member }).capture("agent_execute_started", {
        conversation_id: conversationId,
        post_id: postId,
        target_circle_id: teamId,
        ...counts,
        call_id: null,
        origin: "circle_agent",
        $insert_id: `agent-execute-started-${conversationId}`,
      }),
  });
});
