import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { ListFilesLive, SearchFilesLive } from "./fileHandlers";

const callerLayer = Layer.mergeAll(
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

const fixture = Effect.acquireRelease(
  Effect.sync(() => {
    const directory = mkdtempSync(join(tmpdir(), "coding-search-test-"));
    execFileSync("git", ["init", "--quiet", directory]);
    mkdirSync(join(directory, "node_modules"));
    mkdirSync(join(directory, "generated"));
    mkdirSync(join(directory, "src"));
    writeFileSync(
      join(directory, ".gitignore"),
      "node_modules/\ngenerated/*\n!generated/keep.ts\n",
    );
    writeFileSync(join(directory, "AGENTS.md"), "needle\n");
    writeFileSync(join(directory, "src", "visible.ts"), "needle\n");
    writeFileSync(join(directory, "src", ".gitignore"), "nested.ts\n");
    writeFileSync(join(directory, "src", "nested.ts"), "needle\n");
    writeFileSync(join(directory, "generated", "ignored.ts"), "needle\n");
    writeFileSync(join(directory, "generated", "keep.ts"), "needle\n");
    writeFileSync(
      join(directory, "node_modules", "huge.js.map"),
      `needle ${"x".repeat(1_200_000)}\n`,
    );

    return directory;
  }),
  (directory) => Effect.sync(() => rmSync(directory, { recursive: true, force: true })),
);

const workspaceLayer = (directory: string) =>
  Layer.succeed(CodingWorkspace, {
    filePath: ({ path }: { path: string }) =>
      Effect.succeed({
        root: directory,
        relative: path,
        absolute: join(directory, path),
        sandbox: {
          executeCommand: ({ command }: { command: string }) =>
            Effect.sync(() => {
              const result = spawnSync("bash", ["-c", command], {
                cwd: directory,
                encoding: "utf8",
              });

              return {
                exitCode: result.status ?? 2,
                stdout: result.stdout,
                output: result.stdout + result.stderr,
              };
            }),
        },
      }),
  } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));

describe("SearchFilesLive", () => {
  it.scoped("keeps Git ignores for absolute paths with explicit globs", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        path: join(directory, "generated"),
        query: "needle",
        glob: "*",
      }).pipe(Effect.provide(workspaceLayer(directory)));
      expect(result.matches.map(({ path }) => path)).toEqual([
        join(directory, "generated/keep.ts"),
      ]);
    }),
  );
  it.scoped("searches a non-Git workspace without a repository id", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      rmSync(join(directory, ".git"), { recursive: true });
      const plain = join(directory, "standalone");
      mkdirSync(plain);
      writeFileSync(join(plain, "notes.txt"), "needle\n");
      const result = yield* SearchFilesLive({ path: ".", query: "needle" }).pipe(
        Effect.provide(workspaceLayer(plain)),
      );
      expect(result.matches.map(({ path }) => path)).toEqual(["./notes.txt"]);
    }),
  );
  it.scoped("keeps ignores and negations when an ignored path is requested explicitly", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        path: "generated",
        glob: "*",
      }).pipe(Effect.provide(workspaceLayer(directory)));
      const ignoredFile = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        path: "generated/ignored.ts",
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(result.matches.map(({ path }) => path)).toEqual(["generated/keep.ts"]);
      expect(ignoredFile.matches).toEqual([]);
    }),
  );

  it.scoped("preserves ripgrep brace and negative glob semantics", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const braces = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        glob: "*.{ts,tsx}",
      }).pipe(Effect.provide(workspaceLayer(directory)));
      const negative = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        glob: "!*.ts",
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(braces.matches.map(({ path }) => path).sort()).toEqual([
        "./generated/keep.ts",
        "./src/visible.ts",
      ]);
      expect(negative.matches.map(({ path }) => path)).toEqual(["./AGENTS.md"]);
    }),
  );
  it.scoped("honors root and nested ignores and negations even with an explicit wildcard", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        glob: "*",
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(result.matches.map(({ path }) => path).sort()).toEqual([
        "./AGENTS.md",
        "./generated/keep.ts",
        "./src/visible.ts",
      ]);
      expect(result.truncated).toBe(false);
    }),
  );

  it.scoped("allows an explicit ignored dependency search and bounds source-map lines", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        repositoryId: "repo",
        path: "node_modules",
        query: "needle",
        glob: "*.map",
        includeIgnored: true,
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(result.matches).toHaveLength(1);
      expect(result.matches[0]?.path).toBe("node_modules/huge.js.map");
      expect(result.matches[0]?.text.length).toBeLessThan(1000);
      expect(result.truncated).toBe(true);
    }),
  );

  it.scoped("bounds aggregate output and reports truncation", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      writeFileSync(join(directory, "many.ts"), `needle ${"x".repeat(450)}\n`.repeat(200));
      const result = yield* SearchFilesLive({
        repositoryId: "repo",
        query: "needle",
        limit: 200,
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(JSON.stringify(result).length).toBeLessThan(40_000);
      expect(result.truncated).toBe(true);
    }),
  );
});

describe("ListFilesLive", () => {
  it.scoped("preserves absolute entry paths outside a repository", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: "/tmp/results",
            absolute: "/tmp/results",
            root: "/vercel/sandbox",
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

      expect(result.entries[0]?.path).toBe("/tmp/results/nested/output.pdf");
    }),
  );

  it.scoped("requires an explicit override before disabling ignores and dependency pruning", () =>
    Effect.gen(function* () {
      const calls: Array<{ respectGitIgnore: boolean; prune: readonly string[] }> = [];
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: ".",
            absolute: "/repo",
            root: "/repo",
            sandbox: {
              listFiles: (options: (typeof calls)[number]) =>
                Effect.sync(() => {
                  calls.push(options);
                  return { entries: [], truncated: false };
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));

      yield* ListFilesLive({ repositoryId: "repo" }).pipe(Effect.provide(layer));
      yield* ListFilesLive({ repositoryId: "repo", includeIgnored: true }).pipe(
        Effect.provide(layer),
      );
      expect(calls[0]?.respectGitIgnore).toBe(true);
      expect(calls[0]?.prune).toContain("node_modules");
      expect(calls[1]?.respectGitIgnore).toBe(false);
      expect(calls[1]?.prune).toEqual([]);
    }),
  );
});
