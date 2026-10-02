import type { CodexFileChangeEvent } from "@reintersect/database/agentTranscript";
import type { CodingToolName, FileChangeStatus } from "$lib/components/agents/parts/codingActivity";
import type { FileChangeEntry } from "$lib/components/agents/parts/codingFileChanges";
import type { HarnessToolPart } from "./types";
import { codexFileChangeOf, codexPatchSections } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema, Struct } from "effect";
import { harnessFileChangePart } from "./harnessCodingPart";
import { codexFileChange, codexSectionChange, pathOnlyChange } from "./harnessPatch";

interface PatchExit {
  readonly exitCode: number;
  readonly errorText?: string;
}

const PatchPreviewInput = Schema.Struct({
  files: Schema.Array(
    Schema.Struct({
      operation: Schema.Literal("Add", "Delete", "Update"),
      path: Schema.String,
      movePath: Schema.optional(Schema.String),
      additions: Schema.Number,
      deletions: Schema.Number,
    }),
  ),
});

const PatchPreviewOutput = Schema.Struct({ exitCode: Schema.Number });

const PATCH_EXIT_CODE = /^Exit code: (\d+)/u;

const FILE_CHANGE_STATUSES = {
  create: "created",
  modify: "modified",
  delete: "deleted",
} as const satisfies Record<CodexFileChangeEvent, FileChangeStatus>;

const FILE_CHANGE_TOOLS = {
  create: "CreateFile",
  modify: "EditFile",
  delete: "DeleteFile",
} as const satisfies Record<CodexFileChangeEvent, CodingToolName>;

const patchToolName = (changes: ReadonlyArray<FileChangeEntry>) => {
  if (changes.length === 0) return "EditFile";
  if (Array.every(changes, ({ status }) => status === "created")) return "CreateFile";
  if (Array.every(changes, ({ status }) => status === "deleted")) return "DeleteFile";

  return "EditFile";
};

const patchChanges = (input: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.String)(input),
    Option.map(
      (envelope): ReadonlyArray<FileChangeEntry> =>
        Array.map(codexPatchSections(envelope), codexSectionChange),
    ),
    Option.orElse(() =>
      Option.map(
        Schema.decodeUnknownOption(PatchPreviewInput)(input),
        ({ files }): ReadonlyArray<FileChangeEntry> => Array.map(files, codexFileChange),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<FileChangeEntry> => []),
  );

const rawPatchExit = (output: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.String)(output),
    Option.flatMap((text) =>
      Option.map(
        Option.fromNullable(PATCH_EXIT_CODE.exec(text)?.[1]),
        (code): PatchExit => ({ exitCode: Number(code), errorText: text }),
      ),
    ),
  );

const previewPatchExit = (output: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(PatchPreviewOutput)(output),
    ({ exitCode }): PatchExit => ({ exitCode }),
  );

const failedPatchExit = (part: HarnessToolPart) =>
  pipe(
    Option.liftPredicate(part, ({ state }) => state === "output-available"),
    Option.flatMap(({ output }) =>
      Option.orElse(rawPatchExit(output), () => previewPatchExit(output)),
    ),
    Option.filter(({ exitCode }) => exitCode !== 0),
  );

export const applyPatchPart = (part: HarnessToolPart) => {
  const changes = patchChanges(part.input);
  const [first] = changes;
  const settled = Option.match(failedPatchExit(part), {
    onNone: () => part,
    onSome: ({ errorText }): HarnessToolPart => ({
      ...Struct.omit(part, "errorText"),
      state: "output-error",
      ...(errorText === undefined ? {} : { errorText }),
    }),
  });

  if (settled.state === "output-available" && changes.length === 0) return Option.none();

  return Option.some(
    harnessFileChangePart({
      part: settled,
      tool: patchToolName(changes),
      input: changes.length === 1 && first ? { path: first.path } : undefined,
      changes,
    }),
  );
};

export const fileChangePart = (part: HarnessToolPart) =>
  Option.map(codexFileChangeOf(part.input), ({ event, path }) =>
    harnessFileChangePart({
      part,
      tool: FILE_CHANGE_TOOLS[event],
      input: { path },
      changes: [pathOnlyChange({ path, status: FILE_CHANGE_STATUSES[event] })],
    }),
  );
