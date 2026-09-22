import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandbox,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { BOOT_SCRIPT_PATH, SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import {
  AGENT_ATTACHMENTS_MOUNT_PATH,
  CodingWorkspaceAttachments,
} from "#services/codingWorkspaceAttachments";
import { CodingWorkspaceCache } from "#services/codingWorkspaceCache";
import { CodingWorkspaceSetup } from "#services/codingWorkspaceSetup";
import { GithubCoding } from "#services/githubCoding";
import { deleteFile, readFile, writeFile } from "./codingWorkspaceFiles";
import { hash } from "./codingWorkspaceHelpers";
import { filePath, regularFileSize } from "./codingWorkspacePaths";
import { CodingTouchedRepositories } from "./codingWorkspaceTypes";

const SANDBOX_IMAGE = "registry.example.com/reintersect-sandbox:test";
const PROBE_STDOUT = `reintersect-boot image=test dbus=1 avahi=1 docker=1 immutable=1\n${Buffer.from(
  JSON.stringify(SANDBOX_IMAGE_MANIFEST),
).toString("base64")}`;
const MOUNTED_PATH = `${AGENT_ATTACHMENTS_MOUNT_PATH}/user-1/file-1-shot.png`;
const REPOSITORY_PATH = "/reintersect/sandbox/repositories/acme-widget";

const repositoryRow = {
  id: "repository-row",
  sandboxId: "sandbox-row",
  githubInstallationId: "installation-1",
  githubRepositoryId: "123",
  owner: "acme",
  name: "widget",
  localPath: REPOSITORY_PATH,
  defaultBranch: "main",
  baseSha: "base-sha",
  branchName: "reintersect/fix-command-streaming",
  cacheBypassed: false,
};

const sandboxRow = {
  id: "sandbox-row",
  conversationId: "conversation-1",
  vercelSandboxName: "vercel-sandbox-1",
  state: "Running",
  runtimeSessionId: "vercel-session-1",
  lifecycleRevision: 1,
  leaseCommittedAt: new Date(0),
  imageRef: SANDBOX_IMAGE,
  lastTurnAt: new Date(0),
  expiresAt: new Date(0),
};

interface FixtureOptions {
  readonly resolved?: string;
  readonly mounted?: boolean;
  readonly fileExitCode?: number;
  readonly repositories?: ReadonlyArray<typeof repositoryRow>;
  readonly similarPaths?: ReadonlyArray<string>;
}

const makeFixture = ({
  resolved = MOUNTED_PATH,
  mounted = true,
  fileExitCode = 0,
  repositories = [],
  similarPaths = [],
}: FixtureOptions = {}) => {
  const commands: Array<string> = [];
  const writes: Array<string> = [];
  const touched = Ref.unsafeMake<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const snapshotPatch = (command: string) => {
    const roots = /-- '([^']+)' '([^']+)'/u.exec(command);
    const staged = roots === null ? undefined : writes.find((path) => path.startsWith(roots[2]));
    if (roots === null || staged === undefined) return "";

    const relative = staged.slice(roots[2].length + 1);

    return [
      `diff --git a/${roots[1].slice(1)}/${relative} b/${roots[2].slice(1)}/${relative}`,
      "index 1111111..2222222 100644",
      `--- a/${roots[1].slice(1)}/${relative}`,
      `+++ b/${roots[2].slice(1)}/${relative}`,
      "@@ -1 +1 @@",
      "-hello",
      "+goodbye",
      "",
    ].join("\n");
  };
  const commandStdout = (command: string) => {
    if (command.startsWith("realpath")) return `${resolved}\n`;
    if (command.includes(BOOT_SCRIPT_PATH)) return PROBE_STDOUT;
    if (command.includes("stat -Lc")) return "2048";
    if (command.includes("similar-paths")) return similarPaths.join("\n");
    if (command.includes("git diff --no-index")) return snapshotPatch(command);

    return "";
  };
  const sandbox = {
    id: "vercel-sandbox-1",
    runtimeSession: Effect.succeed({
      id: "vercel-session-1",
      status: "running",
      createdAt: new Date(0),
      expiresAt: new Date(3_600_000),
    }),
    start: Effect.void,
    commitLease: Effect.void,
    extendTimeout: () => Effect.void,
    deleteFile: () => Effect.void,
    writeFile: () => Effect.void,
    writeFiles: (files: ReadonlyArray<{ readonly path: string }>) =>
      Effect.sync(() => {
        writes.push(...files.map(({ path }) => path));
      }),
    readFile: () => Effect.succeed("hello"),
    executeCommand: ({ command }: { readonly command: string }) => {
      commands.push(command);
      const stdout = commandStdout(command);

      return Effect.succeed({
        commandId: `command-${commands.length}`,
        exitCode: command.includes("stat -Lc") ? fileExitCode : 0,
        output: stdout,
        stderr: "",
        stdout,
      });
    },
  } as unknown as VercelSandboxInstance;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        upsert: () => Effect.succeed(sandboxRow),
        findUnique: () => Effect.succeed(sandboxRow),
        findUniqueOrThrow: () => Effect.succeed(sandboxRow),
      },
      memberAgentConversationCodingRepository: {
        findUnique: () => Effect.succeed(null),
        findMany: () => Effect.succeed(repositories),
      },
    } as unknown as PrismaService),
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", SANDBOX_IMAGE]])),
    ),
    Layer.succeed(VercelSandbox, {
      createSandbox: () => Effect.succeed(sandbox),
    } as unknown as VercelSandbox),
    Layer.succeed(CodingEnvironmentVariables, {
      personalAvailable: () => Effect.succeed(true),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspaceSetup, {} as unknown as CodingWorkspaceSetup),
    Layer.succeed(CodingWorkspaceCache, {
      networkPolicy: "allow-all",
    } as unknown as CodingWorkspaceCache),
    Layer.succeed(GithubCoding, {
      sandboxCredential: () => Effect.succeed(Option.none()),
    } as unknown as GithubCoding),
    CodingSandboxRuntime.Unavailable,
    Layer.succeed(CodingTouchedRepositories, touched),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: () => Effect.void,
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
    mounted
      ? Layer.succeed(CodingWorkspaceAttachments, {
          mount: () => Effect.void,
        } as unknown as CodingWorkspaceAttachments)
      : Layer.empty,
  );

  return { commands, layer, touched, writes };
};

describe("general sandbox file paths", () => {
  it.effect("keeps a display path inside the repository that owns it", () => {
    const fixture = makeFixture({
      repositories: [repositoryRow],
      resolved: `${REPOSITORY_PATH}/src/index.ts`,
    });
    return Effect.gen(function* () {
      const located = yield* filePath({
        path: "/reintersect/sandbox/repositories/acme-widget/src/index.ts",
      });
      expect(located.root).toBe(REPOSITORY_PATH);
      expect(located.relative).toBe("src/index.ts");
      expect(located.display).toBe("/reintersect/sandbox/repositories/acme-widget/src/index.ts");
      expect(Option.map(located.repository, (repo) => repo.githubRepositoryId)).toStrictEqual(
        Option.some("123"),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves a relative path inside the only open repository", () => {
    const fixture = makeFixture({
      repositories: [repositoryRow],
      resolved: `${REPOSITORY_PATH}/output.pdf`,
    });
    return Effect.gen(function* () {
      const located = yield* filePath({ path: "output.pdf" });
      expect(located.absolute).toBe(`${REPOSITORY_PATH}/output.pdf`);
      expect(located.relative).toBe("output.pdf");
      expect(located.display).toBe("/reintersect/sandbox/repositories/acme-widget/output.pdf");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves relative paths from the default workspace without GitHub", () => {
    const fixture = makeFixture({ mounted: false, resolved: "/reintersect/sandbox/output.pdf" });
    return Effect.gen(function* () {
      const located = yield* filePath({ path: "output.pdf" });
      expect(located.absolute).toBe("/reintersect/sandbox/output.pdf");
      expect(located.relative).toBe("output.pdf");
      expect(located.display).toBe("/reintersect/sandbox/output.pdf");
      expect(located.repository).toStrictEqual(Option.none());
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("resolves public aliases and permits non-repository absolute paths", () => {
    const fixture = makeFixture({ resolved: "/tmp/output.pdf" });
    return Effect.gen(function* () {
      const absolute = yield* filePath({ path: "/tmp/work/../output.pdf" });
      const alias = yield* filePath({ path: "/reintersect/sandbox/output.pdf" });
      expect(absolute.absolute).toBe("/tmp/output.pdf");
      expect(alias.absolute).toBe("/reintersect/sandbox/output.pdf");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("rejects null characters before starting a sandbox", () => {
    const fixture = makeFixture();
    return Effect.gen(function* () {
      const error = yield* filePath({ path: "bad\0path" }).pipe(Effect.flip);
      expect(error).toMatchObject({ code: "INVALID_PATH" });
      expect(fixture.commands).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("sandbox file reads", () => {
  it.effect("reads a symlink to an accessible file outside a repository", () => {
    const fixture = makeFixture({ resolved: "/tmp/target.txt" });
    return Effect.gen(function* () {
      const result = yield* readFile({ path: "/tmp/link.txt" });
      expect(result.content).toBe("hello");
      expect(result.display).toBe("/tmp/link.txt");
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  for (const [fileExitCode, code] of [
    [3, "UNSUPPORTED_MEDIA"],
    [4, "PERMISSION_DENIED"],
  ] as const) {
    it.effect(`returns ${code} before reading an inaccessible or non-regular file`, () => {
      const fixture = makeFixture({ fileExitCode, resolved: "/tmp/input" });
      return Effect.gen(function* () {
        const located = yield* filePath({ path: "/tmp/input" });
        const error = yield* regularFileSize(located).pipe(Effect.flip);
        expect(error).toMatchObject({ code, path: "/tmp/input" });
      }).pipe(Effect.scoped, Effect.provide(fixture.layer));
    });
  }

  it.effect("names the missing path and the paths beside it", () => {
    const fixture = makeFixture({
      fileExitCode: 2,
      resolved: "/tmp/input",
      similarPaths: ["./inputs.csv"],
    });
    return Effect.gen(function* () {
      const located = yield* filePath({ path: "/tmp/input" });
      const error = yield* regularFileSize(located).pipe(Effect.flip);
      expect(error).toMatchObject({
        code: "PATH_NOT_FOUND",
        path: "/tmp/input",
        similarPaths: ["/reintersect/sandbox/inputs.csv"],
      });
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});

describe("sandbox file writes", () => {
  it.effect("diffs an absolute repository path relative to the repository and marks it", () => {
    const fixture = makeFixture({
      repositories: [repositoryRow],
      resolved: `${REPOSITORY_PATH}/src/index.ts`,
    });
    return Effect.gen(function* () {
      const result = yield* writeFile({
        path: "/reintersect/sandbox/repositories/acme-widget/src/index.ts",
        content: "goodbye\n",
      });
      const touched = yield* Ref.get(fixture.touched);

      expect(result.changes.map(({ path }) => path)).toEqual(["src/index.ts"]);
      expect(touched.get("conversation-1")).toStrictEqual(new Set(["123"]));
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("marks nothing when the written file sits outside every checkout", () => {
    const fixture = makeFixture({ repositories: [repositoryRow], resolved: "/tmp/output.txt" });
    return Effect.gen(function* () {
      yield* writeFile({ path: "/tmp/output.txt", content: "goodbye\n" });

      expect(yield* Ref.get(fixture.touched)).toStrictEqual(new Map());
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("does not probe similar paths before writing a new file", () => {
    const fixture = makeFixture({ fileExitCode: 2, resolved: "/tmp/new.txt" });
    return Effect.gen(function* () {
      yield* writeFile({ path: "/tmp/new.txt", content: "goodbye\n" });

      expect(fixture.commands.some((command) => command.includes("similar-paths"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });

  it.effect("marks the repository that owns a deleted file", () => {
    const fixture = makeFixture({
      repositories: [repositoryRow],
      resolved: `${REPOSITORY_PATH}/src/index.ts`,
    });
    return Effect.gen(function* () {
      yield* deleteFile({
        path: "/reintersect/sandbox/repositories/acme-widget/src/index.ts",
        expectedHash: hash("hello"),
      });

      expect(yield* Ref.get(fixture.touched)).toStrictEqual(
        new Map([["conversation-1", new Set(["123"])]]),
      );
    }).pipe(Effect.scoped, Effect.provide(fixture.layer));
  });
});
