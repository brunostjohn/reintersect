import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { changedTree, unpublishedCommits } from "./codingWorkspacePublication";

interface CommandResponse {
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
}

type CommandRouter = (command: string) => CommandResponse | undefined;

const LOCAL_PATH = "/reintersect/sandbox/repositories/acme-widget";

const commandSandbox = (route: CommandRouter, commands: Array<string> = []) =>
  ({
    id: "vercel-sandbox-1",
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const response = route(command) ?? {};
      const stdout = response.stdout ?? "";
      const stderr = response.stderr ?? "";

      return Effect.succeed({
        commandId: `command-${commands.length}`,
        exitCode: response.exitCode ?? 0,
        output: `${stdout}${stderr}`,
        stderr,
        stdout,
      });
    },
  }) as unknown as VercelSandboxInstance;

const rawEntry = (metadata: string, path: string) => `${metadata}\0${path}\0`;

const blobResponse = (blobShas: ReadonlyMap<string, string>, command: string) => {
  const sha = /git cat-file blob (\w+)/.exec(command)?.[1] ?? "";
  const content = blobShas.get(sha);

  return content === undefined
    ? { exitCode: 128, stderr: "fatal: not a valid object name\n" }
    : { stdout: `${Buffer.from(content).toString("base64")}\n` };
};

describe("changedTree", () => {
  it.effect("parses blobs, symlinks, gitlinks, and deletions from stdout only", () => {
    const blobShas = new Map([
      ["1111111111111111111111111111111111111111", "console.log(1);\n"],
      ["2222222222222222222222222222222222222222", "releases/current"],
    ]);
    const sandbox = commandSandbox((command) =>
      command.includes("git diff-tree")
        ? {
            stdout: [
              rawEntry(
                ":100644 100755 0000000000000000000000000000000000000000 1111111111111111111111111111111111111111 M",
                "src/index.ts",
              ),
              rawEntry(
                ":000000 120000 0000000000000000000000000000000000000000 2222222222222222222222222222222222222222 A",
                "current",
              ),
              rawEntry(
                ":000000 160000 0000000000000000000000000000000000000000 3333333333333333333333333333333333333333 A",
                "vendor/module",
              ),
              rawEntry(
                ":100644 000000 4444444444444444444444444444444444444444 0000000000000000000000000000000000000000 D",
                "removed.txt",
              ),
            ].join(""),
            stderr: "warning: unrelated stderr noise\n",
          }
        : blobResponse(blobShas, command),
    );

    return Effect.gen(function* () {
      const entries = yield* changedTree({
        baseSha: "base-sha",
        head: "HEAD",
        localPath: LOCAL_PATH,
        sandbox,
      });

      expect(entries).toStrictEqual([
        {
          path: "src/index.ts",
          mode: "100755",
          type: "blob",
          sha: "1111111111111111111111111111111111111111",
          contentBase64: Buffer.from("console.log(1);\n").toString("base64"),
        },
        {
          path: "current",
          mode: "120000",
          type: "blob",
          sha: "2222222222222222222222222222222222222222",
          contentBase64: Buffer.from("releases/current").toString("base64"),
        },
        {
          path: "vendor/module",
          mode: "160000",
          type: "commit",
          sha: "3333333333333333333333333333333333333333",
        },
        { path: "removed.txt", mode: "100644", type: "blob", sha: null },
      ]);
    });
  });

  it.effect("rejects an unreadable local tree", () => {
    const sandbox = commandSandbox((command) =>
      command.includes("git diff-tree")
        ? { exitCode: 128, stderr: "fatal: bad revision\n" }
        : undefined,
    );

    return Effect.gen(function* () {
      const error = yield* changedTree({
        baseSha: "base-sha",
        head: "HEAD",
        localPath: LOCAL_PATH,
        sandbox,
      }).pipe(Effect.flip);

      expect(error._tag).toBe("CodingCommitRejectedError");
    });
  });
});

describe("unpublishedCommits", () => {
  const FIRST_SHA = "a".repeat(40);
  const SECOND_SHA = "b".repeat(40);
  const FIRST_BLOB = "1".repeat(40);
  const SECOND_BLOB = "2".repeat(40);
  const blobShas = new Map([
    [FIRST_BLOB, "export const parse = () => 1;\n"],
    [SECOND_BLOB, "export const parse = () => 2;\n"],
  ]);
  const messages = new Map([
    [FIRST_SHA, "feat(agent): add the parser\n\nBody line.\n"],
    [SECOND_SHA, "test(agent): cover the parser\n"],
  ]);
  const commitMetadata = new Map([
    [
      FIRST_SHA,
      [
        "Alice Example",
        "alice@example.com",
        "2026-09-04T10:00:00+00:00",
        "Reintersect Agent",
        "agent@reintersect.com",
        "2026-09-04T10:00:01+00:00",
      ],
    ],
    [
      SECOND_SHA,
      [
        "Bob Example",
        "bob@example.com",
        "2026-09-04T10:01:00+00:00",
        "Reintersect Agent",
        "agent@reintersect.com",
        "2026-09-04T10:01:01+00:00",
      ],
    ],
  ]);
  const deltas = new Map([
    [
      `'published-sha' '${FIRST_SHA}'`,
      rawEntry(`:000000 100644 ${"0".repeat(40)} ${FIRST_BLOB} A`, "src/parser.ts"),
    ],
    [
      `'${FIRST_SHA}' '${SECOND_SHA}'`,
      rawEntry(`:100644 100644 ${FIRST_BLOB} ${SECOND_BLOB} M`, "src/parser.ts"),
    ],
  ]);
  const messageResponse = (command: string) => {
    const sha =
      /git log -1 --format=%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B '(\w+)'/.exec(
        command,
      )?.[1] ?? "";
    const metadata = commitMetadata.get(sha) ?? [];

    return { stdout: `${metadata.join("\0")}\0${messages.get(sha) ?? ""}` };
  };
  const deltaResponse = (command: string) => {
    const range = command.split(" -r ")[1] ?? "";

    return { stdout: deltas.get(range) ?? "" };
  };
  const baseRoute: CommandRouter = (command) => {
    if (command.includes("git rev-list")) return { stdout: `${FIRST_SHA}\n${SECOND_SHA}\n` };
    if (command.includes("git log -1")) return messageResponse(command);
    if (command.includes("git diff-tree")) return deltaResponse(command);

    return blobResponse(blobShas, command);
  };
  const route =
    (overrides: CommandRouter = () => undefined): CommandRouter =>
    (command) =>
      overrides(command) ?? baseRoute(command);

  it.effect("assembles one delta per local commit chained from the published revision", () => {
    const commands: Array<string> = [];
    const sandbox = commandSandbox(route(), commands);

    return Effect.gen(function* () {
      const commits = yield* unpublishedCommits({
        publishedSha: "published-sha",
        localPath: LOCAL_PATH,
        sandbox,
      });

      expect(commits).toStrictEqual([
        {
          message: "feat(agent): add the parser\n\nBody line.",
          author: {
            name: "Alice Example",
            email: "alice@example.com",
            date: "2026-09-04T10:00:00+00:00",
          },
          committer: {
            name: "Reintersect Agent",
            email: "agent@reintersect.com",
            date: "2026-09-04T10:00:01+00:00",
          },
          entries: [
            {
              path: "src/parser.ts",
              mode: "100644",
              type: "blob",
              sha: FIRST_BLOB,
              contentBase64: Buffer.from("export const parse = () => 1;\n").toString("base64"),
            },
          ],
        },
        {
          message: "test(agent): cover the parser",
          author: {
            name: "Bob Example",
            email: "bob@example.com",
            date: "2026-09-04T10:01:00+00:00",
          },
          committer: {
            name: "Reintersect Agent",
            email: "agent@reintersect.com",
            date: "2026-09-04T10:01:01+00:00",
          },
          entries: [
            {
              path: "src/parser.ts",
              mode: "100644",
              type: "blob",
              sha: SECOND_BLOB,
              contentBase64: Buffer.from("export const parse = () => 2;\n").toString("base64"),
            },
          ],
        },
      ]);
      expect(commands.filter((command) => command.includes("git diff-tree"))).toEqual([
        `git diff-tree --raw -z --no-renames --no-commit-id -r 'published-sha' '${FIRST_SHA}'`,
        `git diff-tree --raw -z --no-renames --no-commit-id -r '${FIRST_SHA}' '${SECOND_SHA}'`,
      ]);
      expect(commands.filter((command) => command.includes("git cat-file"))).toEqual([
        `git cat-file blob ${FIRST_BLOB} | base64`,
        `git cat-file blob ${SECOND_BLOB} | base64`,
      ]);
      expect(commands.some((command) => command.includes("rev-list --reverse"))).toBe(true);
    });
  });

  it.effect("returns nothing when the published revision is already HEAD", () => {
    const sandbox = commandSandbox(
      route((command) => (command.includes("git rev-list") ? { stdout: "" } : undefined)),
    );

    return Effect.gen(function* () {
      const commits = yield* unpublishedCommits({
        publishedSha: "published-sha",
        localPath: LOCAL_PATH,
        sandbox,
      });

      expect(commits).toStrictEqual([]);
    });
  });

  it.effect("rejects a local commit whose message has no type and summary", () => {
    const sandbox = commandSandbox(
      route((command) =>
        command.includes(
          `git log -1 --format=%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B '${SECOND_SHA}'`,
        )
          ? {
              stdout:
                "Bob Example\x00bob@example.com\x002026-09-04T10:01:00+00:00\x00Reintersect Agent\x00agent@reintersect.com\x002026-09-04T10:01:01+00:00\x00wip\n",
            }
          : undefined,
      ),
    );

    return Effect.gen(function* () {
      const error = yield* unpublishedCommits({
        publishedSha: "published-sha",
        localPath: LOCAL_PATH,
        sandbox,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingCommitRejectedError",
        code: "INVALID_COMMIT_MESSAGE",
        message: "Every commit must start with a type and a short summary.",
      });
    });
  });
});
