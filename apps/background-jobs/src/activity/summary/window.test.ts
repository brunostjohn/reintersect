import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { ActivitySummaryInput } from "./prompt";
import type { ActivitySummaryFlushRequest, ActivitySummaryRevision } from "./scheduling";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { activitySubjectKey, memberSignalsOf } from "@reintersect/effect/schema";
import { RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Ref, TestClock } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { recordActivityMemberSignals } from "#activity/recordSignals";
import { newDirectMessageSignals } from "#activity/signals/directMessages";
import {
  ActivitySummaryModel,
  ActivitySummaryModelError,
  type ActivitySummaryModelRequest,
} from "./model";
import { ActivitySummaryScheduling } from "./scheduling";
import {
  advanceActivitySummaries,
  advanceActivitySummaryWindow,
  flushActivitySummary,
} from "./window";

const TARGET = {
  memberId: BRUNO_MEMBER_ID,
  subjectKey: activitySubjectKey("dm", FABIA_MEMBER_ID),
};

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

const fabiaSays = Effect.fn("test.fabiaSays")(function* (value: string, at: number) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.create({
    data: {
      content: text(value),
      fromMemberId: FABIA_MEMBER_ID,
      toMemberId: BRUNO_MEMBER_ID,
      createdAt: new Date(at),
    },
    select: { id: true },
  });
  const signals = yield* newDirectMessageSignals({
    payload: { messageId: message.id },
    context: {},
    memberIds: [BRUNO_MEMBER_ID],
  });

  yield* recordActivityMemberSignals(
    Array.flatMap(signals, (signal) =>
      Array.map(memberSignalsOf(signal), (member) => ({
        signal: member,
        context: signal.context,
        deleteKeys: [],
      })),
    ),
  );
});

const rowOf = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findUniqueOrThrow({
    where: { memberId_subjectKey: TARGET },
    select: { summary: true, summaryRevision: true, summaryGenerationCount: true },
  }),
);

interface Harness {
  readonly inputs: Ref.Ref<ReadonlyArray<ActivitySummaryInput>>;
  readonly flushes: Ref.Ref<ReadonlyArray<ActivitySummaryFlushRequest>>;
}

const harness = Effect.all({
  inputs: Ref.make<ReadonlyArray<ActivitySummaryInput>>([]),
  flushes: Ref.make<ReadonlyArray<ActivitySummaryFlushRequest>>([]),
});

const layerFor = (
  { inputs, flushes }: Harness,
  summarize: (
    input: ActivitySummaryInput,
  ) => Effect.Effect<string, ActivitySummaryModelError, PrismaService | RedisClientService>,
) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    RedisTestLayer,
    Layer.succeed(
      ActivitySummaryModel,
      ActivitySummaryModel.make({
        summarize: ({ input }: ActivitySummaryModelRequest) =>
          Ref.update(inputs, Array.append(input)).pipe(Effect.zipRight(summarize(input))),
      } as never),
    ),
    Layer.succeed(ActivitySummaryScheduling, {
      flush: (request) => Ref.update(flushes, Array.append(request)),
      advance: () => Effect.void,
    }),
  );

const advanceTo = Effect.fn("test.advanceTo")(function* () {
  const { summaryRevision, summaryGenerationCount } = yield* rowOf;

  yield* advanceActivitySummaryWindow({
    ...TARGET,
    revision: summaryRevision,
    generationCount: summaryGenerationCount,
  });
});

const dueFlush = Effect.gen(function* () {
  yield* TestClock.adjust(Duration.minutes(6));
  yield* flushActivitySummary(TARGET);
});

describe("Activity summary window", () => {
  it.effect("summarises what arrived since the last read and coalesces one revision", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        yield* fabiaSays("Can you send the launch checklist by Friday?", 1000);
        yield* advanceTo();
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* rowOf).toMatchObject({
          summary: "Fabia wants the checklist by Friday.",
          summaryGenerationCount: 1,
        });
        expect((yield* Ref.get(probe.inputs))[0]).toMatchObject({
          subjectKind: "dm",
          previousSummary: null,
          items: [{ author: "Fabia", text: "Can you send the launch checklist by Friday?" }],
        });
        expect(
          Array.dedupe(Array.map(yield* Ref.get(probe.flushes), (flush) => flush.idempotencyKey)),
        ).toHaveLength(1);
      }).pipe(
        Effect.provide(
          layerFor(probe, () => Effect.succeed("Fabia wants the checklist by Friday.")),
        ),
      );
    }),
  );

  it.effect("writes a summary without dashes and drops one past the word limit", () =>
    Effect.gen(function* () {
      const dashed = yield* harness;
      const long = yield* harness;

      yield* Effect.gen(function* () {
        yield* fabiaSays("Checklist by Friday?", 1000);
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* rowOf).toMatchObject({
          summary: "Fabia wants the checklist, ideally by Friday.",
          summaryGenerationCount: 1,
        });
      }).pipe(
        Effect.provide(
          layerFor(dashed, () =>
            Effect.succeed("Fabia wants the checklist \u2014 ideally by Friday."),
          ),
        ),
      );

      yield* Effect.gen(function* () {
        yield* fabiaSays("Checklist by Friday?", 1000);
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* rowOf).toMatchObject({ summary: null, summaryGenerationCount: 0 });
      }).pipe(
        Effect.provide(
          layerFor(long, () => Effect.succeed(Array.makeBy(41, () => "word").join(" "))),
        ),
      );
    }),
  );

  it.effect("discards a summary written for an older revision", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        yield* fabiaSays("First note", 1000);
        yield* advanceTo();
        yield* dueFlush;

        const row = yield* rowOf;

        expect(row).toMatchObject({ summary: null, summaryGenerationCount: 0 });
        expect(row.summaryRevision).toBe(2);
      }).pipe(
        Effect.provide(
          layerFor(probe, () =>
            fabiaSays("Second note while summarising", 2000).pipe(
              Effect.orDie,
              Effect.as("Stale summary"),
            ),
          ),
        ),
      );
    }),
  );

  it.effect("leaves the counters alone when the model fails", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        yield* fabiaSays("Are we still on for noon?", 1000);
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* rowOf).toMatchObject({ summary: null, summaryGenerationCount: 0 });
      }).pipe(
        Effect.provide(
          layerFor(probe, () =>
            Effect.fail(new ActivitySummaryModelError({ subjectKey: TARGET.subjectKey })),
          ),
        ),
      );
    }),
  );

  it.effect("waits out the minimum interval instead of dropping the burst", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* fabiaSays("One more thing", 1000);
        yield* db.activityItem.update({
          where: { memberId_subjectKey: TARGET },
          data: { summary: "Earlier", summaryGenerationCount: 1, lastSummaryAt: new Date(0) },
        });
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* Ref.get(probe.inputs)).toEqual([]);
        expect((yield* Ref.get(probe.flushes)).at(-1)).toMatchObject({
          delayMs: 240_000,
          idempotencyKey: expect.stringMatching(/:600000$/u),
        });
      }).pipe(Effect.provide(layerFor(probe, () => Effect.succeed("unused"))));
    }),
  );

  it.effect("discards a summary when the member opened the row while it was written", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        yield* fabiaSays("Did you see the draft?", 1000);
        yield* advanceTo();
        yield* dueFlush;

        expect(yield* rowOf).toMatchObject({ summary: null, summaryGenerationCount: 0 });
      }).pipe(
        Effect.provide(
          layerFor(probe, () =>
            Effect.flatMap(PrismaService, (db) =>
              db.activityItem.update({
                where: { memberId_subjectKey: TARGET },
                data: { readAt: new Date(2000), unread: false },
              }),
            ).pipe(Effect.orDie, Effect.as("Read too late")),
          ),
        ),
      );
    }),
  );

  it.effect("leaves out the earlier summary once the member has opened the row", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* fabiaSays("New question", 1000);
        yield* db.activityItem.update({
          where: { memberId_subjectKey: TARGET },
          data: { summary: "Already read", summaryGenerationCount: 0, lastSummaryAt: null },
        });
        yield* advanceTo();
        yield* dueFlush;

        expect((yield* Ref.get(probe.inputs))[0]).toMatchObject({ previousSummary: null });
      }).pipe(Effect.provide(layerFor(probe, () => Effect.succeed("Fabia has a new question."))));
    }),
  );

  it.effect("keeps admitting new activity but stops summarising at the cap", () =>
    Effect.gen(function* () {
      const probe = yield* harness;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* fabiaSays("Ping", 1000);
        yield* db.activityItem.update({
          where: { memberId_subjectKey: TARGET },
          data: { summaryGenerationCount: 5 },
        });
        yield* advanceTo();
        yield* dueFlush;
        yield* fabiaSays("Ping again", 2000);
        yield* advanceTo();
        yield* dueFlush;

        const row = yield* db.activityItem.findUniqueOrThrow({
          where: { memberId_subjectKey: TARGET },
          select: { summary: true, summaryGenerationCount: true, lastEventAt: true, unread: true },
        });

        expect(yield* Ref.get(probe.inputs)).toEqual([]);
        expect(row).toMatchObject({ summary: null, summaryGenerationCount: 5, unread: true });
        expect(row.lastEventAt.getTime()).toBe(2000);
      }).pipe(Effect.provide(layerFor(probe, () => Effect.succeed("unused"))));
    }),
  );
});

describe("Activity summary trigger", () => {
  it.effect("asks for a summary when a signal brings something new, not on a replay", () =>
    Effect.gen(function* () {
      const advanced = yield* Ref.make<ReadonlyArray<ActivitySummaryRevision>>([]);

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* db.memberChatMessage.create({
          data: {
            content: text("Lunch at noon?"),
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            createdAt: new Date(1000),
          },
          select: { id: true },
        });
        const signals = yield* newDirectMessageSignals({
          payload: { messageId: message.id },
          context: {},
          memberIds: [BRUNO_MEMBER_ID],
        });

        yield* recordNotificationSignals(signals);
        yield* recordNotificationSignals(signals);

        expect(yield* Ref.get(advanced)).toEqual([{ ...TARGET, revision: 1, generationCount: 0 }]);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            createAllDbsLayer({ seed: true }),
            RedisTestLayer,
            Layer.succeed(ActivitySummaryScheduling, {
              flush: () => Effect.void,
              advance: (revision) => Ref.update(advanced, Array.append(revision)),
            }),
          ),
        ),
      );
    }),
  );

  it.effect("asks only for subjects whose content it can summarise", () =>
    Effect.gen(function* () {
      const advanced = yield* Ref.make<ReadonlyArray<ActivitySummaryRevision>>([]);
      const revision = (subjectKey: string) => ({
        memberId: BRUNO_MEMBER_ID,
        subjectKey,
        revision: 1,
        generationCount: 0,
      });

      yield* advanceActivitySummaries([
        revision(TARGET.subjectKey),
        revision("promise:promise-1"),
        revision("call:call-1"),
      ]).pipe(
        Effect.provideService(ActivitySummaryScheduling, {
          flush: () => Effect.void,
          advance: (next) => Ref.update(advanced, Array.append(next)),
        }),
      );

      expect(Array.map(yield* Ref.get(advanced), ({ subjectKey }) => subjectKey)).toEqual([
        TARGET.subjectKey,
      ]);
    }),
  );
});
