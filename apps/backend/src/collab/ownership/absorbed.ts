import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Option } from "effect";
import { loadCore } from "#collab/owner/persistence";
import { StoryCollabSchema } from "#collab/owner/schema";
import { readFragment } from "#collab/owner/yjs";
import { fencedTransaction, UNEXPECTED_STORE_FAILURES } from "#collab/ownership/fence";
import { StoryNotOwnerError, StoryOwnerUnavailableError } from "#collab/types";

interface MarkStoryAbsorbedOptions {
  readonly storyId: string;
  readonly token: number;
  readonly intoStoryId: string;
}

interface RestoreAbsorbedOptions {
  readonly storyId: string;
  readonly intoStoryId: string;
}

const unreachable = (storyId: string) =>
  new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });

export const markStoryAbsorbed = Effect.fn("collab.absorbed.mark")(function* ({
  storyId,
  token,
  intoStoryId,
}: MarkStoryAbsorbedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, intoStoryId, fenceToken: token });

  const marked = yield* fencedTransaction(
    { storyId, token },
    db.storyDoc.update({ where: { storyId }, data: { absorbedIntoStoryId: intoStoryId } }),
  ).pipe(
    Effect.as(true),
    Effect.catchTags({
      ...UNEXPECTED_STORE_FAILURES,
      StoryFencedError: () => Effect.succeed(false),
      StoryStoreTransactionError: () => unreachable(storyId),
      PrismaConnectionError: () => unreachable(storyId),
      PrismaTransactionConflictError: () => unreachable(storyId),
    }),
  );

  if (!marked) return yield* new StoryNotOwnerError({ storyId });
});

export const restoreAbsorbed = Effect.fn("collab.absorbed.restore")(function* ({
  storyId,
  intoStoryId,
}: RestoreAbsorbedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ storyId, intoStoryId });

  const restored = yield* db.storyDoc
    .updateMany({
      where: { storyId, absorbedIntoStoryId: intoStoryId },
      data: { absorbedIntoStoryId: null },
    })
    .pipe(
      Effect.catchTags({
        PrismaValueTooLongError: Effect.die,
        PrismaUniqueConstraintError: Effect.die,
        PrismaForeignKeyConstraintError: Effect.die,
        PrismaDbConstraintError: Effect.die,
        PrismaInputValidationError: Effect.die,
        PrismaMissingRequiredValueError: Effect.die,
        PrismaValueOutOfRangeError: Effect.die,
        PrismaConnectionError: () => unreachable(storyId),
        PrismaTransactionConflictError: () => unreachable(storyId),
      }),
    );

  yield* Effect.annotateCurrentSpan({ restored: restored.count > 0 });
});

export const storyAbsorbedInto = Effect.fn("collab.absorbed.into")(function* (storyId: string) {
  const db = yield* PrismaService;

  const doc = yield* db.storyDoc
    .findUnique({ where: { storyId }, select: { absorbedIntoStoryId: true } })
    .pipe(Effect.catchTag("PrismaConnectionError", () => unreachable(storyId)));

  return Option.flatMap(Option.fromNullable(doc), ({ absorbedIntoStoryId }) =>
    Option.fromNullable(absorbedIntoStoryId),
  );
});

export const retiredCore = Effect.fn("collab.absorbed.retiredCore")(
  function* (storyId: string) {
    const { schema } = yield* StoryCollabSchema;

    return yield* Effect.acquireUseRelease(
      Effect.map(loadCore({ storyId }), ({ ydoc }) => ydoc),
      (ydoc) =>
        Effect.sync(() =>
          Option.map(
            Either.getRight(readFragment({ doc: ydoc, schema })),
            (core): StoryNodeJson => core.toJSON(),
          ),
        ),
      (ydoc) => Effect.sync(() => ydoc.destroy()),
    );
  },
  (effect, storyId) =>
    effect.pipe(
      Effect.catchTags({
        StoryNotFoundError: () => Effect.succeedNone,
        PrismaConnectionError: () => unreachable(storyId),
      }),
    ),
);
