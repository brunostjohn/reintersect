import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { EntityId, optionalArgument } from "#ai/tools/lib";
import { ASSET_ID_DESCRIPTION } from "#assets/accessibleAsset";
import { AssetMediaCategory } from "#assets/assetDocument";
import { VideoMedia } from "#services/videoMedia";
import { CodingToolDependencies, CodingToolFailure, RepositoryInput } from "./common";
import {
  OpenedRepository,
  RepositoryListing,
  SANDBOX_PATH_DESCRIPTION,
  SandboxPath,
  WorkStatusResult,
} from "./schemas";

export const ListRepositories = Tool.make("ListRepositories", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description:
    "List repositories the current workspace GitHub App installation can access. Use this internally to identify the repository for a coding task. Ask the user only when the relevant repository remains ambiguous.",
  success: RepositoryListing,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List repositories")
  .annotate(InvocationStatus, { invoking: "Listing repositories", invoked: "Listed repositories" })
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
    branchName: Schema.optional(
      Schema.String.pipe(
        Schema.pattern(/^reintersect\/[a-z0-9]+(?:-[a-z0-9]+){2,6}$/),
        Schema.annotations({
          description:
            "A concise semantic branch for new work, such as reintersect/add-live-command-streaming. Never use conversation IDs, timestamps, or random hashes. Required unless continueBranch or pullRequest is set.",
        }),
      ),
    ),
    startNewBranch: Schema.optional(
      Schema.Boolean.annotations({
        description:
          "Set true with branchName to start a separate change in an already-open repository. Fetches the latest default branch and creates a fresh branch once current work is published and foreground commands and setup have finished. Earlier pull requests stay open. Omit to keep the current branch.",
      }),
    ),
    continueBranch: optionalArgument(
      Schema.String.pipe(Schema.minLength(1), Schema.maxLength(255)),
      "An existing branch in this repository to keep working on. Set it only when the person explicitly asked you to continue that branch; the tool refuses a branch no one in this conversation named in a message. Never the default branch.",
    ),
    pullRequest: optionalArgument(
      Schema.String.pipe(Schema.minLength(1), Schema.maxLength(500)),
      "An open pull request to keep working on, as its number or its GitHub URL. Set it only when the person explicitly asked you to continue that pull request; the tool refuses one that no one in this conversation named, by number, link, or branch, in a message. Its branch must live in this repository, not a fork.",
    ),
    async: Schema.optional(
      Schema.Boolean.pipe(
        Schema.annotations({
          description:
            "Default true: return as soon as the checkout exists and run cache restore, toolchain provisioning, and setup commands as a background task whose id is in setup.taskId; wait for it with AwaitTasks before commands that need dependencies. Pass false to block until setup finishes (up to 15 minutes).",
        }),
      ),
    ),
  },
  description:
    "Clone an accessible repository's default branch, apply its workspace configuration, and prepare a semantic agent branch. One chat can work in multiple repositories, each with its own checkout, branch, and PR. Open each repository separately and pass its repositoryId or workDir to Git and pull request tools when several are open. Starting a new branch affects only the selected repository; the others keep their current branches and PRs. To continue an existing branch or pull request the person explicitly handed you, pass continueBranch or pullRequest instead of branchName: the tool fetches enough history to rebase or merge, checks the branch out, and publishes to it from then on (continued in the result). Repository setup is asynchronous by default: setup.state is running while a background task finishes it, and completed once setup has run inline. Reopening an already-open repository keeps its branch and reports alreadyOpen: true, unless startNewBranch is true or continueBranch or pullRequest is set. For a separate change in the same chat, pass startNewBranch: true with a fresh branchName: earlier PRs stay open, while the chat tracks the current PR for each repository. Pass an older PR's number to return to it when the person asks. Branch changes require current work to be published. Default and protected branches are valid read-only bases but can never be published to, with one exception: an empty repository with no commits on GitHub is initialized locally on its default branch instead of cloned, the result says so in emptyRepository, and its first SubmitDraftPullRequest creates the default branch. Repository setup appears as one collapsed activity while sandbox orchestration stays hidden.",
  success: OpenedRepository,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Open repository")
  .annotate(InvocationStatus, {
    invoking: "Opening the repository",
    invoked: "Opened the repository",
  })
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
  .annotate(InvocationStatus, { invoking: "Checking work status", invoked: "Checked work status" })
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
    path: optionalArgument(
      SandboxPath,
      `${SANDBOX_PATH_DESCRIPTION} Omit to list the base directory.`,
    ),
    depth: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, 8),
        Schema.annotations({
          description: "Directory levels below path; 1 lists immediate children. Defaults to 2.",
        }),
      ),
    ),
    include: Schema.optional(
      Schema.Array(
        Schema.String.pipe(
          Schema.minLength(1),
          Schema.maxLength(256),
          Schema.annotations({ description: "Shell glob relative to path." }),
        ),
      ).pipe(
        Schema.maxItems(20),
        Schema.annotations({
          description:
            "Shell globs relative to path; only entries matching one of them are returned. `*` also matches `/`, so `src/*` covers everything beneath src.",
        }),
      ),
    ),
    exclude: Schema.optional(
      Schema.Array(
        Schema.String.pipe(
          Schema.minLength(1),
          Schema.maxLength(256),
          Schema.annotations({ description: "Shell glob relative to path." }),
        ),
      ).pipe(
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
    "List sandbox files without reading their contents. Respects Git ignore rules where available and skips dependency/build/cache directories by default. Set includeIgnored: true for this call to intentionally inspect ignored files or node_modules.",
  success: Schema.Struct({
    path: Schema.String.pipe(
      Schema.annotations({
        description: "Absolute /reintersect/sandbox/... path of the listed directory.",
      }),
    ),
    entries: Schema.Array(
      Schema.Struct({
        path: Schema.String.pipe(Schema.annotations({ description: "Relative to path." })),
        kind: Schema.Literal("file", "directory", "symlink"),
        size: Schema.optional(Schema.NonNegativeInt),
      }),
    ),
    truncated: Schema.Boolean,
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List files")
  .annotate(InvocationStatus, { invoking: "Listing files", invoked: "Listed files" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadFile = Tool.make("ReadFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    path: SandboxPath,
    startLine: Schema.optional(
      Schema.Positive.pipe(
        Schema.int(),
        Schema.annotations({
          description:
            "First line to return, 1-based and inclusive. Omit both to read the whole file.",
        }),
      ),
    ),
    endLine: Schema.optional(
      Schema.Positive.pipe(
        Schema.int(),
        Schema.annotations({ description: "Last line to return, inclusive." }),
      ),
    ),
  },
  description:
    "Read a sandbox file or a bounded inclusive line range. Mounted attachments use their exact mounted path. Images and PDFs come back as native content when the model accepts them, with an empty content field.",
  success: Schema.Struct({
    path: Schema.String.pipe(
      Schema.annotations({
        description: "Absolute path of the file; pass it back to any file tool.",
      }),
    ),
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
  .annotate(InvocationStatus, { invoking: "Reading a file", invoked: "Read a file" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const DownloadAsset = Tool.make("DownloadAsset", {
  dependencies: [...CodingToolDependencies, VideoMedia],
  parameters: {
    assetId: Schema.propertySignature(EntityId).annotations({ description: ASSET_ID_DESCRIPTION }),
    path: Schema.optional(SandboxPath).annotations({
      description: `${SANDBOX_PATH_DESCRIPTION} Omit to save under /reintersect/sandbox/assets/ with the asset ID and file name.`,
    }),
    withPages: Schema.optional(Schema.Boolean).annotations({
      description:
        "Also write page images for a PDF, Pages, Numbers, or Keynote file: <path>.pages/01.jpg, 02.jpg, and so on for up to the first 12 pages, 1536 px wide. Use it to inspect layout, charts, or scanned pages with image tools. Omit or pass false to copy only the file.",
    }),
  },
  description:
    'Copy one workspace attachment into the sandbox by asset ID so commands can work with it: resize or crop an image, inspect a PDF\'s layout or figures, unpack an archive, or read a text file too large for ViewAsset. Works for any asset you can access, including files attached to posts or other conversations. Use it after seeing an asset tag such as <Image assetId="…" />, <Video assetId="…" /> or <FileDownload attachmentId="…">, a marker such as [file "…" asset:ID], or an attachments list. When the file has extracted text, a <path>.txt sidecar with that text (page, sheet, slide, or section markers included, and [moment m:ss] markers for a video transcript) is written beside it. Conversation attachments are already under /reintersect/attachments/; download one of them only to get page images or a private copy. Prefer ViewAsset when you only need to look at the file. Returns the sandbox paths to pass to ReadFile or RunCommand. For a video this is the real file (the processed mp4 when ready); ViewAsset only gives its transcript and frames.',
  success: Schema.Struct({
    path: Schema.String.pipe(
      Schema.annotations({ description: "Absolute sandbox path of the downloaded file." }),
    ),
    bytes: Schema.NonNegativeInt.pipe(
      Schema.annotations({ description: "Size of the downloaded file in bytes." }),
    ),
    mediaCategory: AssetMediaCategory,
    textPath: Schema.optional(Schema.String).annotations({
      description: "Absolute sandbox path of the extracted-text sidecar, when the file has text.",
    }),
    pagePaths: Schema.optional(Schema.Array(Schema.String)).annotations({
      description:
        "Absolute sandbox paths of the page images written for withPages, in page order.",
    }),
    note: Schema.optional(Schema.String).annotations({
      description: "Why page images were not written, when withPages was requested.",
    }),
    durationMs: Schema.optional(
      Schema.NonNegativeInt.annotations({
        description: "Video length in milliseconds, for videos.",
      }),
    ),
    source: Schema.optional(
      Schema.Literal("mux", "r2").annotations({
        description:
          "Videos only. mux: the processed mp4 (capped at 1080p). r2: the original upload.",
      }),
    ),
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Download attachment")
  .annotate(InvocationStatus, {
    invoking: "Downloading an attachment",
    invoked: "Downloaded an attachment",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const PublishFiles = Tool.make("PublishFiles", {
  dependencies: CodingToolDependencies,
  parameters: {
    paths: Schema.Array(SandboxPath).pipe(
      Schema.minItems(1),
      Schema.maxItems(20),
      Schema.annotations({
        description:
          "Sandbox files to publish, absolute /reintersect/sandbox/... paths or paths relative to the current base directory.",
      }),
    ),
  },
  description:
    'Publish completed sandbox files into this conversation so the user can download them. No GitHub connection or pull request is required. Call this for every user-facing file you create, then reference each returned attachmentId with a FileDownload component in the final response. Group two or more files inside FileGallery. A published video (mp4, mov, webm) renders with <Video assetId="<attachmentId>" /> instead, optionally with start, and its moments are cited with <AssetRef assetId="<attachmentId>" time="83" />.',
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
  .annotate(InvocationStatus, { invoking: "Publishing files", invoked: "Published files" })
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
    query: Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(500),
      Schema.annotations({ description: "Ripgrep regular expression." }),
    ),
    path: optionalArgument(
      SandboxPath,
      `${SANDBOX_PATH_DESCRIPTION} Omit to search the base directory.`,
    ),
    glob: optionalArgument(
      Schema.String.pipe(Schema.maxLength(256)),
      "Ripgrep glob such as *.ts or src/**; ignore rules still apply.",
    ),
    limit: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, 200),
        Schema.annotations({ description: "Maximum matching lines, default 100." }),
      ),
    ),
  },
  description:
    "Search sandbox text with ripgrep and return matching lines with exact paths. Respects ignore rules even with glob set. Use includeIgnored: true to intentionally search ignored files or node_modules. Long lines and large results are truncated; narrow the search or read the specific file for more detail. An invalid regex or glob fails with SEARCH_FAILED and ripgrep's message in context.",
  success: Schema.Struct({
    matches: Schema.Array(
      Schema.Struct({
        path: Schema.String.pipe(
          Schema.annotations({ description: "Absolute path of the matching file." }),
        ),
        line: Schema.Positive,
        text: Schema.String,
      }),
    ),
    truncated: Schema.Boolean,
  }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Search files")
  .annotate(InvocationStatus, { invoking: "Searching files", invoked: "Searched files" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
