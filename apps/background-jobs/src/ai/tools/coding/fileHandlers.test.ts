import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { ListFilesLive, ReadFileLive } from "./fileHandlers";

const callerLayer = Layer.mergeAll(
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

describe("ListFilesLive", () => {
  it.scoped("returns a display directory with entries relative to it", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: "src",
            absolute: "/reintersect/sandbox/repositories/acme-widget/src",
            display: "/reintersect/sandbox/repositories/acme-widget/src",
            root: "/reintersect/sandbox/repositories/acme-widget",
            sandbox: {
              listFiles: () =>
                Effect.succeed({
                  entries: [
                    {
                      path: "/reintersect/sandbox/repositories/acme-widget/src/nested/index.ts",
                      name: "index.ts",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 123,
                    },
                    {
                      path: "/reintersect/sandbox/repositories/acme-widget/README.md",
                      name: "README.md",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 12,
                    },
                  ],
                  truncated: false,
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ListFilesLive({ path: "src" }).pipe(Effect.provide(layer));

      expect(result.path).toBe("/reintersect/sandbox/repositories/acme-widget/src");
      expect(result.entries.map(({ path }) => path)).toEqual([
        "nested/index.ts",
        "/reintersect/sandbox/repositories/acme-widget/README.md",
      ]);
    }),
  );

  it.scoped("relativizes entries of a directory outside the sandbox workspace", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: "/tmp/results",
            absolute: "/tmp/results",
            display: "/tmp/results",
            root: "/reintersect/sandbox",
            sandbox: {
              listFiles: () =>
                Effect.succeed({
                  entries: [
                    {
                      path: "/tmp/results/nested/output.pdf",
                      name: "output.pdf",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 123,
                    },
                  ],
                  truncated: false,
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ListFilesLive({ path: "/tmp/results" }).pipe(Effect.provide(layer));

      expect(result.entries[0]?.path).toBe("nested/output.pdf");
    }),
  );

  it.scoped("requires an explicit override before disabling ignores and dependency pruning", () =>
    Effect.gen(function* () {
      const calls: Array<{ respectGitIgnore: boolean; prune: readonly string[] }> = [];
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: ".",
            absolute: "/reintersect/sandbox",
            display: "/reintersect/sandbox",
            root: "/reintersect/sandbox",
            sandbox: {
              listFiles: (options: (typeof calls)[number]) =>
                Effect.sync(() => {
                  calls.push(options);
                  return { entries: [], truncated: false };
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));

      yield* ListFilesLive({}).pipe(Effect.provide(layer));
      yield* ListFilesLive({ includeIgnored: true }).pipe(Effect.provide(layer));
      expect(calls[0]?.respectGitIgnore).toBe(true);
      expect(calls[0]?.prune).toContain("node_modules");
      expect(calls[1]?.respectGitIgnore).toBe(false);
      expect(calls[1]?.prune).toEqual([]);
    }),
  );
});

describe("ReadFileLive", () => {
  it.scoped("returns the display path of the file it read", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        readFile: () =>
          Effect.succeed({
            content: "const a = 1;\n",
            display: "/reintersect/sandbox/repositories/acme-widget/src/index.ts",
            hash: "hash-1",
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ReadFileLive({ path: "src/index.ts" }).pipe(Effect.provide(layer));

      expect(result.path).toBe("/reintersect/sandbox/repositories/acme-widget/src/index.ts");
      expect(result.hash).toBe("hash-1");
    }),
  );
});
