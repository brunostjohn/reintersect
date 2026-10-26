import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { type ActivityReasonEntry, activitySubjectKey } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  migratedActivityFields,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { promiseClientMutators } from "#mutations/index";

const AT = new Date("2026-10-11T09:00:00Z");

interface SeedPromiseOptions {
  readonly ownerMemberId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly status?: "open" | "done" | "dropped";
}

const seedPromise = Effect.fn("test.seedPromise")(function* ({
  ownerMemberId,
  counterpartIds,
  status = "open",
}: SeedPromiseOptions) {
  const db = yield* PrismaService;

  const promise = yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId,
      text: "Send the launch notes by Friday",
      source: "dm",
      sourceKey: createId(),
      status,
      confidence: 0.9,
      extractorVersion: "test",
      counterparts: { create: counterpartIds.map((memberId) => ({ memberId })) },
    },
  });

  return promise.id;
});

const seedOwnerActivity = Effect.fn("test.seedOwnerActivity")(function* (promiseId: string) {
  const db = yield* PrismaService;

  const entry: ActivityReasonEntry = {
    reason: "promiseDue",
    tier: "needsYou",
    actorId: null,
    at: AT.getTime(),
    sourceKey: `promise-due:${promiseId}`,
    target: null,
    verb: "markDone",
  };
  const item = yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("promise", promiseId),
      subjectKind: "promise",
      subjectId: promiseId,
      tier: "needsYou",
      reason: "promiseDue",
      reasonAt: AT,
      reasons: [entry],
      sourceKeys: [entry.sourceKey],
      primaryVerb: "markDone",
      lastEventAt: AT,
      ...migratedActivityFields({ subject: { kind: "promise", id: promiseId }, reasons: [entry] }),
    },
  });

  return item.id;
});

const closeAs = (id: string, status: "done" | "dropped", byId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromise.update({
      where: { id },
      data: {
        status,
        statusChangedAt: AT,
        statusChangedById: byId,
        closedEvidenceSource: "dm",
        closedEvidenceMessageId: "dm-line",
        closedKind: status === "dropped" ? "joke" : null,
        movedFromDueAt: AT,
        movedAt: AT,
        dueNotifiedAt: AT,
        overdueNotifiedAt: AT,
      },
    }),
  );

const findPromise = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberPromise.findUniqueOrThrow({ where: { id } }));

const findActivity = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.activityItem.findUniqueOrThrow({ where: { id } }));

describe("[zero.client] promise.markDone", () => {
  it.effect(
    "closes the owner's promise and settles their promise activity",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });
        const itemId = yield* seedOwnerActivity(id);

        const result = yield* runTransaction(
          promiseClientMutators.markDone.effect({ args: { id, via: "button" }, ctx: BRUNO_CTX }),
        );
        const promise = yield* findPromise(id);
        const item = yield* findActivity(itemId);

        expect(result).toStrictEqual({
          changed: true,
          source: "dm",
          ownerMemberId: BRUNO_MEMBER_ID,
        });
        expect(promise).toMatchObject({ status: "done", statusChangedById: BRUNO_MEMBER_ID });
        expect(promise.statusChangedAt).toBeInstanceOf(Date);
        expect(item).toMatchObject({ state: "seen", hasOpenRequest: false, doneAt: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a counterpart close it and settles the owner's activity without reading it",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });
        const itemId = yield* seedOwnerActivity(id);

        yield* runMutator(promiseClientMutators.markDone, {
          args: { id, via: "activity" },
          ctx: FABIA_CTX,
        });

        expect(yield* findPromise(id)).toMatchObject({
          status: "done",
          statusChangedById: FABIA_MEMBER_ID,
        });
        expect(yield* findActivity(itemId)).toMatchObject({
          state: "new",
          unread: true,
          readAt: null,
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides the promise from someone outside it",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        const result = yield* runMutator(promiseClientMutators.markDone, {
          args: { id, via: "button" },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findPromise(id)).toMatchObject({ status: "open", statusChangedById: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reports no change for a promise that is already closed",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [AUSTIN_MEMBER_ID],
          status: "done",
        });

        const result = yield* runTransaction(
          promiseClientMutators.markDone.effect({ args: { id, via: "button" }, ctx: BRUNO_CTX }),
        );

        expect(result).toStrictEqual({
          changed: false,
          source: "dm",
          ownerMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* findPromise(id)).toMatchObject({
          status: "done",
          statusChangedAt: null,
          statusChangedById: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] promise.drop", () => {
  it.effect(
    "refuses a counterpart",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        const result = yield* runMutator(promiseClientMutators.drop, {
          args: { id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only the person who made a promise can drop it" }),
          ),
        );
        expect((yield* findPromise(id)).status).toBe("open");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "drops the owner's promise once",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });
        const drop = () =>
          runTransaction(promiseClientMutators.drop.effect({ args: { id }, ctx: BRUNO_CTX }));

        expect(yield* drop()).toStrictEqual({ changed: true });
        expect(yield* findPromise(id)).toMatchObject({
          status: "dropped",
          statusChangedById: BRUNO_MEMBER_ID,
        });
        expect(yield* drop()).toStrictEqual({ changed: false });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] promise.reopen", () => {
  it.effect(
    "brings back a promise Reintersect closed, for the person it was made to as well",
    Effect.fn(
      function* () {
        const done = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });
        const dropped = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        yield* closeAs(done, "done", "reintersect");
        yield* closeAs(dropped, "dropped", "reintersect");

        const reopen = (id: string, ctx: typeof BRUNO_CTX) =>
          runTransaction(promiseClientMutators.reopen.effect({ args: { id }, ctx }));

        expect(yield* reopen(done, BRUNO_CTX)).toStrictEqual({
          changed: true,
          source: "dm",
          closedBy: "reintersect",
        });
        expect(yield* reopen(dropped, FABIA_CTX)).toStrictEqual({
          changed: true,
          source: "dm",
          closedBy: "reintersect",
        });
        expect(yield* findPromise(done)).toMatchObject({
          status: "open",
          statusChangedAt: null,
          statusChangedById: null,
          closedEvidenceSource: null,
          closedEvidenceMessageId: null,
          closedKind: null,
          movedFromDueAt: AT,
          movedAt: AT,
          dueNotifiedAt: null,
          overdueNotifiedAt: null,
        });
        expect(yield* findPromise(dropped)).toMatchObject({
          status: "open",
          statusChangedAt: null,
          statusChangedById: null,
          closedEvidenceSource: null,
          closedEvidenceMessageId: null,
          closedKind: null,
        });
        expect(yield* reopen(done, BRUNO_CTX)).toStrictEqual({
          changed: false,
          source: "dm",
          closedBy: "person",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the owner bring back a promise the owner dropped",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        yield* closeAs(id, "dropped", BRUNO_MEMBER_ID);

        const refused = yield* runMutator(promiseClientMutators.reopen, {
          args: { id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(refused).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the person who made a promise can bring it back after dropping it",
            }),
          ),
        );
        expect((yield* findPromise(id)).status).toBe("dropped");

        yield* runMutator(promiseClientMutators.reopen, { args: { id }, ctx: BRUNO_CTX });

        expect((yield* findPromise(id)).status).toBe("open");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the person it was made to bring back a promise someone marked done",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        yield* closeAs(id, "done", BRUNO_MEMBER_ID);

        const result = yield* runTransaction(
          promiseClientMutators.reopen.effect({ args: { id }, ctx: FABIA_CTX }),
        );

        expect(result).toStrictEqual({ changed: true, source: "dm", closedBy: "person" });
        expect((yield* findPromise(id)).status).toBe("open");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides the promise from someone outside it",
    Effect.fn(
      function* () {
        const id = yield* seedPromise({
          ownerMemberId: BRUNO_MEMBER_ID,
          counterpartIds: [FABIA_MEMBER_ID],
        });

        yield* closeAs(id, "done", "reintersect");

        const result = yield* runMutator(promiseClientMutators.reopen, {
          args: { id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findPromise(id)).toMatchObject({
          status: "done",
          statusChangedById: "reintersect",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
