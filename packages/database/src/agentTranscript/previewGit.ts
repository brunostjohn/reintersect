import type { CodingToolName } from "#agentTranscript/codingToolNames";
import type { TranscriptPreviewDecoder } from "#agentTranscript/types";
import { Array, Option, Schema } from "effect";
import {
  OptionalFlag,
  OptionalNumber,
  OptionalText,
  PreviewText,
} from "#agentTranscript/previewFields";

const COMMIT_FILE_PREVIEW_LIMIT = 12;

const FAILING_CHECK_PREVIEW_LIMIT = 10;

const Author = Schema.optional(Schema.Struct({ name: OptionalText, avatarUrl: OptionalText }));

const CommitOutput = Schema.Struct({
  repository: PreviewText,
  sha: PreviewText,
  message: PreviewText,
  author: Author,
  committedAt: OptionalText,
  filesChanged: OptionalNumber,
  additions: OptionalNumber,
  deletions: OptionalNumber,
  files: Schema.optionalWith(
    Schema.Array(
      Schema.Struct({
        path: PreviewText,
        previousPath: OptionalText,
        status: PreviewText,
        additions: Schema.Number,
        deletions: Schema.Number,
        binary: OptionalFlag,
      }),
    ),
    { default: () => [] },
  ),
  filesTruncated: Schema.optionalWith(Schema.Boolean, { default: () => false }),
});

const PullRequestFields = {
  repository: OptionalText,
  number: OptionalNumber,
  title: OptionalText,
  url: OptionalText,
  draft: OptionalFlag,
  state: OptionalText,
  branch: OptionalText,
  status: OptionalText,
  author: Author,
};

const PullRequestOutput = Schema.Struct({
  ...PullRequestFields,
  pullRequest: Schema.optional(Schema.Struct(PullRequestFields)),
});

const PullRequestStatusOutput = Schema.Struct({
  ...PullRequestFields,
  localHeadPublished: OptionalFlag,
  checks: Schema.Struct({
    available: Schema.Boolean,
    total: Schema.Number,
    success: Schema.Number,
    failure: Schema.Number,
    pending: Schema.Number,
    failing: Schema.optionalWith(
      Schema.Array(Schema.Struct({ name: PreviewText, conclusion: PreviewText })),
      { default: () => [] },
    ),
  }),
  reviews: Schema.Struct({
    approved: Schema.Number,
    changesRequested: Schema.Number,
    commented: Schema.Number,
  }),
});

const commitOutput: TranscriptPreviewDecoder = (output) =>
  Option.map(
    Schema.decodeUnknownOption(CommitOutput)(output),
    ({ files, filesTruncated, ...fields }) => ({
      ...fields,
      files: Array.take(files, COMMIT_FILE_PREVIEW_LIMIT),
      filesTruncated: filesTruncated || files.length > COMMIT_FILE_PREVIEW_LIMIT,
    }),
  );

const pullRequestStatusOutput: TranscriptPreviewDecoder = (output) =>
  Option.map(
    Schema.decodeUnknownOption(PullRequestStatusOutput)(output),
    ({ checks, ...fields }) => ({
      ...fields,
      checks: { ...checks, failing: Array.take(checks.failing, FAILING_CHECK_PREVIEW_LIMIT) },
    }),
  );

export const GIT_OUTPUTS = {
  CommitChanges: commitOutput,
  SubmitDraftPullRequest: Schema.decodeUnknownOption(PullRequestOutput),
  SubmitWorkspaceConfigurationPullRequest: Schema.decodeUnknownOption(PullRequestOutput),
  CheckPullRequest: pullRequestStatusOutput,
} satisfies Partial<Record<CodingToolName, TranscriptPreviewDecoder>>;
