import { Tool } from "@effect/ai";
import { Schema } from "effect";
import {
  CodingToolDependencies,
  CodingToolFailure,
  OptionalRepositoryInput,
  RepositoryInput,
} from "./common";
import { OpenedRepository, RepositoryPath, RepositorySummary, WorkStatusResult } from "./schemas";

export const ListRepositories = Tool.make("ListRepositories", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description:
    "List repositories the current workspace GitHub App installation can access. Use this internally to identify the repository for a coding task. Ask the user only when the relevant repository remains ambiguous.",
  success: Schema.Struct({ repositories: Schema.Array(RepositorySummary) }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List repositories")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const OpenRepository = Tool.make("OpenRepository", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...RepositoryInput,
    bypassCache: Schema.optional(
      Schema.Boolean.pipe(
        Schema.annotations({
          description:
            "Skip cache restore and future saves for this repository in this conversation when caches are too large or slow. Setup still runs. Omission preserves the current setting; false re-enables future cache operations without restoring over an active checkout.",
        }),
      ),
    ),
    branchName: Schema.String.pipe(
      Schema.pattern(/^reintersect\/[a-z0-9]+(?:-[a-z0-9]+){2,6}$/),
      Schema.annotations({
        description:
          "A concise semantic branch such as reintersect/add-live-command-streaming. Never use conversation IDs, timestamps, or random hashes.",
      }),
    ),
  },
  description:
    "Clone an accessible repository's default branch, apply its workspace configuration, and prepare a semantic agent branch. Reopening an already-open repository keeps its existing branch regardless of the requested branchName and reports alreadyOpen: true. Default and protected branches are valid read-only bases but can never be published to. Repository setup appears as one collapsed activity while sandbox orchestration stays hidden.",
  success: OpenedRepository,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Open repository")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const GetWorkStatus = Tool.make("GetWorkStatus", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description:
    "Read one compact snapshot of the current coding work: every open repository with its branch, work directory, dirty file count, commits ahead of the base, draft pull request, and whether the local HEAD is published; queued or running commands; and the todo list. Use it instead of several bookkeeping calls.",
  success: WorkStatusResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Check work status")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ListFiles = Tool.make("ListFiles", {
  dependencies: CodingToolDependencies,
  parameters: {
    includeIgnored: Schema.optional(
      Schema.Boolean.pipe(
        Schema.annotations({
          description:
            "Explicitly include ignored files and dependency/build directories for this call. Defaults to false; enable only when intentionally inspecting them.",
        }),
      ),
    ),
    ...OptionalRepositoryInput,
    path: Schema.optional(RepositoryPath),
    depth: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, 8),
        Schema.annotations({
          description: "Directory levels below path; 1 lists immediate children. Defaults to 2.",
        }),
      ),
    ),
    include: Schema.optional(
      Schema.Array(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256))).pipe(
        Schema.maxItems(20),
        Schema.annotations({
          description:
            "Shell globs relative to path; only entries matching one of them are returned. `*` also matches `/`, so `src/*` covers everything beneath src.",
        }),
      ),
    ),
    exclude: Schema.optional(
      Schema.Array(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256))).pipe(
        Schema.maxItems(20),
        Schema.annotations({
          description:
            "Shell globs relative to path; matching entries are omitted and matching directories are not descended.",
        }),
      ),
    ),
    maxEntries: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, 2000),
        Schema.annotations({
          description: "Upper bound on returned entries; defaults to 500. truncated reports a cut.",
        }),
      ),
    ),
  },
  description:
    "List sandbox files without reading their contents. No repository is required. Respects Git ignore rules where available and skips dependency/build/cache directories by default. Set includeIgnored: true for this call to intentionally inspect ignored files or node_modules.",
  success: Schema.Struct({
    path: Schema.String,
    entries: Schema.Array(
      Schema.Struct({
        path: Schema.String,
        kind: Schema.Literal("file", "directory", "symlink"),
        size: Schema.optional(Schema.NonNegativeInt),
      }),
    ),
    truncated: Schema.Boolean,
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List files")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadFile = Tool.make("ReadFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...OptionalRepositoryInput,
    path: RepositoryPath,
    startLine: Schema.optional(Schema.Positive.pipe(Schema.int())),
    endLine: Schema.optional(Schema.Positive.pipe(Schema.int())),
  },
  description:
    "Read a sandbox file or a bounded inclusive text line range. Absolute paths, including mounted attachments, require no repository. Images and PDFs come back as native content when the model accepts them, with an empty content field.",
  success: Schema.Struct({
    path: Schema.String,
    content: Schema.String,
    hash: Schema.String,
    totalLines: Schema.NonNegativeInt,
    truncated: Schema.Boolean,
    mediaType: Schema.optional(Schema.String),
    bytes: Schema.optional(Schema.NonNegativeInt),
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Read file")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const PublishFiles = Tool.make("PublishFiles", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...OptionalRepositoryInput,
    paths: Schema.Array(RepositoryPath).pipe(
      Schema.minItems(1),
      Schema.maxItems(20),
      Schema.annotations({
        description:
          "Sandbox files to publish: absolute paths such as /reintersect/sandbox/report.pdf, or paths relative to the sandbox workspace. A relative path resolves from a repository root only when repositoryId names an open repository.",
      }),
    ),
  },
  description:
    "Publish completed sandbox files into this conversation so the user can download them. No repository, GitHub connection, or pull request is required. Call this for every user-facing file you create, then reference each returned attachmentId with a FileDownload component in the final response. Group two or more files inside FileGallery.",
  success: Schema.Struct({
    files: Schema.Array(
      Schema.Struct({
        attachmentId: Schema.String,
        fileName: Schema.String,
        mimeType: Schema.String,
        fileSize: Schema.NonNegativeInt,
      }),
    ),
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Publish files")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const SearchFiles = Tool.make("SearchFiles", {
  dependencies: CodingToolDependencies,
  parameters: {
    includeIgnored: Schema.optional(
      Schema.Boolean.pipe(
        Schema.annotations({
          description:
            "Explicitly search ignored files and dependency/build directories for this call. Defaults to false; enable only when intentionally inspecting them.",
        }),
      ),
    ),
    ...OptionalRepositoryInput,
    query: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(500)),
    path: Schema.optional(RepositoryPath),
    glob: Schema.optional(Schema.String.pipe(Schema.maxLength(256))),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, 200))),
  },
  description:
    "Search sandbox text with ripgrep and return matching lines with exact paths. No repository is required. Respects ignore rules even with glob set. Use includeIgnored: true to intentionally search ignored files or node_modules. Long lines and large results are truncated; narrow the search or read the specific file for more detail.",
  success: Schema.Struct({
    matches: Schema.Array(
      Schema.Struct({ path: Schema.String, line: Schema.Positive, text: Schema.String }),
    ),
    truncated: Schema.Boolean,
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Search files")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
