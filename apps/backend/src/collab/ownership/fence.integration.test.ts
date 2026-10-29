import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect, Exit, Option, Order, Ref } from "effect";
import { PostgresTestLayer } from "#__test__/postgres";
import { StoryFencedError, StoryNotFoundError } from "#collab/types";
import { acquireFence, bumpViewEpochs, ensureStoryDoc, fencedTransaction } from "./fence";

const REPLICA_A = "local:replica-a";

const REPLICA_B = "local:replica-b";

const SEEDED_AT = new Date("2026-10-01T00:00:00.000Z");

const seedStoryDoc = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
    },
  });

  return yield* ensureStoryDoc({ storyId: story.id, lensVersion: 1, schemaFingerprint: "fp" });
});

interface SeedViewOptions {
  readonly storyId: string;
  readonly signatureHash: string;
  readonly epoch: number;
}

const seedView = Effect.fn("test.seedView")(function* ({
  storyId,
  signatureHash,
  epoch,
}: SeedViewOptions) {
  const db = yield* PrismaService;

  return yield* db.storyView.create({
    data: {
      storyId,
      signatureHash,
      epoch,
      gates: ["circle:team"],
      stateBase64: `state-${signatureHash}`,
      base: { type: "doc", content: [] },
      coreSeq: 3,
      lensVersion: 1,
      fenceToken: 0,
      lastActiveAt: SEEDED_AT,
    },
  });
});

const seal = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyDoc.update({ where: { storyId }, data: { sealed: true } }),
  );

const epochsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyView.findMany({
      where: { storyId },
      orderBy: { epoch: "asc" },
      select: { epoch: true },
    }),
  ).pipe(Effect.map(Array.map(({ epoch }) => epoch)));

layer(PostgresTestLayer, { timeout: "180 seconds" })("story fence", (it) => {
  it.effect("creates the story doc once with a random salt", () =>
    Effect.gen(function* () {
      const created = yield* seedStoryDoc;
      const again = yield* ensureStoryDoc({
        storyId: created.storyId,
        lensVersion: 2,
        schemaFingerprint: "other",
      });

      expect(created.secretSalt).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(again.secretSalt).toBe(created.secretSalt);
      expect(again.lensVersion).toBe(1);
      expect(created.fenceToken).toBe(0);
      expect(created.sealed).toBe(true);
    }),
  );

  it.effect("refuses to create a doc for a story that does not exist", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const exit = yield* Effect.exit(
        ensureStoryDoc({ storyId, lensVersion: 1, schemaFingerprint: "fp" }),
      );

      expect(exit).toEqual(Exit.fail(new StoryNotFoundError({ storyId })));
    }),
  );

  it.effect("refuses to take over a story without a doc", () =>
    Effect.gen(function* () {
      const storyId = createId();
      const exit = yield* Effect.exit(acquireFence({ storyId, replicaKey: REPLICA_A }));

      expect(exit).toEqual(Exit.fail(new StoryNotFoundError({ storyId })));
    }),
  );

  it.effect("treats the first takeover of a sealed doc as clean and keeps view epochs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId } = yield* seedStoryDoc;

      yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });
      yield* db.storyDoc.update({ where: { storyId }, data: { nextViewEpoch: 2 } });

      const takeover = yield* acquireFence({ storyId, replicaKey: REPLICA_A });
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(takeover.token).toBe(1);
      expect(takeover.clean).toBe(true);
      expect(takeover.previousOwner).toEqual(Option.none());
      expect(Array.map(takeover.views, ({ epoch }) => epoch)).toEqual([1]);
      expect(doc.fenceToken).toBe(1);
      expect(doc.sealed).toBe(false);
      expect(doc.ownerReplicaKey).toBe(REPLICA_A);
      expect(doc.nextViewEpoch).toBe(2);
      expect(yield* epochsOf(storyId)).toEqual([1]);
    }),
  );

  it.effect(
    "leaves view rows untouched on an unclean acquisition so the old rooms stay replayable",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { storyId } = yield* seedStoryDoc;

        yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });
        yield* seedView({ storyId, signatureHash: "sig-b", epoch: 2 });
        yield* db.storyDoc.update({ where: { storyId }, data: { nextViewEpoch: 3 } });
        yield* acquireFence({ storyId, replicaKey: REPLICA_A });

        const takeover = yield* acquireFence({ storyId, replicaKey: REPLICA_B });
        const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });
        const views = yield* db.storyView.findMany({
          where: { storyId },
          orderBy: { epoch: "asc" },
        });

        expect(takeover.token).toBe(2);
        expect(takeover.clean).toBe(false);
        expect(takeover.previousOwner).toEqual(Option.some(REPLICA_A));
        expect(
          Array.map(takeover.views, ({ signatureHash, epoch }) => [signatureHash, epoch]),
        ).toEqual([
          ["sig-a", 1],
          ["sig-b", 2],
        ]);
        expect(doc.nextViewEpoch).toBe(3);
        expect(doc.ownerReplicaKey).toBe(REPLICA_B);
        expect(Array.map(views, ({ epoch, stateBase64 }) => [epoch, stateBase64])).toEqual([
          [1, "state-sig-a"],
          [2, "state-sig-b"],
        ]);
      }),
  );

  it.effect("bumps every view to a fresh epoch with the fresh state it is given", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId } = yield* seedStoryDoc;

      yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });
      yield* seedView({ storyId, signatureHash: "sig-b", epoch: 2 });
      yield* db.storyDoc.update({ where: { storyId }, data: { nextViewEpoch: 3 } });

      const { token } = yield* acquireFence({ storyId, replicaKey: REPLICA_A });
      const bumped = yield* bumpViewEpochs({
        storyId,
        token,
        fresh: [
          { signatureHash: "sig-a", stateBase64: "fresh-a", base: { type: "doc" }, coreSeq: 4 },
        ],
      });
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });
      const views = yield* db.storyView.findMany({ where: { storyId }, orderBy: { epoch: "asc" } });

      expect(
        Array.map(bumped, ({ signatureHash, previousEpoch, epoch }) => [
          signatureHash,
          previousEpoch,
          epoch,
        ]),
      ).toEqual([
        ["sig-a", 1, 3],
        ["sig-b", 2, 4],
      ]);
      expect(doc.nextViewEpoch).toBe(5);
      expect(
        Array.map(views, ({ epoch, stateBase64, coreSeq, fenceToken }) => [
          epoch,
          stateBase64,
          coreSeq,
          fenceToken,
        ]),
      ).toEqual([
        [3, "fresh-a", 4, token],
        [4, null, null, token],
      ]);
    }),
  );

  it.effect("refuses to bump epochs for a fenced-out owner", () =>
    Effect.gen(function* () {
      const { storyId } = yield* seedStoryDoc;

      yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });

      const stale = yield* acquireFence({ storyId, replicaKey: REPLICA_A });

      yield* acquireFence({ storyId, replicaKey: REPLICA_B });

      const exit = yield* Effect.exit(bumpViewEpochs({ storyId, token: stale.token, fresh: [] }));

      expect(exit).toEqual(Exit.fail(new StoryFencedError({ storyId, fenceToken: stale.token })));
      expect(yield* epochsOf(storyId)).toEqual([1]);
    }),
  );

  it.effect("keeps epochs when the previous owner sealed the doc", () =>
    Effect.gen(function* () {
      const { storyId } = yield* seedStoryDoc;

      yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });
      yield* acquireFence({ storyId, replicaKey: REPLICA_A });
      yield* seal(storyId);

      const takeover = yield* acquireFence({ storyId, replicaKey: REPLICA_B });

      expect(takeover.clean).toBe(true);
      expect(takeover.previousOwner).toEqual(Option.some(REPLICA_A));
      expect(yield* epochsOf(storyId)).toEqual([1]);
    }),
  );

  it.effect("allocates strictly increasing epochs that never repeat across bumps", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId } = yield* seedStoryDoc;

      yield* seedView({ storyId, signatureHash: "sig-a", epoch: 1 });
      yield* seedView({ storyId, signatureHash: "sig-b", epoch: 2 });
      yield* db.storyDoc.update({ where: { storyId }, data: { nextViewEpoch: 3 } });

      const rounds = yield* Effect.forEach(Array.range(1, 3), (round) =>
        acquireFence({ storyId, replicaKey: round % 2 === 0 ? REPLICA_A : REPLICA_B }).pipe(
          Effect.flatMap(({ token }) => bumpViewEpochs({ storyId, token, fresh: [] })),
          Effect.map(Array.map(({ epoch }) => epoch)),
        ),
      );
      const seen = Array.flatten([[1, 2], ...rounds]);

      expect(Array.dedupe(seen)).toEqual(seen);
      expect(Array.every(Array.zip(seen, Array.drop(seen, 1)), ([a, b]) => b > a)).toBe(true);
    }),
  );

  it.effect("hands out distinct tokens to concurrent takeovers", () =>
    Effect.gen(function* () {
      const { storyId } = yield* seedStoryDoc;

      const tokens = yield* Effect.all(
        [
          acquireFence({ storyId, replicaKey: REPLICA_A }),
          acquireFence({ storyId, replicaKey: REPLICA_B }),
        ],
        { concurrency: "unbounded" },
      ).pipe(Effect.map(Array.map(({ token }) => token)));

      expect(Array.sort(tokens, Order.number)).toEqual([1, 2]);
    }),
  );

  it.effect("runs a fenced write for the current owner", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId } = yield* seedStoryDoc;
      const { token } = yield* acquireFence({ storyId, replicaKey: REPLICA_A });

      const result = yield* fencedTransaction({ storyId, token }, Effect.succeed("flushed"));
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(result).toBe("flushed");
      expect(doc.lastFlushedAt).not.toBeNull();
    }),
  );

  it.effect("rejects a zombie flush with a stale token and runs none of its writes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const ran = yield* Ref.make(false);

      const { storyId } = yield* seedStoryDoc;
      const stale = yield* acquireFence({ storyId, replicaKey: REPLICA_A });

      yield* acquireFence({ storyId, replicaKey: REPLICA_B });

      const exit = yield* Effect.exit(
        fencedTransaction(
          { storyId, token: stale.token },
          Effect.zipRight(
            Ref.set(ran, true),
            db.storyDoc.update({ where: { storyId }, data: { updateSeq: 99 } }),
          ),
        ),
      );
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(exit).toEqual(Exit.fail(new StoryFencedError({ storyId, fenceToken: stale.token })));
      expect(yield* Ref.get(ran)).toBe(false);
      expect(doc.updateSeq).toBe(0);
      expect(doc.lastFlushedAt).toBeNull();
    }),
  );

  it.effect("rolls back the fence stamp when the fenced work fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { storyId } = yield* seedStoryDoc;
      const { token } = yield* acquireFence({ storyId, replicaKey: REPLICA_A });

      const exit = yield* Effect.exit(
        fencedTransaction(
          { storyId, token },
          Effect.zipRight(
            db.storyDoc.update({ where: { storyId }, data: { updateSeq: 7 } }),
            Effect.fail(new StoryNotFoundError({ storyId })),
          ),
        ),
      );
      const doc = yield* db.storyDoc.findUniqueOrThrow({ where: { storyId } });

      expect(Exit.isFailure(exit)).toBe(true);
      expect(doc.updateSeq).toBe(0);
      expect(doc.lastFlushedAt).toBeNull();
    }),
  );
});
