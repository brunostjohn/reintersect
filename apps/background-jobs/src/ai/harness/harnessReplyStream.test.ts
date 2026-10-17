import type { AgentTurnResult } from "@reintersect/effect/services";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { HarnessReplyWriter } from "./harnessReplyStream";
import type { AgentUIMessageChunk } from "./harnessTurnTestSupport";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { updateConversationState } from "@reintersect/database/turnState";
import { ResumableStreams } from "@reintersect/effect/services";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  Stream,
  TestClock,
  TestServices,
} from "effect";
import { prepareReplyMessage } from "#ai/replyMessage";
import { REPLY_PERSIST_TIMEOUT } from "#ai/replySettlement";
import { HARNESS_PROVIDERS } from "./harnessCredentials";
import { streamHarnessReply } from "./harnessReplyStream";
import {
  CONVERSATION_ID,
  errorCard,
  FIXTURE_MODELS,
  loadReplies,
  loadReplyColumns,
  reachingOnlyTestServices,
  seedTurnConversation,
  TurnTestLayer,
} from "./harnessTurnTestSupport";

const COMPLETED: AgentStreamEnd = { _tag: "completed" };

const unreadResumableStreams = Layer.effect(
  ResumableStreams,
  Effect.map(
    ResumableStreams,
    (streams) =>
      ({
        ...streams,
        forAI: () => ({ ...streams.forAI(), create: () => Effect.succeed(Stream.empty) }),
      }) as unknown as ResumableStreams,
  ),
);

const write = ({ writer }: HarnessReplyWriter, chunks: ReadonlyArray<AgentUIMessageChunk>) =>
  Effect.sync(() => Array.forEach(chunks, (chunk) => writer.write(chunk)));

const openedReply = (replyMessageId: string): ReadonlyArray<AgentUIMessageChunk> => [
  {
    type: "start",
    messageId: replyMessageId,
    messageMetadata: { timing: { startedAt: 100, steps: [] } },
  },
  { type: "start-step" },
  {
    type: "message-metadata",
    messageMetadata: { timing: { startedAt: 100, steps: [{ startedAt: 100, finishedAt: 100 }] } },
  },
];

const prepareTurn = Effect.gen(function* () {
  const streamId = createId();

  yield* seedTurnConversation("codex");

  const reply = yield* prepareReplyMessage({
    chatId: CONVERSATION_ID,
    memberId: BRUNO_MEMBER_ID,
    uiMessages: [],
    modelProvider: HARNESS_PROVIDERS.codex,
    modelId: FIXTURE_MODELS.codex,
  });

  yield* updateConversationState({
    conversationId: CONVERSATION_ID,
    data: { ongoingStreamId: streamId },
  });

  return {
    streamId,
    reply,
    turnResult: yield* Ref.make<AgentTurnResult>("answered"),
    streamEnd: yield* Ref.make(Option.none<AgentStreamEnd>()),
  };
});

const ongoingStreamId = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationState
    .findUniqueOrThrow({ where: { id: CONVERSATION_ID }, select: { ongoingStreamId: true } })
    .pipe(Effect.map((row) => row.ongoingStreamId)),
);

const advanceUntilAbandoned = (streamEnd: Ref.Ref<Option.Option<AgentStreamEnd>>) =>
  TestClock.adjust(Duration.seconds(1)).pipe(
    Effect.zipRight(TestServices.provideLive(Effect.sleep("20 millis"))),
    Effect.zipRight(Ref.get(streamEnd)),
    Effect.repeat({
      until: Option.exists((end) => end._tag === "failed"),
      times: Duration.toSeconds(REPLY_PERSIST_TIMEOUT) * 20,
    }),
  );

describe("streamHarnessReply", () => {
  it.effect("seals what it has with an error card once the reply is never saved", () =>
    Effect.gen(function* () {
      const turn = yield* prepareTurn;

      const fiber = yield* reachingOnlyTestServices(
        streamHarnessReply({
          chatId: CONVERSATION_ID,
          streamId: turn.streamId,
          memberId: BRUNO_MEMBER_ID,
          agent: "claudeCode",
          purpose: "chat",
          uiMessages: [],
          reply: turn.reply,
          turnResult: turn.turnResult,
          streamEnd: turn.streamEnd,
          execute: (reply) =>
            write(reply, openedReply(turn.reply.replyMessageId)).pipe(Effect.as(COMPLETED)),
        }),
      ).pipe(Effect.scoped, Effect.provide(unreadResumableStreams), Effect.fork);

      yield* advanceUntilAbandoned(turn.streamEnd);
      yield* Fiber.join(fiber);

      const sealed = Option.getOrThrow(Array.head(yield* loadReplies));
      const columns = Option.getOrThrow(Array.head(yield* loadReplyColumns));

      expect(sealed.id).toBe(turn.reply.replyMessageId);
      expect(errorCard(sealed)).toMatchObject({
        data: {
          kind: "stream-failed",
          phase: "failed",
          title: "Claude Code's reply stream stopped",
        },
      });
      expect(sealed.metadata?.timing?.steps).toHaveLength(1);
      expect(sealed.metadata?.timing?.finishedAt).toBeDefined();
      expect(columns.completedAt).toBeInstanceOf(Date);
      expect(yield* ongoingStreamId).toBeNull();
      expect(yield* Ref.get(turn.streamEnd)).toMatchObject(Option.some({ _tag: "failed" }));
    }).pipe(Effect.provide(TurnTestLayer)),
  );

  it.live(
    "stops the agent and seals the reply once the stream consumer fails",
    () =>
      Effect.gen(function* () {
        const resumableStreams = yield* ResumableStreams;

        const turn = yield* prepareTurn;
        const stopped = yield* Deferred.make<void>();

        yield* reachingOnlyTestServices(
          streamHarnessReply({
            chatId: CONVERSATION_ID,
            streamId: turn.streamId,
            memberId: BRUNO_MEMBER_ID,
            agent: "claudeCode",
            purpose: "chat",
            uiMessages: [],
            reply: turn.reply,
            turnResult: turn.turnResult,
            streamEnd: turn.streamEnd,
            execute: (reply) =>
              write(reply, [
                ...openedReply(turn.reply.replyMessageId),
                { type: "text-delta", id: "never-started", delta: "orphaned" },
              ]).pipe(
                Effect.zipRight(Effect.never),
                Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
              ),
          }),
        ).pipe(Effect.scoped);

        const sealed = Option.getOrThrow(Array.head(yield* loadReplies));

        expect(yield* Deferred.isDone(stopped)).toBe(true);
        expect(errorCard(sealed)).toMatchObject({
          data: {
            kind: "stream-failed",
            phase: "failed",
            title: "Claude Code's reply stream stopped",
          },
        });
        expect(sealed.metadata?.timing?.steps).toHaveLength(1);
        expect(yield* ongoingStreamId).toBeNull();
        expect(yield* resumableStreams.exists(turn.streamId)).toStrictEqual(
          Option.some("finished"),
        );
        expect(yield* Ref.get(turn.streamEnd)).toMatchObject(Option.some({ _tag: "failed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});
