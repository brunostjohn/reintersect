import { Tool } from "@effect/ai";
import { Schema } from "effect";
import { CodingToolDependencies, CodingToolFailure, OptionalRepositoryInput } from "./common";
import { FileMutationResult, RepositoryPath } from "./schemas";

const EditOperation = Schema.Struct({
  oldText: Schema.String.pipe(
    Schema.minLength(1),
    Schema.annotations({
      description: "Exact text to replace. It must occur exactly once in the file as last read.",
    }),
  ),
  newText: Schema.String,
});

export const EditFile = Tool.make("EditFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...OptionalRepositoryInput,
    path: RepositoryPath,
    edits: Schema.Array(EditOperation).pipe(
      Schema.minItems(1),
      Schema.maxItems(50),
      Schema.annotations({
        description:
          "Replacements applied together against the file as it was read. Every oldText must be unique in that content and targets must not overlap; the whole call fails before writing when any edit is invalid.",
      }),
    ),
    expectedHash: Schema.String,
  },
  description:
    "Atomically apply one or more exact replacements to an existing text file in a single write. Supply the hash returned by ReadFile to reject stale edits; all edits are matched against that same content, so sequential edits to one file need only one read. Returns one combined inline diff with line counts.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Edit file")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const CreateFile = Tool.make("CreateFile", {
  dependencies: CodingToolDependencies,
  parameters: { ...OptionalRepositoryInput, path: RepositoryPath, content: Schema.String },
  description:
    "Create a new sandbox file and return its complete inline diff and line counts. No repository is required.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Create file")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const DeleteFile = Tool.make("DeleteFile", {
  dependencies: CodingToolDependencies,
  parameters: { ...OptionalRepositoryInput, path: RepositoryPath, expectedHash: Schema.String },
  description:
    "Delete an existing sandbox file after verifying its current hash and return the deletion diff. No repository is required.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Delete file")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);
