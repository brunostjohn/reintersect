import type { ConversationType } from "@reintersect/database";
import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { DM_AGENT_RUN_TITLE_MAX_LENGTH, startDmAgentRun } from "@reintersect/zero/mutations";
import { acquireGenerationLock, ServerZero, withScheduleRollback } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option, pipe, String } from "effect";
import { requestPromptDocument } from "#circleAgent/chatContent";
import { circleRunModel } from "#circleAgent/runModel";
import { CircleAgentScheduling } from "#circleAgent/scheduling";
import { DM_RUN_NOTE_LEAD, DM_RUN_TITLE_FALLBACK } from "./copy.ts";

const briefLines = (brief: string) =>
  pipe(String.split(brief, "\n"), Array.map(String.trim), Array.filter(String.isNonEmpty));

export const dmRunTitle = (brief: string) =>
  pipe(
    Array.head(briefLines(brief)),
    Option.map((line) => String.trimEnd(line.slice(0, DM_AGENT_RUN_TITLE_MAX_LENGTH))),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => DM_RUN_TITLE_FALLBACK),
  );

export interface StartDmRunOptions {
  readonly turn: { readonly runConversationId: string; readonly sourceMessageId: string };
  readonly member: AgentWriteMember;
  readonly partnerMemberId: string;
  readonly brief: string;
  readonly agent: ConversationType;
}

export const startDmRun = Effect.fn("dmExtras.agent.startRun")(function* ({
  turn,
  member,
  partnerMemberId,
  brief,
  agent,
}: StartDmRunOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const redis = yield* RedisClientService;
  const scheduling = yield* CircleAgentScheduling;

  const conversationId = turn.runConversationId;

  yield* Effect.annotateCurrentSpan({
    "dm_agent.run_agent": agent,
    "gen_ai.conversation.id": conversationId,
  });

  const existing = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) return;

  const model = yield* circleRunModel({ member, agent });
  const content = yield* requestPromptDocument({
    content: Option.none(),
    text: [DM_RUN_NOTE_LEAD, ...briefLines(brief)].join("\n"),
  });
  const unlockId = yield* acquireGenerationLock(conversationId);
  const startedAt = yield* Clock.currentTimeMillis;
  const streamId = createId();
  const assistantMessageId = createId();
  const assistantEventId = createUlid(startedAt + 1);

  yield* zero
    .runMutator(startDmAgentRun, {
      args: {
        conversationId,
        directMessageId: turn.sourceMessageId,
        partnerMemberId,
        title: dmRunTitle(brief),
        ownerParticipantId: createId(),
        partnerParticipantId: createId(),
        shareId: createId(),
        request: { messageId: createId(), eventId: createUlid(startedAt), content },
        answer: { messageId: assistantMessageId, eventId: assistantEventId },
        startedAt,
        conversationType: agent,
        modelProvider: model.modelProvider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort,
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
      conversationType: agent,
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
});
