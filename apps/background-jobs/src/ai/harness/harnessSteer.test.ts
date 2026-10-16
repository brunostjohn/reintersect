import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AdaptSession } from "./harnessTurnTestSupport";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Array, Clock, Deferred, Duration, Effect, Option } from "effect";
import { steerContextClaimId, steerInjectClaimId } from "#exports/services/messageQueue";
import { HarnessSessions } from "#services/harnessSessions";
import { buildHarnessPrompt } from "./harnessPrompt";
import { appendUserMessage } from "./harnessTestFixtures";
import {
  CONVERSATION_ID,
  fixtureTurn,
  loadReplyColumns,
  runTurn,
  seedTurnConversation,
  TurnTestLayer,
  textOf,
} from "./harnessTurnTestSupport";

const STEER = "Use the staging database instead";

const KINDS: ReadonlyArray<HarnessKind> = ["claudeCode", "codex"];

interface QueuedSteer {
  readonly rowId: string;
  readonly eventId: string;
}

interface QueueSteerOptions {
  readonly text: string;
  readonly claimedBy?: string;
}

const queueSteer = ({ text, claimedBy }: QueueSteerOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const eventId = yield* appendUserMessage({
      conversationId: CONVERSATION_ID,
      text,
      authorId: FABIA_MEMBER_ID,
    });
    const claimedAt = new Date(yield* Clock.currentTimeMillis);
    const row = yield* db.memberAgentConversationQueuedMessage.create({
      data: {
        conversationId: CONVERSATION_ID,
        authorId: FABIA_MEMBER_ID,
        kind: "Steer",
        status: claimedBy === undefined ? "Pending" : "Claimed",
        claimId: claimedBy ?? null,
        claimedAt: claimedBy === undefined ? null : claimedAt,
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        },
        position: "a0",
        eventId,
      },
    });

    return { rowId: row.id, eventId } satisfies QueuedSteer;
  });

const loadSteer = (rowId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
      where: { id: rowId },
      select: { status: true, claimId: true },
    }),
  );

const nextPrompt = Effect.gen(function* () {
  const sessions = yield* HarnessSessions;

  return yield* buildHarnessPrompt({
    conversation: {
      id: CONVERSATION_ID,
      memberId: FABIA_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
    },
    cursor: yield* sessions.load(CONVERSATION_ID),
    context: Option.none(),
  });
});

const refuseSteers: AdaptSession = (session) => ({
  ...session,
  doPromptTurn: (turn) =>
    session.doPromptTurn(turn).then((control) => ({
      ...control,
      submitUserMessage: () => Promise.reject(new Error("The runtime refused the message.")),
    })),
});

const withoutFirstStepEnd: AdaptSession = (session) => ({
  ...session,
  doPromptTurn: (turn) => {
    const firstStep = { ended: false };

    return session.doPromptTurn({
      ...turn,
      emit: (part) => {
        if (part.type === "finish-step" && !firstStep.ended) {
          firstStep.ended = true;
          return;
        }

        turn.emit(part);
      },
    });
  },
});

describe("harness steer", () => {
  it.live(
    "persists Codex replies around a steer even when output stays in the same model step",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("codex");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Run the long task" });

        const queued = yield* Deferred.make<QueuedSteer>();
        const turn = yield* runTurn({
          kind: "codex",
          openTurn: fixtureTurn({ adapt: withoutFirstStepEnd }),
          beforeTurn: queueSteer({ text: STEER }).pipe(
            Effect.flatMap((row) => Deferred.succeed(queued, row)),
          ),
        });
        const steer = yield* Deferred.await(queued);
        const columns = yield* loadReplyColumns;
        const texts = turn.replies.map(textOf);

        expect(texts).toHaveLength(2);
        expect(texts[0]).not.toContain(STEER);
        expect(texts[1]).toContain(`Got your note: ${SYSTEM_METADATA_OPEN_TAG}\nsender: Fabia`);
        expect(texts[1]).toContain(`${SYSTEM_METADATA_CLOSE_TAG}\n\n${STEER}`);
        expect(
          columns.every(
            ({ completedAt, persistedSteps }) => completedAt !== null && persistedSteps > 0,
          ),
        ).toBe(true);
        expect(yield* loadSteer(steer.rowId)).toMatchObject({ status: "Consumed" });
        expect(turn.session).toMatchObject(Option.some({ deliveredThrough: steer.eventId }));
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  Array.forEach(KINDS, (kind) =>
    it.live(
      `${kind}: delivers a steer mid-turn, splits the reply and counts it as delivered`,
      () =>
        Effect.gen(function* () {
          yield* seedTurnConversation(kind);
          yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Run the long task" });

          const queued = yield* Deferred.make<QueuedSteer>();
          const turn = yield* runTurn({
            kind,
            openTurn: fixtureTurn(),
            beforeTurn: queueSteer({ text: STEER }).pipe(
              Effect.flatMap((row) => Deferred.succeed(queued, row)),
            ),
          });
          const steer = yield* Deferred.await(queued);
          const next = yield* nextPrompt;
          const texts = turn.replies.map(textOf);
          const columns = yield* loadReplyColumns;

          expect(texts).toHaveLength(2);
          expect(texts[0]).not.toContain(STEER);
          expect(texts[1]).toContain(`Got your note: ${SYSTEM_METADATA_OPEN_TAG}\nsender: Fabia`);
          expect(texts[1]).toContain(`${SYSTEM_METADATA_CLOSE_TAG}\n\n${STEER}`);
          expect(columns.map(({ id }) => id)).toStrictEqual(turn.replies.map(({ id }) => id));
          expect(columns[0]?.id).toBe(turn.message.id);
          expect(
            columns.filter(
              ({ completedAt, persistedSteps }) => completedAt !== null && persistedSteps > 0,
            ),
          ).toHaveLength(2);
          expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
          expect(yield* loadSteer(steer.rowId)).toStrictEqual({
            status: "Consumed",
            claimId: steerInjectClaimId(turn.streamId),
          });
          expect(turn.session).toMatchObject(Option.some({ deliveredThrough: steer.eventId }));
          expect(turn.commitInitiator).toBe(FABIA_MEMBER_ID);
          expect(next.hasInput).toBe(false);
        }).pipe(Effect.provide(TurnTestLayer)),
      { timeout: 60_000 },
    ),
  );

  it.live(
    "claims a steer the prompt already carries instead of steering it again",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });

        const steer = yield* queueSteer({ text: STEER });
        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() });

        expect(turn.prompt.text).toContain(STEER);
        expect(turn.replies).toHaveLength(1);
        expect(textOf(turn.message)).not.toContain("Got your note");
        expect(yield* loadSteer(steer.rowId)).toStrictEqual({
          status: "Claimed",
          claimId: steerContextClaimId(turn.streamId),
        });
        expect(turn.session).toMatchObject(Option.some({ deliveredThrough: steer.eventId }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "releases a steer the running turn refuses and sends it with the next prompt",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("claudeCode");

        const sent = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });
        const queued = yield* Deferred.make<QueuedSteer>();
        const turn = yield* runTurn({
          kind: "claudeCode",
          openTurn: fixtureTurn({ adapt: refuseSteers }),
          beforeTurn: queueSteer({ text: STEER }).pipe(
            Effect.flatMap((row) => Deferred.succeed(queued, row)),
          ),
        });
        const steer = yield* Deferred.await(queued);
        const next = yield* nextPrompt;

        expect(turn.replies).toHaveLength(1);
        expect(textOf(turn.message)).not.toContain("Got your note");
        expect(yield* loadSteer(steer.rowId)).toStrictEqual({ status: "Pending", claimId: null });
        expect(turn.session).toMatchObject(Option.some({ deliveredThrough: sent }));
        expect(next.text).toContain(`${SYSTEM_METADATA_OPEN_TAG}\nsender: Fabia`);
        expect(next.text).toContain(`${SYSTEM_METADATA_CLOSE_TAG}\n\n${STEER}`);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "releases steer claims when the turn fails",
    () =>
      Effect.gen(function* () {
        const streamId = createId();

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Be unauthorized" });

        const claimed = yield* queueSteer({ text: STEER, claimedBy: steerInjectClaimId(streamId) });
        const turn = yield* runTurn({
          kind: "claudeCode",
          openTurn: fixtureTurn(),
          streamId,
        });

        expect(turn.end).toMatchObject(Option.some({ _tag: "failed" }));
        expect(yield* loadSteer(claimed.rowId)).toStrictEqual({ status: "Pending", claimId: null });
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "releases steer claims when the turn is interrupted",
    () =>
      Effect.gen(function* () {
        const streamId = createId();

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Run the long task" });

        const claimed = yield* queueSteer({ text: STEER, claimedBy: steerInjectClaimId(streamId) });
        const outcome = yield* runTurn({
          kind: "claudeCode",
          openTurn: fixtureTurn(),
          streamId,
        }).pipe(Effect.timeout(Duration.seconds(3)), Effect.option);

        expect(outcome).toStrictEqual(Option.none());
        expect(yield* loadSteer(claimed.rowId)).toStrictEqual({ status: "Pending", claimId: null });
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});
