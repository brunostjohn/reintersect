import type { CodingToolName } from "$lib/components/agents/parts/codingActivity";
import type { FileChange, FileChangeEntry } from "$lib/components/agents/parts/codingFileChanges";
import type { HarnessToolPart } from "./types";
import { contentLines, StructuredPatchHunk } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";
import { harnessCodingPart, harnessFileChangePart, isItemPreview } from "./harnessCodingPart";
import {
  createdFileChange,
  pathOnlyChange,
  previewChange,
  replacementChange,
  structuredPatchChange,
} from "./harnessPatch";

interface FileEditPartOptions {
  readonly part: HarnessToolPart;
  readonly input: Readonly<Record<string, unknown>> | undefined;
  readonly rawChange: () => Option.Option<FileChange>;
}

const FilePathInput = Schema.Struct({ file_path: Schema.String });

const ImagePathInput = Schema.Struct({ path: Schema.String });

const PatternInput = Schema.Struct({
  pattern: Schema.String,
  path: Schema.optional(Schema.String),
});

const WriteInput = Schema.Struct({ content: Schema.String });

const EditInput = Schema.Struct({ old_string: Schema.String, new_string: Schema.String });

const WriteOutput = Schema.Struct({
  type: Schema.optional(Schema.String),
  filePath: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  structuredPatch: Schema.optional(Schema.Array(StructuredPatchHunk)),
});

const EditOutput = Schema.Struct({
  filePath: Schema.optional(Schema.String),
  structuredPatch: Schema.Array(StructuredPatchHunk),
});

const NotebookEditInput = Schema.Struct({
  notebook_path: Schema.String,
  new_source: Schema.optional(Schema.String),
  edit_mode: Schema.optional(Schema.Literal("replace", "insert", "delete")),
});

const PreviewChanges = Schema.Struct({
  changes: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      status: Schema.Literal("created", "modified"),
      additions: Schema.Number,
      deletions: Schema.Number,
    }),
  ),
});

const inputPath = (part: HarnessToolPart) =>
  pipe(
    Schema.decodeUnknownOption(FilePathInput)(part.input),
    Option.map(({ file_path }) => file_path),
    Option.orElse(() =>
      Option.map(Schema.decodeUnknownOption(ImagePathInput)(part.input), ({ path }) => path),
    ),
    Option.getOrUndefined,
  );

const pathInput = (path: string | undefined) => (path === undefined ? undefined : { path });

const settledOutput = (part: HarnessToolPart) =>
  part.state === "output-available" ? part.output : undefined;

export const readFilePart = (part: HarnessToolPart) =>
  harnessCodingPart({
    part,
    tool: "ReadFile",
    input: pathInput(inputPath(part)),
    output: settledOutput(part),
  });

export const searchFilesPart = (part: HarnessToolPart) =>
  harnessCodingPart({
    part,
    tool: "SearchFiles",
    input: Option.getOrUndefined(Schema.decodeUnknownOption(PatternInput)(part.input)),
    output: settledOutput(part),
  });

const previewChanges = (output: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(PreviewChanges)(output),
    ({ changes }): ReadonlyArray<FileChangeEntry> => Array.map(changes, previewChange),
  );

const fileEditPart = (tool: CodingToolName, { part, input, rawChange }: FileEditPartOptions) => {
  if (part.state !== "output-available") {
    return Option.some(harnessFileChangePart({ part, tool, input, changes: undefined }));
  }

  const changes = isItemPreview(part)
    ? previewChanges(part.output)
    : Option.map(rawChange(), (change): ReadonlyArray<FileChangeEntry> => [change]);

  return Option.map(changes, (settled) =>
    harnessFileChangePart({ part, tool, input, changes: settled }),
  );
};

const writtenContent = (part: HarnessToolPart, output: typeof WriteOutput.Type) =>
  output.content ??
  Option.match(Schema.decodeUnknownOption(WriteInput)(part.input), {
    onNone: () => "",
    onSome: ({ content }) => content,
  });

const writeChange = (part: HarnessToolPart, path: string) =>
  Option.map(Schema.decodeUnknownOption(WriteOutput)(part.output), (output) => {
    const filePath = output.filePath ?? path;

    if (output.type === "create") {
      return createdFileChange({
        path: filePath,
        lines: contentLines(writtenContent(part, output)),
      });
    }

    return structuredPatchChange({
      path: filePath,
      status: "modified",
      hunks: output.structuredPatch ?? [],
    });
  });

export const writeFilePart = (part: HarnessToolPart) => {
  const path = inputPath(part);

  return fileEditPart("WriteFile", {
    part,
    input: pathInput(path),
    rawChange: () => writeChange(part, path ?? ""),
  });
};

const editChange = (part: HarnessToolPart, path: string) =>
  pipe(
    Schema.decodeUnknownOption(EditOutput)(part.output),
    Option.filter(({ structuredPatch }) => structuredPatch.length > 0),
    Option.map(({ filePath, structuredPatch }) =>
      structuredPatchChange({ path: filePath ?? path, status: "modified", hunks: structuredPatch }),
    ),
    Option.orElse(() =>
      Option.map(Schema.decodeUnknownOption(EditInput)(part.input), (input) =>
        replacementChange({
          path,
          status: "modified",
          before: input.old_string,
          after: input.new_string,
        }),
      ),
    ),
  );

export const editFilePart = (part: HarnessToolPart) => {
  const path = inputPath(part);

  return fileEditPart("EditFile", {
    part,
    input: pathInput(path),
    rawChange: () => editChange(part, path ?? ""),
  });
};

const notebookChange = ({ notebook_path, new_source, edit_mode }: typeof NotebookEditInput.Type) =>
  edit_mode === "insert" && new_source !== undefined
    ? replacementChange({ path: notebook_path, status: "modified", before: "", after: new_source })
    : pathOnlyChange({ path: notebook_path, status: "modified" });

export const notebookEditPart = (part: HarnessToolPart) => {
  const input = Schema.decodeUnknownOption(NotebookEditInput)(part.input);

  return fileEditPart("EditFile", {
    part,
    input: pathInput(Option.getOrUndefined(input)?.notebook_path),
    rawChange: () => Option.map(input, notebookChange),
  });
};
