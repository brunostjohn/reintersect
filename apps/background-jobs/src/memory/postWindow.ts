import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { POST_ROOT_SORT_PATH } from "#memory/postEntries";

export interface PostWindowStart {
  readonly after: string | null;
  readonly includePost: boolean;
}

interface PostDriftOptions {
  readonly cutoff?: Date;
  readonly lastExtractedAt: Date;
  readonly lastExtractedSortPath: string;
  readonly postId: string;
}

export const rewindForDrift = Effect.fn("memory.postSource.drift")(function* ({
  cutoff,
  lastExtractedAt,
  lastExtractedSortPath,
  postId,
}: PostDriftOptions) {
  const db = yield* PrismaService;

  const editedPost = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, updatedAt: { gt: lastExtractedAt, lte: cutoff } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(editedPost)) {
    yield* Effect.logInfo("Rewound the post memory cursor after an edited post", { postId });

    return { after: POST_ROOT_SORT_PATH, includePost: true } satisfies PostWindowStart;
  }

  const drifted = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: {
        rootPostId: postId,
        kind: "reply",
        sortPath: { lte: lastExtractedSortPath },
        reply: { updatedAt: { gt: lastExtractedAt, lte: cutoff } },
      },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(drifted))
    return { after: lastExtractedSortPath, includePost: false } satisfies PostWindowStart;

  yield* Effect.logInfo("Rewound the post memory cursor after an edited reply", {
    postId,
    sortPath: drifted.value.sortPath,
  });

  const predecessor = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: { rootPostId: postId, kind: "reply", sortPath: { lt: drifted.value.sortPath } },
      orderBy: [{ sortPath: "desc" }, { id: "desc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return {
    after: Option.match(predecessor, {
      onNone: () => POST_ROOT_SORT_PATH,
      onSome: ({ sortPath }) => sortPath,
    }),
    includePost: false,
  } satisfies PostWindowStart;
});
