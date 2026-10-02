import type { HarnessChainToolName } from "#agentTranscript/harnessTools";
import type {
  TranscriptDiffStats,
  TranscriptPreviewDecoder,
  TranscriptToolPayload,
  TranscriptToolPayloadSource,
} from "#agentTranscript/types";
import { Array, Option, pipe, Schema } from "effect";
import { parseCodexPatch } from "#agentTranscript/codexPatch";
import {
  contentLines,
  replacementStats,
  StructuredPatchHunk,
  structuredPatchStats,
} from "#agentTranscript/diffStats";
import { OptionalText, slimPayload, truncatePreviewText } from "#agentTranscript/previewFields";

interface FileChangeOptions extends TranscriptDiffStats {
  path: string;
  status: "created" | "modified";
}

const PATCH_FILE_PREVIEW_LIMIT = 12;

const PATCH_EXIT_CODE = /^Exit code: (\d+)/u;

const NO_LINES: TranscriptDiffStats = { additions: 0, deletions: 0 };

const FileEditInput = Schema.Struct({
  file_path: OptionalText,
  notebook_path: OptionalText,
  edit_mode: OptionalText,
});

const FileEditOutput = Schema.Struct({ type: OptionalText, filePath: OptionalText });

const WriteInput = Schema.Struct({
  file_path: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
});

const WriteOutput = Schema.Struct({
  type: Schema.optional(Schema.String),
  filePath: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  structuredPatch: Schema.optional(Schema.Array(StructuredPatchHunk)),
});

const EditInput = Schema.Struct({ file_path: Schema.optional(Schema.String) });

const Replacement = Schema.Struct({ old_string: Schema.String, new_string: Schema.String });

const EditOutput = Schema.Struct({
  filePath: Schema.optional(Schema.String),
  structuredPatch: Schema.Array(StructuredPatchHunk),
});

const NotebookEditInput = Schema.Struct({
  notebook_path: Schema.String,
  new_source: Schema.optional(Schema.String),
  edit_mode: Schema.optional(Schema.Literal("replace", "insert", "delete")),
});

const FileChangeFields = Schema.Struct({ event: OptionalText, path: OptionalText });

const fileChange = ({ path, ...change }: FileChangeOptions) => ({
  path: truncatePreviewText(path),
  ...change,
});

const writeChange = ({ input, output }: TranscriptToolPayloadSource) => {
  const written = Option.getOrElse(
    Schema.decodeUnknownOption(WriteInput)(input),
    (): typeof WriteInput.Type => ({}),
  );

  return Option.map(Schema.decodeUnknownOption(WriteOutput)(output), (result) => {
    const path = result.filePath ?? written.file_path ?? "";

    return result.type === "create"
      ? fileChange({
          path,
          status: "created",
          additions: contentLines(result.content ?? written.content ?? "").length,
          deletions: 0,
        })
      : fileChange({
          path,
          status: "modified",
          ...structuredPatchStats(result.structuredPatch ?? []),
        });
  });
};

const editChange = ({ input, output }: TranscriptToolPayloadSource) => {
  const path = Option.match(Schema.decodeUnknownOption(EditInput)(input), {
    onNone: () => "",
    onSome: ({ file_path }) => file_path ?? "",
  });

  return pipe(
    Schema.decodeUnknownOption(EditOutput)(output),
    Option.filter(({ structuredPatch }) => structuredPatch.length > 0),
    Option.map(({ filePath, structuredPatch }) =>
      fileChange({
        path: filePath ?? path,
        status: "modified",
        ...structuredPatchStats(structuredPatch),
      }),
    ),
    Option.orElse(() =>
      Option.map(Schema.decodeUnknownOption(Replacement)(input), ({ old_string, new_string }) =>
        fileChange({ path, status: "modified", ...replacementStats(old_string, new_string) }),
      ),
    ),
  );
};

const notebookChange = ({ input }: TranscriptToolPayloadSource) =>
  Option.map(
    Schema.decodeUnknownOption(NotebookEditInput)(input),
    ({ notebook_path, new_source, edit_mode }) =>
      fileChange({
        path: notebook_path,
        status: "modified",
        ...(edit_mode === "insert" && new_source !== undefined
          ? replacementStats("", new_source)
          : NO_LINES),
      }),
  );

const fileEditPayload =
  (changeOf: (source: TranscriptToolPayloadSource) => Option.Option<FileChangeOptions>) =>
  (source: TranscriptToolPayloadSource) =>
    slimPayload(Schema.decodeUnknownOption(FileEditInput), (output) =>
      Option.some({
        ...Option.getOrElse(Schema.decodeUnknownOption(FileEditOutput)(output), () => ({})),
        ...Option.match(changeOf(source), {
          onNone: () => ({}),
          onSome: (change) => ({ changes: [change] }),
        }),
      }),
    )(source);

const patchInput: TranscriptPreviewDecoder = (input) =>
  Option.map(Schema.decodeUnknownOption(Schema.String)(input), (envelope) => {
    const files = parseCodexPatch(envelope);

    return {
      files: Array.map(
        Array.take(files, PATCH_FILE_PREVIEW_LIMIT),
        ({ path, movePath, ...file }) => ({
          ...file,
          path: truncatePreviewText(path),
          ...(movePath === undefined ? {} : { movePath: truncatePreviewText(movePath) }),
        }),
      ),
      ...(files.length > PATCH_FILE_PREVIEW_LIMIT ? { filesTruncated: true } : {}),
    };
  });

const patchOutput: TranscriptPreviewDecoder = (output) =>
  pipe(
    Schema.decodeUnknownOption(Schema.String)(output),
    Option.flatMapNullable((text) => PATCH_EXIT_CODE.exec(text)?.[1]),
    Option.map((exitCode) => ({ exitCode: Number(exitCode) })),
  );

export const HARNESS_FILE_PAYLOADS = {
  write: fileEditPayload(writeChange),
  edit: fileEditPayload(editChange),
  NotebookEdit: fileEditPayload(notebookChange),
  apply_patch: slimPayload(patchInput, patchOutput),
  fileChange: slimPayload(
    Schema.decodeUnknownOption(FileChangeFields),
    Schema.decodeUnknownOption(FileChangeFields),
  ),
} satisfies Partial<
  Record<
    HarnessChainToolName | "fileChange",
    (source: TranscriptToolPayloadSource) => TranscriptToolPayload
  >
>;
