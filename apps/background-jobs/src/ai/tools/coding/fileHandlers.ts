import type { Tool } from "@effect/ai";
import type { CreateFile, DeleteFile, EditFile, ListFiles, ReadFile, SearchFiles } from "./tools";
import { Effect, Either } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { suggestSimilarPaths } from "#services/codingWorkspaceFiles";
import { environmentFailure, hash, shellQuote } from "#services/codingWorkspaceHelpers";
import { isAttachmentMountPath } from "./common";
import { type EditPlanFailure, planEdits } from "./editPlan";
import { CodingActionableError } from "./errors";

const LISTING_PRUNED_DIRECTORIES = [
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
const SEARCH_OUTPUT_CHAR_LIMIT = 32_000;
const SEARCH_LINE_CHAR_LIMIT = 500;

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
  const located = yield* workspace.repositoryPath({
    repositoryId: input.repositoryId,
    path: input.path ?? ".",
  });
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
          suggestSimilarPaths({
            sandbox: located.sandbox,
            localPath: located.repo.localPath,
            relative: located.relative,
          }).pipe(
            Effect.flatMap((similarPaths) =>
              Effect.fail(
                new CodingActionableError({
                  code: "PATH_NOT_FOUND",
                  path: input.path ?? ".",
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
              path: input.path ?? ".",
              message: "The requested path is not a directory.",
              suggestedRecovery: "Read the file or list its parent directory instead.",
            }),
          ),
        VercelSandboxPermissionDeniedError: () =>
          Effect.fail(
            new CodingActionableError({
              code: "PERMISSION_DENIED",
              path: input.path ?? ".",
              message: "The directory couldn't be opened.",
              suggestedRecovery: "Choose an accessible repository path.",
            }),
          ),
      }),
    );

  return {
    path: located.relative,
    entries: listing.entries.map((entry) => ({
      path: entry.path?.startsWith(`${located.repo.localPath}/`)
        ? entry.path.slice(located.repo.localPath.length + 1)
        : entry.name,
      kind: listedFileKind(entry),
      size: entry.isDirectory ? undefined : entry.size,
    })),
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

type LocatedAttachment = Effect.Effect.Success<ReturnType<CodingWorkspace["attachmentPath"]>>;

const attachmentNotFound = (path: string) =>
  new CodingActionableError({
    code: "PATH_NOT_FOUND",
    path,
    message: "No attached file is at that path.",
    suggestedRecovery: "Use one of the attachment paths listed with the message.",
  });

const attachmentByteSize = Effect.fn("ai.attachmentByteSize")(function* (
  located: LocatedAttachment,
) {
  const result = yield* located.sandbox
    .executeCommand({ command: `stat -c %s -- ${shellQuote(located.absolute)}` })
    .pipe(environmentFailure("measure an attachment"));
  const size = Number.parseInt(result.stdout.trim(), 10);

  if (result.exitCode !== 0 || !Number.isSafeInteger(size)) {
    return yield* attachmentNotFound(located.relative);
  }

  return size;
});

const readMountedAttachment = Effect.fn("ai.readMountedAttachment")(function* (
  input: Tool.Parameters<typeof ReadFile>,
) {
  const workspace = yield* CodingWorkspace;

  const located = yield* workspace.attachmentPath({ path: input.path });
  const extension = attachmentExtension(located.relative);
  const nativeMediaType = ATTACHMENT_NATIVE_MEDIA_TYPES[extension];
  const textMediaType = ATTACHMENT_TEXT_MEDIA_TYPES[extension];

  if (nativeMediaType !== undefined) {
    return {
      path: located.relative,
      content: "",
      hash: hash(located.canonical),
      totalLines: 0,
      truncated: false,
      mediaType: nativeMediaType,
      bytes: yield* attachmentByteSize(located),
    };
  }
  if (textMediaType === undefined) {
    return yield* new CodingActionableError({
      code: "UNSUPPORTED_MEDIA",
      path: input.path,
      message: "That attached file isn't text, an image, or a PDF.",
      suggestedRecovery: "Inspect the file with a shell command instead.",
    });
  }

  const content = yield* located.sandbox.readFile({ path: located.absolute }).pipe(
    Effect.catchTag("VercelSandboxFileNotFoundError", () =>
      Effect.fail(attachmentNotFound(located.relative)),
    ),
    environmentFailure("read an attachment"),
  );

  return {
    ...readFileResult({
      path: located.relative,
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
  if (isAttachmentMountPath(input.path)) return yield* readMountedAttachment(input);

  const workspace = yield* CodingWorkspace;
  const { repositoryId } = input;

  if (repositoryId === undefined) {
    return yield* new CodingActionableError({
      code: "PATH_NOT_FOUND",
      path: input.path,
      message: "Reading a repository file needs the repository it belongs to.",
      suggestedRecovery:
        "List the repositories to get its ID, or read an attached file by its exact mounted path.",
    });
  }

  const file = yield* workspace.readFile({ repositoryId, path: input.path });

  return readFileResult({
    path: file.relative,
    content: file.content,
    hash: file.hash,
    startLine: input.startLine,
    endLine: input.endLine,
  });
});

export const SearchFilesLive = Effect.fn("ai.SearchFilesLive")(function* (
  input: Tool.Parameters<typeof SearchFiles>,
) {
  const workspace = yield* CodingWorkspace;
  const opened = yield* workspace.repository({ repositoryId: input.repositoryId });
  const path = yield* input.path === undefined
    ? Effect.succeed(".")
    : workspace
        .repositoryPath({ repositoryId: input.repositoryId, path: input.path })
        .pipe(Effect.map(({ relative }) => relative));
  const glob = input.glob === undefined ? "" : ` --glob ${shellQuote(input.glob)}`;
  const exclusions =
    input.includeIgnored === true
      ? " --no-ignore"
      : LISTING_PRUNED_DIRECTORIES.map(
          (directory) => ` --glob ${shellQuote(`!**/${directory}/**`)}`,
        ).join("");
  const matchFiles = [
    `rg --with-filename --line-number --no-heading --color never --max-columns ${SEARCH_LINE_CHAR_LIMIT} --max-columns-preview -- ${shellQuote(input.query)} "$@"`,
    "code=$?",
    'case "$code" in 0|1|141) exit 0 ;; *) exit "$code" ;; esac',
  ].join("\n");
  const ignoredFilesFilter = [
    "git check-ignore --stdin -z --verbose --non-matching |",
    "while IFS= read -r -d '' source && IFS= read -r -d '' line && IFS= read -r -d '' pattern && IFS= read -r -d '' file; do",
    '  [[ -z "$pattern" || "$pattern" == !* ]] && printf "%s\\0" "$file"',
    "done",
    `exit "\${PIPESTATUS[0]}"`,
  ].join("\n");
  const search = [
    `scope=${shellQuote(path)}`,
    '[ -e "$scope" ] || { printf "No such file or directory\\n" >&2; exit 2; }',
    '[ -r "$scope" ] || { printf "Permission denied\\n" >&2; exit 2; }',
    `rg --files --hidden -0${glob}${exclusions} -- "$scope" |`,
    `${input.includeIgnored === true ? "cat" : `bash -c ${shellQuote(ignoredFilesFilter)}`} |`,
    `xargs -0 -r bash -c ${shellQuote(matchFiles)} search-files |`,
    `head -n ${input.limit ?? 100} | head -c ${SEARCH_OUTPUT_CHAR_LIMIT + 1}`,
    `statuses=("\${PIPESTATUS[@]}")`,
    `for index in 0 1 2; do code=\${statuses[$index]}; case "$code" in 0|1|141) ;; *) exit "$code" ;; esac; done`,
  ].join("\n");
  const result = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: `bash -c ${shellQuote(search)}`,
  });
  if (result.exitCode > 1 && result.exitCode !== 141) {
    const code = searchPathErrorCode(result.output);
    const similarPaths =
      code === "PATH_NOT_FOUND"
        ? yield* suggestSimilarPaths({
            sandbox: opened.sandbox,
            localPath: opened.repo.localPath,
            relative: path,
          })
        : undefined;

    return yield* new CodingActionableError({
      code,
      path,
      message: "The search path couldn't be read.",
      similarPaths,
      suggestedRecovery: "List the nearest existing directory and correct the search path.",
    });
  }
  const matches = result.stdout
    .slice(0, SEARCH_OUTPUT_CHAR_LIMIT)
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const match = /^(.+?):(\d+):(.*)$/.exec(line);

      return match === null ? [] : [{ path: match[1], line: Number(match[2]), text: match[3] }];
    });

  return {
    matches,
    truncated:
      result.stdout.length > SEARCH_OUTPUT_CHAR_LIMIT ||
      matches.length >= (input.limit ?? 100) ||
      matches.some(({ text }) => text.includes("[... omitted end of long line]")),
  };
});

const searchPathErrorCode = (output: string) => {
  if (/not a directory/iu.test(output)) return "NOT_A_DIRECTORY" as const;
  if (/permission denied/iu.test(output)) return "PERMISSION_DENIED" as const;

  return "PATH_NOT_FOUND" as const;
};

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
    return yield* editPlanFailure(planned.left, { path: input.path, currentHash: current.hash });
  }

  return yield* workspace.writeFile({
    repositoryId: input.repositoryId,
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
