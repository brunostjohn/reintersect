import type { VercelSandboxInstance } from "#services/vercelSandbox/index";
import type { ReviewProgramCommand, ReviewProgramInput } from "./types";
import { Duration, Effect, Schema, Stream } from "effect";
import {
  CODING_REVIEW_COMMIT_LIMIT,
  CODING_REVIEW_FILE_LIMIT,
  CODING_REVIEW_FILE_MAX_BYTES,
  CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  CODING_REVIEW_PATCH_BATCH_FILES,
  CODING_REVIEW_PATCH_BATCH_MAX_BYTES,
  CODING_REVIEW_SOURCE_MAX_BYTES,
  CodingReviewCommit,
  CodingReviewFilePatch,
  CodingReviewFileSummary,
} from "#codingReview";

export type {
  ReviewProgramDiffInput,
  ReviewProgramFileInput,
  ReviewProgramPatchesInput,
} from "./types";

export const REVIEW_PROGRAM_PATH = "/opt/reintersect/runtime/review-program.mjs";

const REVIEW_COMMAND_TIMEOUT = Duration.seconds(30);
const REVIEW_WATCH_LIFETIME = Duration.minutes(30);
const REVIEW_WATCH_KILL_AFTER = Duration.sum(REVIEW_WATCH_LIFETIME, Duration.minutes(1));
const REVIEW_WATCH_SILENCE_LIMIT = Duration.seconds(60);
const PROGRAM_LIMITS = {
  commitLimit: CODING_REVIEW_COMMIT_LIMIT,
  patchMaxBytes: CODING_REVIEW_SOURCE_MAX_BYTES,
  fileLimit: CODING_REVIEW_FILE_LIMIT,
  filePatchMaxBytes: CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  fileMaxBytes: CODING_REVIEW_FILE_MAX_BYTES,
  batchFiles: CODING_REVIEW_PATCH_BATCH_FILES,
  budgetBytes: 2 * CODING_REVIEW_PATCH_BATCH_MAX_BYTES,
};

export const ReviewProgramDiff = Schema.Union(
  Schema.TaggedStruct("NoRepository", {}),
  Schema.TaggedStruct("CommitNotFound", {}),
  Schema.TaggedStruct("Unchanged", { revision: Schema.String }),
  Schema.TaggedStruct("Diff", {
    revision: Schema.String,
    head: Schema.String,
    base: Schema.String,
    commits: Schema.Array(CodingReviewCommit),
    files: Schema.Array(CodingReviewFileSummary).pipe(Schema.maxItems(CODING_REVIEW_FILE_LIMIT)),
    truncated: Schema.Boolean,
  }),
);

export const ReviewProgramPatches = Schema.Union(
  Schema.TaggedStruct("NoRepository", {}),
  Schema.TaggedStruct("CommitNotFound", {}),
  Schema.TaggedStruct("Patches", {
    files: Schema.Array(CodingReviewFilePatch).pipe(
      Schema.maxItems(CODING_REVIEW_PATCH_BATCH_FILES),
    ),
  }),
);

export const ReviewProgramFile = Schema.Union(
  Schema.TaggedStruct("NoRepository", {}),
  Schema.TaggedStruct("CommitNotFound", {}),
  Schema.TaggedStruct("Contents", {
    oldContents: Schema.NullOr(Schema.String),
    newContents: Schema.NullOr(Schema.String),
  }),
);

export const ReviewProgramWatchEvent = Schema.Union(
  Schema.TaggedStruct("Ready", { directories: Schema.Number, partial: Schema.Boolean }),
  Schema.TaggedStruct("Changed", {
    paths: Schema.Array(Schema.String),
    total: Schema.Number,
    git: Schema.Boolean,
  }),
  Schema.TaggedStruct("Alive", {}),
  Schema.TaggedStruct("Expired", {}),
  Schema.TaggedStruct("Busy", {}),
  Schema.TaggedStruct("NoRepository", {}),
);
export type ReviewProgramWatchEvent = typeof ReviewProgramWatchEvent.Type;

const programArguments = (command: ReviewProgramCommand, input: ReviewProgramInput) => [
  REVIEW_PROGRAM_PATH,
  command,
  JSON.stringify({ ...PROGRAM_LIMITS, ...input }),
];

interface RunReviewProgramOptions {
  readonly cwd: string;
  readonly command: Exclude<ReviewProgramCommand, "watch">;
  readonly input: ReviewProgramInput;
}

export const runReviewProgram = Effect.fn("codingReview.program.run")(function* (
  sandbox: VercelSandboxInstance,
  { cwd, command, input }: RunReviewProgramOptions,
) {
  const result = yield* sandbox.runCommand({
    command: "node",
    args: programArguments(command, input),
    cwd,
    timeoutMs: Duration.toMillis(REVIEW_COMMAND_TIMEOUT),
  });

  return result.stdout;
});

export const watchReviewProgram = (sandbox: VercelSandboxInstance, cwd: string) =>
  Stream.unwrapScoped(
    sandbox
      .startCommand({
        command: "node",
        args: programArguments("watch", {
          maxSeconds: Duration.toSeconds(REVIEW_WATCH_LIFETIME),
        }),
        cwd,
        ownership: "foreground",
        timeoutMs: Duration.toMillis(REVIEW_WATCH_KILL_AFTER),
      })
      .pipe(
        Effect.map((command) =>
          command.followLogs.pipe(
            Stream.filter(({ stream }) => stream === "stdout"),
            Stream.map(({ data }) => data),
            Stream.splitLines,
            Stream.filterMap(Schema.decodeUnknownOption(Schema.parseJson(ReviewProgramWatchEvent))),
            Stream.timeout(REVIEW_WATCH_SILENCE_LIMIT),
          ),
        ),
      ),
  );
