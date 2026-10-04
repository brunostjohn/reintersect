import { Schema } from "effect";

export const CODING_REVIEW_SOURCE_MAX_BYTES = 64 * 1024 * 1024;
export const CODING_REVIEW_FILE_LIMIT = 5000;
export const CODING_REVIEW_FILE_PATCH_MAX_BYTES = 1024 * 1024;
export const CODING_REVIEW_PATCH_BATCH_FILES = 50;
export const CODING_REVIEW_PATCH_BATCH_MAX_BYTES = 4 * 1024 * 1024;
export const CODING_REVIEW_SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024;
export const CODING_REVIEW_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const CODING_REVIEW_COMMIT_LIMIT = 30;

export const CodingReviewScope = Schema.Literal(
  "uncommitted",
  "unstaged",
  "staged",
  "branch",
  "commit",
);
export type CodingReviewScope = typeof CodingReviewScope.Type;

export const CodingReviewCommitSha = Schema.String.pipe(Schema.pattern(/^[0-9a-f]{7,40}$/));

export const CodingReviewRevision = Schema.String.pipe(Schema.pattern(/^[0-9a-f]{40}$/));

export const CodingReviewRepositoryId = Schema.String.pipe(Schema.maxLength(64));

export const CodingReviewQuery = Schema.Struct({
  scope: Schema.optional(CodingReviewScope),
  repositoryId: Schema.optional(CodingReviewRepositoryId),
  commit: Schema.optional(CodingReviewCommitSha),
  known: Schema.optional(CodingReviewRevision),
});
export type CodingReviewQuery = typeof CodingReviewQuery.Type;

export const CodingReviewPath = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(4096),
  Schema.filter((path) => !(path.startsWith("/") || path.split("/").includes("..")), {
    message: () => "path must stay inside the repository",
  }),
);

export const CodingReviewFileQuery = Schema.Struct({
  scope: CodingReviewScope,
  repositoryId: CodingReviewRepositoryId,
  commit: Schema.optional(CodingReviewCommitSha),
  path: CodingReviewPath,
  previousPath: Schema.optional(CodingReviewPath),
});
export type CodingReviewFileQuery = typeof CodingReviewFileQuery.Type;

export const CodingReviewFileContents = Schema.TaggedStruct("Contents", {
  oldContents: Schema.NullOr(Schema.String),
  newContents: Schema.NullOr(Schema.String),
});
export type CodingReviewFileContents = typeof CodingReviewFileContents.Type;

export const CodingReviewRepository = Schema.Struct({
  repositoryId: Schema.String,
  fullName: Schema.String,
  defaultBranch: Schema.String,
});
export type CodingReviewRepository = typeof CodingReviewRepository.Type;

export const CodingReviewCommit = Schema.Struct({
  sha: Schema.String,
  shortSha: Schema.String,
  subject: Schema.String,
});
export type CodingReviewCommit = typeof CodingReviewCommit.Type;

export const CodingReviewFileStatus = Schema.Literal("added", "deleted", "modified", "renamed");
export type CodingReviewFileStatus = typeof CodingReviewFileStatus.Type;

export const CodingReviewFileSummary = Schema.Struct({
  path: Schema.String,
  previousPath: Schema.NullOr(Schema.String),
  status: CodingReviewFileStatus,
  binary: Schema.Boolean,
  additions: Schema.Number,
  deletions: Schema.Number,
  lines: Schema.Number,
  bytes: Schema.Number,
  hash: Schema.String,
});
export type CodingReviewFileSummary = typeof CodingReviewFileSummary.Type;

export const CodingReviewReady = Schema.TaggedStruct("Ready", {
  repositories: Schema.Array(CodingReviewRepository),
  repositoryId: Schema.String,
  scope: CodingReviewScope,
  commit: Schema.NullOr(Schema.String),
  head: Schema.String,
  base: Schema.String,
  commits: Schema.Array(CodingReviewCommit),
  files: Schema.Array(CodingReviewFileSummary),
  truncated: Schema.Boolean,
  revision: Schema.String,
  storedAt: Schema.optional(Schema.Number),
});
export type CodingReviewReady = typeof CodingReviewReady.Type;

export const CodingReviewUnchanged = Schema.TaggedStruct("Unchanged", {
  revision: Schema.String,
});

export const CodingReviewUnavailableReason = Schema.Literal(
  "noRepository",
  "sandboxNotRunning",
  "commitNotFound",
);
export type CodingReviewUnavailableReason = typeof CodingReviewUnavailableReason.Type;

export const CodingReviewUnavailable = Schema.TaggedStruct("Unavailable", {
  reason: CodingReviewUnavailableReason,
});

export const CodingReviewResponse = Schema.Union(
  CodingReviewReady,
  CodingReviewUnchanged,
  CodingReviewUnavailable,
);
export type CodingReviewResponse = typeof CodingReviewResponse.Type;

export const CodingReviewPatchTarget = Schema.Struct({
  path: CodingReviewPath,
  previousPath: Schema.optional(CodingReviewPath),
});
export type CodingReviewPatchTarget = typeof CodingReviewPatchTarget.Type;

export const CodingReviewPatchesRequest = Schema.Struct({
  scope: CodingReviewScope,
  repositoryId: CodingReviewRepositoryId,
  commit: Schema.optional(CodingReviewCommitSha),
  files: Schema.Array(CodingReviewPatchTarget).pipe(
    Schema.minItems(1),
    Schema.maxItems(CODING_REVIEW_PATCH_BATCH_FILES),
  ),
});
export type CodingReviewPatchesRequest = typeof CodingReviewPatchesRequest.Type;

export const CodingReviewPatchState = Schema.Literal("ready", "tooLarge", "missing", "notStored");
export type CodingReviewPatchState = typeof CodingReviewPatchState.Type;

export const CodingReviewFilePatch = Schema.Struct({
  path: Schema.String,
  hash: Schema.NullOr(Schema.String),
  patch: Schema.NullOr(Schema.String),
  state: CodingReviewPatchState,
});
export type CodingReviewFilePatch = typeof CodingReviewFilePatch.Type;

export const CodingReviewPatches = Schema.TaggedStruct("Patches", {
  files: Schema.Array(CodingReviewFilePatch),
});

export const CodingReviewPatchesResponse = Schema.Union(
  CodingReviewPatches,
  CodingReviewUnavailable,
);
export type CodingReviewPatchesResponse = typeof CodingReviewPatchesResponse.Type;

interface PatchBatchEntry {
  readonly bytes: number;
}

export const codingReviewPatchBatches = <A extends PatchBatchEntry>(files: ReadonlyArray<A>) => {
  const batches: Array<Array<A>> = [];

  for (const file of files) {
    const current = batches.at(-1);
    const bytes = current?.reduce((total, entry) => total + entry.bytes, file.bytes) ?? file.bytes;
    const fits =
      current !== undefined &&
      current.length < CODING_REVIEW_PATCH_BATCH_FILES &&
      bytes <= CODING_REVIEW_PATCH_BATCH_MAX_BYTES;

    if (fits) current.push(file);
    else batches.push([file]);
  }

  return batches;
};

export const CodingReviewFileResponse = Schema.Union(
  CodingReviewFileContents,
  CodingReviewUnavailable,
);
export type CodingReviewFileResponse = typeof CodingReviewFileResponse.Type;

export const CodingReviewEventsQuery = Schema.Struct({
  repositoryId: Schema.optional(CodingReviewRepositoryId),
});
export type CodingReviewEventsQuery = typeof CodingReviewEventsQuery.Type;

export const CodingReviewWatchUnavailableReason = Schema.Literal(
  "noRepository",
  "sandboxNotRunning",
  "busy",
);
export type CodingReviewWatchUnavailableReason = typeof CodingReviewWatchUnavailableReason.Type;

export const CodingReviewEvent = Schema.Union(
  Schema.TaggedStruct("Watching", { partial: Schema.Boolean }),
  Schema.TaggedStruct("Changed", {
    paths: Schema.Array(Schema.String),
    total: Schema.Number,
    git: Schema.Boolean,
  }),
  Schema.TaggedStruct("Unavailable", { reason: CodingReviewWatchUnavailableReason }),
);
export type CodingReviewEvent = typeof CodingReviewEvent.Type;
