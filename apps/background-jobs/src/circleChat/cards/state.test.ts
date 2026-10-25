import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Deferred, Effect, Fiber, Layer, Option, Schema, TestClock } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { runCardState } from "#circleChat/cards/state";
import {
  cardTestLayer,
  cardTestLayerWith,
  fileIntoNewConversation,
  sendAt,
} from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const DISCUSSING = {
  statusId: "discussing",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: [],
  confidence: 0.6,
  relayed: [],
};

interface HeldModelOptions {
  readonly started: Deferred.Deferred<void>;
  readonly gate: Deferred.Deferred<void>;
  readonly calls: Array<string>;
}

const heldStatusModel = ({ started, gate, calls }: HeldModelOptions) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Effect.gen(function* () {
          calls.push(request.context.task);

          yield* Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(gate)),
            Effect.when(() => request.context.task === "status"),
          );

          return {
            value: Schema.decodeUnknownOption(request.schema)(DISCUSSING),
            costUsd: Option.some(0.001),
          } satisfies CardModelResponse<A>;
        }),
    }),
  );

const waitingOf = Effect.fn("test.waitingOf")(function* (postId: string) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { phase: true, members: { where: { waitingOn: true }, select: { memberId: true } } },
  });

  return { phase: card.phase, waitingOn: card.members.map(({ memberId }) => memberId) };
});

describe("the card state lane", () => {
  it.effect(
    "shows Waiting on from the rules before the status model has answered",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const gate = yield* Deferred.make<void>();

        const calls: Array<string> = [];

        yield* Effect.gen(function* () {
          const db = yield* PrismaService;
          const startMs = Date.now() - 10 * MINUTE;
          const copy = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the copy for the export page is up",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([copy]);

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "can you also add the PDF option?",
            createdAt: startMs + MINUTE,
            postId,
            replyToMessageId: copy,
          });
          yield* TestClock.setTime(startMs + 2 * MINUTE);

          const fiber = yield* Effect.fork(
            runCardState({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey: createId() }),
          );

          yield* Deferred.await(started);

          const early = yield* waitingOf(postId);

          expect(early).toEqual({ phase: "waiting", waitingOn: [FABIA_CTX.memberId] });
          expect(calls).toEqual(["status"]);
          expect(yield* db.cardTaskLog.count({ where: { postId } })).toBe(0);

          yield* Deferred.succeed(gate, undefined);

          expect(yield* Fiber.join(fiber)).toMatchObject({
            _tag: "Refreshed",
            applied: true,
            phaseChanged: true,
            modelled: true,
          });
          expect(yield* waitingOf(postId)).toEqual(early);
          expect(
            yield* db.conversationStatusChange.count({ where: { postId, toPhase: "waiting" } }),
          ).toBe(1);
          expect(
            yield* db.cardTaskLog.findMany({ where: { postId }, select: { task: true } }),
          ).toEqual([{ task: "status" }]);
        }).pipe(
          Effect.locally(MemoryFeatureGateOverride, true),
          Effect.provide(cardTestLayerWith(heldStatusModel({ started, gate, calls }))),
        );
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "skips the models and writes nothing when nothing new asks anyone anything",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const gate = yield* Deferred.make<void>();

        const calls: Array<string> = [];

        yield* Deferred.succeed(gate, undefined);
        yield* Effect.gen(function* () {
          const db = yield* PrismaService;
          const startMs = Date.now() - 10 * MINUTE;
          const update = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the export page copy is up on staging",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([update]);
          const before = yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { revision: true, phase: true },
          });

          yield* TestClock.setTime(startMs + 2 * MINUTE);

          const result = yield* runCardState({
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            requestKey: createId(),
          });

          expect(result).toMatchObject({ _tag: "Refreshed", applied: false, modelled: false });
          expect(calls).toEqual([]);
          expect(
            yield* db.conversationCard.findUniqueOrThrow({
              where: { id: postId },
              select: { revision: true, phase: true },
            }),
          ).toEqual(before);
        }).pipe(
          Effect.locally(MemoryFeatureGateOverride, true),
          Effect.provide(cardTestLayerWith(heldStatusModel({ started, gate, calls }))),
        );
      }),
    { timeout: 60_000 },
  );
});

const ENGAGEMENT_ANSWERS: Record<string, unknown> = {
  status: DISCUSSING,
  settled: { proposals: [] },
};

const engagementOf = Effect.fn("test.engagementOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { phase: true, engaged: true },
  });
});

describe("engaged in the card state lane", () => {
  it.effect(
    "leaves one person's statements unengaged and engages the conversation once a question lands",
    () =>
      Effect.gen(function* () {
        const startMs = Date.now() - 10 * MINUTE;
        const copy = yield* sendAt({
          ctx: FABIA_CTX,
          text: "the export page copy is up on staging",
          createdAt: startMs,
        });
        const postId = yield* fileIntoNewConversation([copy]);

        yield* sendAt({
          ctx: FABIA_CTX,
          text: "the screenshots are in the launch doc",
          createdAt: startMs + MINUTE,
          postId,
        });
        yield* TestClock.setTime(startMs + 2 * MINUTE);
        yield* runCardState({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey: createId() });

        expect(yield* engagementOf(postId)).toEqual({ phase: "discussing", engaged: false });

        yield* sendAt({
          ctx: FABIA_CTX,
          text: "should we also ship the PDF option?",
          createdAt: startMs + 3 * MINUTE,
          postId,
        });
        yield* TestClock.setTime(startMs + 4 * MINUTE);

        const result = yield* runCardState({
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          requestKey: createId(),
        });

        expect(result).toMatchObject({ _tag: "Refreshed", applied: true });
        expect(yield* engagementOf(postId)).toEqual({ phase: "discussing", engaged: true });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer((task) => ENGAGEMENT_ANSWERS[task])),
      ),
    { timeout: 60_000 },
  );
});
