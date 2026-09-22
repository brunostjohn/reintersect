import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { SearchFilesLive } from "./searchHandlers";

const bakedRuntime = dirname(
  createRequire(import.meta.url).resolve("@reintersect/sandbox-image/runtime/search-files.sh"),
);
const onHost = (command: string) => command.replaceAll("/opt/reintersect/runtime", bakedRuntime);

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
        absolute: resolve(directory, path),
        display: resolve(directory, path),
        sandbox: {
          executeCommand: ({ command }: { command: string }) =>
            Effect.sync(() => {
              const result = spawnSync("bash", ["-c", onHost(command)], {
                cwd: directory,
                encoding: "utf8",
              });

              return {
                exitCode: result.status ?? 2,
                stdout: result.stdout,
                stderr: result.stderr,
                output: result.stdout + result.stderr,
              };
            }),
        },
      }),
  } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));

interface StubbedResult {
  readonly exitCode: number;
  readonly stdout?: string;
  readonly stderr?: string;
}

const stubbedWorkspaceLayer = (result: StubbedResult) =>
  Layer.succeed(CodingWorkspace, {
    filePath: ({ path }: { path: string }) =>
      Effect.succeed({
        root: "/reintersect/sandbox",
        relative: path,
        absolute: `/reintersect/sandbox/${path}`,
        display: `/reintersect/sandbox/${path}`,
        sandbox: {
          executeCommand: () =>
            Effect.succeed({
              exitCode: result.exitCode,
              stdout: result.stdout ?? "",
              stderr: result.stderr ?? "",
              output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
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
  it.scoped("searches a non-Git workspace and returns absolute match paths", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      rmSync(join(directory, ".git"), { recursive: true });
      const plain = join(directory, "standalone");
      mkdirSync(plain);
      writeFileSync(join(plain, "notes.txt"), "needle\n");
      const result = yield* SearchFilesLive({ path: ".", query: "needle" }).pipe(
        Effect.provide(workspaceLayer(plain)),
      );
      expect(result.matches.map(({ path }) => path)).toEqual([join(plain, "notes.txt")]);
    }),
  );
  it.scoped("keeps ignores and negations when an ignored path is requested explicitly", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        query: "needle",
        path: "generated",
        glob: "*",
      }).pipe(Effect.provide(workspaceLayer(directory)));
      const ignoredFile = yield* SearchFilesLive({
        query: "needle",
        path: "generated/ignored.ts",
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(result.matches.map(({ path }) => path)).toEqual([
        join(directory, "generated/keep.ts"),
      ]);
      expect(ignoredFile.matches).toEqual([]);
    }),
  );

  it.scoped("preserves ripgrep brace and negative glob semantics", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const braces = yield* SearchFilesLive({ query: "needle", glob: "*.{ts,tsx}" }).pipe(
        Effect.provide(workspaceLayer(directory)),
      );
      const negative = yield* SearchFilesLive({ query: "needle", glob: "!*.ts" }).pipe(
        Effect.provide(workspaceLayer(directory)),
      );

      expect(braces.matches.map(({ path }) => path).sort()).toEqual([
        join(directory, "generated/keep.ts"),
        join(directory, "src/visible.ts"),
      ]);
      expect(negative.matches.map(({ path }) => path)).toEqual([join(directory, "AGENTS.md")]);
    }),
  );
  it.scoped("honors root and nested ignores and negations even with an explicit wildcard", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({ query: "needle", glob: "*" }).pipe(
        Effect.provide(workspaceLayer(directory)),
      );

      expect(result.matches.map(({ path }) => path).sort()).toEqual([
        join(directory, "AGENTS.md"),
        join(directory, "generated/keep.ts"),
        join(directory, "src/visible.ts"),
      ]);
      expect(result.truncated).toBe(false);
    }),
  );

  it.scoped("allows an explicit ignored dependency search and bounds source-map lines", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const result = yield* SearchFilesLive({
        path: "node_modules",
        query: "needle",
        glob: "*.map",
        includeIgnored: true,
      }).pipe(Effect.provide(workspaceLayer(directory)));

      expect(result.matches).toHaveLength(1);
      expect(result.matches[0]?.path).toBe(join(directory, "node_modules/huge.js.map"));
      expect(result.matches[0]?.text.length).toBeLessThan(1000);
      expect(result.truncated).toBe(true);
    }),
  );

  it.scoped("bounds aggregate output and reports truncation", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      writeFileSync(join(directory, "many.ts"), `needle ${"x".repeat(450)}\n`.repeat(200));
      const result = yield* SearchFilesLive({ query: "needle", limit: 200 }).pipe(
        Effect.provide(workspaceLayer(directory)),
      );

      expect(JSON.stringify(result).length).toBeLessThan(40_000);
      expect(result.truncated).toBe(true);
    }),
  );
});

describe("SearchFilesLive failures", () => {
  it.scoped("reports a missing search path with the paths beside it", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const error = yield* SearchFilesLive({ query: "needle", path: "srx" }).pipe(
        Effect.provide(workspaceLayer(directory)),
        Effect.flip,
      );

      expect(error).toMatchObject({
        code: "PATH_NOT_FOUND",
        path: join(directory, "srx"),
        similarPaths: expect.arrayContaining([join(directory, "src")]),
        suggestedRecovery: "List the nearest existing directory and correct the search path.",
      });
    }),
  );

  it.scoped("reports a search path that is neither a directory nor a regular file", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      spawnSync("mkfifo", [join(directory, "pipe")]);
      const error = yield* SearchFilesLive({ query: "needle", path: "pipe" }).pipe(
        Effect.provide(workspaceLayer(directory)),
        Effect.flip,
      );

      expect(error).toMatchObject({ code: "NOT_A_DIRECTORY", path: join(directory, "pipe") });
      expect(error).not.toHaveProperty("similarPaths");
    }),
  );

  it.scoped.runIf(process.getuid?.() !== 0)("reports an unreadable search path", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const locked = join(directory, "locked");
      mkdirSync(locked);
      chmodSync(locked, 0o000);
      yield* Effect.addFinalizer(() => Effect.sync(() => chmodSync(locked, 0o755)));
      const error = yield* SearchFilesLive({ query: "needle", path: "locked" }).pipe(
        Effect.provide(workspaceLayer(directory)),
        Effect.flip,
      );

      expect(error).toMatchObject({
        code: "PERMISSION_DENIED",
        path: locked,
        suggestedRecovery: "Choose an accessible sandbox path.",
      });
      expect(error).not.toHaveProperty("similarPaths");
    }),
  );

  it.scoped("reports an invalid glob with ripgrep's message and no similar paths", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const error = yield* SearchFilesLive({ query: "needle", glob: "[" }).pipe(
        Effect.provide(workspaceLayer(directory)),
        Effect.flip,
      );

      expect(error).toMatchObject({
        code: "SEARCH_FAILED",
        path: directory,
        context: expect.stringContaining("glob"),
        suggestedRecovery:
          "Check the query regex and glob syntax, then search again with a corrected pattern.",
      });
      expect(error).not.toHaveProperty("similarPaths");
    }),
  );

  it.scoped.runIf(process.platform === "linux")("reports an invalid query regex", () =>
    Effect.gen(function* () {
      const directory = yield* fixture;
      const error = yield* SearchFilesLive({ query: "needle(" }).pipe(
        Effect.provide(workspaceLayer(directory)),
        Effect.flip,
      );

      expect(error).toMatchObject({
        code: "SEARCH_FAILED",
        context: expect.stringContaining("regex parse error"),
      });
    }),
  );

  it.scoped("takes the exit code, never the matched text, as the failure code", () =>
    Effect.gen(function* () {
      const failed = yield* SearchFilesLive({ query: "needle" }).pipe(
        Effect.provide(
          stubbedWorkspaceLayer({
            exitCode: 123,
            stdout: "src/a.ts:1:permission denied",
            stderr: "rg: regex parse error",
          }),
        ),
        Effect.flip,
      );
      const missing = yield* SearchFilesLive({ query: "needle" }).pipe(
        Effect.provide(stubbedWorkspaceLayer({ exitCode: 2, stderr: "rg: bad pattern" })),
        Effect.flip,
      );

      expect(failed).toMatchObject({ code: "SEARCH_FAILED", context: "rg: regex parse error" });
      expect(missing).toMatchObject({ code: "SEARCH_FAILED" });
    }),
  );
});
