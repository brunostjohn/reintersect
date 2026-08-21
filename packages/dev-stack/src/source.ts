import type { StackRuntime } from "#types";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { readCommand } from "#process";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

const sourceHash = Effect.fn("devStack.sourceHash")(function* (
  runtime: StackRuntime,
  paths: ReadonlyArray<string>,
) {
  const [index, workingTree] = yield* Effect.all([
    readCommand({
      command: "git",
      args: ["ls-files", "-s", "--others", "--exclude-standard", "--", ...paths],
      cwd: runtime.cwd,
    }),
    readCommand({
      command: "git",
      args: ["diff", "--no-ext-diff", "HEAD", "--", ...paths],
      cwd: runtime.cwd,
    }),
  ]);

  return hash(`${index}\n${workingTree}`);
});

export const currentDatabaseHash = Effect.fn("devStack.currentDatabaseHash")(
  (runtime: StackRuntime) =>
    sourceHash(runtime, [
      "packages/database/package.json",
      "packages/database/prisma",
      "packages/database/prisma.config.ts",
    ]),
);

export const currentStackSource = Effect.fn("devStack.currentStackSource")(function* (
  runtime: StackRuntime,
) {
  const [head, workspaceHash, databaseHash] = yield* Effect.all([
    readCommand({ command: "git", args: ["rev-parse", "HEAD"], cwd: runtime.cwd }),
    sourceHash(runtime, [
      ":(glob)**/package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "turbo.json",
    ]),
    currentDatabaseHash(runtime),
  ]);

  return { databaseHash, head, workspaceHash };
});
