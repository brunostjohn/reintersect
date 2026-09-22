import type { VercelSandboxCommandResult } from "./types";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { decodeFileListing, fileListingCommand, LIST_FILES_SCRIPT_PATH } from "./fileListing";

const BAKED_SCRIPT = fileURLToPath(
  new URL("../../../../../sandbox/runtime/list-files.sh", import.meta.url),
);

const runBakedScript = (args: ReadonlyArray<string>) =>
  spawnSync("/bin/bash", [BAKED_SCRIPT, ...args.slice(1)], { encoding: "utf8" });

const FIXTURE =
  "d\t755\t4096\tsrc\0f\t644\t120\tsrc/index.ts\0l\t777\t9\tsrc/link\0f\t644\t3\tREAD ME.md\0d\t755\t4096\tnode_modules\0";

const commandResult = (exitCode: number, stdout = ""): VercelSandboxCommandResult => ({
  commandId: "command",
  exitCode,
  output: stdout,
  stderr: "",
  stdout,
});

const decode = (result: VercelSandboxCommandResult) =>
  decodeFileListing({ directory: "/workspace/repo", resourceId: "sandbox", result });

describe("fileListingCommand", () => {
  it("runs the baked script with positional directory, depth, limit, and counted globs", () => {
    const { args, command } = fileListingCommand({
      depth: 3,
      path: "/workspace/repo",
      prune: [".git", "node_modules"],
      include: ["src/*"],
      exclude: ["src/generated/*", "*.snap"],
      limit: 500,
    });

    expect(command).toBe("/bin/bash");
    expect(args).toEqual([
      LIST_FILES_SCRIPT_PATH,
      "/workspace/repo",
      "3",
      "501",
      "false",
      "2",
      ".git",
      "node_modules",
      "1",
      "src/*",
      "2",
      "src/generated/*",
      "*.snap",
    ]);
  });

  it("defaults to one level with nothing pruned, included, or excluded", () => {
    const { args } = fileListingCommand({ path: "/workspace/repo" });

    expect(args).toEqual([
      LIST_FILES_SCRIPT_PATH,
      "/workspace/repo",
      "1",
      "100001",
      "false",
      "0",
      "0",
      "0",
    ]);
  });

  it("clamps a zero depth to one level", () => {
    const { args } = fileListingCommand({ depth: 0, path: "/workspace/repo" });

    expect(args[2]).toBe("1");
  });

  it("can apply Git ignore rules before descending or including paths", () => {
    const { args } = fileListingCommand({ path: "/workspace/repo", respectGitIgnore: true });

    expect(args[4]).toBe("true");
  });

  it.effect.runIf(process.platform === "linux")(
    "reports pruned directories without descending them through the baked script",
    () =>
      Effect.gen(function* () {
        const directory = mkdtempSync(join(tmpdir(), "vercel-sandbox-listing-"));

        try {
          mkdirSync(join(directory, "src"));
          mkdirSync(join(directory, "node_modules"));
          writeFileSync(join(directory, "src", "index.ts"), "export const answer = 42;\n");
          writeFileSync(join(directory, "node_modules", "ignored.js"), "\n");
          const { args } = fileListingCommand({
            depth: 2,
            path: directory,
            prune: ["node_modules"],
          });
          const listed = runBakedScript(args);
          const { entries, truncated } = yield* decodeFileListing({
            directory,
            resourceId: "sandbox",
            result: commandResult(listed.status ?? 1, listed.stdout),
          });

          expect(truncated).toBe(false);
          expect(entries.map((entry) => entry.path)).toEqual([
            join(directory, "node_modules"),
            join(directory, "src"),
            join(directory, "src/index.ts"),
          ]);
        } finally {
          rmSync(directory, { recursive: true, force: true });
        }
      }),
  );

  it.runIf(process.platform === "linux")("keeps the baked script's listing exit codes", () => {
    const directory = mkdtempSync(join(tmpdir(), "vercel-sandbox-listing-"));

    try {
      writeFileSync(join(directory, "file.txt"), "\n");
      const missing = fileListingCommand({ path: join(directory, "absent") });
      const notDirectory = fileListingCommand({ path: join(directory, "file.txt") });

      expect(runBakedScript(missing.args).status).toBe(2);
      expect(runBakedScript(notDirectory.args).status).toBe(3);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("decodeFileListing", () => {
  it.effect("decodes NUL-framed records into sorted file entries", () =>
    Effect.gen(function* () {
      const { entries, truncated } = yield* decode(commandResult(0, FIXTURE));

      expect(truncated).toBe(false);
      expect(entries).toEqual([
        {
          isDirectory: false,
          isSymbolicLink: false,
          mode: 420,
          name: "READ ME.md",
          path: "/workspace/repo/READ ME.md",
          size: 3,
        },
        {
          isDirectory: true,
          isSymbolicLink: false,
          mode: 493,
          name: "node_modules",
          path: "/workspace/repo/node_modules",
          size: 4096,
        },
        {
          isDirectory: true,
          isSymbolicLink: false,
          mode: 493,
          name: "src",
          path: "/workspace/repo/src",
          size: 4096,
        },
        {
          isDirectory: false,
          isSymbolicLink: false,
          mode: 420,
          name: "index.ts",
          path: "/workspace/repo/src/index.ts",
          size: 120,
        },
        {
          isDirectory: false,
          isSymbolicLink: true,
          mode: 511,
          name: "link",
          path: "/workspace/repo/src/link",
          size: 9,
        },
      ]);
    }),
  );

  it.effect("marks a listing truncated when more records than the limit arrive", () =>
    Effect.gen(function* () {
      const { entries, truncated } = yield* decodeFileListing({
        directory: "/workspace/repo",
        limit: 2,
        resourceId: "sandbox",
        result: commandResult(141, FIXTURE),
      });

      expect(truncated).toBe(true);
      expect(entries.map((entry) => entry.path)).toEqual([
        "/workspace/repo/src",
        "/workspace/repo/src/index.ts",
      ]);
    }),
  );

  it.effect("keeps tabs and newlines inside file names", () =>
    Effect.gen(function* () {
      const { entries } = yield* decode(
        commandResult(0, "f\t644\t1\tdocs/tab\tname.md\0f\t644\t2\tdocs/line\nbreak.md\0"),
      );

      expect(entries.map((entry) => entry.path)).toEqual([
        "/workspace/repo/docs/line\nbreak.md",
        "/workspace/repo/docs/tab\tname.md",
      ]);
      expect(entries.map((entry) => entry.name)).toEqual(["line\nbreak.md", "tab\tname.md"]);
    }),
  );

  it.effect("returns no entries for an empty directory", () =>
    Effect.gen(function* () {
      const { entries, truncated } = yield* decode(commandResult(0));

      expect(entries).toEqual([]);
      expect(truncated).toBe(false);
    }),
  );

  it.effect("maps script exit codes to listing errors", () =>
    Effect.forEach(
      [
        [2, "VercelSandboxFileNotFoundError"],
        [3, "VercelSandboxNotDirectoryError"],
        [4, "VercelSandboxPermissionDeniedError"],
        [1, "VercelSandboxOperationFailedError"],
        [127, "VercelSandboxOperationFailedError"],
      ] as const,
      ([exitCode, tag]) =>
        Effect.gen(function* () {
          const error = yield* decode(commandResult(exitCode, FIXTURE)).pipe(Effect.flip);

          expect(error._tag).toBe(tag);
          expect(error.operation).toBe("filesystem.list");
          expect(error.resourceId).toBe("sandbox");
        }),
    ),
  );

  it.effect("rejects malformed records as a failed listing", () =>
    Effect.gen(function* () {
      const error = yield* decode(commandResult(0, "not a record\0")).pipe(Effect.flip);

      expect(error._tag).toBe("VercelSandboxOperationFailedError");
      expect(error.message).toBe("The sandbox directory listing could not be parsed");
    }),
  );
});
