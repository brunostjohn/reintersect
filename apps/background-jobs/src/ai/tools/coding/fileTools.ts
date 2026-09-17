import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { CodingToolDependencies, CodingToolFailure } from "./common";
import { FileMutationResult, SandboxPath } from "./schemas";

const EditOperation = Schema.Struct({
  oldText: Schema.String.pipe(
    Schema.minLength(1),
    Schema.annotations({
      description: "Exact text to replace. It must occur exactly once in the file as last read.",
    }),
  ),
  newText: Schema.String.pipe(
    Schema.annotations({ description: "Replacement text; may be empty to delete oldText." }),
  ),
}).annotations({ description: "One exact replacement against the file as it was read." });

export const EditFile = Tool.make("EditFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    path: SandboxPath,
    edits: Schema.Array(EditOperation).pipe(
      Schema.minItems(1),
      Schema.maxItems(50),
      Schema.annotations({
        description:
          "Replacements applied together against the file as it was read. Every oldText must be unique in that content and targets must not overlap; the whole call fails before writing when any edit is invalid.",
      }),
    ),
    expectedHash: Schema.String.pipe(
      Schema.annotations({
        description:
          "Hash returned by ReadFile for this file; the edit is rejected when the file changed since.",
      }),
    ),
  },
  description:
    "Atomically apply one or more exact replacements to an existing text file in a single write. Supply the hash returned by ReadFile to reject stale edits; all edits are matched against that same content, so sequential edits to one file need only one read. Returns one combined inline diff with line counts.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Edit file")
  .annotate(InvocationStatus, { invoking: "Editing a file", invoked: "Edited a file" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const CreateFile = Tool.make("CreateFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    path: SandboxPath,
    content: Schema.String.pipe(Schema.annotations({ description: "Complete file content." })),
  },
  description: "Create a new sandbox file and return its complete inline diff and line counts.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Create file")
  .annotate(InvocationStatus, { invoking: "Creating a file", invoked: "Created a file" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const DeleteFile = Tool.make("DeleteFile", {
  dependencies: CodingToolDependencies,
  parameters: {
    path: SandboxPath,
    expectedHash: Schema.String.pipe(
      Schema.annotations({
        description:
          "Hash returned by ReadFile for this file; the delete is rejected when the file changed since.",
      }),
    ),
  },
  description:
    "Delete an existing sandbox file after verifying its current hash and return the deletion diff.",
  success: FileMutationResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Delete file")
  .annotate(InvocationStatus, { invoking: "Deleting a file", invoked: "Deleted a file" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);
