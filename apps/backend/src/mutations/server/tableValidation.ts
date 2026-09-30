import type { JSONContent } from "@tiptap/core";
import { tableLimitIssues } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect } from "effect";

export const rejectInvalidTables = (content: JSONContent) =>
  Array.match(tableLimitIssues(content), {
    onEmpty: () => Effect.void,
    onNonEmpty: (issues) =>
      Effect.fail(
        new InvalidArgumentException({
          argumentName: "content",
          message: Array.join(issues, ". "),
        }),
      ),
  });
