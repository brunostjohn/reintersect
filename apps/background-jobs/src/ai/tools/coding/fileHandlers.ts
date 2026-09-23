import type { Tool } from "@effect/ai";
import type { CreateFile, DeleteFile, DownloadAsset, EditFile, ListFiles, ReadFile } from "./tools";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Either } from "effect";
import { loadAccessibleAsset } from "#assets/accessibleAsset";
import { assetKind } from "#assets/assetDocument";
import { readUploadBytes } from "#assets/readUploadBytes";
import { CodingWorkspace } from "#services/codingWorkspace";
import { environmentFailure, hash, shellQuote } from "#services/codingWorkspaceHelpers";
import { regularFileSize, suggestSimilarDisplayPaths } from "#services/codingWorkspacePaths";
import { MAX_PUBLISHED_FILE_BYTES } from "#services/codingWorkspacePublish";
import { isAttachmentMountPath } from "./common";
import { type EditPlanFailure, planEdits } from "./editPlan";
import { CodingActionableError } from "./errors";

export const LISTING_PRUNED_DIRECTORIES = [
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".turbo",
  ".cache",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".output",
  ".vercel",
  "__pycache__",
  ".venv",
  "venv",
  ".mypy_cache",
  ".pytest_cache",
  ".ruff_cache",
  "target",
  ".gradle",
  ".idea",
  ".DS_Store",
];
const DEFAULT_LISTING_ENTRIES = 500;

interface ListedFileEntry {
  readonly isDirectory: boolean;
  readonly isSymbolicLink: boolean;
}

const listedFileKind = (entry: ListedFileEntry) => {
  if (entry.isDirectory) return "directory" as const;
  if (entry.isSymbolicLink) return "symlink" as const;
  return "file" as const;
};

export const ListFilesLive = Effect.fn("ai.ListFilesLive")(function* (
  input: Tool.Parameters<typeof ListFiles>,
) {
  const workspace = yield* CodingWorkspace;
  const located = yield* workspace.filePath({ path: input.path ?? "." });
  const listing = yield* located.sandbox
    .listFiles({
      path: located.absolute,
      depth: input.depth ?? 2,
      prune: input.includeIgnored === true ? [] : LISTING_PRUNED_DIRECTORIES,
      respectGitIgnore: input.includeIgnored !== true,
      include: input.include,
      exclude: input.exclude,
      limit: input.maxEntries ?? DEFAULT_LISTING_ENTRIES,
    })
    .pipe(
      Effect.catchTags({
        VercelSandboxFileNotFoundError: () =>
          suggestSimilarDisplayPaths(located).pipe(
            Effect.flatMap((similarPaths) =>
              Effect.fail(
                new CodingActionableError({
                  code: "PATH_NOT_FOUND",
                  path: located.display,
                  message: "The requested path was not found.",
                  similarPaths,
                  suggestedRecovery: "List the nearest existing directory.",
                }),
              ),
            ),
          ),
        VercelSandboxNotDirectoryError: () =>
          Effect.fail(
            new CodingActionableError({
              code: "NOT_A_DIRECTORY",
              path: located.display,
              message: "The requested path is not a directory.",
              suggestedRecovery: "Read the file or list its parent directory instead.",
            }),
          ),
        VercelSandboxPermissionDeniedError: () =>
          Effect.fail(
            new CodingActionableError({
              code: "PERMISSION_DENIED",
              path: located.display,
              message: "The directory couldn't be opened.",
              suggestedRecovery: "Choose an accessible sandbox path.",
            }),
          ),
      }),
    );

  return {
    path: located.display,
    entries: listing.entries.map((entry) => {
      const entryPath = entry.path ?? entry.name;
      const path = entryPath.startsWith(`${located.absolute}/`)
        ? entryPath.slice(located.absolute.length + 1)
        : redactSecrets(entryPath);
      return {
        path,
        kind: listedFileKind(entry),
        size: entry.isDirectory ? undefined : entry.size,
      };
    }),
    truncated: listing.truncated,
  };
});

const READ_FILE_CHAR_LIMIT = 256_000;
const ATTACHMENT_NATIVE_MEDIA_TYPES: Record<string, string> = {
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
  webp: "image/webp",
};
const ATTACHMENT_TEXT_MEDIA_TYPES: Record<string, string> = {
  csv: "text/csv",
  htm: "text/html",
  html: "text/html",
  json: "application/json",
  log: "text/plain",
  markdown: "text/markdown",
  md: "text/markdown",
  toml: "text/plain",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  xml: "text/xml",
  yaml: "text/yaml",
  yml: "text/yaml",
};

const attachmentExtension = (path: string) => {
  const name = path.split("/").at(-1) ?? path;
  const dot = name.lastIndexOf(".");

  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
};

interface ReadFileResultOptions {
  readonly path: string;
  readonly content: string;
  readonly hash: string;
  readonly startLine?: number;
  readonly endLine?: number;
}

const readFileResult = ({ path, content, hash: contentHash, ...range }: ReadFileResultOptions) => {
  const lines = content.split("\n");
  const start = Math.max((range.startLine ?? 1) - 1, 0);
  const end = Math.min(range.endLine ?? lines.length, lines.length);
  const selected = lines.slice(start, end).join("\n");

  return {
    path,
    content: selected.slice(0, READ_FILE_CHAR_LIMIT),
    hash: contentHash,
    totalLines: lines.length,
    truncated: selected.length > READ_FILE_CHAR_LIMIT || start > 0 || end < lines.length,
  };
};

const attachmentNotFound = (path: string) =>
  new CodingActionableError({
    code: "PATH_NOT_FOUND",
    path,
    message: "No attached file is at that path.",
    suggestedRecovery: "Use one of the attachment paths listed with the message.",
  });

const readMountedAttachment = Effect.fn("ai.readMountedAttachment")(function* (
  input: Tool.Parameters<typeof ReadFile>,
) {
  const workspace = yield* CodingWorkspace;

  const located = yield* workspace.filePath(input);
  const bytes = yield* regularFileSize(located);
  const extension = attachmentExtension(located.relative);
  const nativeMediaType = ATTACHMENT_NATIVE_MEDIA_TYPES[extension];
  const textMediaType = ATTACHMENT_TEXT_MEDIA_TYPES[extension];

  if (nativeMediaType !== undefined) {
    return {
      path: located.display,
      content: "",
      hash: hash(located.canonical),
      totalLines: 0,
      truncated: false,
      mediaType: nativeMediaType,
      bytes,
    };
  }
  if (textMediaType === undefined) {
    return yield* new CodingActionableError({
      code: "UNSUPPORTED_MEDIA",
      path: located.display,
      message: "That attached file isn't text, an image, or a PDF.",
      suggestedRecovery: "Inspect the file with a shell command instead.",
    });
  }

  if (bytes > 20 * 1024 * 1024) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "This attachment is too large to read as text in one operation.",
      suggestedRecovery: "Extract a smaller portion with a command.",
    });
  }

  const content = yield* located.sandbox.readFile({ path: located.absolute }).pipe(
    Effect.catchTag("VercelSandboxFileNotFoundError", () =>
      Effect.fail(attachmentNotFound(located.display)),
    ),
    environmentFailure("read an attachment"),
  );

  return {
    ...readFileResult({
      path: located.display,
      content,
      hash: hash(content),
      startLine: input.startLine,
      endLine: input.endLine,
    }),
    mediaType: textMediaType,
  };
});

export const ReadFileLive = Effect.fn("ai.ReadFileLive")(function* (
  input: Tool.Parameters<typeof ReadFile>,
) {
  if (
    isAttachmentMountPath(input.path) ||
    ATTACHMENT_NATIVE_MEDIA_TYPES[attachmentExtension(input.path)] !== undefined
  ) {
    return yield* readMountedAttachment(input);
  }

  const workspace = yield* CodingWorkspace;
  const file = yield* workspace.readFile(input);

  return readFileResult({
    path: file.display,
    content: file.content,
    hash: file.hash,
    startLine: input.startLine,
    endLine: input.endLine,
  });
});

const ASSET_DOWNLOAD_DIRECTORY = "/reintersect/sandbox/assets";

const safeAssetFileName = (fileName: string) =>
  fileName
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120) || "file";

export const DownloadAssetLive = Effect.fn("ai.DownloadAssetLive")(function* (
  input: Tool.Parameters<typeof DownloadAsset>,
) {
  const workspace = yield* CodingWorkspace;

  const asset = yield* loadAccessibleAsset(input.assetId).pipe(
    Effect.catchTag("AssetNotFoundError", () =>
      Effect.fail(
        new CodingActionableError({
          code: "ASSET_NOT_FOUND",
          message: "No accessible attachment has that asset ID.",
          suggestedRecovery:
            "Use an asset ID from an asset:ID marker in a message or from an attachments list.",
        }),
      ),
    ),
  );
  if (asset.fileSize > MAX_PUBLISHED_FILE_BYTES) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "This attachment is too large to copy into the sandbox.",
      suggestedRecovery: "Ask the user for a smaller file or the part that matters.",
    });
  }

  const bytes = yield* readUploadBytes(asset);
  const located = yield* workspace.filePath({
    path:
      input.path ?? `${ASSET_DOWNLOAD_DIRECTORY}/${asset.id}-${safeAssetFileName(asset.fileName)}`,
  });
  const parent = located.absolute.slice(0, located.absolute.lastIndexOf("/"));

  yield* Effect.all([
    located.sandbox.executeCommand({ command: `mkdir -p -- ${shellQuote(parent)}` }),
    located.sandbox.writeFiles([{ path: located.absolute, content: bytes }]),
  ]).pipe(environmentFailure("copy an attachment into the sandbox"));

  const mediaCategory = assetKind(asset.mimeType);

  yield* Effect.annotateCurrentSpan({ "asset.media_category": mediaCategory });

  return { path: located.display, bytes: bytes.byteLength, mediaCategory };
});

const editPlanFailure = (
  failure: EditPlanFailure,
  input: { readonly path: string; readonly currentHash: string },
) => {
  const base = { path: input.path, currentHash: input.currentHash, editIndex: failure.editIndex };
  if (failure._tag === "EditTargetNotFound") {
    return new CodingActionableError({
      ...base,
      code: "EDIT_TARGET_NOT_FOUND",
      message: `Edit ${failure.editIndex} was not found in the current file.`,
      matchCount: 0,
      suggestedRecovery: "Use the current file content to choose an existing edit target.",
    });
  }
  if (failure._tag === "EditTargetAmbiguous") {
    return new CodingActionableError({
      ...base,
      code: "EDIT_TARGET_AMBIGUOUS",
      message: `Edit ${failure.editIndex} occurs more than once in the current file.`,
      matchCount: failure.matchCount,
      matchingLineRanges: failure.matchingLineRanges,
      suggestedRecovery:
        "Use a larger exact target that uniquely identifies the intended occurrence.",
    });
  }

  return new CodingActionableError({
    ...base,
    code: "EDIT_TARGETS_OVERLAP",
    message: `Edit ${failure.editIndex} overlaps edit ${failure.overlappingEditIndex}.`,
    matchingLineRanges: failure.matchingLineRanges,
    suggestedRecovery: "Merge the overlapping edits into one replacement covering both targets.",
  });
};

export const EditFileLive = Effect.fn("ai.EditFileLive")(function* (
  input: Tool.Parameters<typeof EditFile>,
) {
  const workspace = yield* CodingWorkspace;
  const current = yield* workspace.readFile(input);
  const planned = planEdits(current.content, input.edits);
  if (Either.isLeft(planned)) {
    return yield* editPlanFailure(planned.left, {
      path: current.display,
      currentHash: current.hash,
    });
  }

  return yield* workspace.writeFile({
    path: input.path,
    expectedHash: input.expectedHash,
    operation: "edit",
    content: planned.right,
  });
});

export const CreateFileLive = Effect.fn("ai.CreateFileLive")(function* (
  input: Tool.Parameters<typeof CreateFile>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.writeFile({ ...input, createOnly: true });
});

export const DeleteFileLive = Effect.fn("ai.DeleteFileLive")(function* (
  input: Tool.Parameters<typeof DeleteFile>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.deleteFile(input);
});
