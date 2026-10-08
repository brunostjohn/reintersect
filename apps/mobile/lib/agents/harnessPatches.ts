import type { HarnessToolSource } from "./types";
import { harnessToolName } from "@reintersect/database/agentTranscript";
import { Array, Option, Predicate, pipe, Schema } from "effect";

export type FileChangeStatus = "created" | "modified" | "deleted" | "renamed";

export interface FileChange {
  readonly path: string;
  readonly status: FileChangeStatus;
  readonly patch: string;
  readonly binary: boolean;
  readonly additions: number;
  readonly deletions: number;
}

const Hunk = Schema.Struct({
  oldStart: Schema.Number,
  oldLines: Schema.Number,
  newStart: Schema.Number,
  newLines: Schema.Number,
  lines: Schema.Array(Schema.String),
});

const PatchedOutput = Schema.Struct({
  type: Schema.optional(Schema.String),
  filePath: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  structuredPatch: Schema.optional(Schema.Array(Hunk)),
});

const FileInput = Schema.Struct({
  file_path: Schema.optional(Schema.String),
  notebook_path: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  old_string: Schema.optional(Schema.String),
  new_string: Schema.optional(Schema.String),
  new_source: Schema.optional(Schema.String),
});

const PreviewChanges = Schema.Struct({
  changes: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      status: Schema.Literal("created", "modified", "deleted", "renamed"),
      additions: Schema.Number,
      deletions: Schema.Number,
    }),
  ),
});

const PATCH_FILE = /^\*\*\* (Add|Update|Delete) File: (.+)$/u;

const PATCH_STATUS: Readonly<Record<string, FileChangeStatus>> = {
  Add: "created",
  Update: "modified",
  Delete: "deleted",
};

const contentLines = (text: string) => (text === "" ? [] : text.replace(/\n$/u, "").split("\n"));

interface ChangeOptions {
  readonly path: string;
  readonly status: FileChangeStatus;
  readonly lines: readonly string[];
}

const changeOf = ({ path, status, lines }: ChangeOptions): FileChange => ({
  path,
  status,
  patch: Array.join(lines, "\n"),
  binary: false,
  additions: Array.filter(lines, (line) => line.startsWith("+")).length,
  deletions: Array.filter(lines, (line) => line.startsWith("-")).length,
});

const hunkLines = (hunks: readonly (typeof Hunk.Type)[]) =>
  Array.flatMap(hunks, ({ oldStart, oldLines, newStart, newLines, lines }) => [
    `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`,
    ...lines,
  ]);

const replacementLines = (before: string, after: string) => [
  ...Array.map(contentLines(before), (line) => `-${line}`),
  ...Array.map(contentLines(after), (line) => `+${line}`),
];

const outputChange = (path: string, output: typeof PatchedOutput.Type) => {
  const filePath = output.filePath ?? path;

  if (output.type === "create" && output.content !== undefined) {
    return Option.some(
      changeOf({
        path: filePath,
        status: "created",
        lines: Array.map(contentLines(output.content), (line) => `+${line}`),
      }),
    );
  }

  return pipe(
    Option.fromNullable(output.structuredPatch),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.map((hunks) =>
      changeOf({ path: filePath, status: "modified", lines: hunkLines(hunks) }),
    ),
  );
};

const inputChange = (name: string, input: typeof FileInput.Type) => {
  const path = input.file_path ?? input.notebook_path ?? "";

  if (name === "write" && input.content !== undefined) {
    return Option.some(
      changeOf({ path, status: "created", lines: replacementLines("", input.content) }),
    );
  }
  if (input.old_string !== undefined && input.new_string !== undefined) {
    return Option.some(
      changeOf({
        path,
        status: "modified",
        lines: replacementLines(input.old_string, input.new_string),
      }),
    );
  }

  return Option.map(Option.fromNullable(input.new_source), (source) =>
    changeOf({ path, status: "modified", lines: replacementLines("", source) }),
  );
};

export const applyPatchChanges = (patch: string) =>
  Array.map(
    Array.reduce(contentLines(patch), Array.empty<ChangeOptions>(), (changes, line) => {
      const header = PATCH_FILE.exec(line);

      if (header !== null) {
        const status = PATCH_STATUS[header[1] ?? ""] ?? "modified";

        return [...changes, { path: header[2] ?? "", status, lines: [] }];
      }

      return Option.match(Array.last(changes), {
        onNone: () => changes,
        onSome: (current) =>
          line.startsWith("***")
            ? changes
            : [...Array.dropRight(changes, 1), { ...current, lines: [...current.lines, line] }],
      });
    }),
    changeOf,
  );

const singleChange = (part: HarnessToolSource, name: string) => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(FileInput)(part.input));
  const path = input?.file_path ?? input?.notebook_path ?? "";

  return pipe(
    Schema.decodeUnknownOption(PatchedOutput)(part.output),
    Option.flatMap((output) => outputChange(path, output)),
    Option.orElse(() =>
      Option.flatMap(Option.fromNullable(input), (fields) => inputChange(name, fields)),
    ),
  );
};

export const harnessFileChanges = (part: HarnessToolSource) => {
  if (part.state !== "output-available") return [];

  const name = Option.getOrElse(harnessToolName(part), () => "");
  const preview = Schema.decodeUnknownOption(PreviewChanges)(part.output);

  if (Option.isSome(preview)) {
    return Array.map(preview.value.changes, (change) => ({ ...change, patch: "", binary: false }));
  }
  if (name === "apply_patch" && Predicate.isString(part.input)) {
    return applyPatchChanges(part.input);
  }

  return Option.toArray(singleChange(part, name));
};
