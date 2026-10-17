import type { AgentTurnResult } from "@reintersect/effect/services";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { updateConversationState } from "@reintersect/database/turnState";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "@reintersect/effect/errors";
import { Array, Effect, Option, Ref, Stream } from "effect";
import { accountSwitchNote } from "#ai/agentErrorCards";
import { HARNESS_PROVIDERS } from "#ai/harness/harnessCredentials";
import {
  CONVERSATION_ID,
  errorCard,
  FIXTURE_MODELS,
  loadReplies,
  reachingOnlyTestServices,
  seedTurnConversation,
  TurnTestLayer,
  textOf,
} from "#ai/harness/harnessTurnTestSupport";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";
import { makeTranscriptWriter } from "#ai/transcript/index";
import { AGENT_ERROR_PART_ID, isAgentErrorPart } from "#exports/ai/index";
import { prepareReplyMessage } from "./replyMessage";
import { makeReplySettlement } from "./replySettlement";

const CONSUMER_FAILURE = new AiGenerationError({
  cause: new AiMessageStreamOpaqueCause({
    message: "Error reading AI message stream: the consumer threw",
    originalError: Option.none(),
  }),
});

const UNPUBLISHED = "Commit and publish your changes before the turn can finish.";

const discardingWriter: UIMessageStreamWriter<AgentUIMessage> = {
  write: () => undefined,
  merge: () => undefined,
  onError: undefined,
};

const prepareSettlement = Effect.gen(function* () {
  const streamId = createId();

  yield* seedTurnConversation("codex");

  const reply = yield* prepareReplyMessage({
    chatId: CONVERSATION_ID,
    memberId: BRUNO_MEMBER_ID,
    uiMessages: [],
    modelProvider: HARNESS_PROVIDERS.codex,
    modelId: FIXTURE_MODELS.codex,
  });
  const streamEnd = yield* Ref.make(Option.none<AgentStreamEnd>());
  const transcript = yield* makeTranscriptWriter({ conversationId: CONVERSATION_ID, streamId });

  yield* updateConversationState({
    conversationId: CONVERSATION_ID,
    data: { ongoingStreamId: streamId },
  });

  const settlement = yield* makeReplySettlement({
    agent: "codex",
    chatId: CONVERSATION_ID,
    streamId,
    memberId: BRUNO_MEMBER_ID,
    purpose: "chat",
    replyMessageId: reply.replyMessageId,
    seedMessage: reply.seedMessage,
    turnResult: yield* Ref.make<AgentTurnResult>("answered"),
    streamEnd,
    transcript,
  });
  const writer = settlement.following(discardingWriter);

  yield* Effect.sync(() => {
    writer.write({
      type: "start",
      messageId: reply.replyMessageId,
      messageMetadata: { timing: { startedAt: 100, steps: [] } },
    });
    writer.write({
      type: "message-metadata",
      messageMetadata: {
        timing: {
          startedAt: 100,
          steps: [
            { startedAt: 100, finishedAt: 200 },
            { startedAt: 300, finishedAt: 300 },
          ],
        },
      },
    });
  });

  return { replyMessageId: reply.replyMessageId, streamEnd, settlement };
});

const steppedReply = (id: string): AgentUIMessage => ({
  id,
  role: "assistant",
  parts: [{ type: "step-start" }, { type: "text", text: "Half of the answer", state: "done" }],
  metadata: { timing: { startedAt: 100, steps: [{ startedAt: 100, finishedAt: 200 }] } },
});

const switchedReply = (id: string): AgentUIMessage => {
  const stepped = steppedReply(id);

  return {
    ...stepped,
    parts: [
      ...stepped.parts,
      {
        type: "data-agentError",
        id: `${AGENT_ERROR_PART_ID}-account-1`,
        data: accountSwitchNote({ provider: HARNESS_PROVIDERS.codex, account: "b@example.com" }),
      },
      {
        type: "data-agentError",
        id: AGENT_ERROR_PART_ID,
        data: accountSwitchNote({ provider: HARNESS_PROVIDERS.codex, account: "stale" }),
      },
    ],
  };
};

const ongoingStreamId = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationState
    .findUniqueOrThrow({ where: { id: CONVERSATION_ID }, select: { ongoingStreamId: true } })
    .pipe(Effect.map((row) => row.ongoingStreamId)),
);

const sealedReply = Effect.map(loadReplies, (replies) => Option.getOrThrow(Array.head(replies)));

describe("makeReplySettlement", () => {
  it.scopedLive(
    "seals the last saved step with every step's timing and an error card when the consumer fails",
    () =>
      Effect.gen(function* () {
        const { replyMessageId, streamEnd, settlement } = yield* prepareSettlement;

        yield* settlement.onStepEnd({ responseMessage: steppedReply(replyMessageId) });
        yield* reachingOnlyTestServices(settlement.settle(Stream.fail(CONSUMER_FAILURE)));

        const sealed = yield* sealedReply;

        expect(sealed.id).toBe(replyMessageId);
        expect(textOf(sealed)).toBe("Half of the answer");
        expect(sealed.metadata?.timing?.steps).toHaveLength(2);
        expect(errorCard(sealed)).toMatchObject({
          data: {
            kind: "stream-failed",
            phase: "failed",
            title: "Codex's reply stream stopped",
            retryable: true,
          },
        });
        expect(yield* ongoingStreamId).toBeNull();
        expect(yield* Ref.get(streamEnd)).toMatchObject(Option.some({ _tag: "failed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.scopedLive(
    "keeps the notes the stream showed and replaces only the main card when it seals",
    () =>
      Effect.gen(function* () {
        const { replyMessageId, settlement } = yield* prepareSettlement;

        yield* settlement.onStepEnd({ responseMessage: switchedReply(replyMessageId) });
        yield* reachingOnlyTestServices(settlement.settle(Stream.fail(CONSUMER_FAILURE)));

        const sealed = yield* sealedReply;
        const cards = Array.filter(sealed.parts, isAgentErrorPart);

        expect(cards).toMatchObject([
          {
            id: `${AGENT_ERROR_PART_ID}-account-1`,
            data: { kind: "account-switched", phase: "recovered" },
          },
          { id: AGENT_ERROR_PART_ID, data: { kind: "stream-failed", phase: "failed" } },
        ]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.scopedLive(
    "keeps the turn's own failure text on the card when the reply ended in a failure",
    () =>
      Effect.gen(function* () {
        const { replyMessageId, settlement } = yield* prepareSettlement;

        yield* reachingOnlyTestServices(
          settlement.onEnd({
            outcome: {
              status: "failed",
              error: new CodingTurnIncompleteError({ message: UNPUBLISHED }),
            },
            responseMessage: steppedReply(replyMessageId),
          }),
        );
        yield* reachingOnlyTestServices(settlement.settle(Stream.empty));

        const sealed = yield* sealedReply;

        expect(errorCard(sealed)).toMatchObject({
          data: {
            kind: "internal",
            phase: "failed",
            title: "Codex couldn't finish this reply",
            detail: UNPUBLISHED,
          },
        });
        expect(yield* ongoingStreamId).toBeNull();
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.scopedLive(
    "saves a reply that ended cleanly without a card",
    () =>
      Effect.gen(function* () {
        const { replyMessageId, streamEnd, settlement } = yield* prepareSettlement;

        yield* reachingOnlyTestServices(
          settlement.onEnd({
            outcome: { status: "unknown" },
            responseMessage: steppedReply(replyMessageId),
          }),
        );
        yield* reachingOnlyTestServices(settlement.settle(Stream.empty));

        const sealed = yield* sealedReply;

        expect(textOf(sealed)).toBe("Half of the answer");
        expect(errorCard(sealed)).toBeUndefined();
        expect(yield* ongoingStreamId).toBeNull();
        expect(yield* Ref.get(streamEnd)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});
