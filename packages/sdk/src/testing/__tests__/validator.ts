import type { TreeValidator } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockTreeIssues } from "#components/__tests__/blockValidator";

await Effect.runPromise(blockTreeIssues({}));

export const blockValidator: TreeValidator = (tree) =>
  Effect.map(blockTreeIssues(tree), (issues) =>
    issues === "valid" ? [] : [JSON.stringify(issues)],
  );
