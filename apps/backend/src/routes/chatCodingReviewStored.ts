import type {
  CodingReviewPatchesResponse,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
import type { listedRepositories } from "#routes/chatCodingReviewWorkspace";
import { PrismaService } from "@reintersect/database";
import {
  CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  CodingReviewCommit,
} from "@reintersect/effect/codingReview";
import { Effect, Option, Schema } from "effect";
import { reviewUnavailable, unavailable } from "#routes/chatCodingReviewWorkspace";

interface StoredReviewOptions {
  readonly repositoryRowId: string;
  readonly repositoryId: string;
  readonly repositories: ReturnType<typeof listedRepositories>;
}

export const storedReview = Effect.fn("chat.codingReview.stored")(function* ({
  repositoryRowId,
  repositoryId,
  repositories,
}: StoredReviewOptions) {
  const db = yield* PrismaService;

  const snapshot = yield* db.memberAgentConversationCodingReviewSnapshot
    .findUnique({
      where: { repositoryId: repositoryRowId },
      select: {
        head: true,
        base: true,
        commits: true,
        truncated: true,
        revision: true,
        capturedAt: true,
        files: {
          orderBy: { path: "asc" },
          select: {
            path: true,
            previousPath: true,
            status: true,
            binary: true,
            additions: true,
            deletions: true,
            lines: true,
            bytes: true,
            hash: true,
          },
        },
      },
    })
    .pipe(Effect.mapError(reviewUnavailable), Effect.map(Option.fromNullable));

  if (Option.isNone(snapshot)) return unavailable("sandboxNotRunning");

  const { head, base, commits, files, truncated, revision, capturedAt } = snapshot.value;
  const storedCommits = yield* Schema.decodeUnknown(Schema.Array(CodingReviewCommit))(commits).pipe(
    Effect.mapError(reviewUnavailable),
  );

  return {
    _tag: "Ready",
    repositories,
    repositoryId,
    scope: "branch",
    commit: null,
    head,
    base,
    commits: storedCommits,
    files,
    truncated,
    revision,
    storedAt: capturedAt.getTime(),
  } satisfies CodingReviewResponse;
});

interface StoredPatchesOptions {
  readonly repositoryRowId: string;
  readonly paths: ReadonlyArray<string>;
}

export const storedPatches = Effect.fn("chat.codingReview.storedPatches")(function* ({
  repositoryRowId,
  paths,
}: StoredPatchesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberAgentConversationCodingReviewSnapshotFile
    .findMany({
      where: { snapshot: { repositoryId: repositoryRowId }, path: { in: [...paths] } },
      select: { path: true, hash: true, bytes: true, patch: true },
    })
    .pipe(Effect.mapError(reviewUnavailable));
  const byPath = new Map(rows.map((row) => [row.path, row]));

  return {
    _tag: "Patches",
    files: paths.map((path) => {
      const row = byPath.get(path);

      if (row === undefined) return { path, hash: null, patch: null, state: "missing" };
      if (row.patch !== null) return { path, hash: row.hash, patch: row.patch, state: "ready" };

      return {
        path,
        hash: row.hash,
        patch: null,
        state: row.bytes > CODING_REVIEW_FILE_PATCH_MAX_BYTES ? "tooLarge" : "notStored",
      };
    }),
  } satisfies CodingReviewPatchesResponse;
});
