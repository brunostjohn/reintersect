import { randomBytes } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Option, Order, Predicate, Schema } from "effect";
import { StoryFencedError, StoryNotFoundError } from "#collab/types";

const STORY_SALT_BYTES = 32;

const FENCED_VIEW_SELECT = {
  id: true,
  signatureHash: true,
  gates: true,
  epoch: true,
  stateBase64: true,
  base: true,
  coreSeq: true,
  lensVersion: true,
  lastActiveAt: true,
} as const;

interface EpochAllocationOptions<View extends { readonly epoch: number }> {
  readonly nextViewEpoch: number;
  readonly views: ReadonlyArray<View>;
}

export const allocateViewEpochs = <View extends { readonly epoch: number }>({
  nextViewEpoch,
  views,
}: EpochAllocationOptions<View>) => {
  const ordered = Array.sort(
    views,
    Order.mapInput(Order.number, (view: View) => view.epoch),
  );
  const highest = Array.reduce(ordered, 0, (max, view) => Math.max(max, view.epoch));
  const first = Math.max(nextViewEpoch, highest + 1);

  return {
    views: Array.map(ordered, (view, index) => ({
      ...view,
      previousEpoch: view.epoch,
      epoch: first + index,
    })),
    nextViewEpoch: first + ordered.length,
  };
};

interface AcquireFenceOptions {
  readonly storyId: string;
  readonly replicaKey: string;
}

export const acquireFence = Effect.fn("collab.fence.acquire")(function* ({
  storyId,
  replicaKey,
}: AcquireFenceOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, replicaKey });

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "storyId" FROM "StoryDoc" WHERE "storyId" = ${storyId} FOR UPDATE`,
      );

      const doc = yield* db.storyDoc
        .findUnique({
          where: { storyId },
          select: { fenceToken: true, sealed: true, ownerReplicaKey: true, nextViewEpoch: true },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.fail(new StoryNotFoundError({ storyId })),
              onSome: Effect.succeed,
            }),
          ),
        );
      const rows = yield* db.storyView.findMany({
        where: { storyId },
        orderBy: { epoch: "asc" },
        select: FENCED_VIEW_SELECT,
      });

      const token = doc.fenceToken + 1;

      yield* db.storyDoc.update({
        where: { storyId },
        data: { fenceToken: token, sealed: false, ownerReplicaKey: replicaKey },
      });

      return {
        token,
        clean: doc.sealed,
        previousOwner: Option.fromNullable(doc.ownerReplicaKey),
        views: rows,
      };
    }),
  );
});

export interface FreshViewState {
  readonly signatureHash: string;
  readonly stateBase64: string;
  readonly base: Prisma.InputJsonValue;
  readonly coreSeq: number;
}

interface BumpViewEpochsOptions {
  readonly storyId: string;
  readonly token: number;
  readonly fresh: ReadonlyArray<FreshViewState>;
}

export const bumpViewEpochs = Effect.fn("collab.fence.bumpViewEpochs")(function* ({
  storyId,
  token,
  fresh,
}: BumpViewEpochsOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, fenceToken: token, views: fresh.length });

  const freshBySignature = HashMap.fromIterable(
    Array.map(fresh, (view) => [view.signatureHash, view] as const),
  );

  return yield* fencedTransaction(
    { storyId, token },
    Effect.gen(function* () {
      const { nextViewEpoch } = yield* db.storyDoc.findUniqueOrThrow({
        where: { storyId },
        select: { nextViewEpoch: true },
      });
      const rows = yield* db.storyView.findMany({
        where: { storyId },
        orderBy: { epoch: "asc" },
        select: { id: true, signatureHash: true, epoch: true },
      });
      const allocation = allocateViewEpochs({ nextViewEpoch, views: rows });

      yield* db.storyDoc.update({
        where: { storyId },
        data: { nextViewEpoch: allocation.nextViewEpoch },
      });
      yield* Effect.forEach(
        allocation.views,
        (view) =>
          db.storyView.update({
            where: { id: view.id },
            data: {
              epoch: view.epoch,
              fenceToken: token,
              ...Option.match(HashMap.get(freshBySignature, view.signatureHash), {
                onNone: () => ({ stateBase64: null, base: Prisma.DbNull, coreSeq: null }),
                onSome: ({ stateBase64, base, coreSeq }) => ({ stateBase64, base, coreSeq }),
              }),
            },
          }),
        { discard: true },
      );

      return allocation.views;
    }),
  );
});

interface FencedTransactionOptions {
  readonly storyId: string;
  readonly token: number;
}

export class StoryStoreTransactionError extends Schema.TaggedError<StoryStoreTransactionError>()(
  "StoryStoreTransactionError",
  { storyId: Schema.String },
) {}

export const UNEXPECTED_STORE_FAILURES = {
  PrismaValueTooLongError: Effect.die,
  PrismaUniqueConstraintError: Effect.die,
  PrismaForeignKeyConstraintError: Effect.die,
  PrismaDbConstraintError: Effect.die,
  PrismaInputValidationError: Effect.die,
  PrismaMissingRequiredValueError: Effect.die,
  PrismaRelationViolationError: Effect.die,
  PrismaRelatedRecordNotFoundError: Effect.die,
  PrismaValueOutOfRangeError: Effect.die,
  PrismaRecordNotFoundError: Effect.die,
};

export const fencedTransaction = Effect.fn("collab.fence.transaction")(function* <A, E, R>(
  { storyId, token }: FencedTransactionOptions,
  effect: Effect.Effect<A, E, R>,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, fenceToken: token });

  const transaction = db.$transaction(
    Effect.gen(function* () {
      const fenced = yield* db.$executeRaw(
        Prisma.sql`UPDATE "StoryDoc" SET "lastFlushedAt" = now(), "updatedAt" = now() WHERE "storyId" = ${storyId} AND "fenceToken" = ${token}`,
      );

      yield* Effect.fail(new StoryFencedError({ storyId, fenceToken: token })).pipe(
        Effect.when(() => fenced === 0),
      );

      return yield* effect;
    }),
  );

  return yield* Effect.catchIf(
    transaction,
    (error) => !Predicate.hasProperty(error, "_tag"),
    () => Effect.fail(new StoryStoreTransactionError({ storyId })),
  );
});

interface EnsureStoryDocOptions {
  readonly storyId: string;
  readonly lensVersion: number;
  readonly schemaFingerprint: string;
}

export const ensureStoryDoc = Effect.fn("collab.fence.ensureStoryDoc")(function* ({
  storyId,
  lensVersion,
  schemaFingerprint,
}: EnsureStoryDocOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId });

  const secretSalt = yield* Effect.sync(() => randomBytes(STORY_SALT_BYTES).toString("base64url"));

  return yield* db.storyDoc
    .upsert({
      where: { storyId },
      create: { storyId, secretSalt, lensVersion, schemaFingerprint },
      update: {},
    })
    .pipe(
      Effect.catchTag("PrismaForeignKeyConstraintError", () =>
        Effect.fail(new StoryNotFoundError({ storyId })),
      ),
    );
});
