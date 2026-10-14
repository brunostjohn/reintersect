import type { StartCircleRunOptions } from "#circleAgent/writeTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { aiExecuteClientMutators } from "@reintersect/zero/mutations";
import { acquireGenerationLock, ServerZero, withScheduleRollback } from "@reintersect/zero/server";
import { Array, Clock, Effect, HashSet, Option, pipe, String } from "effect";
import { circleRunModel } from "#circleAgent/runModel";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import { AgentWriteAccessLostError } from "#circleAgent/writeTypes";
import { scheduleRunStarted } from "#circleChat/status/runs";

const RUN_NOTE_LEAD = "Requested by mentioning Reintersect in this conversation.";

const EXECUTE_LEDGER_COUNT_LIMIT = 50;

const runNote = (brief: string) =>
  textDocument([
    RUN_NOTE_LEAD,
    ...pipe(String.split(brief, "\n"), Array.map(String.trim), Array.filter(String.isNonEmpty)),
  ]);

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
  agent: conversationType,
}: StartCircleRunOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const redis = yield* RedisClientService;
  const scheduling = yield* CircleAgentScheduling;
  const analytics = yield* AnalyticsService;

  const { postId, runConversationId: conversationId } = turn;
  const lost = new AgentWriteAccessLostError({ postId, memberId: member.memberId });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": postId,
    "circle_agent.run_agent": conversationType,
    "gen_ai.conversation.id": conversationId,
  });

  const existing = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) return;

  const model = yield* circleRunModel({ member, agent: conversationType });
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
        conversationType,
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
      Effect.catchTags({
        ExecutePostNotFoundError: () => lost,
        ConnectCircleReadOnlyError: () => lost,
      }),
    );

  yield* withScheduleRollback(
    scheduling.scheduleRunGeneration({
      memberId: member.memberId,
      chatId: conversationId,
      conversationType,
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
  yield* scheduleRunStarted({ runId: conversationId, postId, atMs: startedAt });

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
        agent_kind: conversationType,
        $insert_id: `agent-execute-started-${conversationId}`,
      }),
  });
});
